"""Browser checks for maintainers. The starter needs only Node.js to run."""
import argparse
import functools
import hashlib
import http.server
import json
import threading
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inspect(path, name):
    page, = PdfReader(path).pages
    assert tuple(map(float, (page.mediabox.width, page.mediabox.height))) == (612, 792)
    text = ' '.join(page.extract_text().split())
    for phrase in (name, 'SATURDAY STUDIO', 'Gather your materials', '1. Trace',
                   '2. Layer', '3. Arrange', 'Gallery label', '1 / 1'):
        assert phrase in text, text[:500]
    image, = page.images
    assert (image.image.width, image.image.height) == (980, 192)
    return dict(sha256=digest(path), text=text, image=[980, 192])


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def exercise(browser, url, path, small=False):
    path.mkdir(exist_ok=True, parents=True)
    page = browser.new_page(viewport={'width': 390 if small else 1376, 'height': 900})
    errors, external = [], []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)

    def network(route):
        request = route.request
        parsed = urlsplit(request.url)
        if parsed.scheme in ('blob', 'data') or (
            request.method == 'GET' and request.url.startswith(url)
            and 'Paper%20planets' not in request.url and 'Lunar' not in request.url
        ):
            route.continue_()
        else:
            external.append((request.method, parsed.netloc, parsed.path[:120]))
            route.abort()

    page.route('**/*', network)
    page.goto(url)
    editor = page.locator('.ql-editor')
    button = page.locator('#download')

    def ready():
        try:
            expect(button).to_be_enabled(timeout=65000)
            expect(page.locator('#status')).to_have_text('Letter · 1 page')
            page.wait_for_function("document.querySelector('#pages img')?.naturalWidth === 816")
        except Exception:
            print('Preview failed', errors[:3], external[:3],
                  page.locator('#message').text_content(), flush=True)
            raise

    def check_width():
        assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1')

    def receive(selector, filename):
        output = path / filename
        with page.expect_download(timeout=20000) as d:
            page.locator(selector).click()
        assert d.value.suggested_filename == ('draft.json' if filename.endswith('.json') else 'handout.pdf')
        d.value.save_as(output)
        return output

    ready()
    check_width()
    page.screenshot(path=path / 'view.png', full_page=True)
    first = inspect(receive('#download', 'handout.pdf'), 'Paper planets')
    title = editor.locator('h1')
    title.evaluate("""el => {
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
    }""")
    page.keyboard.insert_text('Lunar studio')
    expect(title).to_have_text('Lunar studio')
    expect(button).to_be_disabled(timeout=500)
    ready()
    edited = inspect(receive('#download', 'edited.pdf'), 'Lunar studio')
    assert edited['sha256'] != first['sha256'] and 'Paper planets' not in edited['text']
    saved = receive('#save', 'draft.json')
    assert 'Lunar studio' in saved.read_text(encoding='utf8')
    page.on('dialog', lambda dialog: dialog.accept())
    page.locator('#reset').click()
    expect(title).to_have_text('Paper planets')
    ready()
    upload = page.locator('#file')
    upload.set_input_files(str(saved))
    expect(title).to_have_text('Lunar studio')
    ready()
    assert digest(receive('#download', 'reopened.pdf')) == edited['sha256']
    for bad in ({'retain': 3}, {'insert': {'image': 'https://invalid.example/b.png'}}):
        data = json.dumps({'ops': [bad, {'insert': '\n'}]}).encode()
        upload.set_input_files(dict(name='bad.json', mimeType='application/json', buffer=data))
        expect(page.locator('#message')).to_contain_text('getContents' if 'retain' in bad else 'options.images')
        expect(title).to_have_text('Lunar studio')
    check_width()
    assert not errors and not external, (errors, external)
    page.close()
    result = dict(ok=True, source=first, edited=edited, errors=errors, external=external)
    (path / 'report.json').write_text(json.dumps(result, indent=2), encoding='utf8')
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', default='chromium', choices=['chromium', 'firefox', 'webkit'])
    parser.add_argument('--mobile', action='store_true')
    args = parser.parse_args()
    folder = Path('output') / (args.browser + ('-mobile' if args.mobile else ''))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0),
        functools.partial(QuietHandler, directory='dist'))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as driver:
            browser = getattr(driver, args.browser).launch()
            try:
                result = exercise(browser, f'http://127.0.0.1:{server.server_port}/', folder, args.mobile)
                assert digest(Path('output/handout.pdf')) == result['source']['sha256']
                print(folder, result['source']['sha256'], result['edited']['sha256'])
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == '__main__':
    main()
