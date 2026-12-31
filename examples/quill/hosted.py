# SPDX-License-Identifier: MIT
"""Check the Quill example in the Pages directory before deployment."""
import argparse
import functools
import http.server
import subprocess
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

from verify import QuietHandler, digest, exercise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--browser', choices=['chrome', 'firefox', 'webkit'], required=True)
    parser.add_argument('--mobile', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent
    site = root.parent / 'markdown/output/site'
    checks = site.parent / 'checks/quill' / (args.browser + ('-mobile' if args.mobile else ''))
    assert (site / 'quill/index.html').is_file()
    assert (site / 'quill/licenses.txt').stat().st_size > 0
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0),
        functools.partial(QuietHandler, directory=str(site)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as driver:
            if args.browser == 'chrome':
                browser = driver.chromium.launch(channel='chrome')
            else:
                browser = getattr(driver, args.browser).launch()
            try:
                result = exercise(browser, f'http://127.0.0.1:{server.server_port}/quill/', checks, args.mobile)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()

    # Run the same Node script that ships with the starter in this check's own directory.
    for name, file in [('source', root / 'workshop.json'), ('edited', checks / 'draft.json')]:
        subprocess.run(['node', str(root / 'print.mjs'), str(file)], cwd=checks, check=True)
        assert digest(checks / 'output/handout.pdf') == result[name]['sha256']
    print('Verified the original and edited Quill PDFs in', args.browser)


if __name__ == '__main__':
    main()
