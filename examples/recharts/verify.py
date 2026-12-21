# SPDX-License-Identifier: MIT
"""Check downloaded charts with PDFium, pypdf and an independent Node render."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
import shutil
import subprocess
import tempfile
import zipfile

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'
SITE = OUTPUT / 'site/recharts'
PROJECT = ('package.json', 'package-lock.json', 'README.md', 'LICENSE', 'chart-svg.js',
           'report.js', 'data.js', 'app.jsx', 'build.mjs', 'index.html', 'screen.css',
           'sample.mjs', '.gitignore')
MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'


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


def inspect(pdf, station, expected, bars):
    reader = PdfReader(BytesIO(pdf))
    assert len(reader.pages) == 1
    page = reader.pages[0]
    assert not page.images
    text = ' '.join(page.extract_text().split())
    assert station in text and MONTHS in text and 'Illustrative figures' in text
    assert all(part in text for part in expected), text
    assert all(text.count(month) >= 2 for month in MONTHS.split()), text

    # At 96 dpi, isolate the graph between the legend and data table. Count
    # distinct blue columns, then locate the red series and printed x-axis text.
    with pdfium.PdfDocument(pdf) as doc:
        sheet = doc[0]
        image = sheet.render(scale=96 / 72).to_pil().convert('RGB')
        assert abs(image.width - 794) <= 1 and abs(image.height - 1123) <= 1
        pixels = image.load()
        columns, orange = set(), 0
        for y in range(318, 524):
            for x in range(104, 738):
                r, g, b = pixels[x, y]
                if b > 175 and r < 65 and g < 120:
                    columns.add(x)
                if r > 190 and g < 110 and b < 65:
                    orange += 1
        assert sum(x - 1 not in columns for x in columns) == bars, (len(columns), bars)
        assert orange > 800, orange
        labels = sheet.get_textpage()
        for month in MONTHS.split():
            # The busiest month may also occur in the summary above the plot.
            search = labels.search(month)
            while (match := search.get_next()) is not None:
                top = labels.get_charbox(match[0])[3]
                if 524 < image.height - top * 4 / 3 < 546:
                    break
            else:
                raise AssertionError('Misplaced chart label ' + month)
            search.close()
        labels.close()
        sheet.close()


def check(browser, address, out, archive):
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        engine = pw.chromium.launch(channel='chrome') if browser == 'chrome' else getattr(pw, browser).launch()
        page = engine.new_page(viewport={'width': 1280, 'height': 940})
        page.set_default_timeout(40000)
        errors, requests, hashes = [], [], {}
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('request', lambda req: requests.append((req.method, req.url)))
        page.goto(address)
        download = page.get_by_role('link', name='Download PDF')
        save = page.get_by_role('link', name='Save HTML')
        jan = page.get_by_label('Jan', exact=True)

        def take(control, filename):
            with page.expect_download() as event:
                control.click()
            file = event.value
            assert file.suggested_filename == filename
            return file.path().read_bytes()

        def read(name, station, expected, bars=12):
            page.get_by_alt_text(station + ' report, page 1').wait_for(state='visible')
            pdf = take(download, 'cycling.pdf')
            html = take(save, 'cycling.html')
            assert html.count(b'<svg') == 2 and b'<script' not in html
            (out / (name + '.pdf')).write_bytes(pdf)
            (out / (name + '.html')).write_bytes(html)
            inspect(pdf, station, expected, bars)
            with tempfile.TemporaryDirectory() as folder:
                target = Path(folder)
                (target / 'cycling.html').write_bytes(html)
                subprocess.run(['node', ROOT / 'sample.mjs'], check=True, cwd=target)
                assert (target / 'cycling.pdf').read_bytes() == pdf
            hashes[name] = sha256(pdf).hexdigest()
            return pdf

        sample = read('bay', 'Bay Trail', ['Jan 1,100 1,250 +150', 'Total 31,930 37,290 +5,360'])
        page.screenshot(path=out / 'desktop.png', full_page=True)
        if archive:
            assert take(page.get_by_role('link', name='Download source'), 'recharts-project.zip') == archive
        for value in ('', '-1', '1.5', '10000', '<b>'):
            jan.fill(value)
            expect(page.get_by_role('alert')).to_be_visible()
            expect(download).to_have_count(0)
            expect(save).to_have_count(0)
            expect(page.locator('aside img')).to_have_count(0)
        jan.fill('9999')
        jan.fill('6000')
        read('edited', 'Bay Trail', ['BUSIEST MONTH Jan', 'Jan 1,100 6,000 +4,900', '42,040'])
        jan.fill('0')
        read('zero', 'Bay Trail', ['Jan 1,100 0 -1,100', '36,040'], bars=11)
        page.get_by_role('button', name='Reset counts').click()
        assert take(download, 'cycling.pdf') == sample
        page.get_by_role('button', name='Canal Path').click()
        read('canal', 'Canal Path', ['Jan 2,010 2,390 +380', 'BUSIEST MONTH Apr'])
        page.set_viewport_size({'width': 360, 'height': 820})
        page.get_by_role('button', name='Park Loop').click()
        read('park', 'Park Loop', ['Jan 580 780 +200', 'BUSIEST MONTH Jun'])
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=out / 'mobile.png', full_page=True)
        assert not errors, errors
        assert all(method == 'GET' and url.startswith((address, 'blob:', 'data:'))
                   for method, url in requests), requests
        engine.close()
        print(browser, hashes, flush=True)
        (out / 'report.json').write_text(json.dumps(hashes, indent=2) + '\n', 'utf8')
        return sample


def main():
    shutil.copytree(ROOT / 'site', SITE)
    bundle = SITE / 'recharts-project.zip'
    with zipfile.ZipFile(bundle, 'w', zipfile.ZIP_DEFLATED) as archive:
        for file in PROJECT:
            archive.write(ROOT / file, file)
    with serve(SITE) as url:
        samples = [check(browser, url, OUTPUT / 'checks' / ('recharts-' + browser), bundle.read_bytes())
                   for browser in ('chrome', 'firefox', 'webkit')]
    assert samples[0] == samples[1] == samples[2]
    (SITE / 'cycling.pdf').write_bytes(samples[0])


if __name__ == '__main__':
    main()
