"""Verify browser exports, public-link consent and the runnable Node project."""
from __future__ import annotations

import argparse
from contextlib import nullcontext
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from urllib.parse import urljoin, urlsplit
from zipfile import ZipFile

import pypdfium2 as pdfium
from pypdf import PdfReader
from playwright.sync_api import expect, sync_playwright

from prepare import HOST, OUT, ROOT
from serve import local_site

PUBLIC = "fullbleed-engine/fullbleed-official/blob/master/packages/fullbleed-notebook/examples/harbor.ipynb"
SECRET = "privateCell7204"


def inspect(data, paper, count, *, contains=(), absent=(), picture=False):
    reader = PdfReader(BytesIO(data), strict=True)
    assert len(reader.pages) == count
    expected = (595.28, 841.89) if paper == "A4" else (612, 792)
    with pdfium.PdfDocument(data) as pdf:
        assert len(pdf) == count
        extracted = []
        for idx, page in enumerate(reader.pages):
            assert all(abs(x - y) < 1 for x, y in zip(pdf.get_page_size(idx), expected))
            assert not page.get("/Annots")
            extracted.append(page.extract_text())
            other = pdf[idx]
            try:
                image = other.render(scale=1).to_pil().convert("RGB")
                assert image.convert("L").getextrema()[0] < 150
                if picture and not idx:
                    # The sample figure contains both orange and green bars.
                    assert sum(r > 210 and 80 < g < 145 and b < 110
                               for r, g, b in image.get_flattened_data()) > 1500
            finally:
                other.close()
        text = "".join("".join(extracted).split())
        for string in contains:
            assert string in text, (string, text[:320])
        for string in absent:
            assert string not in text, (string, text[:320])
    return sha256(data).hexdigest()


