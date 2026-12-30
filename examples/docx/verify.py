"""Exercise local conversion and repeat the browser downloads with the exported Node project."""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from contextlib import nullcontext
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from zipfile import ZIP_DEFLATED, ZipFile

from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
MARKDOWN = ROOT.parent / "markdown"
sys.path.insert(0, str(MARKDOWN))
from serve import local_site  # noqa: E402

SITE = MARKDOWN / "output/site"
PUBLIC = "https://fullbleed-engine.github.io/fullbleed-node/"
SAMPLE = ROOT / "alder-island.docx"
PRIVATE = "CAY-0927"
PROJECT = {"package.json", "package-lock.json", "layout.mjs", "archive.mjs", "docx.mjs",
           "pictures.mjs", "xml.mjs", "render.mjs", "settings.json", "README.md", "LICENSE", SAMPLE.name}


def custom(path):
    # Change the sample's native XML. A page break separates two sections.
    with ZipFile(SAMPLE) as source, ZipFile(path, "w", ZIP_DEFLATED) as target:
        for name in source.namelist():
            data = source.read(name)
            if name == "word/document.xml":
                text = data.decode().replace("A day on Alder Island", PRIVATE + " &amp; friends")
                more = ('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
                        '<w:p><w:hyperlink><w:r><w:t>Chapter two</w:t></w:r></w:hyperlink></w:p>'
                        '<w:p><w:r><w:t>Meet us at the museum.</w:t></w:r></w:p>')
                assert text.count("<w:sectPr") == 1
                data = text.replace("<w:sectPr", more + "<w:sectPr").encode()
            target.writestr(name, data)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def pdf(path, edited=False):
    reader = PdfReader(path)
    assert len(reader.pages) == (2 if edited else 1)
    first = reader.pages[0]
    text = " ".join(first.extract_text().split())
    assert ("& friends" in text and PRIVATE in text) if edited else "A day on Alder Island" in text
    assert all(token in text for token in ("10:30", "Cedar Cove", "blue kiosk", "16:40")), text[:300]
    assert len(first.images) >= 1
    paper = [round(first.mediabox.width), round(first.mediabox.height)]
    assert paper == ([612, 792] if edited else [595, 842]), paper
    if edited:
        assert "Chapter two" not in text and "museum" in reader.pages[1].extract_text()
        assert not re.search(r"1\s*/\s*2", text)
    else:
        assert re.search(r"1\s*/\s*1", text)
    return digest(path)


def print_again(folder, starter, expected, original, edited=False):
    settings = (dict(theme="studio", size="compact", paper="Letter", numbers=False) if edited else
                dict(theme="atlas", size="regular", paper="A4", numbers=True))
    with ZipFile(starter) as z:
        assert set(z.namelist()) == PROJECT and len(z.namelist()) == len(PROJECT)
        assert json.loads(z.read("settings.json")) == settings
        for name in PROJECT:
            data = z.read(name)
            assert PRIVATE.encode() not in data
            if name != "settings.json":
                source = {"README.md": ROOT / "START.md", "LICENSE": ROOT.parents[1] / "LICENSE"}.get(name, ROOT / name)
                assert data == source.read_bytes(), name
            (folder / name).write_bytes(data)
    node = shutil.which("node")
    npm = [node, os.environ["npm_execpath"]] if os.environ.get("npm_execpath") else [shutil.which("npm")]
    subprocess.run([*npm, "--prefix", str(folder), "ci", "--ignore-scripts", "--no-fund", "--no-audit"],
                   cwd=folder, check=True, timeout=180)
    command = [node, "render.mjs", str(original), "reprint.pdf"] if edited else [node, "render.mjs"]
    subprocess.run(command, check=True, cwd=folder, timeout=90)
    result = folder / ("reprint.pdf" if edited else "print.pdf")
    assert result.read_bytes() == expected.read_bytes()
    again = subprocess.run(command, cwd=folder, capture_output=True, text=True, timeout=90)
    assert again.returncode != 0 and "unchanged" in again.stderr and result.read_bytes() == expected.read_bytes()


