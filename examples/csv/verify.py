"""Exercise the CSV editor, inspect the files and rerun both exported programs."""
from __future__ import annotations

import argparse
from contextlib import nullcontext
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
from pypdf import PdfReader
import pypdfium2
from check_hidden_columns import check as check_hidden_columns

ROOT = Path(__file__).resolve().parent
EDITOR = ROOT.parent / "markdown"
sys.path.insert(0, str(EDITOR))
from check import PACKAGES, package_files  # The same checksum-pinned registry packages as the Markdown tests.
from serve import local_site

PRIVATE = "secret-column-7481"
A4 = (595.276, 841.89)
LETTER_WIDE = (792, 612)


def inspect_pdf(path, size):
    raw = path.read_bytes()
    assert PRIVATE.encode() not in raw
    pdf = PdfReader(BytesIO(raw))
    texts = []
    for page in pdf.pages:
        assert abs(float(page.mediabox.width) - size[0]) < 0.1
        assert abs(float(page.mediabox.height) - size[1]) < 0.1
        text = "".join(page.extract_text().split())
        assert text and PRIVATE not in text and "PrivateField" not in text
        texts.append(text)
    with pypdfium2.PdfDocument(raw) as doc:
        image = doc[0].render(scale=1.25).to_pil()
        assert sum(hi - lo for lo, hi in image.getextrema()) > 100
        image.save(path.with_suffix(".png"))
    return texts


def project(archive, folder, name, expected, node, size):
    destination = folder / name
    destination.mkdir()
    scripts = {"render.py", "render.mjs", "table.mjs", "csv-reader.mjs"}
    allowed = scripts | {"report.html", "print.css", "data.json", "START.md", "LICENSE",
                         "DMSerifDisplay-Regular.ttf", "DMSerifDisplay-OFL.txt", "package.json"}
    with ZipFile(archive) as z:
        assert len(z.namelist()) == len(allowed) and set(z.namelist()) == allowed
        assert not z.testzip()
        assert b'<link rel="stylesheet" href="print.css">' in z.read("report.html")
        assert json.loads(z.read("package.json"))["dependencies"] == {"fullbleed": PACKAGES["fullbleed"][0]}
        for filename in allowed:
            data = z.read(filename)
            assert PRIVATE.encode() not in data and b"PrivateField" not in data
            if filename in scripts:
                directory = ROOT.parents[1] / "src" if filename == "csv-reader.mjs" else ROOT
                original = (directory / filename).read_text(encoding="utf8")
                if filename == "table.mjs":
                    original = original.replace("../../src/csv-reader.mjs", "./csv-reader.mjs")
                assert data == original.encode()
            with (destination / filename).open("xb") as f:
                f.write(data)
        if name == "custom":
            data = json.loads(z.read("data.json"))
            assert data["header"] == ["Code", "Item", "Price"]
            assert data["rows"] == [["0007", 'Pears, 4" box', "3.00"], ["0008", "<sea>\n& air", "=1+2"]]
            assert b"&lt;sea&gt;<br>&amp; air" in z.read("report.html")
            assert b"Coastal nursery" not in z.read("report.html")

    runners = {"node": [node, "render.mjs"], "python": [sys.executable, "render.py"]}
    for lang, command in runners.items():
        subprocess.run(command, check=True, cwd=destination, timeout=150)
        pdf = destination / f"report-{lang}.pdf"
        if lang == "node":
            assert pdf.read_bytes() == archive.with_suffix(".pdf").read_bytes()
        else:
            assert inspect_pdf(pdf, size) == expected
            archive.with_name(name + "-python.pdf").write_bytes(pdf.read_bytes())
        if name != "custom":
            continue
        # The next export can reorder fields and add fields we should never print.
        csv = destination / "next.csv"
        csv.write_text(f"Item,PrivateField,Price,Code\nApples,{PRIVATE},1.75,0009\n", encoding="utf-8-sig")
        subprocess.run([*command, "next.csv"], check=True, cwd=destination, timeout=150)
        updated = inspect_pdf(pdf, size)
        assert len(updated) == 1 and "0009Apples1.75" in updated[0] and "0007" not in updated[0]
        archive.with_name("updated-" + lang + ".pdf").write_bytes(pdf.read_bytes())
        csv.write_text("Item,Price,Price,Code\nPears,2,3,0010\n", encoding="utf8")
        failed = subprocess.run([*command, "next.csv"], cwd=destination, capture_output=True, timeout=60)
        assert failed.returncode != 0 and b"headings" in failed.stderr
        assert pdf.read_bytes() == archive.with_name("updated-" + lang + ".pdf").read_bytes()


