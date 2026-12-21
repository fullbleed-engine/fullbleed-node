# SPDX-License-Identifier: MIT
"""Read the downloaded PDFs and compare the initial report with the Node example."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
import re
import subprocess
import shutil
import tempfile
import zipfile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'
SITE = OUTPUT / 'site/table'
PROJECT = ('package.json', 'package-lock.json', 'README.md', 'LICENSE', 'orders.js',
           'app.jsx', 'build.mjs', 'index.html', 'screen.css', 'sample.mjs', '.gitignore')


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(directory):
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=directory)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield 'http://127.0.0.1:%s/' % server.server_port
        finally:
            server.shutdown()
            thread.join()


def check(browser, address, out, sample, archive):
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        engine = pw.chromium.launch(channel='chrome') if browser == 'chrome' else getattr(pw, browser).launch()
        page = engine.new_page(viewport={'width': 1280, 'height': 960})
        page.set_default_timeout(45000)
        errors, requests, results = [], [], {}
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('request', lambda req: requests.append((req.method, req.url)))
        page.goto(address)
        download = page.get_by_role('link', name='Download PDF')
        image = page.get_by_role('img', name='Dispatch sheet, page 1')
        search = page.get_by_label('Filter products')

        def read(name, expected, prices=True):
            expect(download).to_be_visible()
            expect(image).to_be_visible()
            with page.expect_download() as event:
                download.click()
            data = event.value
            assert data.suggested_filename == 'dispatch-sheet.pdf'
            pdf = data.path().read_bytes()
            reader = PdfReader(BytesIO(pdf))
            assert len(reader.pages) == 1
            text = ' '.join(reader.pages[0].extract_text().split())
            assert re.findall(r'\b0\d{3}\b', text) == expected, text
            assert ('$' in text) == prices and ('Value' in text) == prices
            assert 'cents' not in text and 'Dispatch sheet' in text
            assert len(expected) == 1 or f'{len(expected)} lines' in text
            (out / (name + '.pdf')).write_bytes(pdf)
            results[name] = sha256(pdf).hexdigest()
            return pdf

        codes = [f'{17 + i * 7:04d}' for i in range(18)]
        assert read('all', codes) == sample
        page.screenshot(path=out / 'desktop.png', full_page=True)
        if archive:
            with page.expect_download() as event:
                page.get_by_role('link', name='Download source').click()
            assert event.value.path().read_bytes() == archive
        page.get_by_label('Select Maple stand').check()
        page.get_by_label('This page').check()
        page.get_by_role('button', name='Next page').click()
        read('second', codes[6:12])
        page.get_by_label('Select Maple spoon').check()
        page.get_by_label('Selected (2)').check()
        read('selection', [codes[0], codes[6]])
        page.get_by_label('Show values').uncheck()
        search.fill('Maple')
        page.get_by_role('button', name='Qty').click()
        if page.locator('th[data-id=units]').get_attribute('aria-sort') != 'descending':
            page.get_by_role('button', name='Qty').click()
        read('private', [codes[6], codes[0]], prices=False)
        page.get_by_label('All matches').check()
        read('filtered', [codes[15], codes[6], codes[0]], prices=False)
        search.fill('Linen')
        search.fill('No matching product')
        expect(download).to_have_count(0)
        expect(image).to_have_count(0)
        expect(page.get_by_role('button', name='Download PDF')).to_be_disabled()
        search.fill('Maple')
        page.get_by_label('Selected (2)').check()
        page.get_by_role('button', name='Clear selection').click()
        expect(download).to_have_count(0)
        expect(image).to_have_count(0)
        page.set_viewport_size({'width': 360, 'height': 840})
        page.get_by_label('Select Maple spoon').check()
        read('mobile', [codes[6]], prices=False)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=out / 'mobile.png', full_page=True)
        assert not errors, errors
        assert all(method == 'GET' and url.startswith((address, 'blob:', 'data:'))
                   for method, url in requests), requests
        engine.close()
        print(browser, results)
        (out / 'report.json').write_text(json.dumps(results, indent=2) + '\n', 'utf8')
        return results


def main():
    shutil.copytree(ROOT / 'site', SITE)
    with zipfile.ZipFile(SITE / 'table-project.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for file in PROJECT:
            archive.write(ROOT / file, file)
    with tempfile.TemporaryDirectory() as folder:
        dest = Path(folder)
        subprocess.run(['node', ROOT / 'sample.mjs'], cwd=dest, check=True)
        sample = (dest / 'dispatch-sheet.pdf').read_bytes()
    with serve(SITE) as url:
        checks = [check(browser, url, OUTPUT / 'checks' / ('table-' + browser), sample,
                        (SITE / 'table-project.zip').read_bytes())
                  for browser in ('chrome', 'firefox', 'webkit')]
        assert checks[0] == checks[1] == checks[2]


if __name__ == '__main__':
    main()
