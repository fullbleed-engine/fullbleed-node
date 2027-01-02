# SPDX-License-Identifier: MIT
"""Build the downloadable project and verify the exact PDFs the browser saves."""
import json
import shutil
import zipfile
from contextlib import contextmanager
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Thread

import pypdfium2 as pdfium
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / "markdown/output"
SITE = OUTPUT / "site/merge"
CHECKS = OUTPUT / "checks/merge"
PROJECT = (
    ".gitignore", "LICENSE", "README.md", "app.js", "build.mjs", "cover.mjs",
    "index.html", "join-worker.js", "mark.svg", "merge.mjs", "merge.test.mjs",
    "package.json", "package-lock.json", "sample.mjs", "selection.mjs", "style.css",
)


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextmanager
def serve():
    handler = partial(Handler, directory=str(SITE.parent))
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}/merge/"
        finally:
            server.shutdown()
            thread.join()


def assemble():
    CHECKS.mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "site", SITE, dirs_exist_ok=True)
    path = SITE / "merge-project.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name in PROJECT:
            archive.writestr(zipfile.ZipInfo(name), (ROOT / name).read_bytes(),
                             compress_type=zipfile.ZIP_DEFLATED)
    with Image.open(SITE / "preview.png") as preview:
        assert preview.size == (1200, 630)
        assert len(preview.getcolors(1200000)) > 150
    return path.read_bytes()


def read(data):
    return PdfReader(BytesIO(data), strict=True)


def texts(doc):
    return [" ".join(page.extract_text().split()) for page in doc.pages]


def links(doc, starts):
    annotations = doc.pages[0]["/Annots"]
    assert len(annotations) == len(starts)
    top = 792
    for ref, start in zip(annotations, starts):
        link = ref.get_object()
        assert link["/Subtype"] == "/Link"
        assert "/A" not in link
        dest = link["/Dest"]
        assert dest[0].idnum == doc.pages[start - 1].indirect_reference.idnum
        assert dest[1] == "/Fit"
        x0, y0, x1, y1 = link["/Rect"]
        assert 0 <= x0 < x1 <= 612 and 0 < y0 < y1 <= top
        top = y0


def paint(data, out=None):
    result = []
    with pdfium.PdfDocument(data) as pdf:
        for i in range(len(pdf)):
            page = pdf[i]
            image = page.render(scale=1)
            pixels = image.to_pil().convert("RGB")
            low, high = pixels.convert("L").getextrema()
            assert high - low > 50
            result.append((pixels.size, sha256(pixels.tobytes()).hexdigest()))
            if out:
                pixels.save(out / f"page-{i+1}.png")
            image.close()
            page.close()
    return result


def fixture(files):
    original = [image for data in files for image in paint(data)]
    assert [size for size, _ in original] == [(612, 792), (612, 792), (612, 432), (612, 792)]
    sample = (SITE / "sample.pdf").read_bytes()
    assert paint(sample)[1:] == original
    doc = read(sample)
    links(doc, [2, 4, 5])
    assert doc.metadata.title == "Pacific Headlands"
    return original


def password_pdf():
    doc = PdfWriter()
    doc.add_blank_page(100, 100)
    doc.encrypt("test")
    out = BytesIO()
    doc.write(out)
    return out.getvalue()


