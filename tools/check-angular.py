#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Check Angular's linked production app against the installed release tarball."""
import argparse
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright, expect
from pypdf import PdfReader
import pypdfium2 as pdfium


class Static(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map,
                      '.js': 'text/javascript', '.wasm': 'application/wasm'}


def check(page, url, output):
    errors, requests, downloads = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('request', lambda request: requests.append(request.url))
    page.on('download', lambda download: downloads.append(download.suggested_filename))
    page.goto(url)

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    save = button('Save')
    expect(save).to_be_visible()
    page.locator('input').fill('Bay 19')
    page.locator('canvas').evaluate("c => c.getContext('2d').fillRect(0, 0, c.width, c.height)")
    assert not any('/fullbleed/' in address for address in requests)

    # Trigger a second action in the same task, before the worker can answer.
    def start_then(action):
        page.evaluate("""action => {
          const click = label => Array.from(document.querySelectorAll('button'))
            .find(el => el.textContent.trim() === label).click();
          click('Save'); click(action);
        }""", action)

    start_then('Edit')
    expect(page.locator('span')).to_have_text('DOCUMENT_CHANGED', timeout=35000)
    expect(page.locator('output')).to_contain_text('document changed')
    expect(save).not_to_have_attribute('aria-busy', 'true')
    start_then('Cancel')
    expect(save).not_to_have_attribute('aria-busy', 'true')
    expect(page.locator('output')).to_be_empty()
    start_then('Toggle')
    expect(save).to_have_count(0)
    button('Toggle').click()
    button('Bad name').click()
    expect(save).to_have_attribute('data-pdf-name', '../bad.pdf')
    save.click()
    expect(page.locator('span')).to_have_text('INVALID_INPUT')
    expect(page.locator('output')).to_contain_text('filename')
    button('Fix name').click()
    # Wait for Angular's next render so the directive has received the new input.
    # A physical click plus one same-task repeat exercises the busy guard.
    expect(save).to_have_attribute('data-pdf-name', 'receipt.pdf')
    save.evaluate("""button => button.addEventListener('click', () => button.click(), { once: true })""")
    with page.expect_download(timeout=35000) as done:
        save.click()
        expect(page.locator('span')).to_have_text('pages 1', timeout=35000)
    dest = output / 'receipt.pdf'
    done.value.save_as(dest)
    expect(page.locator('output')).to_be_empty()
    expect(save).not_to_have_attribute('aria-busy', 'true')
    assert page.url == url and downloads == ['receipt.pdf'] and not errors, (downloads, errors)
    assert all(address.startswith(url) or urlsplit(address).scheme in ('data', 'blob')
               for address in requests), requests
    assert any('/shop/fullbleed/worker.js' in address for address in requests), requests
    reader = PdfReader(dest)
    assert len(reader.pages) == 1
    sheet = reader.pages[0]
    image, = sheet.images
    assert image.image.size == (84, 14)
    assert (sheet.mediabox.width, sheet.mediabox.height) == (288, 432)
    text = ' '.join(sheet.extract_text().split())
    assert text == 'Invoice 53 Paid in full Bay 19', text
    with pdfium.PdfDocument(dest) as pdf:
        pdf[0].render(scale=1.5).to_pil().save(output / 'receipt.png')
    report = {'ok': True, 'text': text, 'sha256': sha256(dest.read_bytes()).hexdigest(),
              'browser': page.context.browser.version, 'downloads': downloads}
    (output / 'result.json').write_text(json.dumps(report, indent=2) + '\n', 'utf8')
    print(report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--browser', choices=['chrome', 'firefox', 'webkit'], required=True)
    name = parser.parse_args().browser
    root = Path(__file__).resolve().parents[1]
    out = root / 'output' / f'angular-{name}'
    out.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory() as path, sync_playwright() as pw:
        consumer = root / 'test/angular'
        installed = consumer / 'node_modules/fullbleed'
        version = json.loads((root / 'package.json').read_bytes())['version']
        assert json.loads((installed / 'package.json').read_bytes())['version'] == version
        for file in ['angular.js', 'angular.d.ts']:
            assert (installed / 'dist' / file).read_bytes() == (root / 'dist' / file).read_bytes()
        shutil.copytree(root / 'test/angular/dist/browser', Path(path) / 'shop')
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=path)) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                browser = pw.chromium.launch(channel='chrome') if name == 'chrome' else getattr(pw, name).launch()
                check(browser.new_page(), f'http://127.0.0.1:{server.server_port}/shop/', out)
                browser.close()
            finally:
                server.shutdown()


if __name__ == '__main__':
    main()
