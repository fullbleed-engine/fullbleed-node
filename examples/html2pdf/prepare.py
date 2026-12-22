"""Build the offline example and compare two real browser downloads."""
from __future__ import annotations

import argparse
from base64 import b64decode
from hashlib import sha256
import json
from pathlib import Path
import shutil
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

import pypdfium2 as pdfium
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import fetch, member

# Only used while building the comparison, never shipped in the starter.
HTML2PDF = ("0.14.0", "08a467a1c31ba07a27916bd6686f40172135cbd0a372befd80fae6d3100bbe19")
SITE = ROOT.parent / "markdown/output/site"
PROJECT = ("workshop.html", "workshop.css", "workshop.js", "searchable-pdf.js", "START.md")
ZIP = "searchable-pdf.zip"


def digest(file):
    return sha256(file.read_bytes()).hexdigest()


def render(work, out):
    with fetch("html2pdf.js", pin=HTML2PDF) as archive:
        (work / "reference.js").write_bytes(member(archive, "dist/html2pdf.bundle.min.js"))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1200, "height": 960}, offline=True)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto((work / "workshop.html").as_uri())
        page.add_script_tag(url=(work / "reference.js").as_uri())
        page.evaluate("document.fonts.ready")
        before = page.locator("#pass").evaluate("e => e.outerHTML")
        options = page.evaluate("options")
        with page.expect_download() as saved:
            page.get_by_role("button", name="Download PDF").click()
        saved.value.save_as(out / "fullbleed.pdf")
        assert saved.value.suggested_filename == options["filename"]
        assert before == page.locator("#pass").evaluate("e => e.outerHTML")
        # The html2canvas scale is the only extra option on the image path.
        encoded = page.evaluate("""async () => {
          const blob = await html2pdf().set({...options, html2canvas: {scale: 2}})
            .from(document.getElementById('pass')).outputPdf('blob');
          return await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result.split(',')[1]);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        }""")
        (out / "html2pdf.pdf").write_bytes(b64decode(encoded, validate=True))
        assert before == page.locator("#pass").evaluate("e => e.outerHTML")
        assert not errors, errors
        browser.close()
    return options


def text_lines(page):
    """Save only actual PDF text, with boxes relative to the rendered page."""
    width, height = page.get_size()
    text = page.get_textpage()
    raw = text.get_text_range()
    # This fixture uses ASCII with no generated characters or surrogate pairs.
    assert len(raw) == text.count_chars() and raw.isascii(), repr(raw)
    lines, chars, boxes = [], [], []
    for index, char in enumerate(raw + "\n"):
        if char in "\r\n":
            if chars:
                lines.append(["".join(chars), boxes])
                chars, boxes = [], []
            continue
        x, bottom, right, top = text.get_charbox(index)
        chars.append(char)
        boxes.append([round(n, 5) for n in (x / width, 1 - top / height, right / width, 1 - bottom / height)])
    return lines


def inspect(out, key):
    path = out / f"{key}.pdf"
    pages = []
    reader = PdfReader(path)
    with pdfium.PdfDocument(path) as doc:
        assert len(doc) == len(reader.pages) == 2, (key, len(doc))
        for n, page in enumerate(doc, 1):
            width, height = page.get_size()
            assert abs(width - 595.28) < 0.1 and abs(height - 419.53) < 0.1, (width, height)
            image = page.render(scale=2).to_pil().convert("RGB")
            image.save(out / f"{key}-{n}.png", optimize=True)
            lines = text_lines(page)
            texts = [reader.pages[n - 1].extract_text(), "\n".join(s for s, _ in lines)]
            for text in texts:
                if key == "fullbleed":
                    assert text.count("INK-2048") == 1 and "Studio B" in text, repr(text)
                    assert ("first zine" if n == 1 else "sketchbook") in text, repr(text)
                    assert "Download PDF" not in text
                else:
                    assert not text.strip() and reader.pages[n - 1].images, text
            pages.append(dict(width=width, height=height, lines=lines))
    return dict(pages=pages, size=path.stat().st_size, sha256=digest(path))


def build(site):
    button = site / "button"
    checks = json.loads((button / "checksums.json").read_bytes())
    out = site / "html2pdf"
    out.mkdir()
    with TemporaryDirectory() as temp:
        work = Path(temp)
        for name in PROJECT:
            shutil.copyfile(ROOT / name, work / name)
        for name in ("fullbleed.js", "NOTICES.txt"):
            assert digest(button / name) == checks["sha256"][name]
            shutil.copyfile(button / name, work / name)
        with ZipFile(out / ZIP, "x") as archive:
            for path in sorted(work.iterdir(), key=lambda f: f.name):
                item = ZipInfo(f"searchable-pdf/{path.name}")
                item.create_system = 3
                item.external_attr = 0o100644 << 16
                archive.writestr(item, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
        options = render(work, out)
    for name in ("index.html", "compare.js", "compare.css", "mark.svg", "workshop.css",
                 "workshop.js", "searchable-pdf.js"):
        shutil.copyfile(ROOT / name, out / name)
    template = (ROOT / "workshop.html").read_text("utf-8")
    template = template.replace('src="fullbleed.js"', 'src="../button/fullbleed.js"')
    (out / "workshop.html").write_text(template, encoding="utf-8")
    comparison = {key: inspect(out, key) for key in ("html2pdf", "fullbleed")}
    data = dict(options=options, renderer=checks["engineVersion"], button=checks["buttonVersion"],
                reference=HTML2PDF[0], files=comparison)
    (out / "results.json").write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8")
    print({key: item["size"] for key, item in comparison.items()})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE)
    build(parser.parse_args().site.resolve())