def exercise(browser, url, folder, projects):
    src = folder / (PRIVATE + ".docx")
    custom(src)
    requests, errors = [], []
    page = browser.new_page(viewport={"width": 1440, "height": 960}, accept_downloads=True)
    page.set_default_timeout(45000)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.context.on("request", lambda request: requests.append((request.method, request.url)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    loc = page.locator

    def download(selector, name, suggested=None):
        with page.expect_download(timeout=30000) as download_info:
            loc(selector).click()
        if suggested:
            assert download_info.value.suggested_filename == suggested
        path = folder / name
        download_info.value.save_as(path)
        assert path.stat().st_size > 0
        return path

    def ready():
        loc("#pdf[href], #status.error").first.wait_for()
        assert not loc("#status.error").count(), loc("#status").text_content()
        page.wait_for_function("document.getElementById('page').naturalWidth > 300")
        return loc("#pdf").get_attribute("href")

    def fits():
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        assert loc("#page").evaluate("""img => {
          const {width, height} = img.getBoundingClientRect();
          return width > 100 && Math.abs(height - width * img.naturalHeight / img.naturalWidth) < 1;
        }""")

    assert page.goto(url + "docx/", wait_until="domcontentloaded").status == 200
    old = ready()
    assert not loc("#warnings").is_visible()
    page.evaluate("document.fonts.ready")
    fits()
    # Playwright's WebKit screenshot helper injects an inline style the page
    # disallows. Run the same UI, network and download checks without injection.
    capture = browser.browser_type.name != "webkit"
    if capture:
        page.screenshot(path=folder / "editor.png", caret="initial")
    sample = download("#pdf", "sample.pdf", "alder-island.pdf")
    sample_hash = pdf(sample)
    assert sample_hash == digest(SITE / "docx/alder-island.pdf")
    assert download(".source a", "download.docx").read_bytes() == SAMPLE.read_bytes()
    first = download("#project", "starter.zip")
    assert first.read_bytes() == (SITE / "docx/fullbleed-docx.zip").read_bytes()
    loc("#help").click()
    expect(loc("dialog")).to_be_visible()
    loc("#close").click()
    for width in (320, 375, 768, 1200):
        page.set_viewport_size({"width": width, "height": 820})
        fits()
        if width == 375 and capture:
            page.screenshot(path=folder / "mobile.png", full_page=True, caret="initial")
    for zoom in ("width", "actual", "detail", "fit"):
        loc("#zoom").select_option(zoom)
        fits()
    loc("#file").set_input_files(src)
    assert ready() != old
    expect(loc("#warnings")).to_contain_text("Links print as text")
    loc("input[value=studio]").check()
    loc("select[name=size]").select_option("compact")
    loc("select[name=paper]").select_option("Letter")
    loc("[name=numbers]").uncheck()
    ready()
    expect(loc("#count")).to_have_text("Page 1 of 2")
    loc("#canvas").press("PageDown")
    expect(loc("#count")).to_have_text("Page 2 of 2")
    loc("#previous").click()
    expect(loc("#count")).to_have_text("Page 1 of 2")
    changed = download("#pdf", "changed.pdf", PRIVATE + ".pdf")
    changed_hash = pdf(changed, True)
    assert changed_hash != sample_hash
    second = download("#project", "custom-settings.zip")
    loc("#file").set_input_files(dict(name="broken.docx", mimeType="application/octet-stream", buffer=b"broken"))
    expect(loc("#status.error")).to_be_visible()
    assert not loc("#pdf").get_attribute("href")
    expect(loc("#page")).to_be_hidden()
    expect(loc("#project")).to_be_disabled()
    loc("#reset").click()
    ready()
    expect(loc("#count")).to_have_text("Page 1 of 1")
    # No PDF, filename, document data or parse request may go to a server.
    version = json.loads((ROOT / "package.json").read_bytes())["dependencies"]["fullbleed"]
    for method, location in requests:
        if location.startswith("blob:"):
            continue
        assert method == "GET" and location.startswith(url + "docx/") and PRIVATE not in location, (method, location)
        name = location[len(url + "docx/"):].split("?")[0]
        query = urlsplit(location).query
        assert not query or (name.startswith("runtime/") and query == "v=" + version), name
        assert not name or (SITE / "docx" / name).is_file(), name
    assert not errors, errors[:3]
    page.close()
    if projects:
        for i, (project, expected) in enumerate(((first, sample), (second, changed))):
            with TemporaryDirectory(dir=folder) as target:
                print_again(Path(target), project, expected, src, bool(i))
    return dict(sample=sample_hash, changed=changed_hash, starter=digest(first), custom=digest(second),
                requests=len(requests), errors=errors, projects=projects)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--browser", choices=("chrome", "firefox", "webkit"), default="chrome")
    parser.add_argument("--public", action="store_true")
    parser.add_argument("--skip-projects", action="store_true")
    args = parser.parse_args()
    prefix = "public-" if args.public else ""
    folder = MARKDOWN / "output/checks" / ("docx-" + prefix + args.browser)
    folder.mkdir(exist_ok=True, parents=True)
    with (nullcontext(PUBLIC) if args.public else local_site(SITE)) as site_url, sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome") if args.browser == "chrome" else getattr(pw, args.browser).launch()
        report = exercise(browser, site_url, folder, not args.skip_projects)
        report.update(browser=args.browser, version=browser.version)
        browser.close()
    (folder / "checks.json").write_text(json.dumps(report, indent=2) + "\n", encoding="utf8")
    print(json.dumps(report))


if __name__ == "__main__":
    main()
