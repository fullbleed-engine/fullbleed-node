#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Check SvelteKit downloads before staging the static demo and its starter."""
import json
import os
import shutil
import socket
import subprocess
import time
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.client import HTTPConnection
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / 'examples/svelte'
OUTPUT = ROOT / 'examples/markdown/output'
PREFIX = 'fullbleed-node/svelte'
ARCHIVE = 'fullbleed-sveltekit.zip'
REPORTS = OUTPUT / 'checks/svelte'
# Reviewed one-page files from fullbleed@0.27.0.
DIGESTS = {
    'default': '8fd352499663f74d8505a564df1d2ee6fb538b30ba60015f9843092669840472',
    'edited': 'ef8434f0d70aa6ef584c339ea3489ca0ca88cb9ae78264d50698123e20df1ea6',
    'wide': 'da90e09585470d1d3ea2a353f6847145c210d12acbcd17a44921d2c4d17405a2',
}


def pack(path):
    files = ['.gitignore', 'LICENSE', 'README.md', 'package.json', 'package-lock.json',
             'tsconfig.json', 'vite.config.ts', 'start.mjs', 'static/imprint.svg',
             'src/app.html', 'src/lib/Program.svelte', 'src/lib/program.ts', 'src/lib/art.ts',
             'src/lib/program.css', 'src/routes/+page.svelte', 'src/routes/+page.ts',
             'src/routes/editor.css', 'src/routes/program.pdf/+server.ts', 'tests/program.test.mjs']
    with ZipFile(path, 'w') as archive:
        for file in sorted(files):
            entry = ZipInfo('fullbleed-sveltekit/' + file, date_time=(2026, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, (APP / file).read_text('utf8').encode(), ZIP_DEFLATED)


class Static(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript',
                      '.ttf': 'font/ttf', '.wasm': 'application/wasm'}

    def copyfile(self, source, outputfile):
        try:
            super().copyfile(source, outputfile)
        except (BrokenPipeError, ConnectionResetError):
            # Canceled preview workers can disconnect during an in-flight asset fetch.
            pass

    def log_message(self, *args):
        pass


@contextmanager
def servers(directory):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    origin = f'http://127.0.0.1:{port}'
    env = dict(os.environ, PORT=str(port), HOST='127.0.0.1', ORIGIN=origin)
    proc = subprocess.Popen(['node', 'start.mjs'], cwd=APP, env=env)
    try:
        for _ in range(100):
            try:
                with urlopen(origin, timeout=2) as page:
                    assert page.status == 200
                break
            except OSError:
                assert proc.poll() is None
                time.sleep(.1)
        else:
            raise RuntimeError('Node app did not start')
        with ThreadingHTTPServer(('127.0.0.1', 0), partial(Static, directory=directory)) as server:
            Thread(target=server.serve_forever, daemon=True).start()
            try:
                yield origin + '/', f'http://127.0.0.1:{server.server_port}/{PREFIX}/'
            finally:
                server.shutdown()
    finally:
        proc.terminate()
        proc.wait(timeout=20)


def inspect(raw, key, folder):
    (folder / (key + '.pdf')).write_bytes(raw)
    document = pdfium.PdfDocument(raw)
    try:
        assert len(document) == 1
        page = document[0]
        assert tuple(round(x) for x in page.get_size()) == (420, 595)
        text = page.get_textpage().get_text_bounded()
        assert 'Doors open at 09:30' in text and 'PIER 04' in text
        if key == 'default':
            assert 'Maya Chen' in text and 'Screen print a tote' in text
        if key == 'edited':
            assert 'Ana & Zoë <3' in text and 'Carve a linocut' in text and 'Two-color' not in text
        if key == 'wide':
            assert 'W' * 28 in ''.join(text.split())
        page.render(scale=2).to_pil().save(folder / (key + '.png'))
    finally:
        document.close()
    digest = sha256(raw).hexdigest()
    assert digest == DIGESTS[key], (folder, key, digest)
    return raw


def download(page, control):
    with page.expect_download(timeout=45000) as event:
        control.click()
    assert event.value.suggested_filename == 'imprint-program.pdf'
    return event.value.path().read_bytes()


def exercise(browser, url, name, local=False):
    folder = REPORTS / name
    folder.mkdir(parents=True, exist_ok=True)
    issues = []
    page = browser.new_page(viewport={'width': 1280, 'height': 920})
    page.on('pageerror', lambda err: issues.append(str(err)))
    page.on('request', lambda r: issues.append((r.method, r.url))
            if not r.url.startswith((url, 'blob:', 'data:')) or (not local and r.method != 'GET') else None)
    page.on('response', lambda r: issues.append((r.status, r.url)) if r.status >= 400 else None)
    page.goto(url)
    link = page.get_by_role('link', name='Download PDF', exact=True)
    server = page.get_by_role('button', name='Download via server')
    field = page.get_by_label('Your name')
    expect(server).to_have_count(int(local))
    expect(page.locator('a.starter')).to_have_count(int(not local))

    def check(key):
        expect(link).to_be_visible(timeout=45000)
        page.locator('.paper img').evaluate('(img) => img.decode()')
        raw = inspect(download(page, link), key, folder)
        if local:
            with page.expect_response(url + 'program.pdf') as response:
                assert download(page, server) == raw
            headers = response.value.headers
            assert headers['content-type'] == 'application/pdf'
            assert headers['cache-control'] == 'private, no-store'
            assert headers['content-disposition'] == 'attachment; filename="imprint-program.pdf"'

    check('default')
    page.screenshot(path=folder / 'desktop.png', full_page=True)
    field.fill(' ')
    expect(link).to_have_count(0)
    expect(page.locator('#status')).to_contain_text('Enter a name')
    field.fill('Temporary')
    field.fill('Ana & Zoë <3')
    for option in ['Vermilion', 'Paper marbling', 'Letterpress basics',
                   'Carve a linocut', 'Hand-bound books']:
        page.get_by_role('radio', name=option).check()
    check('edited')
    page.set_viewport_size({'width': 375, 'height': 812})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=folder / 'phone.png', full_page=True)
    page.get_by_role('button', name='Reset').click()
    field.fill('W' * 28)
    page.get_by_role('radio', name='Letterpress basics').check()
    page.get_by_role('radio', name='Hand-bound books').check()
    check('wide')
    page.get_by_role('button', name='Reset').click()
    expect(link).to_be_visible(timeout=45000)
    assert sha256(download(page, link)).hexdigest() == DIGESTS['default']
    assert not issues, issues
    page.close()
    print(name, 'passed', flush=True)