def verify(args, base):
    if not __debug__:
        raise RuntimeError("Enable assertions")
    out, site = args.out, args.site.resolve(strict=True)
    out.mkdir(parents=True)
    root = urlsplit(base)
    assert base.endswith("/")
    observed, problems, errors = set(), [], []
    allowed = {p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()
               and p.relative_to(site).parts[0] in ("csv", "fullbleed", "zip-store.js", "icon.svg")}

    def route(request_route):
        req = request_route.request
        parts = urlsplit(req.url)
        name = parts.path.removeprefix(root.path)
        if name == "csv/":
            name = "csv/index.html"
        if (req.method != "GET" or parts.netloc != root.netloc or parts.scheme != root.scheme
                or not parts.path.startswith(root.path) or parts.query not in ("", "v=" + PACKAGES["fullbleed"][0])
                or req.post_data is not None or name not in allowed):
            problems.append((req.method, parts.path[:75]))
            request_route.abort()
            return
        observed.add(name)
        request_route.continue_()

    def ready(page):
        page.wait_for_selector("#status[data-state=ready], #status[data-state=error]")
        state = page.locator("#status").get_attribute("data-state")
        assert state == "ready", page.text_content("#status")
        page.wait_for_function('document.getElementById("sheet").naturalWidth > 0')
        assert page.is_enabled("#download") and page.is_enabled("#project")

    def new_page(browser, width, height):
        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  accept_downloads=True, service_workers="block")
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.set_default_timeout(125_000)
        page.on("pageerror", lambda error: errors.append(str(error)[:120]))
        assert page.goto(base + "csv/", wait_until="domcontentloaded").status == 200
        ready(page)
        return page

    def download(page, button, filename):
        with page.expect_download(timeout=45_000) as info:
            page.click("#" + button)
        target = out / filename
        info.value.save_as(target)
        return target

    with sync_playwright() as pw:
        chrome = pw.chromium.launch(channel="chrome", headless=True)
        page = new_page(chrome, 1366, 940)
        page.screenshot(path=out / "desktop.png")
        sample = download(page, "download", "sample.pdf")
        demo_zip = download(page, "project", "sample.zip")
        sample_text = inspect_pdf(sample, A4)
        assert len(sample_text) == 1 and "Coastalnurserystock" in sample_text[0]
        assert all(sample_text[0].count(f"PN-{i:03}") == 1 for i in range(1, 22))
        print("Verified sample and both downloads", flush=True)

        # Use a real paste event with a tab-delimited clipboard and quoted cells.
        page.evaluate("""text => {
          const data = new DataTransfer();
          data.setData('text/plain', text);
          document.querySelector('#source').dispatchEvent(new ClipboardEvent('paste',
              {clipboardData: data, cancelable: true, bubbles: true}));
        }""", f'Code\tPrivateField\tItem\tPrice\r\n0007\t{PRIVATE}\t"Pears, 4"" box"\t3.00\r\n'
              f'0008\t{PRIVATE}\t"<sea>\n& air"\t=1+2')
        assert "tab" in page.inner_text("#size")
        page.locator("#columns input").nth(1).uncheck()
        page.select_option("#paper", "letter")
        page.select_option("#orientation", "landscape")
        page.click('[data-theme="coast"]')
        page.fill("#title", "Fresh <&> local")
        ready(page)
        page.screenshot(path=out / "project-preview.png")
        custom = download(page, "download", "custom.pdf")
        custom_zip = download(page, "project", "custom.zip")
        custom_text = inspect_pdf(custom, LETTER_WIDE)
        assert len(custom_text) == 1 and "Fresh<&>local" in custom_text[0]
        assert all(s in custom_text[0] for s in ("0007", "0008", "Pears,", "<sea>", "&air", "=1+2"))
        print("Verified paste, selected columns, quoted fields and literal text", flush=True)

        page.fill("#source", "A,B\n10,20")
        assert not page.locator("#columns input:checked").count()
        assert page.is_disabled("#download") and page.is_disabled("#project")
        page.click("#all")
        page.fill("#source", 'A,B\n"open')
        assert page.is_disabled("#download") and page.is_disabled("#project")
        assert "quoted" in page.inner_text("#status")
        page.fill("#source", "Code,Value\n001," + "W" * 170 + "\n002,End")
        ready(page)
        wrapped = inspect_pdf(download(page, "download", "wrapped.pdf"), LETTER_WIDE)
        assert len(wrapped) == 1 and "001" + "W" * 170 + "002End" in wrapped[0]
        page.fill("#source", "Code,A,B,C,D,E,F,G,H,I,J,K,L,M,N,O\n" +
                  ("001," + ",".join(["1"] * 15) + "\n") * 200)
        page.wait_for_selector("#status[data-state=error]")
        assert "24 pages" in page.inner_text("#status")
        assert page.is_disabled("#download") and page.is_disabled("#project")
        for invalid in (b"\xff", b"0" * (1024 * 1024 + 1)):
            page.set_input_files("#file", {"name": "invalid.csv", "mimeType": "text/csv", "buffer": invalid})
            page.wait_for_selector("#status[data-state=error]")
            assert page.is_disabled("#download") and page.is_disabled("#project")
        page.click("#clear")
        assert page.input_value("#source") == "" and page.is_disabled("#download")
        page.select_option("#orientation", "auto")
        page.click('[data-theme="ink"]')
        page.check("#compact")
        rows = ["Key;" + ";".join(f"Col{i}" for i in range(1, 10))]
        for i in range(39):
            rows.append(f"ID-{i:03};" + ";".join(f"z{i:02}h{c}" for c in range(1, 10)))
        page.set_input_files("#file", {"name": PRIVATE + ".csv", "mimeType": "text/csv",
                                        "buffer": "\r\n".join(rows).encode("utf-8-sig")})
        ready(page)
        assert "semicolon" in page.inner_text("#size") and page.is_visible("#bands")
        page.click("#next")
        assert page.inner_text("#pages").startswith("2 / ")
        page.click("#fit")
        assert page.locator("#canvas").evaluate("el => el.scrollHeight > el.clientHeight")
        page.click("#fit")
        page.click("#prev")
        wide = download(page, "download", "wide.pdf")
        texts = inspect_pdf(wide, LETTER_WIDE)
        assert len(texts) >= 4 and len(texts) % 2 == 0
        for i, text in enumerate(texts):
            assert ("KeyCol1Col2Col3Col4Col5Col6" if i < len(texts) // 2 else "KeyCol7Col8Col9") in text
            assert f"{i + 1}/{len(texts)}" in text
        combined = "".join(texts)
        for i in range(39):
            assert combined.count(f"ID-{i:03}") == 2
            assert all(combined.count(f"z{i:02}h{c}") == 1 for c in range(1, 10))
        print("Verified rejection, recovery, navigation, repeated headings and every wide-table cell", flush=True)

        mobile = new_page(chrome, 390, 844)
        mobile.screenshot(path=out / "mobile.png")
        mobile.click("#preview")
        mobile.wait_for_selector("#sheet:visible")
        mobile.screenshot(path=out / "mobile-preview.png")
        assert download(mobile, "download", "mobile.pdf").read_bytes() == sample.read_bytes()
        for width in (320, 375, 600, 800, 801, 1024):
            mobile.set_viewport_size({"width": width, "height": 820})
            if width <= 800:
                mobile.click("#edit")
                assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                mobile.click("#preview")
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        check_hidden_columns(page, base + "csv/")
        chrome.close()

    assert not problems and not errors, (problems, errors)
    assert {"fullbleed/engine.wasm", "csv/app.js", "csv/table.mjs", "csv/csv-reader.mjs"} <= observed
    with tempfile.TemporaryDirectory(prefix="fullbleed-csv-test-") as folder:
        package_files(Path(folder))
        project(demo_zip, Path(folder), "sample", sample_text, args.node, A4)
        project(custom_zip, Path(folder), "custom", custom_text, args.node, LETTER_WIDE)
    record = {"url": base + "csv/" if args.url else "local", "requests": sorted(observed),
              "unexpectedRequests": problems, "pageErrors": errors, "nodeMatchesBrowser": ["sample", "custom"],
              "pythonMatchesTextAndSize": ["sample", "custom"], "updatedCSV": ["node", "python"],
              "rows": 39, "columns": 10, "widePages": len(texts),
              "files": {f.name: sha256(f.read_bytes()).hexdigest() for f in out.iterdir() if f.is_file()}}
    (out / "verification.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")
    print("Verified requests, mobile layout and reruns of both projects including fresh data", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=EDITOR / "output/site")
    parser.add_argument("--out", type=Path, default=EDITOR / "output/checks/csv")
    parser.add_argument("--node", default="node")
    parser.add_argument("--url", help="Published editor root ending in /, without csv/")
    args = parser.parse_args()
    with nullcontext(args.url) if args.url else local_site(args.site.resolve()) as address:
        verify(args, address)
