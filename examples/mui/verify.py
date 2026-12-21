# SPDX-License-Identifier: MIT
"""Check actual MUI grid interactions and read the PDFs saved by each browser."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
import re
import shutil
import zipfile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'
SITE = OUTPUT / 'site/mui'
FILES = ('README.md', 'LICENSE', 'package.json', 'package-lock.json', 'tsconfig.json', '.gitignore',
         'gridPdf.ts', 'app.tsx', 'observations.ts', 'usePreview.ts', 'screen.css', 'index.html',
         'build.mjs', 'probe.tsx')
ALL = list(range(1, 49))
MARSH = [2, 6, 10, 13, 17, 21, 28, 32, 36, 39, 43, 47]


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


def check(browser, address, out, archive, probe=None):
    out.mkdir(exist_ok=True, parents=True)
    with sync_playwright() as pw:
        engine = pw.chromium.launch(channel='chrome') if browser == 'chrome' else getattr(pw, browser).launch()
        page = engine.new_page(viewport={'width': 1380, 'height': 960})
        errors, requests, results = [], [], {}
        page.on('pageerror', lambda error: errors.append(str(error)))
        if probe:
            page.goto(probe)
            expect(page.locator('output').last).to_have_text('Passed', timeout=15000)
            with page.expect_download(timeout=45000) as event:
                page.get_by_role('button', name='Save codes').click()
            assert event.value.suggested_filename == 'codes.pdf'
            direct = event.value.path().read_bytes()
            printed = ' '.join(PdfReader(BytesIO(direct)).pages[0].extract_text().split())
            assert 'Download check' in printed and '0019 0' in printed, printed
            assert not re.search(r'SECRET|MASKED|DO-NOT-PRINT|HIDDEN|contact|hidden', printed)
            (out / 'button.pdf').write_bytes(direct)
            results['button'] = sha256(direct).hexdigest()
        page.on('request', lambda r: requests.append((r.method, r.url)))
        page.goto(address)
        link = page.locator('a.download')
        image = page.get_by_role('img', name=re.compile('Shorebird survey'))
        search = page.get_by_role('searchbox', name='Filter sightings')

        def fetch(item):
            with page.expect_download(timeout=30000) as event:
                item.click(timeout=45000)
            return event.value.path().read_bytes()

        def read(name, ids, counts=True):
            expect(link).to_be_visible(timeout=45000)
            pdf = fetch(link)
            reader = PdfReader(BytesIO(pdf))
            pages = [' '.join(p.extract_text().split()) for p in reader.pages]
            text = ' '.join(pages)
            assert re.findall(r'WB-(\d+)', text) == [f'{i:03d}' for i in ids], (name, text[:400])
            assert not re.search(r'\b(?:Observer|Jo|Mia|Kai|Bo|adults|juveniles)\b', text)
            assert ('Count' in text) == counts and ('birds' in text) == counts
            assert 'Shorebird survey' in text and len(pages) == (2 if len(ids) > 28 else 1)
            for i, value in enumerate(pages, start=1):
                assert 'Log Species Station' in value and f'{i} / {len(pages)}' in value
                if counts:
                    # Look on each individual page to catch an ID detached from its last cell.
                    codes = re.findall(r'WB-(\d+)', value)
                    amounts = re.findall(r'(\d+) birds', value)
                    assert codes and len(codes) == len(amounts)
            if counts and ids[0] == 1:
                assert 'WB-001 Black oystercatcher North Jetty 9 birds' in text
            (out / (name + '.pdf')).write_bytes(pdf)
            results[name] = sha256(pdf).hexdigest()

        def select_row(index):
            page.locator(f'[role=row][data-id="WB-{index:03d}"]').get_by_role('checkbox').click()

        def scope(label):
            page.get_by_role('radio', name=label).check()

        def empty(message):
            expect(page.get_by_text(message, exact=True)).to_be_visible(timeout=10000)
            expect(link).to_have_count(0)
            expect(image).to_have_count(0)
            expect(page.get_by_role('button', name='Download PDF')).to_be_disabled()

        read('survey', ALL)
        assert page.locator('[role=row][data-id]').count() == 7
        assert page.locator('[data-id="WB-001"] [data-field="observer"]').inner_text() == 'Jo'
        if archive:
            assert fetch(page.get_by_text('Download project', exact=True)) == archive
            assert fetch(page.get_by_text('Get gridPdf.ts', exact=False)) == (ROOT / 'gridPdf.ts').read_bytes()
        page.screenshot(path=out / 'desktop.png', full_page=True)
        page.get_by_role('button', name='Next PDF page').click()
        expect(image).to_have_attribute('alt', re.compile('page 2$'))
        page.get_by_role('button', name='Previous PDF page').click()
        scope('Selected')
        empty('Select a row that matches your filters.')
        select_row(2)
        scope('This page')
        page.get_by_role('button', name='Go to next page').click()
        read('second-page', ALL[7:14])
        select_row(10)
        scope('Selected')
        read('across-pages', [2, 10])
        search.fill('Sanderling')
        read('intersection', [2])
        page.get_by_role('button', name='Salt Marsh').click()
        page.locator('[role=columnheader][data-field=count]').click()
        expect(page.locator('[role=columnheader][data-field=count]')).to_have_attribute('aria-sort', 'ascending')
        # Verify numeric order from the sample data, including ties.
        ordered = sorted(MARSH, key=lambda i: 2 + ((i - 1) * 17 + 7) % 47 + (i - 1) % 6)
        read('sorted', ordered)
        page.get_by_label('Show counts').uncheck()
        read('hidden', ordered, counts=False)
        search.fill('No such species')
        empty('No rows to print. Try a different filter.')
        # Change views twice without waiting for either intermediate render.
        search.fill('North Jetty')
        search.fill('Snowy plover')
        read('newest', sorted([4, 16, 28, 40],
                              key=lambda i: 2 + ((i - 1) * 17 + 7) % 47 + (i - 1) % 6), counts=False)
        page.reload()
        expect(link).to_be_visible(timeout=45000)
        page.locator('[role=columnheader]').get_by_role('checkbox').click()
        select_row(2)
        scope('Selected')
        read('all-except', [i for i in ALL if i != 2])
        page.set_viewport_size({'width': 360, 'height': 840})
        search.fill('WB-048')
        read('mobile', [48])
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=out / 'mobile.png', full_page=True)
        engine.close()
        assert not errors, errors
        assert all(method == 'GET' and url.startswith((address, 'blob:', 'data:'))
                   for method, url in requests), requests
        (out / 'results.json').write_text(json.dumps(results, indent=2) + '\n', 'utf8')
        print(browser, 'checked', len(results), 'downloads', flush=True)
        return results


def main():
    shutil.copytree(ROOT / 'site', SITE, dirs_exist_ok=True)
    with zipfile.ZipFile(SITE / 'mui-grid-project.zip', 'w', zipfile.ZIP_DEFLATED) as archive:
        for name in FILES:
            archive.write(ROOT / name, name)
    shutil.copytree(SITE / 'fullbleed', ROOT / 'test-site/fullbleed', dirs_exist_ok=True)
    with serve(SITE) as address, serve(ROOT / 'test-site') as probe:
        reports = [check(browser, address, OUTPUT / 'checks' / ('mui-' + browser),
                         (SITE / 'mui-grid-project.zip').read_bytes(), probe)
                   for browser in ('chrome', 'firefox', 'webkit')]
    assert reports[0] == reports[1] == reports[2]
    shutil.copyfile(OUTPUT / 'checks/mui-chrome/survey.pdf', SITE / 'shorebird-survey.pdf')


if __name__ == '__main__':
    main()
