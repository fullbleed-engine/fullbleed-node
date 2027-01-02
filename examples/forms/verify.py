"""Check the hosted form and the extracted ZIP with real downloads."""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from zipfile import ZipFile
import argparse
import json

from playwright.sync_api import sync_playwright, expect
from pypdf import PdfReader

OUTPUT = Path(__file__).resolve().parents[1] / 'markdown/output'


def exercise(browser, url, out, offline=False):
    out.mkdir(exist_ok=True, parents=True)
    context = browser.new_context(viewport={'width': 375 if offline else 1220, 'height': 940},
                                  accept_downloads=True)
    if offline:
        # WebKit's offline switch also blocks navigation to local files.
        if browser.browser_type.name == 'webkit':
            context.route('http://**/*', lambda route: route.abort())
            context.route('https://**/*', lambda route: route.abort())
        else:
            context.set_offline(True)
    errors, remote, downloads = [], [], []
    page = context.new_page()
    page.set_default_timeout(45_000)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('download', lambda item: downloads.append(item.suggested_filename))
    page.on('request', lambda r: remote.append(r.url) if r.url.startswith('http') else None)
    page.goto(url)
    save = page.locator('#save')
    status = page.locator('#status')

    def ready():
        expect(save).to_be_enabled(timeout=45_000)
        expect(status).to_have_text('1 page · Ready to save')
        page.wait_for_function('document.querySelector("#pages img")?.naturalWidth > 0')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')

    def download(name, wanted, omitted):
        ready()
        path = out / (name + '.pdf')
        with page.expect_download() as item:
            save.click()
        item.value.save_as(path)
        sheet, = PdfReader(path).pages
        assert abs(float(sheet.mediabox.width) - 148 * 72 / 25.4) < .1
        assert abs(float(sheet.mediabox.height) - 210 * 72 / 25.4) < .1
        text = ' '.join(sheet.extract_text().split())
        for phrase in ['Chainline', 'CL-0482', *wanted]:
            assert phrase in text, (phrase, text)
        for phrase in ['Shop note', 'Rack C', 'Internal', *omitted]:
            assert phrase not in text, (phrase, text)
        return sha256(path.read_bytes()).hexdigest()

    original = ['Alpine Road 54', 'Annual tune-up', 'Friday', 'Yes', 'Check the chain']
    revised = ['Mesa 58', 'Wheel repair', 'Sunday', 'No', 'Chain & rim', '<Inspect>']
    ready()
    page.screenshot(path=out / 'editor.png', full_page=True)
    preview = bytes(page.evaluate("""async () => Array.from(new Uint8Array(
        await (await fetch(document.querySelector('#pages img').src)).arrayBuffer()))"""))
    (out / 'preview.png').write_bytes(preview)
    pdf = download('repair-ticket', original, ['Mesa 58'])
    # A script can update a value without dispatching an input event.
    page.evaluate("""() => {
      document.querySelector('#bike').value = 'Sage 44';
      document.querySelector('#save').click();
    }""")
    ready()
    assert downloads == ['repair-ticket.pdf']
    page.locator('#bike').fill('')
    expect(status).to_contain_text('Enter the bike name')
    expect(save).to_be_disabled()
    page.locator('#bike').fill('Mesa 58')
    page.locator('#service').select_option('wheels')
    page.locator('#pickup').select_option('sun')
    page.locator('#notes').fill('Chain & rim\n<Inspect>')
    page.locator('#parts').uncheck()
    page.locator('#staff').fill('Internal only')
    edited = download('edited', revised, original)
    page.locator('#reset').click()
    assert download('reset', original, revised) == pdf != edited
    assert not errors and downloads == ['repair-ticket.pdf'] * 3, (errors, downloads)
    if offline:
        assert not remote, remote
    else:
        assert all(link.startswith(url) for link in remote), remote
    context.close()
    return dict(pdf=pdf, edited=edited, preview=sha256(preview).hexdigest())


def verify(name):
    site = OUTPUT / 'site/forms'
    output = OUTPUT / 'checks' / ('forms-' + name)
    archive = site / 'repair-ticket.zip'
    handler = partial(SimpleHTTPRequestHandler, directory=site)
    with TemporaryDirectory() as tmp, sync_playwright() as pw, ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        with ZipFile(archive) as bundle:
            assert not bundle.testzip()
            assert set(bundle.namelist()) == {'repair-ticket/' + path for path in
                ['index.html', 'ticket.js', 'screen.css', 'fullbleed.js', 'LICENSE', 'NOTICES.txt', 'README.md']}
            bundle.extractall(tmp)
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            browser = pw.chromium.launch(channel='chrome') if name == 'chrome' else getattr(pw, name).launch()
            address = f'http://127.0.0.1:{server.server_port}/'
            hosted = exercise(browser, address, output / 'hosted')
            offline = exercise(browser, (Path(tmp) / 'repair-ticket/index.html').as_uri(), output / 'offline', True)
            assert hosted == offline, (hosted, offline)
            report = dict(browser=name, version=browser.version, hosted=hosted, offline=offline,
                          zip=sha256(archive.read_bytes()).hexdigest())
            (output / 'results.json').write_text(json.dumps(report, indent=2) + '\n', 'utf8')
            print(name, browser.version, hosted)
            browser.close()
        finally:
            server.shutdown()
            thread.join()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['chrome', 'firefox', 'webkit'], required=True)
    verify(parser.parse_args().browser)
