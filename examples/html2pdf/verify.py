"""Test the comparison and the hosted and offline starter in three browsers."""
from __future__ import annotations

import argparse
from base64 import b64decode
from contextlib import nullcontext
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlsplit
from zipfile import ZipFile

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

from prepare import PROJECT, ROOT, SITE, ZIP, digest, inspect as inspect_pdf
from serve import local_site


def download(link, path, name):
    with link.page.expect_download(timeout=60000) as pending:
        link.click()
    assert pending.value.suggested_filename == name
    pending.value.save_as(path)
    assert not pending.value.failure()


def fits(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), page.url


def comparison(page, base, out):
    with page.expect_response(base + "results.json") as response:
        page.goto(base, timeout=90000)
    data = response.value.json()
    term = page.locator("#term")
    expect(term).to_be_enabled()
    count = page.locator("#fullbleed .count")
    expect(count).to_have_text("2 matches")
    expect(page.locator("#html2pdf .count")).to_have_text("0 matches")
    expect(page.locator("#html2pdf .marks i")).to_have_count(0)
    expect(page.locator("#fullbleed .marks i")).to_be_visible()
    expect(page.locator("#prev")).to_be_disabled()
    for width in [1280, 390]:
        page.set_viewport_size({"width": width, "height": 880})
        fits(page)
        page.screenshot(path=out / f"comparison-{width}.png", full_page=True)
    page.locator("#next").click()
    expect(page.locator("#next")).to_be_disabled()
    page.locator("#prev").click()
    page.get_by_role("button", name="sketchbook").click()
    expect(count).to_have_text("1 match")
    expect(page.locator("#number")).to_have_text("Page 2 of 2")
    page.locator("summary").first.click()
    expect(page.locator("#left-text")).to_have_text("No text extracted.")
    expect(page.locator("#right-text")).to_contain_text("Pack a sketchbook")
    term.fill("missing")
    expect(count).to_have_text("0 matches")
    term.fill("")
    expect(count).to_be_empty()
    term.fill("  sTuDiO B ")
    expect(count).to_have_text("2 matches")
    expect(page.locator("#number")).to_have_text("Page 1 of 2")
    expect(page.locator("#fullbleed .marks i")).to_have_count(1)
    for key in ("html2pdf", "fullbleed"):
        name = f"{key}.pdf"
        download(page.locator(f"#{key} a"), out / name, name)
        # Re-extract every line and bounding box from the actual download.
        assert inspect_pdf(out, key) == data["files"][key], key
    return data


def starter(page, work):
    path = work / ZIP
    download(page.locator(".zip"), path, ZIP)
    with ZipFile(path) as archive:
        names = [*PROJECT, "fullbleed.js", "NOTICES.txt"]
        assert sorted(archive.namelist()) == sorted("searchable-pdf/" + n for n in names)
        for name in names:
            data = archive.read("searchable-pdf/" + name)
            if name in PROJECT:
                assert data.decode().replace("\r\n", "\n") == (ROOT / name).read_text("utf-8")
            (work / name).write_bytes(data)
    return digest(path)


def edit(page, path, code):
    fits(page)
    field = page.locator("#reference")
    field.fill(code)
    download(page.get_by_role("button", name="Download PDF"), path, "workshop.pdf")
    expect(page.locator("#status")).to_contain_text(f"2 pages. Search the PDF for {code}.")
    reader = PdfReader(path)
    assert len(reader.pages) == 2
    for index, sheet in enumerate(reader.pages):
        text = sheet.extract_text()
        assert text.count(code) == 1 and "INK-2048" not in text and "Download PDF" not in text, text
        assert ("first zine" if index == 0 else "sketchbook") in text
        assert abs(float(sheet.mediabox.width) - 595.28) < 0.1 and abs(float(sheet.mediabox.height) - 419.53) < 0.1
    return digest(path)


