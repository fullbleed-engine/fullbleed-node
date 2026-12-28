"""Check actual downloads, including an independently written two-sheet workbook."""

import argparse
import json
import os
import shutil
import subprocess
import sys
from contextlib import nullcontext
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urljoin, urlsplit
from zipfile import ZipFile

import xlsxwriter
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

from prepare import HOST, OUT, ROOT, project_files

sys.path.insert(0, str(ROOT.parent / "markdown"))
from serve import local_site

PUBLIC = "https://fullbleed-engine.github.io/fullbleed-node/"
PRIVATE = ("PRIVATE", "RESTRICTED", "WITHHELD", "OMITTED")


def fixture(path, name="Paper", field="Product"):
    with xlsxwriter.Workbook(path) as book:
        sheet = book.add_worksheet("Orders")
        sheet.merge_range("A1:F1", "WITHHELD preamble")
        sheet.write_row(2, 0, [field, "Code", "PRIVATE", "Notes", "Due", "Seller"])
        sheet.write_row(3, 0, [name, 7, "PRIVATE", "RESTRICTED", 0, "OMITTED"])
        sheet.write(3, 1, 7, book.add_format({"num_format": "0000"}))
        sheet.write_formula("E4", "=B4*3", book.add_format({"num_format": '"$"0.00'}), 21)
        sheet.write_row(4, 0, ["PRIVATE", 1, 0, 0, 0, "OMITTED"])
        sheet.set_row(4, None, None, {"hidden": True})
        sheet.set_column("C:D", None, None, {"hidden": True})
        sheet.write_row(5, 0, ["Ink & <pen>", 40, "PRIVATE", "PRIVATE", 17, "OMITTED"])
        business = book.add_worksheet("RESTRICTED")
        business.write_column("A1", ["Notes", "PRIVATE"])
        business.very_hidden()


def download(page, selector, path):
    with page.expect_download() as event:
        page.locator(selector).click()
    event.value.save_as(path)


def inspect(path, required, forbidden=()):
    reader = PdfReader(path)
    text = "\n".join(p.extract_text() for p in reader.pages)
    for term in required:
        assert term in text, (path.name, term, text[:260])
    for term in PRIVATE + forbidden:
        assert term not in text, (path.name, term)
    return {"pages": len(reader.pages), "sha256": sha256(path.read_bytes()).hexdigest()}, text


def project(path):
    expected = project_files()
    with ZipFile(path) as archive:
        names = archive.namelist()
        assert len(names) == len(expected) + 2
        assert set(names) == set(expected) | {"data.json", "settings.json"}
        for name, text in expected.items():
            assert archive.read(name) == text.encode(), name
        data, settings = [archive.read(n) for n in ["data.json", "settings.json"]]
        assert all(t.encode() not in data + settings for t in PRIVATE)
        return data, settings


def rerun(folder):
    npm = ([shutil.which("node"), os.environ["npm_execpath"]] if "npm_execpath" in os.environ
           else [shutil.which("npm")])
    with TemporaryDirectory() as directory:
        dest = Path(directory)

        def run(*args, ok=True):
            r = subprocess.run(args, cwd=dest, capture_output=True, text=True, timeout=120)
            assert (r.returncode == 0) == ok, r.stderr[-850:]
            return r

        for name, text in project_files().items():
            (dest / name).write_bytes(text.encode())
        run(*npm, "ci", "--ignore-scripts", "--no-fund", "--no-audit")
        for stem in ["example", "custom"]:
            data, settings = project(folder / (stem + ".zip"))
            (dest / "data.json").write_bytes(data)
            (dest / "settings.json").write_bytes(settings)
            output = dest / "report.pdf"
            run("node", "render.mjs")
            assert output.read_bytes() == (folder / (stem + ".pdf")).read_bytes(), stem
            assert "EEXIST" in run("node", "render.mjs", ok=False).stderr
            output.unlink()
        fixture(dest / "orders.xlsx", "Reprinted")
        run("node", "render.mjs", "orders.xlsx", "again.pdf")
        inspect(dest / "again.pdf", ["Reprinted", "$21.00", "0007"], ("Paper",))
        fixture(dest / "orders.xlsx", "Changed", "Description")
        result = run("node", "render.mjs", "orders.xlsx", "stop.pdf", ok=False)
        assert "Column A changed" in result.stderr and not (dest / "stop.pdf").exists()


