"""Drive real browsers, then feed each downloaded source to the published Node CLI."""
import argparse
from contextlib import nullcontext
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader
import pypdfium2 as pdfium

from build import PIN, ROOT
from check import package_files
from serve import SITE, local_site


def ready(page):
    expect(page.locator("#status")).to_have_text("Ready", timeout=60_000)
    expect(page.locator("#pdf")).to_be_enabled()
    page.locator("#page").evaluate("image => image.decode()")


def download(page, button, path):
    with page.expect_download() as result:
        page.locator(button).click()
    assert result.value.suggested_filename == path.name
    result.value.save_as(path)


def compare(page, label, evidence, installed, expected):
    ready(page)
    work = evidence / label
    work.mkdir(exist_ok=True)
    pdf = work / "document.pdf"
    source = work / "document.txt"
    download(page, "#save", source)
    download(page, "#pdf", pdf)
    assert source.read_bytes().decode() == page.locator("#source").input_value()
    doc = PdfReader(pdf)
    assert len(doc.pages) == len(expected)
    for sheet, words in zip(doc.pages, expected):
        text = " ".join(sheet.extract_text().split())
        assert all(word in text for word in words), text
        assert "Screen copy" not in text
    with pdfium.PdfDocument(pdf) as rendered:
        for number, sheet in enumerate(rendered):
            image = sheet.render(scale=1.5).to_pil()
            image.save(work / f"page-{number + 1}.png")
            if label == "pass":
                assert image.size == (810, 540)
                assert image.getpixel((12, 12))[:3] == (255, 212, 77)
                assert image.getpixel((12, 520))[:3] == (38, 27, 55)

    # Validate the displayed command, but never execute text from the web page.
    args = ["render", "document.txt", "--tailwind", "-o", "document.pdf"]
    assert page.locator("#cmd").inner_text().split() == ["npx", "fullbleed@" + PIN[0], *args]
    dest = installed / evidence.name / label
    dest.mkdir(parents=True)
    (dest / "document.txt").write_bytes(source.read_bytes())
    cli = installed / "node_modules/fullbleed/src/cli.cjs"
    subprocess.run(["node", cli, *args], cwd=dest, check=True, timeout=60)
    assert pdf.read_bytes() == (dest / "document.pdf").read_bytes(), label
    return sha256(pdf.read_bytes()).hexdigest()


def verify(browser, base, out, installed):
    out.mkdir(exist_ok=True, parents=True)
    context = browser.new_context(viewport={"width": 1380, "height": 950})
    requests, errors = [], []
    context.on("request", lambda r: requests.append((r.method, r.url))
               if not r.url.startswith(("blob:", "data:")) else None)
    page = context.new_page()
    page.set_default_timeout(60_000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(base + "tailwind/", timeout=90_000)
    hashes = {}
    hashes["pass"] = compare(page, "pass", out, installed, [["Sound", "Matter", "ADMIT ONE"]])
    page.screenshot(path=out / "desktop.png", timeout=90_000)
    source = page.locator("#source")
    original = source.input_value()
    source.fill(original.replace("Sound", "First"))
    expect(page.locator("#pdf")).to_be_disabled()
    source.fill(original.replace("Sound", "Late"))
    hashes["edited"] = compare(page, "edited", out, installed, [["Late", "Matter"]])
    page.select_option("#sample", "slip")
    hashes["slip"] = compare(page, "slip", out, installed, [["Packing slip", "Order 1042", "Graphite pencil"]])
    page.select_option("#sample", "pass")
    assert source.input_value() == original.replace("Sound", "Late")
    page.select_option("#sample", "own")
    expect(page.locator("#pdf")).to_be_disabled()
    expect(page.locator("#status")).to_have_text("Empty")
    expect(page.locator("#page")).to_be_hidden()
    source.fill("x" * 131073)
    expect(page.locator("#status")).to_have_text("Too large")
    expect(page.locator("#pdf")).to_be_disabled()
    source.fill('<div class="' + "x" * 513 + '">Overlong class</div>')
    expect(page.locator("#status")).to_have_text("Check source", timeout=30_000)
    expect(page.locator("#message")).to_contain_text("512")
    expect(page.locator("#pdf")).to_be_disabled()

    source.fill('<p style="break-after:page">Next</p>' * 11)
    expect(page.locator("#status")).to_have_text("Check source", timeout=45_000)
    expect(page.locator("#pdf")).to_be_disabled()

    content = """<style>@page { size: 5in 3in; margin: 16px }</style>
<script>document.title = 'ran script'</script>
<link rel="stylesheet" href="https://example.invalid/user.css">
<h1 class="font-serif text-3xl">Imported report</h1>
<p class="print:hidden">Screen copy</p>
<p style="break-before:page">Second sheet</p>"""
    file = page.locator("#file")
    file.set_input_files({"name": "notes.html", "mimeType": "text/html", "buffer": content.encode()})
    expect(source).to_have_value(content)
    hashes["import"] = compare(page, "import", out, installed, [["Imported report"], ["Second sheet"]])
    assert page.title().startswith("Tailwind CSS to PDF")
    expect(page.locator("#number")).to_have_text("Page 1 of 2")
    page.locator("#next").click()
    expect(page.locator("#number")).to_have_text("Page 2 of 2")
    expect(page.locator("#next")).to_be_disabled()
    page.locator("#prev").click()
    expect(page.locator("#number")).to_have_text("Page 1 of 2")
    file.set_input_files({"name": "invalid.html", "mimeType": "text/html", "buffer": b"\xff"})
    expect(page.locator("#fileError")).to_be_visible()
    expect(source).to_have_value(content)
    file.set_input_files(out / "pass/document.txt")
    expect(source).to_have_value(original)
    page.locator("#undo").click()
    expect(source).to_have_value(content)
    ready(page)
    page.set_viewport_size({"width": 360, "height": 820})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.screenshot(path=out / "mobile.png", timeout=90_000)

    allowed = {("GET", base + "tailwind/" + name.relative_to(SITE / "tailwind").as_posix())
               for name in (SITE / "tailwind").rglob("*") if name.is_file()}
    # The client pins worker, font and engine requests to the package version.
    allowed |= {("GET", url + "?v=" + PIN[0]) for _, url in allowed
                if url.endswith(("worker.js", ".ttf", ".wasm"))}
    allowed.update({("GET", base + "tailwind/"), ("GET", base + "icon.svg")})
    assert not errors, errors
    assert set(requests) <= allowed, set(requests) - allowed
    context.close()
    (out / "report.json").write_text(json.dumps({"pdf": hashes, "requests": sorted(set(requests))}, indent=2))
    print(out.name, hashes, flush=True)
    return hashes


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", help="Deployed site root, including the trailing slash")
    parser.add_argument("--browser", choices=["chrome", "firefox", "webkit"], action="append")
    parser.add_argument("--out", type=Path, default=SITE.parent / "checks/tailwind")
    args = parser.parse_args()
    site = nullcontext(args.url) if args.url else local_site(SITE)
    with site as base, TemporaryDirectory() as temp, sync_playwright() as pw:
        installed = Path(temp)
        package_files(installed, {"fullbleed": PIN})
        reference = None
        for name in args.browser or ["chrome", "firefox", "webkit"]:
            browser = pw.chromium.launch(channel="chrome") if name == "chrome" else getattr(pw, name).launch()
            hashes = verify(browser, base, args.out / name, installed)
            browser.close()
            if reference is not None:
                assert hashes == reference
            reference = hashes