def check(browser, address, archive, files, original, out):
    out.mkdir(parents=True, exist_ok=True)
    hashes, errors, requests = {}, [], []
    with sync_playwright() as pw:
        app = (pw.chromium.launch(channel="chrome") if browser == "chrome"
               else getattr(pw, browser).launch())
        page = app.new_page(accept_downloads=True, viewport={"width": 1376, "height": 985})
        page.set_default_timeout(55000)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: requests.append((r.method, r.url)))
        page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
        page.goto(address, wait_until="domcontentloaded")
        download = page.locator("#download")
        error = page.locator("#error")

        def ready(n, total):
            expect(page.locator("#page")).to_have_text(f"{n} / {total}", timeout=55000)
            page.locator("#paper:visible").wait_for()
            assert error.is_hidden(), error.inner_text()
            assert download.get_attribute("href").startswith("blob:")

        def take(name, selector="#download"):
            with page.expect_download() as capture:
                page.locator(selector).click()
            capture.value.save_as(out / name)
            data = (out / name).read_bytes()
            hashes[name] = sha256(data).hexdigest()
            return data

        def invalid(message):
            expect(error).to_contain_text(message, timeout=25000)
            assert download.get_attribute("href") is None
            assert page.locator("#paper").is_hidden()

        def upload(name, data):
            page.locator("#files").set_input_files(
                {"name": name, "mimeType": "application/pdf", "buffer": data})

        ready(1, 5)
        page.screenshot(path=out / "editor.png")
        assert take("project.zip", "#zip") == archive
        sample = take("guide.pdf")
        doc = read(sample)
        assert texts(doc) == texts(read((SITE / "sample.pdf").read_bytes()))
        assert paint(sample, out)[1:] == original
        links(doc, [2, 4, 5])
        page.get_by_role("button", name="Open Route map, page 4").click()
        ready(4, 5)
        assert page.locator("#canvas").evaluate("c => c.width > c.height")
        page.locator("#next").click()
        ready(5, 5)
        page.locator("#prev").click()
        ready(4, 5)
        page.locator("#first").click()
        ready(1, 5)

        page.locator(".up").nth(1).click()
        page.locator(".range").nth(1).fill("2, 2")
        invalid("appears twice")
        page.locator(".range").nth(1).fill("3")
        invalid("from 1 to 2")
        page.locator(".range").nth(1).fill("2-1")
        page.locator("#title").fill("Spring survey")
        page.locator("#title").fill("Report <1> & notes")
        page.locator(".section").first.fill("The <map>")
        page.select_option("#style", "minimal")
        ready(1, 5)
        updated = take("low-ink.pdf")
        doc = read(updated)
        links(doc, [2, 3, 5])
        assert doc.metadata.title == "Report <1> & notes"
        assert "The <map>" in texts(doc)[0] and "DOCUMENT INDEX" in texts(doc)[0]
        assert paint(updated)[1:] == [original[i] for i in [2, 1, 0, 3]]

        page.locator("#indexed").uncheck()
        ready(1, 4)
        plain = take("plain.pdf")
        assert paint(plain) == [original[i] for i in [2, 1, 0, 3]]
        assert all(not p.get("/Annots") for p in read(plain).pages)

        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 845})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        upload("private-trip.pdf", files[0])
        ready(1, 2)
        assert page.locator(".file").count() == 1
        page.locator(".range").fill("2")
        ready(1, 1)
        assert paint(take("one.pdf")) == [original[1]]
        page.evaluate("""bytes => {
          const data = new DataTransfer();
          data.items.add(new File([new Uint8Array(bytes)], "map.pdf", {type: "application/pdf"}));
          for (const type of ["dragover", "drop"]) {
            document.body.dispatchEvent(new DragEvent(type, {dataTransfer: data, bubbles: true}));
          }
        }""", list(files[1]))
        expect(page.locator(".file")).to_have_count(2, timeout=25000)
        assert "map.pdf" in page.locator(".filename").last.inner_text()
        ready(1, 2)
        page.locator(".down").first.click()
        ready(1, 2)
        page.locator("#indexed").check()
        ready(1, 3)
        page.screenshot(path=out / "mobile.png", full_page=True)
        custom = take("custom.pdf")
        assert paint(custom)[1:] == [original[2], original[1]]
        links(read(custom), [2, 3])
        page.locator(".remove").first.click()
        ready(1, 2)
        upload("wrong.pdf", b"invalid bytes")
        invalid("Choose a PDF")
        upload("locked.pdf", password_pdf())
        invalid("password")
        assert page.locator(".file").count() == 1
        page.locator("#clear").click()
        assert download.get_attribute("href") is None
        page.locator("#sample").click()
        ready(1, 5)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        assert not errors, errors
        assert all(method == "GET" and url.startswith((address, "blob:", "data:"))
                   and "private-trip" not in url for method, url in requests), requests
        app.close()
    (out / "hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf8")
    print(browser, "verified", len(hashes), "downloads and", len(requests), "local requests", flush=True)


def main():
    archive = assemble()
    files = [(SITE / name).read_bytes() for name in ("trail.pdf", "map.pdf", "journal.pdf")]
    original = fixture(files)
    with serve() as address:
        for browser in ("chrome", "firefox", "webkit"):
            check(browser, address, archive, files, original, CHECKS / browser)


if __name__ == "__main__":
    main()
