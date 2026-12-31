# SPDX-License-Identifier: MIT
"""Test the actual static app, including the worker and downloaded chart pixels."""
import argparse
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from threading import Thread
import zipfile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
import pypdfium2 as pdfium

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'


@contextmanager
def serve(folder):
    class Static(SimpleHTTPRequestHandler):
        extensions_map = {'.wasm': 'application/wasm', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml'}

        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=folder)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def inspect(path, expected, *, colored=True):
    sheet, = PdfReader(path, strict=True).pages
    assert (sheet.mediabox.width, sheet.mediabox.height) == (612, 792)
    text = ' '.join(sheet.extract_text().split())
    assert all(label in text for label in expected), text
    assert 'Download PDF' not in text and 'Zero counts' not in text
    chart, = sheet.images
    assert chart.image.size == (1232, 376)
    with pdfium.PdfDocument(path) as document:
        png = document[0].render(scale=4 / 3).to_pil().convert('RGB')
        png.save(path.with_suffix('.png'))
        if colored:
            colors = {rgb: count for count, rgb in png.getcolors(png.width * png.height)}
            assert colors.get((8, 103, 95), 0) > 1000 and colors.get((238, 120, 69), 0) > 1000
    return sha256(path.read_bytes()).hexdigest()


def exercise(browser, url, out, width, *, check_zip=True):
    out.mkdir(exist_ok=True, parents=True)
    context = browser.new_context(viewport={'width': width, 'height': 995}, accept_downloads=True)
    page = context.new_page()
    errors, outside, downloads = [], [], []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('download', lambda item: downloads.append(item.suggested_filename))
    context.on('request', lambda r: outside.append(r.url) if not r.url.startswith((url, 'data:', 'blob:')) or r.method != 'GET' else None)
    page.goto(url, wait_until='networkidle')
    save = page.locator('#save')
    status = page.locator('#status')
    expect(save).to_be_enabled(timeout=30000)
    expect(page.locator('#total')).to_have_text('10,048')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    page.screenshot(path=out / 'sample.png', full_page=True)

    def export(name, date, labels, **kwargs):
        try:
            with page.expect_download(timeout=45000) as event:
                save.click()
        except Exception:
            print(status.text_content(), errors, flush=True)
            raise
        assert event.value.suggested_filename == f'week-{date}.pdf'
        target = out / (name + '.pdf')
        event.value.save_as(target)
        expect(status).to_have_text('Download requested.')
        return inspect(target, labels, **kwargs)

    def paste(text):
        page.locator('#counts input').first.evaluate("""(field, text) => {
          const event = new Event('paste', { bubbles: true, cancelable: true });
          Object.defineProperty(event, 'clipboardData', { value: { getData: () => text } });
          field.dispatchEvent(event);
          if (!event.defaultPrevented) throw Error('Unhandled paste');
        }""", text)

    original = export('original', '2026-06-08', ['Passenger traffic', '10,048', '3,603', 'Sat', '1,924'])
    paste('5\t9\n2\t44\n')
    expect(status).to_contain_text('No counts were changed')
    expect(page.locator('#total')).to_have_text('10,048')

    count = page.locator('#counts input').first
    count.fill('-1')
    expect(save).to_be_disabled()
    expect(status).to_contain_text('last valid values')
    paste('1\t2\n3\t4\n5\t6\n7\t8\n9\t10\n11\t12\n13\t14\n')
    expect(page.locator('#total')).to_have_text('105')
    page.locator('summary').click()
    page.locator('#first').fill('city')
    expect(save).to_be_disabled()
    expect(status).to_contain_text('distinct column names')
    for field, value in [('name', 'West <em>'), ('title', 'Visits'), ('start', '2026-12-31'),
                         ('first', 'Walk'), ('second', 'Bike')]:
        page.locator('#' + field).fill(value)
    expect(page.locator('#company')).to_have_text('West <em>')
    expect(page.locator('#company em')).to_have_count(0)
    expect(page.locator('#peak')).to_have_text('Wed')
    expect(page.locator('#insight')).to_contain_text('26 of the weekly total (25%)')
    edited = export('edited', '2026-12-31', ['West <em>', 'Visits', 'Walk', 'Bike', '105', '26', 'Jan 6, 2027'])
    assert edited != original
    count.evaluate("""input => {
      document.getElementById('save').click();
      input.value = '16';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }""")
    expect(status).to_contain_text('Report changed')
    expect(save).to_be_enabled()
    expect(page.locator('#total')).to_have_text('120')
    page.locator('#clear').click()
    empty = export('empty', '2026-12-31', ['None', 'All fourteen counts were zero'], colored=False)
    for field, length in [('title', 25), ('name', 24), ('first', 8), ('second', 7)]:
        page.locator('#' + field).fill('W' * length)
    paste('9999\t9999\r\n' * 7)
    expect(page.locator('#total')).to_have_text('139,986')
    expect(page.locator('#average')).to_have_text('19,998')
    expect(page.locator('#peak')).to_have_text('Tie')
    page.screenshot(path=out / 'limits.png', full_page=True)
    maximum = export('maximum', '2026-12-31', ['139,986', '19,998', 'Tie', '39,996', 'W' * 25])
    page.locator('#reset').click()
    expect(page.locator('#total')).to_have_text('10,048')
    expect(page.locator('#company')).to_have_text('Bayline Ferry')
    assert len(downloads) == 4, downloads
    if check_zip:
        with page.expect_download() as event:
            page.locator('#source').click()
        assert event.value.suggested_filename == 'chartjs-starter.zip'
        source = out / event.value.suggested_filename
        event.value.save_as(source)
        with zipfile.ZipFile(source) as archive:
            assert archive.testzip() is None
            assert set(archive.namelist()) == {
                'index.html', 'app.js', 'model.mjs', 'model.test.mjs', 'mark.svg', 'report.css',
                'screen.css', 'README.md', 'LICENSE', 'notices.mjs', '.gitignore', 'package.json',
                'package-lock.json',
            }
            lock = json.loads(archive.read('package-lock.json'))['packages']
            assert lock['node_modules/fullbleed']['version'] == '0.25.0'
            assert all(p.get('resolved', 'https://registry.npmjs.org/').startswith('https://registry.npmjs.org/')
                       for p in lock.values())
    assert not errors and not outside, (errors, outside)
    context.close()
    return dict(browser=browser.version, width=width, original=original, edited=edited,
                empty=empty, maximum=maximum, downloads=downloads)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=('chrome', 'firefox', 'webkit'), default='chrome')
    name = parser.parse_args().browser
    checks = OUTPUT / 'checks' / ('chartjs-' + name)
    with serve(OUTPUT / 'site') as origin, sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel='chrome') if name == 'chrome' else getattr(playwright, name).launch()
        try:
            for width in ((1360, 375) if name == 'chrome' else (1360,)):
                print(json.dumps(exercise(browser, origin + 'chartjs/', checks / str(width), width)), flush=True)
        finally:
            browser.close()
