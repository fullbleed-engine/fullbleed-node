# SPDX-License-Identifier: MIT
"""Check the static build, downloaded reports and local file handling."""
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
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader, PdfWriter

ROOT = Path(__file__).resolve().parent
OUTPUT = ROOT.parent / "markdown/output"
SITE = OUTPUT / "site/compare"
CHECKS = OUTPUT / "checks/compare"
PROJECT = (
    ".gitignore", "LICENSE", "README.md", "app.js", "build.mjs", "compare.js",
    "action.mjs", "action.yml", "check.mjs", "check.test.mjs",
    "compare.test.mjs", "estimate.js", "index.html", "mark.svg", "package.json",
    "package-lock.json", "pairing.js", "raster.js", "reader.js", "report.js", "sample.mjs", "style.css",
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
            yield f"http://127.0.0.1:{server.server_port}/compare/"
        finally:
            server.shutdown()
            thread.join()


def assemble():
    CHECKS.mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "site", SITE, dirs_exist_ok=True)
    archive = SITE / "compare-project.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
        for name in PROJECT:
            bundle.write(ROOT / name, name)
    return archive.read_bytes()


def text(data):
    return [" ".join(p.extract_text().split()) for p in PdfReader(BytesIO(data), strict=True).pages]


def blank(*sizes, locked=False):
    pdf = PdfWriter()
    for size in sizes:
        pdf.add_blank_page(*size)
    if locked:
        pdf.encrypt("example")
    data = BytesIO()
    pdf.write(data)
    return data.getvalue()


def check_report(data, out):
    pages = text(data)
    assert len(pages) == 3 and "2 of 3 pages changed" in pages[0]
    assert "Page 1" in pages[1] and "Page 3" in pages[2]
    for page in pages[1:]:
        assert 'A / ORIGINAL' in page and 'B / REVISION' in page
    with pdfium.PdfDocument(data) as pdf:
        for i in (1, 2):
            image = pdf[i].render(scale=1.5).to_pil().convert("RGB")
            assert image.size == (918, 1188)
            # Look inside the illustration. Its ink must survive the download.
            crop = image.crop((76, 270, 840, 742))
            assert sum(min(pixel) < 140 for pixel in crop.get_flattened_data()) > 2500
            assert any(b > r + 65 and b > g + 65 for r, g, b in crop.get_flattened_data())
            image.save(out / f"page-{i}.png")


