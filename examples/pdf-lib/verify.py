# SPDX-License-Identifier: MIT
"""Inspect saved bytes and exercise the local PDF editor in three browsers."""
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread
import json
import os
import shutil
import subprocess
import tempfile
import zipfile

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / 'markdown/output'
SITE = OUTPUT / 'site/pdf-lib'
CHECKS = OUTPUT / 'checks/pdf-lib'
PROJECT = ('.gitignore', 'LICENSE', 'README.md', 'app.js', 'build.mjs', 'index.html',
           'insert.mjs', 'insert.test.mjs', 'notes.mjs', 'original.mjs', 'package.json',
           'package-lock.json', 'sample.mjs', 'screen.css')


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve(directory):
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=directory)) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def texts(data):
    return [' '.join(page.extract_text().split()) for page in PdfReader(BytesIO(data)).pages]


def check_geometry():
    pdf = CHECKS / 'rotations.pdf'
    assert texts(pdf.read_bytes()) == ['North'] * 4
    with pdfium.PdfDocument(pdf) as doc:
        for index, page in enumerate(doc):
            image = page.render(scale=1).to_pil().convert('RGB')
            assert image.size == ((163, 212) if index % 2 else (212, 163))
            # The red paragraph must occupy the same top-left rectangle after rotation.
            points = [(x, y) for y in range(image.height) for x in range(image.width)
                      if image.getpixel((x, y)) == (187, 17, 34)]
            xs, ys = zip(*points)
            assert len(points) > 1050
            assert (min(xs), min(ys), max(xs), max(ys)) == (17, 31, 106, 47)
    form = CHECKS / 'form.pdf'
    assert texts(form.read_bytes()) == ['North', 'Station one', 'Station two']
    assert PdfReader(form).get_fields()['Ranger']['/V'] == 'Mira Chen'


def inspect(data, edited=False):
    text, = texts(data)
    assert 'Larch Pass' in text and 'Pack a layer.' in text
    label = 'River crossing' if edited else 'From the trail'
    assert text.count(label) == 1 and ('From the trail' in text) == (not edited)
    assert not PdfReader(BytesIO(data)).pages[0].images
    with pdfium.PdfDocument(data) as doc:
        image = doc[0].render(scale=1).to_pil().convert('RGB')
        assert image.size == (420, 550)
        assert image.getpixel((309, 102)) == (246, 94, 52)
        assert image.getpixel((381, 443)) == ((211, 234, 255) if edited else (255, 240, 221))


def check(browser, address, out, archive, sample):
    out.mkdir(parents=True, exist_ok=True)
    hashes, errors, requests = {}, [], []
    with sync_playwright() as pw:
        app = pw.chromium.launch(channel='chrome') if browser == 'chrome' else getattr(pw, browser).launch()
        page = app.new_page(viewport={'width': 1380, 'height': 890})
        page.set_default_timeout(40000)
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        page.on('request', lambda req: requests.append((req.method, req.url)))
        page.goto(address)
        download = page.locator('#download')
        status = page.locator('#status')
        error = page.get_by_role('alert')
        source = page.locator('#html')

        def ready():
            expect(status).to_contain_text('Output PDF')
            assert download.get_attribute('aria-disabled') is None
            assert download.get_attribute('href').startswith('blob:')
            expect(page.locator('#sheet')).to_be_visible()

        def take(selector, name):
            with page.expect_download() as event:
                page.locator(selector).click()
            file = event.value
            target = out / name
            file.save_as(target)
            data = target.read_bytes()
            hashes[name] = sha256(data).hexdigest()
            return data

        def unavailable():
            assert download.get_attribute('href') is None
            expect(download).to_have_attribute('aria-disabled', 'true')

        ready()
        assert take('#project', 'project.zip') == archive
        base = take('#base', 'original.pdf')
        assert 'From the trail' not in texts(base)[0]
        initial = take('#download', 'field-guide.pdf')
        assert initial == sample
        inspect(initial)
        page.screenshot(path=out / 'editor.png', full_page=True)
        el = page.locator('#sheet')
        after = el.screenshot()
        page.locator('#before').check()
        expect(status).to_contain_text('Original')
        assert el.screenshot() != after
        page.locator('#before').uncheck()
        ready()

        original = source.input_value()
        source.fill(original.replace('From the trail', 'Discard this version'))
        source.fill(original.replace('From the trail', 'River crossing'))
        unavailable()
        page.locator('label[for=rules]').click()
        styles = page.locator('#css')
        styles.fill(styles.input_value().replace('#fff0dd', '#d3eaff'))
        ready()
        inspect(take('#download', 'edited.pdf'), edited=True)
        page.locator('#left').fill('200')
        expect(error).to_contain_text('inside the visible page')
        unavailable()
        page.locator('#reset').click()
        ready()

        source.fill('<p>First station</p><p style="break-before:page">Last station</p>')
        expect(error).to_contain_text('Append pages')
        unavailable()
        page.locator('label[for=append]').click()
        ready()
        expect(page.locator('#page')).to_have_text('2 / 3')
        section = take('#download', 'appendix.pdf')
        assert texts(section) == [texts(base)[0], 'First station', 'Last station']
        page.locator('#next').click()
        expect(page.locator('#page')).to_have_text('3 / 3')
        page.locator('#prev').click()
        expect(page.locator('#page')).to_have_text('2 / 3')

        file = page.locator('#file')
        file.set_input_files({'name': 'invalid.pdf', 'mimeType': 'application/pdf', 'buffer': b'bad file'})
        expect(error).to_contain_text('Could not read')
        unavailable()
        file.set_input_files(str(CHECKS / 'rotations.pdf'))
        expect(page.locator('#filename')).to_have_text('rotations.pdf')
        ready()
        assert page.locator('#append').is_checked()
        assert texts(take('#download', 'uploaded.pdf')) == ['North'] * 4 + ['First station', 'Last station']
        page.locator('#sample').click()
        expect(page.locator('#filename')).to_have_text('larch-pass.pdf')
        ready()
        assert take('#download', 'restored.pdf') == initial
        page.set_viewport_size({'width': 360, 'height': 780})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=out / 'mobile.png', full_page=True)
        assert not errors, errors
        assert all(method == 'GET' and url.startswith((address, 'blob:', 'data:'))
                   for method, url in requests), requests
        app.close()
    (out / 'report.json').write_text(json.dumps(hashes, indent=2) + '\n', encoding='utf8')
    print(browser, hashes['field-guide.pdf'], flush=True)
    return hashes


def main():
    CHECKS.mkdir(parents=True)
    subprocess.run(['node', '--test', 'insert.test.mjs'], cwd=ROOT, check=True,
                   env={**os.environ, 'CHECK_OUTPUT': str(CHECKS)})
    check_geometry()
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run(['node', str(ROOT / 'sample.mjs')], cwd=folder, check=True)
        sample = (Path(folder) / 'result.pdf').read_bytes()
    inspect(sample)
    shutil.copytree(ROOT / 'site', SITE)
    archive = SITE / 'pdf-lib-project.zip'
    with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as bundle:
        for name in PROJECT:
            bundle.write(ROOT / name, name)
    with serve(SITE) as url:
        reports = [check(b, url, CHECKS / b, archive.read_bytes(), sample)
                   for b in ('chrome', 'firefox', 'webkit')]
    assert reports[0] == reports[1] == reports[2]
    (SITE / 'field-guide.pdf').write_bytes(sample)


if __name__ == '__main__':
    main()
