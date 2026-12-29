#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Exercise the Angular starter at the Pages prefix before adding it to the editors."""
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
APP = ROOT / 'examples/angular'
OUTPUT = ROOT / 'examples/markdown/output'
URL = '/fullbleed-node/angular/'
CASES = [
    ('Morgan Ellis', 'Botanical inks', '8366518a9b33a9f085e7ebc5cffdabe765a920a4d396f9d6c048bb0202b5114c'),
    ('Amara Okafor', 'Garden prints', 'd32851272894f7c63f18186a14b9dcc3af08f5d3ec2379d65ab3f409814480c1'),
    ('W' * 26, 'Wild pigments', 'da6efcc604f56a60699f1d19dfddb54113242f9ce6182d7e5bd11359bc0495c5'),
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
    expect(button).to_be_enabled()
    page.evaluate('document.fonts.ready')
    for font in ['16px Inter', '24px "DM Serif Display"']:
        assert page.evaluate('async font => (await document.fonts.load(font)).length > 0', font)
    page.screenshot(path=folder / 'desktop.png', full_page=True)
    guest = page.get_by_label('Guest name')
    guest.fill('')
    expect(button).to_be_disabled()
    for index, (person, workshop, digest) in enumerate(CASES):
        if index == 1:
            page.set_viewport_size({'width': 390, 'height': 844})
        guest.fill(person)
        page.get_by_label('Workshop', exact=True).select_option(str(index))
        expect(page.locator('article h2')).to_have_text(workshop)
        expect(page.locator('article .guest')).to_contain_text(person)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.locator('.pass').evaluate('el => el.scrollWidth <= el.clientWidth + 1')
        if index == 2:
            page.screenshot(path=folder / 'mobile.png', full_page=True)
        with page.expect_download(timeout=35000) as event:
            button.click()
        file = f'fieldwork-{index + 1:02d}.pdf'
        assert event.value.suggested_filename == file
        event.value.save_as(folder / file)
        pdf = folder / file
        assert sha256(pdf.read_bytes()).hexdigest() == digest, (name, file)
        doc = PdfReader(pdf)
        assert len(doc.pages) == 1
        sheet = doc.pages[0]
        assert (sheet.mediabox.width, sheet.mediabox.height) == (288, 432)
        text = ' '.join(sheet.extract_text().split())
        assert person in text and workshop in text and 'ADMIT ONE' in text
        assert 'Download PDF' not in text and 'Make a workshop' not in text
        expect(page.get_by_role('status')).to_contain_text('PDF ready')
        assert not problems, problems
        print(name, browser.version, workshop, digest, flush=True)
    browser.close()


def main():
    build = APP / 'dist/browser'
    version = json.loads((APP / 'package.json').read_bytes())['dependencies']['fullbleed']
    assert version == json.loads((build / 'fullbleed/build.json').read_bytes())['packageVersion']
    assert f'<base href="{URL}">' in (build / 'index.html').read_text('utf8')
    reports = OUTPUT / 'checks/angular'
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
    shutil.copytree(build, OUTPUT / 'site/angular')


if __name__ == '__main__':
    main()
