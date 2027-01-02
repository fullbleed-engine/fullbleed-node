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
import subprocess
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


def check_certificate(page, address, public, out):
    def check_pdf(data, person, course):
        [sheet] = PdfReader(BytesIO(data)).pages
        assert tuple(sheet.mediabox) == (0, 0, 720, 486)
        text = ' '.join(sheet.extract_text().split())
        assert person in text and course in text and 'Screen proof' not in text, text
        return sha256(data).hexdigest()

    def save(label, filename):
        with page.expect_download() as waiting:
            page.get_by_role('button', name=label, exact=True).click()
        waiting.value.save_as(out / filename)
        return (out / filename).read_bytes()

    page.set_viewport_size({'width': 1360, 'height': 920})
    page.goto(address + 'tailwind/')
    download = page.get_by_role('button', name='Download PDF')
    image = page.get_by_role('img', name='Certificate for')
    expect(download).to_be_enabled(timeout=30000)
    expect(image).to_be_visible()
    page.evaluate('document.fonts.ready')
    page.screenshot(path=out / 'tailwind.png', full_page=True)
    sample = save('Download PDF', 'certificate.pdf')
    assert sample == (public / 'tailwind/certificate.pdf').read_bytes()
    original = check_pdf(sample, 'Marin Ellis', 'Type & Identity')
    page.set_viewport_size({'width': 390, 'height': 850})
    field = page.get_by_label('Recipient')
    field.fill('')
    expect(download).to_be_disabled()
    expect(image).to_have_count(0)
    field.fill('Robin & Lee')
    page.get_by_label('Course').select_option('Printmaking')
    page.get_by_label('Cobalt').check()
    expect(download).to_be_enabled(timeout=30000)
    expect(image).to_have_attribute('alt', 'Certificate for Robin & Lee, Printmaking')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.screenshot(path=out / 'tailwind-mobile.png', full_page=True)
    png = page.evaluate("""async () => [...new Uint8Array(await (await fetch(
        document.querySelector('figure img').src)).arrayBuffer())]""")
    with Image.open(BytesIO(bytes(png))) as proof:
        assert proof.size == (1440, 972)
        assert proof.convert('RGB').getpixel((1350, 250)) == (35, 61, 152)
    revised = save('Download PDF', 'certificate-edited.pdf')
    edited = check_pdf(revised, 'Robin & Lee', 'Printmaking')
    assert edited != original
    template = save('HTML template', 'certificate.html')
    assert b'Robin &amp; Lee' in template and b'print:hidden' in template
    assert b'<script' not in template and b'<input' not in template
    command = next(folder / 'node_modules/fullbleed/src/cli.cjs' for folder in (public.parent, public.parent.parent)
                   if (folder / 'node_modules/fullbleed/src/cli.cjs').is_file())
    cli = subprocess.run(['node', command, 'render', '-', '--tailwind', '-o', '-'],
                         input=template, stdout=subprocess.PIPE, timeout=90, check=True)
    assert cli.stdout == revised
    return dict(samplePdf=original, editedPdf=edited, html=sha256(template).hexdigest(),
                cliPdf=sha256(cli.stdout).hexdigest(), preview=sha256(bytes(png)).hexdigest())


def check_copied_styles(page, address, public, out):
    # Resolve imports from the isolated tarball consumer. Keep test-only files
    # out of the hosted React download.
    fixture = ROOT / 'test/fixtures/react-styles.jsx'
    subprocess.run(['node', '-e', """
      const contents = require('node:fs').readFileSync(process.argv[1], 'utf8');
      require('esbuild').buildSync({ stdin: { contents, loader: 'jsx', resolveDir: process.cwd() },
        bundle: true, jsx: 'automatic', outfile: 'public/styles.js' });
    """, fixture], cwd=public.parent, check=True, timeout=90)
    (public / 'styles.html').write_text(
        '<!doctype html><div id="app"></div><script src="styles.js"></script>', 'utf8')
    page.goto(address + 'styles.html')
    button = page.get_by_role('button', name='Download PDF')
    expect(button).to_be_enabled()
    assert not button.evaluate("btn => btn.hasAttribute('copystyles') || btn.hasAttribute('copycanvas') || btn.hasAttribute('copyformvalues')")
    page.locator('input').fill('Bay 19')
    page.locator('canvas').evaluate("c => c.getContext('2d').fillRect(0, 0, c.width, c.height)")
    button.evaluate("""btn => {
      btn.click();
      document.body.style.setProperty('--paper', '#41205c');
    }""")
    expect(page.get_by_role('alert')).to_contain_text('document changed')
    with page.expect_download() as pending:
        button.click()
    path = out / 'order.pdf'
    pending.value.save_as(path)
    page.get_by_role('button', name='Check hook').click()
    page.wait_for_function('() => !!window.example')
    job = page.evaluate('window.example.job')
    assert 'Internal' not in job['html'] and 'rgb(65, 32, 92)' in job['css']
    assert 'data:image/png;base64,' in job['html']
    image, = PdfReader(path).pages[0].images
    assert image.image.size == (72, 12)
    assert path.read_bytes() == bytes(page.evaluate('window.example.pdf'))
    text = PdfReader(path).pages[0].extract_text()
    assert 'Bay 19' in text and 'Draft' not in text
    assert 'Canvas print' in text and '$45.00' in text and 'Internal' not in text
    # Apply the browser snapshot directly through the installed Node API.
    script = """
      const input = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
      require('fullbleed').renderPdf(input).then(({pdf}) => process.stdout.write(pdf));
    """
    result = subprocess.run(['node', '-e', script], cwd=public.parent, input=json.dumps(job).encode(),
                            stdout=subprocess.PIPE, check=True, timeout=90)
    assert result.stdout == path.read_bytes()
    return sha256(result.stdout).hexdigest()


def check(browser, public, version, out, *, packed):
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
        expect(image).to_be_visible(timeout=30000)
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
        certificate = check_certificate(page, address, public, out)
        assert downloads[-3:] == ['certificate.pdf', 'certificate.pdf', 'certificate.html'], downloads
        (out / 'tailwind.json').write_text(json.dumps(certificate, indent=2) + '\n', 'utf8')
        if packed:
            styles = check_copied_styles(page, address, public, out)
            assert downloads[-1:] == ['order.pdf'] and len(downloads) == 6
            (out / 'copied-styles.json').write_text(json.dumps(dict(pdfSha256=styles)) + '\n', 'utf8')
        assert not errors, errors
        assert all(url.startswith((address, 'blob:', 'data:')) for url in requests)
        engine.close()
    report = dict(ok=True, browser=browser, version=version, samplePdf=first,
                  revisedPdf=second, preview=sha256(png).hexdigest(), downloads=downloads[:2],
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
    check(args.browser, directory, version, output / ('react-ticket-' + args.browser), packed=not args.publish)
