# SPDX-License-Identifier: MIT
"""Exercise a packed installation through real Vite and webpack applications."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import time
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'test/download'
INSTALLED = APP / 'node_modules/fullbleed'
BUILD = json.loads((INSTALLED / 'dist/build.json').read_bytes())


def digest(data):
    return sha256(data).hexdigest()


def inspect_build(name):
    folder = APP / '.output' / name
    files = sorted(file for file in folder.rglob('*') if file.is_file())
    for suffix, expected in [('.wasm', ['dist/engine.wasm']),
                             ('.ttf', ['assets/fonts/' + font for font in BUILD['fonts']])]:
        got = sorted(digest(file.read_bytes()) for file in files if file.suffix == suffix)
        assert got == sorted(BUILD['files'][file]['sha256'] for file in expected), (name, suffix)
    assert sum(f.stat().st_size for f in files if f.suffix == '.js') < 250_000, name


def check(browser, mode, url, dest):
    print(mode, flush=True)
    ctx = browser.new_context(accept_downloads=True)
    page = ctx.new_page()
    downloads, errors, external, early = [], [], [], []
    page.on('download', lambda item: downloads.append(item))
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda m: print(m.text[:220]) if m.type == 'warning' else None)
    ctx.on('request', lambda r: external.append(r.url) if urlsplit(r.url).scheme in ('http', 'https')
           and urlsplit(r.url).netloc != urlsplit(url).netloc else None)
    ctx.on('response', lambda r: early.append(r.url) if urlsplit(r.url).path.endswith(('.ttf', '.wasm'))
           and 'javascript' not in r.headers.get('content-type', '') else None)
    try:
        page.goto(url, wait_until='networkidle')
        page.wait_for_function('!!window.check', timeout=15_000)
        assert page.evaluate('check.version') == BUILD['packageVersion']
        credits = page.evaluate('check.notices')
        assert credits.startswith(url), credits
        response = ctx.request.get(credits)
        assert response.ok, (credits, response.status)
        assert digest(response.body()) == BUILD['files']['dist/download-notices.txt']['sha256'], credits

        def run(test):
            return page.evaluate('mode => check.run(mode)', test)

        assert run('invalid') == 'INVALID_INPUT'
        assert not early, early
        assert run('cancel') == 'ABORTED'
        assert run('stale') == 'DOCUMENT_CHANGED'
        assert run('editor-stale') == 'DOCUMENT_CHANGED'
        assert run('quill-stale') == 'DOCUMENT_CHANGED'
        assert run('canvas-stale') == 'DOCUMENT_CHANGED'
        assert run('form-stale') == 'DOCUMENT_CHANGED'
        assert not downloads
        assert run('bytes') == [1, 0, '37,80,68,70,45']
        html = run('html')
        assert html[0] == 1 and html[1] > 1000
        with page.expect_download(timeout=30_000) as event:
            page.locator('#save').click()
        item = event.value
        assert item.suggested_filename == 'order.pdf'
        pdf = dest / (mode + '.pdf')
        item.save_as(pdf)
        page.wait_for_function('document.images.length && document.images[0].naturalWidth > 0')
        preview = page.evaluate("""async () => {
            const r = await fetch(document.images[0].src);
            return Array.from(new Uint8Array(await r.arrayBuffer()));
        }""")
        png = bytes(preview)
        (dest / (mode + '.png')).write_bytes(png)
        im = Image.open(BytesIO(png))
        assert im.format == 'PNG' and abs(im.width - 317.5) < 2 and abs(im.height - 198.4) < 2
        doc = PdfReader(pdf)
        assert len(doc.pages) == 1
        sheet = doc.pages[0]
        assert abs(sheet.mediabox.width - 112 * 72 / 25.4) < .1
        assert abs(sheet.mediabox.height - 70 * 72 / 25.4) < .1
        text = ' '.join(sheet.extract_text().split())
        assert 'Order 2110' in text and 'Printed on demand' in text and 'Private' not in text, text
        assert any(urlsplit(r).path.endswith('.wasm') for r in early), early
        assert len(downloads) == 1 and not errors and not external, (errors, external)
        with page.expect_download(timeout=30_000) as received:
            assert run('editor') == 1
        draft = dest / (mode + '-editor.pdf')
        assert received.value.suggested_filename == 'draft.pdf'
        received.value.save_as(draft)
        sheet, = PdfReader(draft).pages
        assert 'Proof 2514' in sheet.extract_text()
        assert abs(sheet.mediabox.width - 612) < .1 and abs(sheet.mediabox.height - 792) < .1
        assert len(downloads) == 2 and not errors and not external, (errors, external)
        with page.expect_download(timeout=30_000) as received:
            assert run('canvas') == 1
        chart = dest / (mode + '-chart.pdf')
        assert received.value.suggested_filename == 'chart.pdf'
        received.value.save_as(chart)
        sheet, = PdfReader(chart).pages
        image, = sheet.images
        assert image.image.size == (208, 48) and image.image.convert('RGB').getpixel((80, 20)) == (28, 142, 129)
        assert 'Printed on demand' in sheet.extract_text()
        assert len(downloads) == 3 and not errors and not external, (errors, external)
        with page.expect_download(timeout=30_000) as received:
            assert run('quill') == 1
        assert received.value.suggested_filename == 'quill.pdf'
        handout = dest / (mode + '-quill.pdf')
        received.value.save_as(handout)
        sheet, = PdfReader(handout).pages
        assert 'Session 04' in sheet.extract_text()
        assert abs(sheet.mediabox.width - 612) < .1 and abs(sheet.mediabox.height - 792) < .1
        assert len(downloads) == 4 and not errors and not external, (errors, external)
        with page.expect_download(timeout=30_000) as received:
            assert run('form') == 1
        assert received.value.suggested_filename == 'form.pdf'
        form = dest / (mode + '-form.pdf')
        received.value.save_as(form)
        sheet, = PdfReader(form).pages
        text = ' '.join(sheet.extract_text().split())
        assert all(t in text for t in ('Orbit 42', 'Saturday', 'A & B', '<care>', 'Yes')), text
        assert all(t not in text for t in ('Original', 'Code', 'Private')), text
        assert len(downloads) == 5 and not errors and not external, (errors, external)
        return {'pdf': digest(pdf.read_bytes()), 'preview': digest(png), 'chart': digest(chart.read_bytes()),
                'form': digest(form.read_bytes())}
    finally:
        if errors:
            print(errors)
        ctx.close()


def check_failure(browser, url):
    # Damage only a disposable build product, then verify recovery in a clean context.
    file, = (APP / '.output/webpack').glob('*.wasm')
    good = file.read_bytes()
    ctx = browser.new_context()
    try:
        file.write_bytes(good[:-1] + bytes([good[-1] ^ 1]))
        page = ctx.new_page()
        page.goto(url, wait_until='networkidle')
        assert page.evaluate("check.run('html')") == 'ENGINE_LOAD_FAILED'
    finally:
        file.write_bytes(good)
        ctx.close()


def main(name):
    dest = ROOT / 'output' / ('download-' + name)
    dest.mkdir(parents=True, exist_ok=True)
    manifest = dest / 'ports.json'
    manifest.unlink(missing_ok=True)
    server = subprocess.Popen(['node', 'server.mjs', str(manifest)], cwd=APP, stdin=subprocess.PIPE)
    try:
        for _ in range(900):
            if server.poll() is not None:
                raise RuntimeError('Could not build the download fixture')
            if manifest.exists() and manifest.stat().st_size:
                break
            time.sleep(.1)
        report = json.loads(manifest.read_bytes())
        assert report['version'] == BUILD['packageVersion']
        urls = report.pop('urls')
        assert set(urls) == {'vite7-dev', 'vite7', 'vite8-dev', 'vite8', 'webpack'}
        for mode in ('vite7', 'vite8', 'webpack'):
            inspect_build(mode)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(channel='chrome') if name == 'chrome' else getattr(playwright, name).launch()
            try:
                check_failure(browser, urls['webpack'])
                samples = {key: check(browser, key, url, dest) for key, url in urls.items()}
                assert len({sample['pdf'] for sample in samples.values()}) == 1
                report.update(browser=name, browserVersion=browser.version, results=samples, recovery=True)
            finally:
                browser.close()
        (dest / 'verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
        print(name, report['tools'], samples['webpack'])
    finally:
        server.stdin.close()
        try:
            server.wait(15)
        except subprocess.TimeoutExpired:
            server.kill()
            server.wait()
        manifest.unlink(missing_ok=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['chrome', 'chromium', 'firefox', 'webkit'], required=True)
    main(parser.parse_args().browser)
