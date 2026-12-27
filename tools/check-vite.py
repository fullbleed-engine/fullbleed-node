#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Build the Vite guide from an installed tarball and read its downloaded ticket."""
import argparse
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import sync_playwright
from pypdf import PdfReader

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--browser', choices=['chrome', 'firefox', 'webkit'], required=True)
browser_name = parser.parse_args().browser
repo = Path(__file__).resolve().parents[1]
out = repo / 'output' / f'vite-ticket-{browser_name}'
out.mkdir(parents=True, exist_ok=True)
pack = repo / 'output/pack-verification'
report = json.loads((pack / 'verification.json').read_bytes())
assert report['ok']
consumer = pack / report['installDirectory']
guide = (repo / 'docs/vite.md').read_text('utf8')
config, main = re.findall(r'^```js\n(.*?)^```', guide, re.M | re.S)


class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.wasm': 'application/wasm'}


with TemporaryDirectory(dir=consumer) as temp:
    app = Path(temp)
    (app / 'package.json').write_text('{"type":"module","private":true}', 'utf8')
    (app / 'vite.config.js').write_text(config, 'utf8')
    (app / 'src').mkdir()
    (app / 'src/main.js').write_text(main, 'utf8')
    (app / 'index.html').write_text(
        '<!doctype html><meta charset="utf-8"><div id="app"></div>'
        '<script type="module" src="/src/main.js"></script>', 'utf8')
    subprocess.run(['node', repo / 'node_modules/vite/bin/vite.js', 'build',
                    '--base', '/shop/', '--outDir', 'site/shop'], cwd=app, check=True)
    runtime = app / 'site/shop/fullbleed'
    manifest = json.loads((runtime / 'build.json').read_bytes())
    assert manifest['packageVersion'] == json.loads((consumer / 'node_modules/fullbleed/package.json').read_bytes())['version']
    for name, entry in manifest['files'].items():
        assert sha256((runtime / name).read_bytes()).hexdigest() == entry['sha256'], name

    handler = partial(Handler, directory=str(app / 'site'))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as pw:
                browser = (pw.chromium.launch(channel='chrome') if browser_name == 'chrome'
                           else getattr(pw, browser_name).launch())
                page = browser.new_page()
                page.goto(f'http://127.0.0.1:{server.server_port}/shop/')
                with page.expect_download() as event:
                    page.get_by_role('button', name='Download ticket').click()
                assert event.value.suggested_filename == 'ticket.pdf'
                event.value.save_as(out / 'ticket.pdf')
                browser.close()
        finally:
            server.shutdown()

ticket = out / 'ticket.pdf'
reader = PdfReader(ticket)
assert len(reader.pages) == 1
box = reader.pages[0].mediabox
assert abs(float(box.width) * 25.4 / 72 - 105) < 0.1
assert abs(float(box.height) * 25.4 / 72 - 148) < 0.1
text = reader.pages[0].extract_text()
assert text.count('F-1042') == 1 and 'Balcony' in text, text
result = dict(ok=True, browser=browser_name, browserVersion=browser.version,
              packageVersion=manifest['packageVersion'], tarballSha256=report['tarballSha256'],
              pdfSha256=sha256(ticket.read_bytes()).hexdigest(), pages=1, text=text)
(out / 'verification.json').write_text(json.dumps(result, indent=2) + '\n', 'utf8')
print(json.dumps(result))
