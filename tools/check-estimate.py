#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Exercise the estimate maker at the Pages prefix before adding it to the editors."""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'examples/estimate'
OUTPUT = ROOT / 'examples/markdown/output'
URL = '/fullbleed-node/estimate/'
PDFS = [
    '074b56352cdfe220f8f8cc05988e9f81e5af6a08dc6465ddc6e7aef0f771c58e',
    'f8c8f777eb05be5dbad9e617950941b9525c6f7ff6805b95334261cfd77585d7',
    '4868db5324fac06a55bd372cff782423d31968a166f934d0a23b7d6a782b801f',
]


class Static(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript',
                      '.ttf': 'font/ttf', '.wasm': 'application/wasm'}


def check(browser, name, url, path):
    folder = path / name
    folder.mkdir()
    problems = []
    page = browser.new_page(viewport={'width': 1240, 'height': 920})
    page.on('pageerror', lambda err: problems.append(str(err)))
    page.on('request', lambda r: problems.append(r.url)
            if not r.url.startswith((url, 'blob:', 'data:')) else None)
    page.on('response', lambda r: problems.append((r.url, r.status)) if r.status >= 400 else None)
    page.goto(url)

    button = page.get_by_role('button', name='Download PDF')
    def ready():
        expect(button).to_be_enabled(timeout=45_000)
        expect(page.locator('#preview')).to_be_visible()
        page.wait_for_function('document.querySelector("#preview").naturalWidth > 0')
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')

    def capture(i, *labels):
        ready()
        with page.expect_download(timeout=45_000) as event:
            button.click()
        item = event.value
        assert item.suggested_filename == 'estimate.pdf'
        pdf = folder / f'estimate-{i}.pdf'
        item.save_as(pdf)
        assert sha256(pdf.read_bytes()).hexdigest() == PDFS[i]
        pages = PdfReader(pdf).pages
        assert len(pages) == 1
        sheet = pages[0]
        assert abs(sheet.mediabox.width - 148 * 72 / 25.4) < .2
        assert abs(sheet.mediabox.height - 210 * 72 / 25.4) < .2
        text = ' '.join(sheet.extract_text().split())
        assert all(word in text for word in labels), text
        ready()

    try:
        ready()
        page.screenshot(path=folder / 'desktop.png', full_page=True)
        capture(0, 'Grove Editions', 'Botanical field guide', 'December 1, 2026', '$2,160.00')
        page.locator('#client').fill('   ')
        expect(button).to_be_disabled()
        page.locator('#client').fill('North Coast Press')
        page.locator('#rate').fill('-1')
        expect(button).to_be_disabled()
        page.locator('#issue').fill('2027-02-17')
        page.locator('#reference').fill('Q-9831')
        page.locator('#hours').fill('7')
        page.locator('#rate').fill('86.15')
        page.locator('#project').fill('Cover illustration')
        capture(1, 'North Coast Press', 'Q-9831', 'February 17, 2027', '$603.05')
        page.locator('#studio').fill('M' * 30)
        page.locator('#client').fill('W' * 30)
        page.locator('#project').fill('W' * 42)
        page.locator('#hours').fill('999')
        page.locator('#rate').fill('9999.99')
        capture(2, 'Estimate only.', '$9,989,990.01')
        page.get_by_role('button', name='Reset').click()
        expect(page.locator('#amount')).to_have_text('$2,160.00')
        page.set_viewport_size({'width': 390, 'height': 844})
        ready()
        page.screenshot(path=folder / 'mobile.png', full_page=True)
        assert not problems, problems
        print(f'{name} verified all three A5 estimates and reset', flush=True)
    finally:
        browser.close()


def main():
    build = APP / 'dist'
    version = json.loads((APP / 'package.json').read_bytes())['dependencies']['fullbleed']
    installed = json.loads((APP / 'node_modules/fullbleed/package.json').read_bytes())
    assert version == installed['version'] == '0.22.0'
    assert URL in (build / 'index.html').read_text('utf8')
    reports = OUTPUT / 'checks/estimate'
    reports.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as temp:
        folder = Path(temp) / URL.strip('/')
        shutil.copytree(build, folder)
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=temp)) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                with sync_playwright() as pw:
                    for name in ['chrome', 'firefox', 'webkit']:
                        browser = pw.chromium.launch(channel='chrome') if name == 'chrome' else getattr(pw, name).launch()
                        check(browser, name, f'http://127.0.0.1:{server.server_port}{URL}', reports)
            finally:
                server.shutdown()
    shutil.copytree(build, OUTPUT / 'site/estimate')


if __name__ == '__main__':
    main()
