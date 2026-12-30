"""Exercise the assembled Tiptap starter with its installed Node and browser packages."""
import argparse
from contextlib import nullcontext
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import sys
from zipfile import ZipFile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
MARKDOWN = ROOT.parent / "markdown"
sys.path.insert(0, str(MARKDOWN))
from serve import local_site  # noqa: E402

SITE = MARKDOWN / "output/site"
PUBLIC = "https://fullbleed-engine.github.io/fullbleed-node/"
PROJECT = {
    "README.md", "LICENSE", ".gitignore", "index.html", "main.jsx", "editor.mjs", "style.css",
    "print.mjs", "garden.json", "public/garden.png", "public/mark.svg",
    "package.json", "package-lock.json", "licenses.mjs",
}


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def exercise(browser, site, folder):
    url = site + "tiptap/"
    errors, external = [], []
    page = browser.new_page(viewport={"width": 1320, "height": 960}, accept_downloads=True)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("request", lambda r: None if r.url.startswith((url, "blob:", "data:")) else external.append(r.url))
    page.goto(url)
    button = page.get_by_role("button", name="Download PDF")
    title = page.locator(".tiptap h1")
    preview = page.locator(".sheet img")

    def ready():
        expect(preview).to_be_visible(timeout=40000)
        expect(button).to_be_enabled(timeout=10000)

    def download(control, name, dest):
        with page.expect_download(timeout=40000) as result:
            control.click()
        assert result.value.suggested_filename == name
        path = folder / dest
        result.value.save_as(path)
        return path

    ready()
    first = download(button, "notes.pdf", "original.pdf")
    assert digest(first) == digest(SITE / "tiptap/garden.pdf")
    sheet, = PdfReader(first).pages
    assert "Moonflower arch" in sheet.extract_text() and len(sheet.images) == 1
    title.click()
    page.keyboard.press("End")
    page.keyboard.type(" tour")
    page.locator("input[type=checkbox]").last.check()
    ready()
    draft = download(page.get_by_text("Save JSON", exact=True), "draft.json", "draft.json")
    revised = download(button, "notes.pdf", "edited.pdf")
    text = " ".join(PdfReader(revised).pages[0].extract_text().split())
    assert "garden tour" in text and "[x] Leave six" in text
    # Replay the saved edit with the same installed npm version in Node.js.
    with TemporaryDirectory() as temporary:
        replay = Path(temporary) / "reprint"
        subprocess.run(["node", "print.mjs", str(draft), str(replay)], cwd=ROOT, check=True, timeout=90)
        assert digest(replay.with_suffix(".pdf")) == digest(revised) != digest(first)
        (folder / "reprint.pdf").write_bytes(replay.with_suffix(".pdf").read_bytes())
        (folder / "reprint.png").write_bytes((replay.parent / "reprint-1.png").read_bytes())

    page.get_by_role("combobox", name="Style").select_option("studio")
    page.get_by_role("combobox", name="Paper").select_option("Letter")
    page.get_by_role("button", name="+ Page").click()
    ready()
    page.get_by_role("button", name="Next page").click()
    expect(preview).to_have_attribute("alt", "Printed draft, page 2 of 2")
    more = download(button, "notes.pdf", "letter.pdf")
    a, b = PdfReader(more).pages
    assert (int(a.mediabox.width), int(a.mediabox.height)) == (612, 792)
    assert "Field observations" not in a.extract_text() and "Field observations" in b.extract_text()

    starter = download(page.locator("a.starter"), "tiptap-starter.zip", "project.zip")
    with ZipFile(starter) as z:
        assert not z.testzip() and len(z.namelist()) == len(PROJECT) and set(z.namelist()) == PROJECT
        for name in PROJECT:
            assert z.read(name) == (ROOT / name).read_bytes(), name
    assert not external and not errors, (external, errors)
    for width in (320, 390, 768, 965, 1280):
        page.set_viewport_size({"width": width, "height": 840})
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth"), width
    page.close()
    return dict(pdf=digest(first), edited=digest(revised), letter=digest(more), zip=digest(starter))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chrome", "firefox", "webkit"), default="chrome")
    parser.add_argument("--public", action="store_true")
    args = parser.parse_args()
    prefix = "public-" if args.public else ""
    folder = MARKDOWN / "output/checks" / ("tiptap-" + prefix + args.browser)
    folder.mkdir(exist_ok=True, parents=True)
    with (nullcontext(PUBLIC) if args.public else local_site(SITE)) as site, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome") if args.browser == "chrome" else getattr(pw, args.browser).launch()
        report = exercise(browser, site, folder)
        report.update(browser=args.browser, version=browser.version)
        browser.close()
    (folder / "checks.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
