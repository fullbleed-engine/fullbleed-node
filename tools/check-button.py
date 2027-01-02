#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Exercise the installed classic script on a second origin, including recovery."""
import argparse
import base64
import hashlib
import json
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]


def installed_package():
    pack = ROOT / 'output/pack-verification'
    report = json.loads((pack / 'verification.json').read_text('utf8'))
    assert report['ok']
    return pack / report['installDirectory'] / 'node_modules/fullbleed'


@contextmanager
def server(routes, requests):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_GET(self):
            if self.path == '/favicon.ico':
                self.send_response(204)
                self.end_headers()
                return
            requests.append((self.path, self.headers.get('Cookie'), self.headers.get('Referer')))
            if self.path not in routes:
                self.send_error(404)
                return
            mime, data = routes[self.path]
            self.send_response(200)
            self.send_header('Content-Type', mime)
            self.send_header('Content-Length', str(len(data)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(data)

    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as http:
        thread = threading.Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{http.server_port}'
        finally:
            http.shutdown()
            thread.join()


def example(src, integrity):
    return f"""<!doctype html><meta charset="utf-8">
<base href="/other/">
<style id="print" media="print">
  @page {{ size: 120mm 90mm; margin: 10mm }}
  article {{ color: #123441; font-size: 13pt }}
  h1 {{ color: #007565; font-size: 21pt; border-bottom: 2pt solid }}
</style>
<article id="receipt"><h1>Paper Crane</h1><p>Order 8042</p>
  <p id="price">Paid $12.00</p><p data-fullbleed-skip>Private note</p>
</article>
<button type="button" data-fullbleed="receipt" data-fullbleed-file="receipt.pdf"
        data-fullbleed-style="print">Download PDF</button>
<script defer src="{src}" integrity="{integrity}" crossorigin="anonymous"
        referrerpolicy="no-referrer"></script>""".encode()


def verify(path):
    pdf = PdfReader(path, strict=True)
    assert len(pdf.pages) == 1
    page = pdf.pages[0]
    text = ' '.join(page.extract_text().split())
    assert 'Paper Crane' in text and 'Order 8042' in text and 'Paid $24.00' in text, text
    assert 'Private' not in text and '12.00' not in text
    for size, mm in zip((page.mediabox.width, page.mediabox.height), (120, 90)):
        assert abs(float(size) * 25.4 / 72 - mm) < 0.1
    with pdfium.PdfDocument(path) as doc:
        doc[0].render(scale=2).to_pil().save(path.with_suffix('.png'))
    return hashlib.sha256(path.read_bytes()).hexdigest()


def check_styles(page, button, out):
    # Change a CSS variable on an ancestor, leaving the source markup untouched.
    # This has to invalidate the pending download just like a text edit.
    page.add_style_tag(content="""
      body { --paper: #174f45 }
      #receipt { color: white; background: var(--paper); padding: 10px;
                 border-top: 6px solid #df8540; width: 810px }
      #receipt p { font-size: 16px; margin: 0 }
      .invisible { display: none }
      .collapsed { visibility: hidden }
    """)
    page.evaluate(r"""() => {
      const target = document.getElementById('receipt');
      target.insertAdjacentHTML('beforeend',
        '<span class="invisible">Hidden</span><div class="collapsed">Secret</div>' +
        '<button>Control</button><p class="original">Ready</p>');
      const original = target.outerHTML;
      const plain = Fullbleed.prepareElement(target);
      if (plain.css || !plain.html.includes('Hidden')) throw Error('Defaults changed');
      const options = { copyStyles: true };
      const doc = Fullbleed.prepareElement(target, options);
      if (target.outerHTML !== original || !doc.html.includes('original') ||
          /Private|Hidden|Secret|Control/.test(doc.html) ||
          /--paper|810px|url\(/.test(doc.css) || !doc.css.includes('rgb(23, 79, 69)')) {
        throw Error('Unexpected element snapshot');
      }
      for (const fn of [() => Fullbleed.prepareElement(target, { copyStyles: 'false' }),
                        () => Fullbleed.prepareElement(document.createElement('template'), options),
                        () => Fullbleed.prepareElement(target.cloneNode(true), options)]) {
        try { fn(); throw Error('Expected a validation error'); }
        catch (e) { if (e.code !== 'INVALID_INPUT') throw e; }
      }
      const button = document.querySelector('button[data-fullbleed]');
      button.toggleAttribute('data-fullbleed-copy-styles', true);
      button.click();
      document.body.style.setProperty('--paper', '#41205c');
    }""")
    expect(page.get_by_role('status')).to_contain_text('document changed', timeout=60000)
    with page.expect_download() as event:
        button.click()
    dest = out / 'styles.pdf'
    event.value.save_as(dest)
    text = ' '.join(PdfReader(dest).pages[0].extract_text().split())
    assert 'Ready' in text and all(t not in text for t in ('Private', 'Hidden', 'Secret', 'Control')), text
    with pdfium.PdfDocument(dest) as doc:
        assert len(doc) == 1
        image = doc[0].render(scale=2).to_pil().convert('RGB')
        image.save(out / 'styles.png')
        assert image.getpixel((68, 60)) == (223, 133, 64)
        assert image.getpixel((61, 82)) == (65, 32, 92)
    return hashlib.sha256(dest.read_bytes()).hexdigest()


def check_canvas(page, button, out, remote_image):
    # The source is high DPI. Keep its pixels and use its CSS size on paper.
    page.evaluate("""async remote => {
      const report = document.createElement('article');
      report.id = 'dashboard';
      report.innerHTML = '<p>Score 58</p><canvas class="plot" id="bars" aria-label="Bars" ' +
          'style="width:120px;height:36px" width="240" height="72">Fallback</canvas>' +
          '<div data-fullbleed-skip><canvas width="0"></canvas></div>' +
          '<canvas hidden width="0"></canvas><div style="display:none"><canvas width="0"></canvas></div>';
      document.body.append(report);
      const plot = report.querySelector('canvas');
      const ctx = plot.getContext('2d');
      ctx.fillStyle = '#1c8e81';
      ctx.fillRect(0, 0, plot.width, plot.height);
      const before = report.outerHTML;
      const snapshot = Fullbleed.prepareElement;
      if (/canvas|Fallback|png/.test(snapshot(report).html + snapshot(report, {copyStyles:true}).html)) {
        throw Error('Canvas export must be opt-in');
      }
      const options = {copyCanvas:true};
      const sample = snapshot(report, options);
      const result = document.createElement('template');
      result.innerHTML = sample.html;
      const img = result.content.querySelector('img.plot#bars');
      if (report.outerHTML !== before || sample.css || !img || img.alt !== 'Bars' ||
          img.getAttribute('width') !== '120' || img.src !== plot.toDataURL() ||
          result.content.querySelectorAll('img').length !== 1 || /canvas|Fallback/.test(sample.html)) {
        throw Error('Unexpected canvas snapshot');
      }
      function rejects(el, opt) {
        try { snapshot(el, opt); throw Error('Should reject the invalid canvas'); }
        catch (error) { if (error.code !== 'INVALID_INPUT') throw error; }
      }
      rejects(report, {copyCanvas:'false'});
      rejects(report.cloneNode(true), options);
      const test = document.createElement('canvas');
      document.body.append(test);
      test.width = 0;
      rejects(test, options);
      test.width = 3000;
      test.height = 3000;
      rejects(test, options);
      test.width = test.height = 16;
      const untrusted = new Image();
      untrusted.src = remote;
      await untrusted.decode();
      test.getContext('2d').drawImage(untrusted, 0, 0);
      rejects(test, options);
      test.remove();
      const trigger = document.querySelector('button[data-fullbleed]');
      trigger.dataset.fullbleed = report.id;
      trigger.dataset.fullbleedCopyCanvas = '';
      trigger.dataset.fullbleedFile = 'dashboard.pdf';
      trigger.click();
      // Change just the pixels, leaving the DOM intact.
      ctx.clearRect(0, 0, 12, 12);
    }""", remote_image)
    expect(page.get_by_role('status')).to_contain_text('document changed', timeout=60000)
    with page.expect_download() as event:
        button.click()
    assert event.value.suggested_filename == 'dashboard.pdf'
    dest = out / 'dashboard.pdf'
    event.value.save_as(dest)
    sheet, = PdfReader(dest).pages
    assert 'Score 58' in sheet.extract_text() and 'Fallback' not in sheet.extract_text()
    image, = sheet.images
    assert image.image.size == (240, 72)
    with pdfium.PdfDocument(dest) as pdf:
        png = pdf[0].render(scale=2).to_pil().convert('RGB')
        png.save(dest.with_suffix('.png'))
        pixels = png.getcolors(png.width * png.height)
        painted = sum(n for n, (r, g, b) in pixels if r < 50 and 120 < g < 160 and 110 < b < 150)
        # A 120 x 36 CSS-pixel chart is 180 x 54 pixels at 144 dpi.
        assert 9100 < painted < 10200, painted
    return hashlib.sha256(dest.read_bytes()).hexdigest()


def check_fields(page, button, out):
    page.evaluate(r"""() => {
      const form = document.createElement('form');
      form.id = 'work-order';
      form.innerHTML = `
        <p>Bike <input data-fullbleed-value value="Original" name="Private"></p>
        <p>Notes <textarea data-fullbleed-value>Original</textarea></p>
        <p>Parts <select multiple data-fullbleed-value>
          <option selected>Original</option>
          <option value="Private" label="Bell">Private</option>
          <option selected hidden>Private</option>
          <option selected style="display:none">Private</option>
          <optgroup data-fullbleed-skip label="Private"><option selected>Private</option></optgroup>
          <option selected>Lock</option>
        </select></p>
        <p>Paid <input type="checkbox" data-fullbleed-value></p>
        <p>Hold <input type="radio" value="Private" data-fullbleed-value></p>
        <input value="Private"><input data-fullbleed-value="false" value="Private">
        <input hidden data-fullbleed-value value="Private">
        <div style="display:none"><textarea data-fullbleed-value>Private</textarea></div>
        <div data-fullbleed-skip><input data-fullbleed-value value="Private"></div>
        <datalist><option>Private</option></datalist>
        <button>Private</button>`;
      for (const type of ['file', 'hidden', 'button', 'submit', 'reset', 'password', 'invalid']) {
        form.insertAdjacentHTML('beforeend', `<input data-fullbleed-value type="${type}" value="Private">`);
      }
      for (const name of ['one-time-code','section-order BILLING CC-number','current-password','new-password']) {
        form.insertAdjacentHTML('beforeend', `<input data-fullbleed-value autocomplete="${name}" value="Private">`);
      }
      // A named control shadows ordinary form property access.
      for (const name of ['lastElementChild', 'children', 'matches', 'classList', 'ownerDocument']) {
        form.insertAdjacentHTML('beforeend', `<input name="${name}" value="Private">`);
      }
      form.insertAdjacentHTML('beforeend', '<textarea>Private</textarea>');
      document.body.append(form);
      const [bike, notes, parts, paid] = form.elements;
      bike.value = 'Road 51';
      notes.value = 'First & last\n<img src=x>';
      parts.options[0].selected = false;
      parts.options[1].selected = true;
      paid.indeterminate = true;
      const initial = form.outerHTML;
      const capture = Fullbleed.prepareElement;
      const options = { copyFormValues: true };
      for (const config of [{}, {copyStyles:true}, {copyFormValues:false}]) {
        const {html} = capture(form, config);
        if (/Road 51|Original|first|fullbleed-value/i.test(html)) throw Error('Unexpected value');
      }
      for (const [el, config] of [[form, {copyFormValues: 'true'}], [form.cloneNode(true), options],
                                  [document.createElement('template'), options]]) {
        try { capture(el, config); throw Error('Expected a validation error'); }
        catch (e) { if (e.code !== 'INVALID_INPUT') throw e; }
      }
      for (const copyStyles of [true, false]) {
        const {html} = capture(form, {...options, copyStyles});
        const result = document.createElement('template');
        result.innerHTML = html;
        const texts = Array.from(result.content.querySelectorAll('span.fullbleed-value'), s => s.textContent);
        if (form.outerHTML !== initial || /Private|Original/.test(html) ||
            result.content.querySelector('input,textarea,select,img') ||
            !result.content.querySelector('br') ||
            texts.join('|') !== 'Road 51|First & last<img src=x>|Bell, Lock|Mixed|No') {
          throw Error('Unexpected form snapshot ' + html);
        }
      }
      const trigger = document.querySelector('button[data-fullbleed]');
      trigger.dataset.fullbleed = form.id;
      trigger.dataset.fullbleedCopyFormValues = '';
      trigger.dataset.fullbleedFile = 'work-order.pdf';
      trigger.click();
      bike.value = 'Road 52';
      paid.indeterminate = false;
      paid.checked = true;
    }""")
    expect(page.get_by_role('status')).to_contain_text('document changed', timeout=60000)
    with page.expect_download() as event:
        button.click()
    assert event.value.suggested_filename == 'work-order.pdf'
    dest = out / 'work-order.pdf'
    event.value.save_as(dest)
    sheet, = PdfReader(dest).pages
    text = ' '.join(sheet.extract_text().split())
    assert all(t in text for t in ('Road 52', 'First & last', '<img src=x>', 'Bell, Lock', 'Yes', 'No')), text
    assert all(t not in text for t in ('Original', 'Private', 'Road 51', 'Mixed')), text
    with pdfium.PdfDocument(dest) as pdf:
        pdf[0].render(scale=2).to_pil().save(dest.with_suffix('.png'))
    return hashlib.sha256(dest.read_bytes()).hexdigest()


def check(browser, package, out):
    build = json.loads((package / 'dist/build.json').read_text('utf8'))
    version = json.loads((ROOT / 'package.json').read_text('utf8'))['version']
    assert version == build['packageVersion']
    prefix = f'/npm/fullbleed@{version}/'
    path = prefix + 'dist/button.js'
    script = (package / 'dist/button.js').read_bytes()
    integrity = 'sha384-' + base64.b64encode(hashlib.sha384(script).digest()).decode()
    assets = {path: ('text/javascript', script)}
    assets[prefix + 'dist/engine.wasm'] = ('application/wasm', (package / 'dist/engine.wasm').read_bytes())
    for font in build['fonts']:
        name = 'assets/fonts/' + font
        assets[prefix + name] = ('application/octet-stream', (package / name).read_bytes())
    assert len(assets) == 6
    requests, downloads, errors, pages = [], [], [], []
    with server(assets, requests) as cdn, sync_playwright() as pw:
        # Use a distinct host. Cookies are shared across ports on the same host.
        cdn = cdn.replace('127.0.0.1', 'localhost')
        site = {'/order': ('text/html', example(cdn + path, integrity))}
        with server(site, pages) as origin:
            engine = (pw.chromium.launch(channel='chrome') if browser == 'chrome'
                      else getattr(pw, browser).launch())
            page = engine.new_page(accept_downloads=True)
            page.set_default_timeout(60000)
            page.on('download', lambda item: downloads.append(item))
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.context.add_cookies([dict(url=origin, name='session', value='synthetic')])
            page.goto(origin + '/order')
            assert page.evaluate('window.Fullbleed.version') == version
            assert requests == [(path, None, None)], requests
            button = page.get_by_role('button')
            status = page.get_by_role('status')
            # A tampered file of the right length must fail before rendering.
            key = prefix + 'assets/fonts/' + build['fonts'][0]
            mime, data = assets[key]
            assets[key] = mime, bytes([data[0] ^ 1]) + data[1:]
            button.click()
            expect(status).to_contain_text('failed verification', timeout=60000)
            assert not downloads
            assets[key] = mime, data
            requests.clear()
            page.locator('#price').evaluate("p => p.textContent = 'Paid $24.00'")
            with page.expect_download() as event:
                button.click()
            download = event.value
            assert download.suggested_filename == 'receipt.pdf'
            dest = out / download.suggested_filename
            download.save_as(dest)
            expect(status).to_contain_text('1 page')
            assert sorted(requests) == sorted((k, None, None) for k in assets if k != path), requests
            assert [r[0] for r in pages] == ['/order']
            assert not errors and len(downloads) == 1, (errors, downloads)
            styled = check_styles(page, page.locator('button[data-fullbleed]'), out)
            assert not errors and len(downloads) == 2, (errors, downloads)
            receipt = verify(dest)
            picture = {'/plot.png': ('image/png', dest.with_suffix('.png').read_bytes())}
            with server(picture, []) as remote:
                chart = check_canvas(page, page.locator('button[data-fullbleed]'), out, remote + '/plot.png')
            assert not errors and len(downloads) == 3, (errors, downloads)
            form = check_fields(page, page.locator('button[data-fullbleed]'), out)
            assert not errors and len(downloads) == 4, (errors, downloads)
            assert [r[0] for r in pages] == ['/order']
            assert all(k in assets and not cookie and not ref for k, cookie, ref in requests)
            result = dict(styledPdfSha256=styled, browser=browser, browserVersion=engine.version, version=version,
                          integrity=integrity, bytes=len(script), assets=sorted(assets),
                          pdfSha256=receipt, chartSha256=chart, formSha256=form, rejectedCorruptFont=True, ok=True)
            engine.close()
            return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', choices=('chrome', 'firefox', 'webkit'), required=True)
    parser.add_argument('--package', type=Path)
    args = parser.parse_args()
    output = ROOT / ('output/button-' + args.browser)
    output.mkdir(parents=True, exist_ok=True)
    report = check(args.browser, args.package or installed_package(), output)
    (output / 'report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf8')
    print(json.dumps(report))