def replay(archive, pairs):
    with TemporaryDirectory() as temp, ZipFile(archive) as project:
        assert set(project.namelist()) == {
            "README.md", "package-lock.json", "package.json", "notebook.mjs", "print.css",
            "settings.json", "render.mjs", "harbor.ipynb", "LICENSE.txt",
        }
        for name in project.namelist():
            assert SECRET.encode() not in project.read(name)
        project.extractall(temp)
        subprocess.run([shutil.which("npm"), "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
                       cwd=temp, check=True, timeout=150)
        for name, source, expected in pairs:
            pdf = Path(temp) / (name + ".pdf")
            args = ["node", "render.mjs", str(source), pdf.name]
            subprocess.run(args, cwd=temp, check=True, timeout=90)
            assert pdf.read_bytes() == expected.read_bytes(), name
            if name == "report":
                again = subprocess.run(args, cwd=temp, capture_output=True, timeout=90)
                assert again.returncode and b"EEXIST" in again.stderr
                assert pdf.read_bytes() == expected.read_bytes()


def check(page, url, output, browser, samples):
    requests, errors, hashes = [], [], {}
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("request", lambda req: requests.append((req.method, req.url)))
    page.set_default_timeout(45000)
    page.set_viewport_size({"width": 1360, "height": 900})

    def el(name):
        return page.locator("#" + name)

    def ready(status):
        expect(el("state")).to_contain_text(status, timeout=45000)
        expect(el("pdf")).to_be_enabled()
        expect(el("proof")).to_be_visible()
        el("proof").evaluate("img => img.decode()")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def download(key, name):
        with page.expect_download() as event:
            el(key).click()
        path = output / name
        event.value.save_as(path)
        hashes[name] = sha256(path.read_bytes()).hexdigest()
        return path

    def screenshot(name):
        if browser == "webkit":  # Playwright adds a style tag to suppress carets.
            return
        page.evaluate("document.fonts.ready")
        page.screenshot(path=output / (name + ".png"), full_page=True)

    page.goto(url)
    ready("7 cells selected · 0 inputs · 2 outputs · 1 page")
    screenshot("desktop")
    report = download("pdf", "report.pdf")
    inspect(report.read_bytes(), "A4", 1, contains=["Aweekonthewater", "4,960", "895", "available"],
            absent=["importpandas", "CODE"], picture=True)
    assert download("sample", "harbor.ipynb").read_bytes() == (ROOT / "harbor.ipynb").read_bytes()
    el("sheet").click()
    expect(el("zoomed")).to_be_visible()
    el("close").click()
    el("mode").select_option("review")
    ready("3 inputs · 2 outputs · 2 pages")
    el("next").click()
    expect(el("pages")).to_have_text("2 / 2")
    expect(el("next")).to_be_disabled()
    el("prev").click()
    expect(el("pages")).to_have_text("1 / 2")
    review = download("pdf", "review.pdf")
    inspect(review.read_bytes(), "A4", 2, contains=["4,960", "importpandas", "plt.show()"])
    el("range").fill("1,3-4")
    el("mode").select_option("source")
    el("paper").select_option("Letter")
    ready("3 cells selected · 1 input · 0 outputs")
    inspect(download("pdf", "source.pdf").read_bytes(), "Letter", 1,
            contains=["plt.show()", "Dailyboardings"], absent=["importpandas", "4,960"])
    el("range").fill("12")
    expect(el("state")).to_contain_text("Use cell numbers")
    expect(el("pdf")).to_be_disabled()
    expect(el("project")).to_be_disabled()
    expect(el("sheet")).to_be_hidden()
    el("fileInput").set_input_files({"name": "bad.ipynb", "mimeType": "application/json", "buffer": b"{"})
    expect(el("state")).to_contain_text("valid JSON")
    expect(el("pdf")).to_be_disabled()
    el("paper").select_option("A4")
    el("mode").select_option("report")
    page.set_viewport_size({"width": 390, "height": 844})
    el("reset").click()
    ready("7 cells selected")
    el("jump").click()
    expect(el("sheet")).to_be_focused()
    screenshot("mobile")
    # Test user data, a fallback, a hidden cell and a remote image in local input.
    custom = {"nbformat": 4, "cells": [
        {"cell_type": "markdown", "source": ["# Local study\n", "![sample](https://example.invalid/image.png)"]},
        {"cell_type": "markdown", "source": SECRET, "metadata": {"tags": ["remove-cell"]}},
        {"cell_type": "code", "source": SECRET, "outputs": [
            {"output_type": "display_data", "data": {
                "text/html": "<script>document.body.replaceChildren()</script>", "text/plain": "LocalOutput7304"}},
            {"output_type": "stream", "name": "stdout", "text": ["Count ", "182"]},
        ]},
    ]}
    custom_path = output / "study.ipynb"
    custom_path.write_text(json.dumps(custom), "utf8")
    el("fileInput").set_input_files(custom_path)
    ready("3 cells selected · 0 inputs · 2 outputs")
    expect(el("share")).to_be_hidden()
    expect(el("notice")).to_contain_text("plain text")
    expect(el("notice")).to_contain_text("image replaced")
    custom_pdf = download("pdf", "study.pdf")
    inspect(custom_pdf.read_bytes(), "A4", 1, contains=["Localstudy", "LocalOutput7304", "Count182"],
            absent=[SECRET, "script", "example.invalid"])
    page.locator("details summary").first.click()
    archive = download("project", "fullbleed-notebook.zip")
    with ZipFile(archive) as z:
        assert json.loads(z.read("settings.json")) == {"mode": "report", "range": "", "paper": "A4"}
        for file in z.namelist():
            assert all(key not in z.read(file) for key in [SECRET.encode(), b"LocalOutput7304"])
    assert not errors, errors
    for method, link in requests:
        # Chromium also reports same-origin in-memory preview Blob URLs.
        target = urlsplit(link.removeprefix("blob:"))
        assert method == "GET" and (target.scheme, target.netloc) == (urlsplit(url).scheme, urlsplit(url).netloc)
        assert target.query in ("", "v=0.19.0"), link
    assert not any("study" in link or SECRET in link for _, link in requests)
    github = []
    data = (ROOT / "harbor.ipynb").read_bytes()

    def serve(route):
        github.append(route.request.url)
        route.fulfill(body=data, headers={"Access-Control-Allow-Origin": "*"})

    page.route("https://raw.githubusercontent.com/**", serve)
    page.goto(url + "#github=" + PUBLIC + "&mode=review&paper=Letter&range=1,3-4")
    expect(el("picker")).to_be_visible()
    expect(el("pdf")).to_be_disabled()
    expect(el("origin")).to_contain_text("harbor.ipynb")
    assert github == []
    el("fetch").click()
    ready("3 cells selected · 1 input · 1 output")
    assert github == ["https://raw.githubusercontent.com/" + PUBLIC.replace("/blob/", "/")]
    expect(el("share")).to_be_visible()
    expect(el("paper")).to_have_value("Letter")
    inspect(download("pdf", "excerpt.pdf").read_bytes(), "Letter", 1, contains=["plt.show()"],
            absent=["4,960", "importpandas"], picture=True)
    el("reset").click()
    expect(el("share")).to_be_hidden()
    ready("7 cells selected")
    assert not errors, errors
    if browser == "chrome":
        replay(archive, [("report", "harbor.ipynb", report), ("study", custom_path, custom_pdf)])
    if samples:
        assert browser == "chrome" and urlsplit(url).hostname == "127.0.0.1"
        for path in [report, review, archive]:
            shutil.copyfile(path, OUT / path.name)
    (output / "results.json").write_text(json.dumps(hashes, indent=2), "utf8")
    print(browser, hashes)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", required=True, choices=["chrome", "firefox", "webkit"])
    parser.add_argument("--base")
    parser.add_argument("--samples", action="store_true")
    args = parser.parse_args()
    output = HOST.parent / "checks" / ("notebook-" + args.browser + ("-live" if args.base else ""))
    output.mkdir(exist_ok=True, parents=True)
    with (nullcontext(args.base) if args.base else local_site(HOST)) as site:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome") if args.browser == "chrome" else getattr(pw, args.browser).launch()
            try:
                check(browser.new_page(), urljoin(site, "notebook/"), output, args.browser, args.samples)
            finally:
                browser.close()