def exercise(browser, site, folder):
    page = browser.new_page(viewport={"width": 1350, "height": 880}, accept_downloads=True)
    page.set_default_timeout(50000)
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.context.on("request", lambda r: requests.append((r.method, r.url)))
    assert page.goto(urljoin(site, "xlsx/"), wait_until="domcontentloaded").ok

    def ready():
        page.locator("#pdf[href], #status.error").first.wait_for()
        assert page.locator("#pdf[href]").count(), page.inner_text("#status")
        page.locator("#page").evaluate("img => img.decode()")

    ready()
    result = {}
    expect(page.locator("#sheet option")).to_have_text(["June orders", "Warehouse"])
    expect(page.locator("#note")).to_be_visible()
    page.screenshot(path=folder / "editor.png")
    for selector, name in [("#pdf", "example.pdf"), ("#project", "example.zip")]:
        download(page, selector, folder / name)
    data, settings = project(folder / "example.zip")
    assert b"Internal" not in data + settings and b"Draft records" not in data
    assert json.loads(data)["formulas"] == 14
    result["example"], _ = inspect(folder / "example.pdf",
        ["Dispatch ledger", "DS-0204", "Jun 01", "$931.00", "DS-0217"], ("Internal", "Draft records"))
    assert result["example"]["pages"] == 1

    page.click("#none")
    expect(page.locator("#status")).to_contain_text("Select 1")
    assert not page.locator("#pdf[href]").count() and page.is_disabled("#project")
    page.click("#all")
    page.locator("#columns input").nth(1).uncheck()
    page.select_option("#sheet", label="Warehouse")
    ready()
    assert page.is_hidden("#note")
    download(page, "#pdf", folder / "wide.pdf")
    result["wide"], text = inspect(folder / "wide.pdf", ["Batch", "Zone", "Balance"])
    assert result["wide"]["pages"] > 2
    for i in range(3100, 3172):
        assert text.count(f"ST-{i}") == 2, i
    page.click("#next")
    expect(page.locator("#counter")).to_have_text(f"2 / {result['wide']['pages']}")
    page.click("#zoom")
    expect(page.locator("dialog")).to_be_visible()
    page.click("#close")
    page.select_option("#sheet", label="June orders")
    assert not page.locator("#columns input").nth(1).is_checked()

    page.set_input_files("#file", {"name": "bad.xlsx", "mimeType": "application/octet-stream", "buffer": b"no"})
    expect(page.locator("#file-error")).to_be_visible(timeout=20000)
    assert page.is_disabled("#project") and not page.locator("#pdf[href]").count()
    fixture(folder / "orders.xlsx")
    page.set_input_files("#file", folder / "orders.xlsx")
    expect(page.locator("#status")).to_contain_text("Merged", timeout=20000)
    page.fill("#header", "3")
    expect(page.locator("#columns input")).to_have_count(4)
    page.locator("#columns input").last.uncheck()
    page.fill("#header", "2")
    page.fill("#header", "3")
    assert not page.locator("#columns input").last.is_checked()
    page.fill("#title", "Packing list")
    page.select_option("#paper", "Letter")
    page.select_option("#orientation", "landscape")
    page.click('[data-theme="studio"]')
    ready()
    page.click("#rows")
    expect(page.locator("#grid tbody tr")).to_have_count(2)
    expect(page.locator("#grid td").nth(3)).to_have_text("Ink & <pen>")
    assert not page.locator("#grid pen").count()
    for width in (390, 320):
        page.set_viewport_size({"width": width, "height": 820})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
    page.set_viewport_size({"width": 390, "height": 820})
    page.click("#preview")
    page.screenshot(path=folder / "mobile.png", full_page=True)
    download(page, "#pdf", folder / "custom.pdf")
    download(page, "#project", folder / "custom.zip")
    result["custom"], _ = inspect(folder / "custom.pdf",
        ["Packing list", "Ink & <pen>", "0007", "$21.00", "Paper"], ("Seller",))
    box = PdfReader(folder / "custom.pdf").pages[0].mediabox
    assert (round(box.width), round(box.height)) == (792, 612)
    data, settings = project(folder / "custom.zip")
    assert json.loads(data)["rows"] == [["Paper", "0007", "$21.00"], ["Ink & <pen>", "40", "17"]]
    assert [c["letter"] for c in json.loads(settings)["columns"]] == ["A", "B", "E"]
    assert not errors, errors
    assets = {
        "xlsx/", "xlsx/index.html", "xlsx/mark.svg", "xlsx/app.js", "xlsx/style.css",
        "xlsx/reader.js", "xlsx/xlsx.mjs", "xlsx/workbook.mjs", "xlsx/table.js",
        "xlsx/report.mjs", "xlsx/project.js", "xlsx/example.xlsx", "zip-store.js",
    }
    manifest = json.loads((ROOT / "node_modules/fullbleed/dist/browser/asset-manifest.json").read_bytes())
    assets.update("xlsx/runtime/" + name for name in manifest["files"])
    for method, url in requests:
        u = urlsplit(url)
        if u.scheme in ("data", "blob"):
            continue
        assert method == "GET" and url.startswith(site), (method, url)
        assert url[len(site):].split("?")[0] in assets, url
        assert u.query in ("", "v=" + manifest["packageVersion"]), url
    result["requests"] = len(requests)
    page.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", choices=("chrome", "firefox", "webkit"), default="chrome")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--samples", action="store_true")
    mode.add_argument("--live", action="store_true")
    args = parser.parse_args()
    key = ("live-" if args.live else "") + args.browser
    folder = HOST.parent / "checks/xlsx" / key
    folder.mkdir(parents=True, exist_ok=True)
    context = nullcontext(PUBLIC) if args.live else local_site(HOST)
    with context as site, sync_playwright() as pw:
        browser = (pw.chromium.launch(channel="chrome") if args.browser == "chrome"
                   else getattr(pw, args.browser).launch())
        result = exercise(browser, site, folder)
        result["browser"] = args.browser + " " + browser.version
        browser.close()
    if args.samples or args.live:
        rerun(folder)
        result["node_matches"] = ["example", "custom"]
    (folder / "verification.json").write_text(json.dumps(result, indent=2) + "\n", "utf8")
    if args.samples:
        for name in ["example.pdf", "example.zip", "verification.json"]:
            shutil.copyfile(folder / name, OUT / name)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