def main():
    build = APP / 'build-pages'
    with TemporaryDirectory() as temp:
        site = Path(temp) / PREFIX
        shutil.copytree(build / 'client' / PREFIX, site)
        shutil.copytree(build / 'prerendered' / PREFIX, site, dirs_exist_ok=True)
        pack(site / ARCHIVE)
        with servers(temp) as (local, static), sync_playwright() as pw:
            with pw.chromium.launch(channel='chrome') as chrome:
                exercise(chrome, local, 'node', local=True)
                api = chrome.new_context().request
                endpoint = local + 'program.pdf'
                for data, status in [({}, 400), ('', 400), ('[', 400), ('x' * 2049, 413)]:
                    assert api.post(endpoint, data=data, headers={'content-type': 'application/json'}).status == status
                assert api.post(endpoint, data='untrusted').status == 415
                # Split a body across chunks without declaring a length.
                conn = HTTPConnection(local.split('/')[2], timeout=10)
                try:
                    conn.request('POST', '/program.pdf', iter([b' ' * 2048, b'{}']),
                                 headers={'Content-Type': 'application/json'}, encode_chunked=True)
                    assert conn.getresponse().status == 413
                finally:
                    conn.close()
                exercise(chrome, static, 'chrome')
            for name in ['firefox', 'webkit']:
                with getattr(pw, name).launch() as browser:
                    exercise(browser, static, name)
        for ext in ['pdf', 'png']:
            shutil.copyfile(REPORTS / 'chrome' / ('default.' + ext), site / ('sample.' + ext))
        shutil.copytree(site, OUTPUT / 'site/svelte', dirs_exist_ok=True)
        (REPORTS / 'verified.json').write_text(json.dumps({
            'cases': DIGESTS, 'starter': sha256((site / ARCHIVE).read_bytes()).hexdigest()
        }, indent=2) + '\n', 'utf8')


if __name__ == '__main__':
    main()
