"""Exercise the real photo editor, inspect the files and rerun both exported programs."""
from __future__ import annotations

import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
import pypdfium2

ROOT = Path(__file__).resolve().parent
EDITOR = ROOT.parent / "markdown"
sys.path.insert(0, str(EDITOR))
from check import PACKAGES, package_files  # The same checksum-pinned registry packages as the Markdown tests.

PRIVATE = "private-trip-2751"
A4 = (595.276, 841.89)
LETTER_WIDE = (792, 612)


def fixture(i):
    canvas = Image.new("RGBA", (240, 120), [(226, 58, 44), (0, 118, 165), (255, 186, 54)][i])
    canvas.paste((20, 38, 42), (0, 0, 64, 120))
    output = BytesIO()
    if i == 1:
        canvas.paste((0, 0, 0, 0), (210, 22, 231, 74))
        canvas.save(output, "PNG")
        media, ext = "image/png", ".png"
    else:
        meta = Image.Exif()
        meta[270] = PRIVATE
        meta[274] = 6 if i == 0 else 1
        canvas.convert("RGB").save(output, "JPEG", exif=meta, quality=98)
        media, ext = "image/jpeg", ".jpg"
    return {"name": PRIVATE + str(i) + ext, "mimeType": media, "buffer": output.getvalue()}


def inspect_pdf(path, size, counts):
    raw = path.read_bytes()
    assert PRIVATE.encode() not in raw
    pdf = PdfReader(BytesIO(raw))
    assert len(pdf.pages) == len(counts), (path, len(pdf.pages))
    texts = []
    for page, count in zip(pdf.pages, counts):
        assert abs(float(page.mediabox.width) - size[0]) < 0.1
        assert abs(float(page.mediabox.height) - size[1]) < 0.1
        # The engine shares the image resource dictionary between pages.
        # Count actual image paints, including repeated uses of the same asset.
        resources = page["/Resources"]["/XObject"]
        paints = [args[0] for args, op in page.get_contents().operations
                  if op == b"Do" and resources[args[0]]["/Subtype"] == "/Image"]
        assert len(paints) == count, (path, paints, count)
        texts.append(" ".join(page.extract_text().split()))
    # Inspect the PDF independently of the renderer-provided preview.
    with pypdfium2.PdfDocument(raw) as doc:
        for i in range(len(doc)):
            image = doc[i].render(scale=1.25).to_pil()
            assert sum(max(channel) - min(channel) for channel in image.getextrema()) > 100
            image.save(path.with_name(f"{path.stem}-{i + 1}.png"))
    return texts


