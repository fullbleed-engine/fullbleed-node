# SPDX-License-Identifier: MIT
"""Verify real grid interactions and downloads on the built site or the public demo."""
import argparse
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import re
import shutil
from threading import Thread
import zipfile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'
SITE = OUTPUT / 'site/ag-grid'
PUBLIC = 'https://fullbleed-engine.github.io/fullbleed-node/ag-grid/'
ARCHIVE = 'ag-grid-fullbleed.zip'
FILES = (
    '.gitignore', 'README.md', 'LICENSE', 'package.json', 'package-lock.json', 'tsconfig.json',
    'agGridPdf.ts', 'app.ts', 'lots.ts', 'probe.ts', 'screen.css', 'fruit.svg', 'index.html', 'build.mjs',
)
ALL = list(range(101, 161))
HARBOR = ALL[::3][::-1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


@contextmanager
def serve(path):
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=path)) as http:
        thread = Thread(target=http.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{http.server_port}/'
        finally:
            http.shutdown()
            thread.join()


def project_zip():
    manifest = json.loads((ROOT / 'package.json').read_bytes())
    packages = json.loads((ROOT / 'package-lock.json').read_bytes())['packages']
    assert manifest['dependencies'] == packages['']['dependencies']
    assert all(not entry.get('link') and 'integrity' in entry and
               entry['resolved'].startswith('https://registry.npmjs.org/')
               for path, entry in packages.items() if path)
    buf = BytesIO()
    with zipfile.ZipFile(buf, 'w') as z:
        for name in FILES:
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, (ROOT / name).read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
    return buf.getvalue()


def check(browser, address, out, archive, probe=None):
    out.mkdir(parents=True, exist_ok=True)
    results, requests, errors = {}, [], []
    with sync_playwright() as pw:
        engine = pw.chromium.launch(channel='chrome') if browser == 'chrome' else getattr(pw, browser).launch()
        page = engine.new_page(viewport={'width': 1360, 'height': 880}, accept_downloads=True)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.set_default_timeout(20000)

        def download(control, name):
            with page.expect_download(timeout=40000) as event:
                control.click()
            item = event.value
            assert item.suggested_filename == name, item.suggested_filename
            return item.path().read_bytes()

        if probe:
            page.goto(probe)
            expect(page.get_by_text('Export', exact=True)).to_be_visible()
            data = download(page.get_by_text('Export', exact=True), 'pickup.pdf')
            text = ' '.join(PdfReader(BytesIO(data)).pages[0].extract_text().split())
            assert '$9.00 Plum Packed' in text and '$2.00 <b>Fig & Fern</b>' in text, text
            assert not any(value in text for value in ('OWNER-', 'HIDE-', 'STAFF-', 'undefined', 'null')), text
            (out / 'pickup.pdf').write_bytes(data)
            results['override'] = sha256(data).hexdigest()

        page.on('request', lambda req: requests.append((req.method, req.url)))
        page.goto(address, wait_until='domcontentloaded')
        save = page.locator('#save')
        count = page.locator('#count')
        find = page.locator('#find')
        number = page.locator('#number')
        selected = page.locator('label').filter(has_text='Selected')
        status = page.locator('#message')

        # Observe the state at the end of each event, before deferred grid callbacks.
        page.evaluate('''() => {
            for (const [id, event] of [['prices', 'change'], ['route', 'change'],
                                       ['find', 'input'], ['prev', 'click'], ['next', 'click']]) {
                document.getElementById(id).addEventListener(event, () => {
                    if (document.querySelector('#save[href], #preview[src]') ||
                        document.getElementById('save').getAttribute('aria-disabled') !== 'true') {
                        throw new Error('Stale PDF after ' + id);
                    }
                });
            }
        }''')
        last_pdf = None

        def ready():
            nonlocal last_pdf
            if last_pdf:
                expect(save).not_to_have_attribute('href', last_pdf, timeout=45000)
            expect(save).to_have_attribute('href', re.compile('^blob:'), timeout=45000)
            last_pdf = save.get_attribute('href')
            page.locator('#preview').evaluate('img => img.decode()')

        def read(label, lots, prices=True):
            ready()
            data = download(save, 'grove-packing-list.pdf')
            pages = PdfReader(BytesIO(data)).pages
            bodies = [' '.join(p.extract_text().split()) for p in pages]
            text = ' '.join(bodies)
            assert [int(i) for i in re.findall(r'L-(\d+)', text)] == lots, (label, text[:520])
            assert all('Lot Fruit Store Crates' in b for b in bodies)
            assert all(595 < float(p.mediabox.width) < 596 and 841 < float(p.mediabox.height) < 843 for p in pages)
            assert not re.search(r'Bay|B-\d+', text)
            assert ('Price' in text) == prices and text.count('$') == (len(lots) if prices else 0)
            assert len(pages) == (2 if len(lots) == 60 else 1)
            if 101 in lots and prices:
                assert 'L-101 Mandarin Dockside 15 $360.00' in text
            expect(count).to_have_text(f'{len(lots)} lot{"s" if len(lots) != 1 else ""} · '
                                       f'{len(pages)} page{"s" if len(pages) != 1 else ""}')
            (out / f'{label}.pdf').write_bytes(data)
            results[label] = sha256(data).hexdigest()
            print(browser, label, len(lots), len(pages), flush=True)

        def select(lot):
            page.locator(f'[row-id="L-{lot}"] .ag-selection-checkbox').click()

        try:
            read('packing-list', ALL)
            page.screenshot(path=out / 'desktop.png', full_page=True)
            page.locator('#forward').click()
            expect(number).to_have_text('PDF · 2 of 2')
            page.locator('#enlarge').click()
            expect(page.locator('dialog')).to_be_visible()
            expect(page.locator('#zoom-title')).to_have_text('PDF · 2 of 2')
            page.keyboard.press('Escape')
            page.locator('#back').click()
            expect(number).to_have_text('PDF · 1 of 2')
            selected.click()
            expect(status).to_contain_text('Select a row')
            expect(page.locator('#save[href]')).to_have_count(0)
            page.locator('label').filter(has_text='All matches').click()
            sort = page.locator('.ag-header-cell[col-id="lot"] .ag-header-cell-label')
            sort.click()
            sort.click()
            page.locator('#route').select_option('Harbor')
            expect(page.locator('#range')).to_have_text('1–8 of 20 lots')
            read('harbor', HARBOR)
            select(HARBOR[0])
            page.locator('#next').click()
            page.locator('label').filter(has_text='This page').click()
            read('page', HARBOR[8:16])
            select(HARBOR[8])
            selected.click()
            read('selected', [HARBOR[0], HARBOR[8]])
            expect(selected).to_have_text('Selected (2)')
            page.locator('#prices').uncheck()
            read('unpriced', [HARBOR[0], HARBOR[8]], False)
            find.fill('L-' + str(HARBOR[8]))
            read('intersection', [HARBOR[8]], False)
            expect(selected).to_have_text('Selected (1)')
            find.fill('unmatched')
            expect(status).to_contain_text('Select a row')
            expect(page.locator('#save[href], #preview[src]')).to_have_count(0)
            page.locator('#reset').click()
            read('reset', ALL)
            assert results['reset'] == results['packing-list']
            page.set_viewport_size({'width': 375, 'height': 844})
            find.fill('L-101')
            ready()
            find.fill('L-10')
            find.fill('L-15')
            find.fill('L-160')
            read('mobile', [160])
            expect(page.locator('#range')).to_have_text('1 lot')
            expect(page.locator('.jump')).to_be_visible()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            page.screenshot(path=out / 'mobile.png', full_page=True)
            if archive:
                helper = download(page.locator('a[download][href="./agGridPdf.ts"]'), 'agGridPdf.ts')
                assert helper == (ROOT / 'agGridPdf.ts').read_bytes()
                project = download(page.locator('#project'), ARCHIVE)
                with zipfile.ZipFile(BytesIO(project)) as actual:
                    assert actual.namelist() == list(FILES)
                    for name in FILES:
                        assert actual.read(name) == (ROOT / name).read_bytes(), name
                if probe:
                    assert project == archive
                results['archive'] = sha256(project).hexdigest()
            assert all(method == 'GET' and url.startswith((address, 'blob:', 'data:'))
                       for method, url in requests), requests
            (out / 'results.json').write_text(json.dumps(results, indent=2) + '\n', 'utf8')
            print(browser, 'passed', len(results), flush=True)
        except Exception:
            page.screenshot(path=out / 'failure.png', full_page=True)
            print('Status', status.text_content(), flush=True)
            raise
        finally:
            engine.close()
            assert not errors, errors
        return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live', action='store_true')
    args = parser.parse_args()
    browsers = ['chrome', 'firefox', 'webkit']
    archive = project_zip()
    if args.live:
        reports = [check(b, PUBLIC, OUTPUT / f'checks/ag-grid-live-{b}', archive) for b in browsers]
    else:
        shutil.copytree(ROOT / 'site', SITE, dirs_exist_ok=True)
        (SITE / ARCHIVE).write_bytes(archive)
        shutil.copytree(SITE / 'fullbleed', ROOT / 'test-site/fullbleed', dirs_exist_ok=True)
        with serve(SITE) as home, serve(ROOT / 'test-site') as probe:
            reports = [check(b, home, OUTPUT / f'checks/ag-grid-{b}', archive, probe) for b in browsers]
        shutil.copyfile(OUTPUT / 'checks/ag-grid-chrome/packing-list.pdf', SITE / 'packing-list.pdf')
    assert reports[0] == reports[1] == reports[2]


if __name__ == '__main__':
    main()