def check(browser, address, out, archive, revision):
    out.mkdir(exist_ok=True, parents=True)
    requests, errors, hashes = [], [], {}
    with sync_playwright() as pw:
        app = (pw.chromium.launch(channel="chrome") if browser == "chrome"
               else getattr(pw, browser).launch())
        page = app.new_page(viewport={"width": 1366, "height": 940})
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("request", lambda r: requests.append((r.method, r.url)))
        page.set_default_timeout(45000)
        page.goto(address)
        report = page.locator("#report")

        def ready():
            page.locator("#example:enabled").wait_for()
            assert page.locator("#error").is_hidden(), page.locator("#error").inner_text()
            assert report.is_enabled(), page.locator("#message").inner_text()

        def take(selector, name):
            with page.expect_download() as item:
                page.locator(selector).click()
            item.value.save_as(out / name)
            data = (out / name).read_bytes()
            hashes[name] = sha256(data).hexdigest()
            return data

        def results(name, expected):
            ready()
            doc = json.loads(take("#json", name + ".json"))
            assert [p["status"] for p in doc["pages"]] == expected, doc["files"]
            for row in doc["pages"]:
                assert sum(box["pixels"] for box in row["areas"]) == row["changedPixels"]
            return doc

        def upload(index, data):
            page.locator(".slot input").nth(index).set_input_files(
                {"name": f"sample-{index}.pdf", "mimeType": "application/pdf", "buffer": data})
            page.locator("#example:enabled").wait_for()

        demo = results("estimate", ["Changed", "Same", "Changed"])
        assert demo["dpi"] == 108 and demo["tolerance"] == 16
        first, middle, last = demo["pages"]
        assert len(first["areas"]) >= 3 and middle["changedPixels"] == 0 and last["areas"]
        assert first["width"] == 864 and first["height"] == 594
        assert take('a[download]', "source.zip") == archive
        page.screenshot(path=out / "desktop.png", full_page=True)
        page.locator("#next").click()
        expect(page.locator("#position")).to_contain_text("Area 2")
        expect(page.locator("#marker")).to_be_visible()
        page.locator("#prev").click()
        page.locator('[data-mode="side"]').click()
        assert page.locator("#paper canvas").count() == 2
        page.locator('[data-mode="wipe"]').click()
        slider = page.locator("#paper input")
        slider.press("Home")
        expect(slider).to_have_value("0")
        slider.press("End")
        expect(slider).to_have_value("100")
        page.locator('[data-mode="changes"]').click()
        page.locator('#pages button[value="2"]').click()
        ready()
        expect(page.locator("#pageNumber")).to_have_text("Page 2 · Same")
        expect(page.locator("#detail")).to_be_hidden()
        page.locator('#pages button[value="3"]').click()
        ready()
        page.locator("#zoom").select_option("2")
        assert page.locator("#scroll").evaluate("node => node.scrollWidth > node.clientWidth")
        page.locator("#zoom").select_option("1")
        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=out / "mobile.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 940})
        check_report(take("#report", "comparison.pdf"), out)
        ready()
        page.locator("#tolerance").select_option("0")
        strict = results("strict", ["Changed", "Same", "Changed"])
        assert strict["pages"][0]["changedPixels"] >= first["changedPixels"]
        page.locator('#insert').click()
        shifted = ["Same", "Added", "Same", "Same"]
        proof = results("insert", shifted)
        assert proof["pairing"] == "content"
        assert [(p["originalPage"], p["revisionPage"]) for p in proof["pages"]] == [
            (1, 1), (None, 2), (2, 3), (3, 4)
        ]
        expect(page.locator("#message")).to_have_text("1 added · 3 unchanged")
        expect(page.locator("#pageNumber")).to_have_text("B · Page 2 · Added")
        page.screenshot(path=out / "insert.png", full_page=True)
        page.locator('#pages button[value="3"]').click()
        ready()
        expect(page.locator("#pageNumber")).to_have_text("A2 → B3 · Same")
        page.locator('[data-mode="side"]').click()
        expect(page.locator('#paper figcaption')).to_have_text(["A · Original · Page 2", "B · Revision · Page 3"])
        assert page.locator("#paper canvas").evaluate_all(
            "items => items[0].toDataURL() === items[1].toDataURL()")
        for width in (320, 390):
            page.set_viewport_size({"width": width, "height": 800})
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.screenshot(path=out / "insert-mobile.png", full_page=True)
        page.set_viewport_size({"width": 1366, "height": 940})
        pages = text(take("#report", "insert.pdf"))
        assert len(pages) == 2 and "1 added" in pages[0] and "B · Page 2" in pages[1]
        assert all(ref in pages[0] for ref in ("A2", "B3", "A3", "B4"))
        assert "A / ORIGINAL" not in pages[1] and "The whole page" in pages[1]
        with pdfium.PdfDocument((out / "insert.pdf").read_bytes()) as pdf:
            color = pdf[1].render().to_pil().convert("RGB")
            # Look for the clay swatch in the original colors, outside the markup used for edits.
            assert sum(r > 200 and 80 < g < 130 and b < 100 for r, g, b in color.get_flattened_data()) > 5000
        ready()
        page.locator('#pairing').select_option("number")
        fixed = results("number", ["Same", "Changed", "Changed", "Added"])
        assert fixed["pairing"] == "number"
        assert fixed["pages"][2]["revisionPage"] == fixed["pages"][2]["originalPage"] == 3
        page.locator('#pairing').select_option("content")
        assert results("again", shifted) == proof
        page.locator('#edit').click()
        assert "Color proof" in page.locator('#html').input_value()
        page.locator('#render').click()
        results("rendered", shifted)
        inserted = take("#save", "with-insert.pdf")
        assert len(text(inserted)) == 4 and "Color proof" in text(inserted)[1]
        upload(0, inserted)
        upload(1, revision)
        inverse = results("inverse", ["Changed", "Removed", "Same", "Changed"])
        assert inverse["pages"][1]["revisionPage"] is None
        assert inverse["pages"][3]["revisionPage"] == 3 and inverse["pages"][3]["changedPixels"]
        page.locator("#example").click()
        ready()
        page.locator("#edit").click()
        page.locator("#html").fill("")
        page.locator("#render").click()
        expect(page.locator("#editError")).to_be_visible()
        page.locator("#reset").click()
        page.locator("#render").click()
        ready()
        assert take("#save", "revision.pdf") == revision
        page.locator("#edit").click()
        page.locator("#html").fill("<h1>Revised amount 520</h1>")
        page.locator("#css").fill("@page {size: 8in 5.5in; margin: 30pt}")
        page.locator("#render").click()
        results("short", ["Changed", "Removed", "Removed"])
        assert text(take("#save", "custom.pdf")) == ["Revised amount 520"]

        page.locator("#clear").click()
        assert report.is_disabled() and page.locator("#pages button").count() == 0
        assert not page.locator("#html").input_value() and not page.locator("#css").input_value()
        upload(0, revision)
        assert report.is_disabled()
        upload(1, revision)
        results("identical", ["Same"] * 3)
        cover = text(take("#report", "identical.pdf"))
        assert len(cover) == 1 and "0 of 3 pages changed" in cover[0]

        size = (180, 240)
        upload(0, blank(size))
        upload(1, blank((181, 240), size))
        rows = results("sizes", ["Changed", "Added"])["pages"]
        assert rows[0]["sizeChanged"] and all(not r["changedPixels"] for r in rows)
        assert "Page 2" in text(take("#report", "blank.pdf"))[2]
        for data, message in [
            (b"invalid file", "Could not open"),
            (blank(size, locked=True), "Password"),
            (blank(*([size] * 26)), "25 pages"),
            (blank((8000, 12)), "too large"),
        ]:
            upload(1, data)
            expect(page.locator("#error")).to_contain_text(message)
            assert report.is_disabled() and page.locator("#json").is_disabled()
        page.locator("#example").click()
        assert results("restored", ["Changed", "Same", "Changed"]) == demo

        if browser == "chrome":
            upload(0, blank(size))
            upload(1, blank(*([size] * 25)))
            rows = results("limit", ["Same"] + ["Added"] * 24)["pages"]
            assert len(rows) == 25
            maximum = text(take("#report", "limit.pdf"))
            assert len(maximum) == 25 and "Page 25" in maximum[-1]
            page.locator("#tolerance").select_option("48")
            page.locator("#clear").click()
            assert report.is_disabled()
            page.locator("#example").click()
            ready()
            expect(page.locator("#message")).to_have_text("2 of 3 pages changed")
        assert not errors, errors
        assert all(method == "GET" and url.startswith((address, "blob:", "data:"))
                   for method, url in requests), requests
        app.close()
    (out / "hashes.json").write_text(json.dumps(hashes, indent=2) + "\n", encoding="utf8")
    print(browser, "verified", len(hashes), "downloads and", len(requests), "local requests", flush=True)


def main():
    archive = assemble()
    revision = (SITE / "revision.pdf").read_bytes()
    before = text((SITE / "original.pdf").read_bytes())
    after = text(revision)
    assert "120 copies" in before[0] and "180 copies" in after[0]
    assert before[1] == after[1] and "12 September" in before[2] and "18 September" in after[2]
    with serve() as address:
        for browser in ("chrome", "firefox", "webkit"):
            check(browser, address, CHECKS / browser, archive, revision)
    shutil.copyfile(CHECKS / "chrome" / "comparison.pdf", SITE / "price-report.pdf")
    for ext in ("json", "pdf"):
        shutil.copyfile(CHECKS / "chrome" / f"insert.{ext}", SITE / f"insert-report.{ext}")


if __name__ == "__main__":
    main()
