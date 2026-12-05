#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Exercise the browser UI bundle and renderer on the nine page-style cases."""
from datetime import datetime, timezone
from hashlib import sha256
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import argparse
import base64
import json
import mimetypes

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', choices=['chrome', 'firefox', 'webkit'], required=True)
args = parser.parse_args()
REPO = Path(__file__).resolve().parents[1]
OUT = REPO/f'output/page-styles-browser-{args.browser}'
OUT.mkdir(parents=True, exist_ok=True)
pack = json.loads((REPO/'output/pack-verification/verification.json').read_bytes())
assert pack['ok']
PACKAGE = REPO/'output/pack-verification'/pack['installDirectory']/'node_modules/fullbleed'
expected = json.loads((REPO/'output/page-styles/render-verification.json').read_bytes())
assert expected['ok'] and expected['installedTarballSha256']==pack['tarballSha256']
manifest = json.loads((PACKAGE/'dist/browser/asset-manifest.json').read_bytes())
routes = {'/ui.js': PACKAGE/'dist/ui.js', '/jsx-runtime.js': PACKAGE/'dist/jsx-runtime.js',
          '/fixtures.mjs': REPO/'test/page-styles.mjs', '/cases.json': REPO/'test/fixtures/page-styles.json',
          '/assets/asset-manifest.json': PACKAGE/'dist/browser/asset-manifest.json'}
for name, value in manifest['files'].items():
    path = (PACKAGE/value['source']).resolve()
    assert path.is_relative_to(PACKAGE.resolve())
    assert sha256(path.read_bytes()).hexdigest()==value['sha256']
    routes['/assets/'+name] = path

class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def do_GET(self):
        name = urlsplit(self.path).path
        if name=='/':
            data, kind = b'<!doctype html><title>Page styling verification</title><h1>Page styling verification</h1>', 'text/html'
        elif name in routes:
            data = routes[name].read_bytes()
            kind = 'text/javascript' if name.endswith(('.js', '.mjs')) else mimetypes.guess_type(name)[0] or 'application/octet-stream'
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Content-Length', str(len(data)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(data)

server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}'
checks = []
try:
    with sync_playwright() as p:
        for name, launcher, options in [('chrome', p.chromium, {'channel': 'chrome'}), ('firefox', p.firefox, {}), ('webkit', p.webkit, {})]:
            if name!=args.browser:
                continue
            browser = launcher.launch(headless=True, **options)
            try:
                context = browser.new_context()
                page = context.new_page()
                errors, failed = [], []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('response', lambda response: failed.append(response.url) if response.status>=400 else None)
                assert page.goto(base, wait_until='networkidle').status==200
                records = []
                for fixture in json.loads((REPO/'test/fixtures/page-styles.json').read_bytes())['cases']:
                    result = page.evaluate('''async fixture => {
                      const ui = await import('/ui.js');
                      const { jsx } = await import('/jsx-runtime.js');
                      const { pageStyleDocument } = await import('/fixtures.mjs');
                      const { createRenderer } = await import('/assets/client.js');
                      const doc = pageStyleDocument(fixture, ui);
                      const styled = doc.toHtml({includeStyles:true, styles:fixture.overrides});
                      const unstyled = doc.toHtml({includeStyles:false});
                      const iframe = document.createElement('iframe');
                      document.body.appendChild(iframe);
                      const loaded = new Promise(resolve => iframe.onload=resolve);
                      iframe.srcdoc=styled; await loaded;
                      const pageRules = [...iframe.contentDocument.styleSheets[0].cssRules]
                        .filter(rule=>rule.type===6).map(rule=>rule.cssText);
                      if (!pageRules.length) throw new Error('Styled HTML lost @page rules');
                      const plainLoaded = new Promise(resolve=>iframe.onload=resolve);
                      iframe.srcdoc=unstyled; await plainLoaded;
                      if (iframe.contentDocument.styleSheets.length || iframe.contentDocument.querySelector('[style]'))
                        throw new Error('Unstyled HTML retained CSS');
                      iframe.remove();
                      const jsxDoc=jsx(ui.Document,{pageStyle:fixture.pageStyle,children:jsx(ui.Paragraph,{children:'JSX'})});
                      if (!jsxDoc.toCss().includes('@page')) throw new Error('JSX lost page styling');
                      const renderer=createRenderer({assetBaseUrl:new URL('/assets/',location.href)});
                      const output=await doc.renderPdf(renderer,{defaultStyles:false,previewDpi:96,styles:fixture.overrides});
                      const encode=bytes=>{let text='';for(let i=0;i<bytes.length;i+=8192)
                        text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
                      return {html:doc.toHtml(),css:doc.toCss(fixture.overrides),styled,unstyled,pageRules,
                        pdf:encode(output.pdf),previews:output.previews.map(encode),pages:output.pages,
                        missingGlyphs:output.missingGlyphs,engineVersion:output.engineVersion};
                    }''', fixture)
                    reference = next(row for row in expected['cases'] if row['name']==fixture['name'])
                    assert result['pages']==reference['pages'] and result['missingGlyphs']==0
                    assert result['engineVersion']==reference['engineVersion']
                    for key, filename in [('html','input.html'), ('css','style.css'), ('styled','styled.html'), ('unstyled','unstyled.html')]:
                        assert result[key]==(REPO/'output/page-styles'/fixture['name']/filename).read_text(encoding='utf-8')
                    pdf = base64.b64decode(result['pdf'])
                    assert sha256(pdf).hexdigest()==reference['pdfSha256']
                    previews = [base64.b64decode(value) for value in result['previews']]
                    assert [sha256(value).hexdigest() for value in previews]==reference['previewSha256']
                    destination = OUT/fixture['name']
                    destination.mkdir(parents=True, exist_ok=True)
                    (destination/'document.pdf').write_bytes(pdf)
                    for index, data in enumerate(previews, 1):
                        (destination/f'page-{index}.png').write_bytes(data)
                    records.append({'name': fixture['name'], 'pages': result['pages'], 'pdfSha256': reference['pdfSha256'],
                        'nodePdfAndPreviewsEqual': True, 'htmlCssExportsEqual': True, 'cssomPageRules': result['pageRules']})
                assert not errors and not failed, {'errors': errors, 'failedRequests': failed}
                checks.append({'browser': name, 'version': browser.version, 'cases': records, 'errors': errors})
                print(json.dumps({'browser': name, 'cases': len(records), 'ok': True}), flush=True)
                context.close()
            finally:
                browser.close()
finally:
    server.shutdown(); server.server_close()
assert checks
report = {'ok': True, 'at': datetime.now(timezone.utc).isoformat(), 'browsers': checks,
          'packageVersion': expected['packageVersion'], 'engineVersion': expected['engineVersion'],
          'installedTarballSha256': pack['tarballSha256'], 'wasmSha256': expected['wasmSha256'],
          'sourceSha256': expected['sourceSha256'], 'nativeBuildsRun': False,
          'scope': 'The nine retained fixtures through browser-bundled UI/JSX, HTML/CSS exports, CSSOM and the actual browser Wasm renderer.'}
(OUT/'verification.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'ok': True, 'browser': args.browser, 'cases': len(checks[0]['cases'])}), flush=True)
