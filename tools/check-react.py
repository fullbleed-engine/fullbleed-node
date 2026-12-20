#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Compare real React downloads and previews with the server-rendered ticket."""
import argparse
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
import json
from pathlib import Path
import threading

from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
from react_ticket import ROOT, prepare


@contextmanager
def serve(public):
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=public)) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}/'
        finally:
            server.shutdown()
            thread.join()


def inspect(pdf, guest, seat):
    [page] = PdfReader(BytesIO(pdf)).pages
    assert tuple(page.mediabox) == (0, 0, 432, 252)
    text = ' '.join(page.extract_text().split())
    for value in ('Ink after', 'dark', 'Letterpress workshop', guest, seat):
        assert value in text, (value, text)
    assert 'do not print' not in text and 'Download PDF' not in text
    return sha256(pdf).hexdigest()


def check(browser, public, version, out):
    out.mkdir(exist_ok=True, parents=True)
    reference = (public / 'ticket.pdf').read_bytes()
    first = inspect(reference, 'Ellis Parker', 'B07')
    with serve(public) as address, sync_playwright() as pw:
        engine = (pw.chromium.launch(channel='chrome') if browser == 'chrome'
                  else getattr(pw, browser).launch())
        page = engine.new_page(viewport={'width': 1360, 'height': 920})
        page.set_default_timeout(20000)
        errors, downloads, requests = [], [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('download', lambda d: downloads.append(d.suggested_filename))
        page.on('request', lambda request: requests.append(request.url))
        page.goto(address)
        button = page.get_by_role('button', name='Download PDF')
        preview = page.get_by_role('button', name='Preview printed page')
        guest = page.get_by_label('Guest name')
        expect(button).to_be_enabled()
        page.evaluate('document.fonts.ready')
        page.screenshot(path=out / 'react.png', full_page=True)
        # The button sees only the selected markup. Page controls and skipped
        # nodes must not become part of the user's downloaded ticket.
        target = page.locator('.ticket')
        target.evaluate("""el => el.insertAdjacentHTML('beforeend',
            '<span hidden>do not print</span><span data-fullbleed-skip>do not print</span><button hidden>do not print</button>')""")
        with page.expect_download() as pending:
            button.click()
        pending.value.save_as(out / 'sample.pdf')
        assert (out / 'sample.pdf').read_bytes() == reference

        # React flushes discrete clicks before the next event. Plant a
        # change before the worker can reply and prevent a stale download.
        button.evaluate("""btn => {
          btn.click();
          document.querySelector('.ticket').setAttribute('data-revision', '2');
        }""")
        expect(page.get_by_role('alert')).to_contain_text('document changed')
        target.evaluate("el => el.removeAttribute('data-revision')")
        expect(button).to_be_enabled()

        guest.fill('Ari & Lee')
        page.get_by_label('Seat').select_option('C11')
        with page.expect_download() as pending:
            button.click()
        pending.value.save_as(out / 'revised.pdf')
        second = inspect((out / 'revised.pdf').read_bytes(), 'Ari & Lee', 'C11')
        expect(page.get_by_role('alert')).to_have_count(0)
        assert second != first

        # Cancel a live preview, start again, then inspect the actual PNG.
        preview.evaluate("""async btn => {
          btn.click();
          await Promise.resolve();
          if (btn.textContent !== 'Cancel preview') throw Error(btn.textContent);
          btn.click();
        }""")
        expect(preview).to_be_enabled()
        preview.click()
        image = page.get_by_role('img', name='PDF preview of this ticket')
        expect(image).to_be_visible()
        png = bytes(image.evaluate("async img => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer()))"))
        proof = Image.open(BytesIO(png)).convert('RGB')
        assert proof.size == (864, 504)
        assert proof.getpixel((20, 20)) == (29, 33, 68)
        assert proof.getpixel((720, 180)) == (255, 209, 113)
        (out / 'revised.png').write_bytes(png)
        page.set_viewport_size({'width': 390, 'height': 844})
        expect(image).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.screenshot(path=out / 'phone.png', full_page=True)
        guest.fill('')
        expect(image).to_have_count(0)
        expect(button).to_be_disabled()
        assert downloads == ['folio-B07.pdf', 'folio-C11.pdf'], downloads
        assert not errors, errors
        assert all(url.startswith((address, 'blob:', 'data:')) for url in requests)
        engine.close()
    report = dict(ok=True, browser=browser, version=version, samplePdf=first,
                  revisedPdf=second, preview=sha256(png).hexdigest(), downloads=downloads,
                  staleRejected=True, cancelled=True)
    (out / 'report.json').write_text(json.dumps(report, indent=2) + '\n', 'utf8')
    print(json.dumps(report))


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=('chrome', 'firefox', 'webkit'), required=True)
    parser.add_argument('--publish', action='store_true')
    args = parser.parse_args()
    directory, version = prepare(publish=args.publish)
    output = ROOT / ('examples/markdown/output/checks' if args.publish else 'output')
    check(args.browser, directory, version, output / ('react-ticket-' + args.browser))