def project(archive, folder, name, expected, node, sample):
    destination = folder / name
    destination.mkdir()
    frames = {f"assets/frame-{i:02}.jpg" for i in range(1, 7 if sample else 4)}
    allowed = frames | {"sheet.html", "print.css", "render.mjs", "render.py", "START.md",
                        "package.json", "LICENSE", "DMSerifDisplay-Regular.ttf", "DMSerifDisplay-OFL.txt"}
    if sample:
        allowed.add("sample-credits.json")
    with ZipFile(archive) as z:
        assert len(z.namelist()) == len(allowed) and set(z.namelist()) == allowed
        assert not z.testzip()
        assert json.loads(z.read("package.json"))["dependencies"] == {"fullbleed": PACKAGES["fullbleed"][0]}
        for filename in allowed:
            data = z.read(filename)
            assert PRIVATE.encode() not in data
            if filename in ("render.py", "render.mjs"):
                assert data == (ROOT / filename).read_text(encoding="utf8").encode()
            if filename in frames:
                im = Image.open(BytesIO(data))
                assert im.format == "JPEG" and not im.getexif()
            target = destination / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as f:
                f.write(data)
        if not sample:
            assert b"Blue &amp; &lt;sea&gt;" in z.read("sheet.html")
            assert b"Antibes" not in z.read("sheet.html")
            blue = Image.open(BytesIO(z.read("assets/frame-01.jpg")))
            red = Image.open(BytesIO(z.read("assets/frame-02.jpg")))
            assert blue.getpixel((blue.width // 2, blue.height // 2))[2] > 145
            assert red.getpixel((red.width // 2, red.height // 2))[0] > 210
            # The first original is landscape with a left bar. EXIF turns it
            # clockwise, and the manual rotation moves that bar to the right.
            assert red.getpixel((int(red.width * .85), red.height // 2))[0] < 60
            assert red.getpixel((int(red.width * .15), red.height // 2))[0] > 210
    subprocess.run([node, "render.mjs"], check=True, cwd=destination, timeout=150)
    assert (destination / "sheet-node.pdf").read_bytes() == archive.with_suffix(".pdf").read_bytes()
    subprocess.run([sys.executable, "-I", "-B", "render.py"], check=True, cwd=destination, timeout=90)
    py = destination / "sheet-python.pdf"
    texts = inspect_pdf(py, A4 if sample else LETTER_WIDE, [6] if sample else [2, 1])
    assert texts == expected, (texts, expected)
    archive.with_name(name + "-python.pdf").write_bytes(py.read_bytes())


def verify(args):
    if not __debug__:
        raise RuntimeError("Enable assertions")
    out, site = args.out, args.site.resolve(strict=True)
    out.mkdir(parents=True)
    base = args.url or "http://127.0.0.1:39130/fullbleed-node/"
    root = urlsplit(base)
    assert base.endswith("/")
    observed, problems, errors = set(), [], []
    content = {".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html; charset=utf-8",
               ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
               ".wasm": "application/wasm", ".ttf": "font/ttf"}
    allowed = {p.relative_to(site).as_posix() for p in site.rglob("*") if p.is_file()
               and p.relative_to(site).parts[0] in ("photos", "fullbleed", "zip-store.js", "icon.svg")}

    def route(request_route):
        req = request_route.request
        parts = urlsplit(req.url)
        name = parts.path.removeprefix(root.path)
        if name == "photos/":
            name = "photos/index.html"
        if (req.method != "GET" or parts.netloc != root.netloc or parts.scheme != root.scheme
                or not parts.path.startswith(root.path) or parts.query not in ("", "v=" + PACKAGES["fullbleed"][0])
                or req.post_data is not None or name not in allowed):
            problems.append((req.method, parts.path[:75]))
            request_route.abort()
            return
        observed.add(name)
        if args.url:
            request_route.continue_()
        else:
            request_route.fulfill(body=(site / name).read_bytes(), content_type=content[Path(name).suffix])

    def ready(page):
        page.wait_for_selector("#status[data-state=ready], #status[data-state=error]")
        state = page.locator("#status").get_attribute("data-state")
        assert state == "ready", page.text_content("#status")
        assert page.is_enabled("#download") and page.is_enabled("#project")

    def new_page(browser, width, height):
        ctx = browser.new_context(viewport={"width": width, "height": height},
                                  accept_downloads=True, service_workers="block")
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.set_default_timeout(125_000)
        page.on("pageerror", lambda error: errors.append(str(error)[:120]))
        assert page.goto(base + "photos/", wait_until="domcontentloaded").status == 200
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
        demo_text = inspect_pdf(sample, A4, [6])
        assert "Coast & country" in demo_text[0] and "Van Gogh" in demo_text[0]
        assert "Boudin" in demo_text[0] and "Monet / Antibes" in demo_text[0]
        print("Starter download passed", flush=True)

        files = [fixture(i) for i in range(3)]
        page.set_input_files("#files", files)
        page.wait_for_selector("#items:not([inert]) li:nth-child(3):last-child input:enabled, #notice:visible", timeout=12000)
        assert page.locator("#items li").count() == 3, page.text_content("#notice")
        assert page.input_value("#fit") == "fit" and not page.input_value("#title")
        page.fill("#title", "A new edition")
        page.fill('[aria-label="Caption 1"]', "Red ink")
        page.fill('[aria-label="Caption 2"]', "Blue & <sea>")
        page.fill('[aria-label="Caption 3"]', "Ochre")
        page.click('[aria-label="Rotate photo 1"]')
        page.click('[aria-label="Move photo 2 up"]')
        page.click('[data-count="2"]')
        page.select_option("#paper", "Letter")
        page.select_option("#orientation", "landscape")
        page.select_option("#theme", "dark")
        page.select_option("#quality", "compact")
        assert page.is_disabled("#download") and page.is_disabled("#project")
        ready(page)
        page.screenshot(path=out / "custom.png")
        page.click("#next")
        assert page.text_content("#counter") == "2 / 2"
        page.click("#zoom")
        assert page.get_attribute("#zoom", "aria-pressed") == "true"
        page.click("#zoom")
        custom = download(page, "download", "custom.pdf")
        custom_zip = download(page, "project", "custom.zip")
        custom_text = inspect_pdf(custom, LETTER_WIDE, [2, 1])
        assert "Blue & <sea>" in custom_text[0] and "Red ink" in custom_text[0]
        assert "Ochre" in custom_text[1] and "Antibes" not in " ".join(custom_text)
        print("Custom sheet, EXIF, reordering and pagination passed", flush=True)

        page.set_input_files("#files", {"name": "bad.png", "mimeType": "image/png", "buffer": b"not an image"})
        page.wait_for_selector("#notice:has-text('readable JPEG')")
        assert page.locator("#items li").count() == 3
        page.set_input_files("#files", files * 4)
        page.wait_for_selector("#notice:has-text('up to 12')")
        assert page.locator("#items li").count() == 3
        page.click('[aria-label="Remove photo 1"]')
        page.select_option("#labels", "none")
        page.fill("#title", "")
        page.click('[data-count="1"]')
        ready(page)
        plain = download(page, "download", "plain.pdf")
        assert inspect_pdf(plain, LETTER_WIDE, [1, 1]) == ["", ""]
        page.once("dialog", lambda dialog: dialog.accept())
        page.click("#clear")
        assert page.is_disabled("#project") and page.is_disabled("#download")
        page.set_input_files("#files", files[0])
        ready(page)
        assert page.text_content("#counter") == "1 / 1"
        print("Invalid inputs, image-only pages and recovery passed", flush=True)
        # A repeated photo still needs its own frame on the sheet. This also
        # checks that adding a second batch leaves the first photo in place.
        page.click('[data-count="4"]')
        page.select_option("#labels", "numbers")
        page.set_input_files("#files", (files * 4)[1:])
        page.wait_for_selector("#items:not([inert]) li:nth-child(12)")
        ready(page)
        assert page.is_disabled("#add")
        full = download(page, "download", "twelve.pdf")
        numbered = inspect_pdf(full, LETTER_WIDE, [4, 4, 4])
        assert ["".join(text.split()) for text in numbered] == ["01020304", "05060708", "09101112"]
        print("Twelve frames and numbering across three pages passed", flush=True)
        mobile = new_page(chrome, 390, 844)
        mobile.screenshot(path=out / "mobile.png")
        mobile.click('#strip button:first-child')
        mobile.wait_for_selector("#sheet:visible")
        mobile.screenshot(path=out / "mobile-proof.png")
        assert download(mobile, "download", "mobile.pdf").read_bytes() == sample.read_bytes()
        for width in (320, 375, 600, 800, 801, 1024):
            mobile.set_viewport_size({"width": width, "height": 820})
            if width <= 800:
                mobile.click("#edit")
                assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
                mobile.click("#preview")
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        chrome.close()
    assert not problems and not errors, (problems, errors)
    assert {"fullbleed/engine.wasm", "photos/app.js", "photos/layout.mjs"} <= observed

    with tempfile.TemporaryDirectory(prefix="fullbleed-photo-verification-") as folder:
        package_files(Path(folder))
        project(demo_zip, Path(folder), "sample", demo_text, args.node, True)
        project(custom_zip, Path(folder), "custom", custom_text, args.node, False)
    record = {"url": base + "photos/" if args.url else "local", "requests": sorted(observed),
              "unexpectedRequests": problems, "pageErrors": errors, "nodeMatchesBrowser": ["sample", "custom"],
              "pythonMatchesTextAndImageCount": ["sample", "custom"],
              "files": {f.name: sha256(f.read_bytes()).hexdigest() for f in out.iterdir() if f.is_file()}}
    (out / "verification.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf8")
    print("Verified requests, previews, mobile layout and both runners for both projects", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=EDITOR / "output/site")
    parser.add_argument("--out", type=Path, default=EDITOR / "output/checks/photos")
    parser.add_argument("--node", default="node")
    parser.add_argument("--url", help="Published editor root ending in /, without photos/")
    verify(parser.parse_args())