def settings(page, path):
    encoded = page.evaluate("""async () => {
        const {pageCss, render} = SearchablePdf;
        if (pageCss() !== '@page { size: 595.28pt 841.89pt; margin: 0pt 0pt 0pt 0pt }' ||
            !pageCss({margin: [2.54, 1.27], jsPDF: {unit:'cm'}}).includes('72pt 36pt 72pt 36pt') ||
            !pageCss({margin: 1, jsPDF: {unit:'in', format:'LEGAL', orientation:'l'}})
              .includes('1008pt 612pt; margin: 72pt 72pt 72pt 72pt')) throw Error('Paper conversion');
        for (const invalid of [
            {html2canvas:{}}, {pagebreak:{}}, {jsPDF:{unit:'px'}}, {jsPDF:{format:[1, 2]}},
            {jsPDF:{orientation:'square'}}, {jsPDF:{compress:true}}, {margin:[1, 2, 3]},
            {margin:[1]}, {margin:[2, '3']}, {margin:-1}, {margin:NaN}, {margin:105},
        ]) {
            try { pageCss(invalid); } catch { continue; }
            throw Error('Expected a rejected setting: ' + JSON.stringify(invalid));
        }
        const element = document.createElement('article');
        element.innerHTML = '<div class="box">One</div><div class="html2pdf__page-break"></div><div>Two</div>';
        document.body.append(element);
        const result = await render(element, {
            jsPDF: {format:'letter', unit:'pt'}, margin:[17, 31, 71, 100],
        }, {copyStyles:false, css:'body{margin:0}.box{height:30pt;background:#3366cc}'});
        return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(new Blob([result.pdf]));
        });
    }""")
    path.write_bytes(b64decode(encoded, validate=True))
    with pdfium.PdfDocument(path) as doc:
        assert [p.get_textpage().get_text_range() for p in doc] == ["One", "Two"]
        image = doc[0].render(scale=1).to_pil().convert("RGB")
        assert image.size == (612, 792)
        # At 72 dpi one PDF point occupies one pixel. Allow for edge antialiasing.
        for pt in ((29, 40), (514, 40), (100, 15), (100, 49)):
            assert image.getpixel(pt) == (255, 255, 255), pt
        for pt in ((32, 40), (510, 40), (100, 18), (100, 45)):
            assert image.getpixel(pt) == (51, 102, 204), pt


def check(pw, engine, base, out, work):
    out.mkdir(exist_ok=True)
    browser = pw.chromium.launch(channel="chrome") if engine == "chrome" else getattr(pw, engine).launch()
    context = browser.new_context(accept_downloads=True)
    requests, errors = [], []
    context.on("request", lambda r: requests.append((r.method, r.url)) if r.url.startswith("http") else None)
    context.on("weberror", lambda e: errors.append(str(e.error)))
    page = context.new_page()
    data = comparison(page, base, out)
    archive = starter(page, work)
    snippet = page.locator(".sample code").text_content()
    page.locator(".primary").click()
    expect(page).to_have_url(base + "workshop.html")
    page.wait_for_load_state("load")
    assert page.evaluate("Fullbleed.engineVersion") == data["renderer"]
    assert page.evaluate("Fullbleed.version") == data["button"]
    assert all(m == "GET" and urlsplit(u).netloc == urlsplit(base).netloc for m, u in requests), requests
    before = len(requests)
    page.set_viewport_size({"width": 1280, "height": 880})
    with page.expect_download() as example:
        page.evaluate("async () => {" + snippet + "\n}")
    example.value.save_as(out / "snippet.pdf")
    inspect = PdfReader(out / "snippet.pdf")
    assert len(inspect.pages) == 2 and all("INK-2048" in p.extract_text() for p in inspect.pages)
    hosted = edit(page, out / "hosted.pdf", "STUDIO-123")
    page.close()
    # WebKit's offline switch blocks file: too.
    if engine == "webkit":
        context.route("https://**/*", lambda route: route.abort())
        context.route("http://**/*", lambda route: route.abort())
    else:
        context.set_offline(True)
    offline = context.new_page()
    offline.set_viewport_size({"width": 390, "height": 844})
    offline.goto((work / "workshop.html").as_uri())
    local = edit(offline, out / "offline.pdf", "ABCDEFGH-45678")
    offline.screenshot(path=out / "workshop.png", full_page=True)
    settings(offline, out / "margins.pdf")
    assert not errors and len(requests) == before, (errors, requests[before:])
    browser.close()
    print(engine, browser.version, "OK", flush=True)
    return dict(browser=browser.version, hosted=hosted, offline=local, starter=archive,
                files={k: v["sha256"] for k, v in data["files"].items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", help="Public comparison directory including /html2pdf/")
    parser.add_argument("--out", type=Path, default=SITE.parent / "checks/html2pdf")
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    server = nullcontext(args.base_url.rstrip("/") + "/") if args.base_url else local_site(SITE)
    results = {}
    with server as url, sync_playwright() as browsers:
        base = url if args.base_url else url.rstrip("/") + "/html2pdf/"
        for engine in ("chrome", "firefox", "webkit"):
            with TemporaryDirectory() as temp:
                results[engine] = check(browsers, engine, base, args.out / engine, Path(temp))
    assert len({r["starter"] for r in results.values()}) == 1
    (args.out / "verification.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")
