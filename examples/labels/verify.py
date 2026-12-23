"""Check local rendering, download contents, print positions and both authoring paths."""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from contextlib import nullcontext
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from assemble import PIN
from evidence import SENTINEL, SITE, check_project, digest, inspect_pdf, sample_rows
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "markdown"))
from check import package_files
from serve import local_site


def exercise(page, base, out, browser):
    errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.context.on("request", lambda r: requests.append((r.method, r.url)))
    page.set_default_timeout(45000)
    page.goto(base, wait_until="domcontentloaded")

    def ready(count):
        page.locator("#pdf:enabled").wait_for()
        expect(page.locator("#count")).to_have_text(
            str(count) + (" label" if count == 1 else " labels")
        )
        expect(page.locator("#error")).to_be_hidden()
        page.locator("#sheet").evaluate("image => image.decode()")

    def grab(key, name):
        with page.expect_download() as event:
            page.locator("#" + key).click()
        target = out / name
        event.value.save_as(target)
        assert target.stat().st_size > 500
        return target

    def widths(sizes, ratio):
        for w in sizes:
            page.set_viewport_size({"width": w, "height": 900})
            expect(page.locator("#sheet")).to_be_visible()
            page.evaluate("document.fonts.ready")
            sheet = page.locator("#sheet").bounding_box()
            assert abs(sheet["width"] / sheet["height"] - ratio) < 0.003, sheet
            assert page.evaluate("document.documentElement.scrollWidth") <= w + 1
            if w in (375, 1360):
                page.screenshot(path=out / f"{browser}-{w}.png", full_page=True)

    ready(33)
    widths([320, 375, 860, 1360], 612 / 792)
    page.locator("#next").click()
    expect(page.locator("#position")).to_have_text("2 / 2")
    expect(page.locator("#next")).to_be_disabled()
    page.locator("#prev").click()
    page.locator("#zoom").click()
    expect(page.locator("#zoom")).to_have_attribute("aria-pressed", "true")
    page.locator("#zoom").click()
    page.locator("#guidelines").uncheck()
    expect(page.locator("#guides")).to_be_hidden()
    sample = grab("pdf", "fullbleed.pdf")
    archive = grab("project", "example.zip")
    proof = grab("proof", "alignment.pdf")
    rows = sample_rows()
    assert check_project(archive, None)["addresses"] == rows
    first = inspect_pdf(sample, rows, preview=out)
    assert first["pages"] == [
        {"page": 1, "addresses": 30, "empty": 0},
        {"page": 2, "addresses": 3, "empty": 27},
    ]
    proof_result = inspect_pdf(proof, rows, proof=True)

    page.locator("#source").fill(
        "Name,Street,InternalNotes\nAlice,North,"
        + SENTINEL
        + "\nBob,South,hide\nCarla,East,hide"
    )
    ready(3)
    page.locator("#stock").select_option("a4")
    page.locator("#start").fill("21")
    page.locator("#copies").fill("2")
    page.locator("#adjust summary").click()
    page.locator("#x").fill("1.5")
    page.locator("#y").fill("-2")
    page.locator('[data-style="classic"]').click()
    ready(6)
    widths([320, 390, 1120], 210 / 297)
    settings = {"a4": True, "start": 21, "copies": 2, "x": 1.5, "y": -2}
    people = [["Alice", "North"], ["Bob", "South"], ["Carla", "East"]]
    partial = inspect_pdf(grab("pdf", "partial.pdf"), people, **settings)
    assert (
        partial["pages"][0]["addresses"] == 1 and partial["pages"][1]["addresses"] == 5
    )
    inspect_pdf(grab("proof", "test-a4.pdf"), people, **settings, proof=True)
    assert check_project(grab("project", "partial.zip"), None)["addresses"] == people
    page.locator("#source").fill("Name\n" + "W" * 80)
    expect(page.locator("#error")).to_contain_text("Row 1, line 1")
    for name in ("pdf", "proof", "project", "prev", "next"):
        expect(page.locator("#" + name)).to_be_disabled()
    expect(page.locator("#sheet")).to_be_hidden()
    page.locator("#file").set_input_files(
        {
            "name": "new.tsv",
            "mimeType": "text/tab-separated-values",
            "buffer": (
                "Recipient\tZIP\tInternalNotes\nA & B <99>\t00142\t" + SENTINEL
            ).encode(),
        }
    )
    ready(2)
    page.locator("#layout").fill("{{not-a-field}}")
    expect(page.locator("#pdf")).to_be_disabled()
    page.locator("#layout").fill("")
    page.locator("#columns button").get_by_text("Recipient", exact=True).click()
    page.locator("#layout").press("Enter")
    page.locator("#columns button").get_by_text("ZIP", exact=True).click()
    page.locator('[data-style="plain"]').click()
    ready(2)
    inspect_pdf(grab("pdf", "custom.pdf"), [["A & B <99>", "00142"]], **settings)
    page.locator("#start").fill("22")
    expect(page.locator("#error")).to_contain_text("First label")
    page.locator("#clear").click()
    expect(page.locator("#layout")).to_have_value("")
    expect(page.locator("#pdf")).to_be_disabled()
    assert not errors, errors
    assets = []
    resources = {
        "",
        "../icon.svg",
        "../zip-store.js",
        "style.css",
        "app.js",
        "example.csv",
        "csv-reader.mjs",
        "widths.mjs",
        "labels.mjs",
        "project.js",
        "runtime/client.js",
        "runtime/worker.js",
        "runtime/engine.wasm",
        "runtime/fonts/Inter-Variable.ttf",
        "runtime/fonts/DMSerifDisplay-Regular.ttf",
        "runtime/fonts/DMSerifDisplay-Italic.ttf",
        "runtime/fonts/BebasNeue-Regular.ttf",
    }
    paths = {urlsplit(urljoin(base, name)).path for name in resources}
    for method, url in requests:
        parts = urlsplit(url)
        if parts.scheme == "blob":
            continue
        assert method == "GET" and parts.netloc == urlsplit(base).netloc
        assert SENTINEL not in url and parts.path in paths, url
        assert parts.query in ("", "v=" + PIN[0]), url
        assets.append(parts.path)
    assert assets
    return {
        "fullbleed": first,
        "alignment": proof_result,
        "partial_a4": partial,
        "requests": len(assets),
        "origins": "Same-origin GET only, plus local blob URLs.",
    }


def repeat(out, report, typst):
    project = out / "project"
    project.mkdir()
    check_project(out / "example.zip", project)
    package_files(project, packages={"fullbleed": PIN})

    def execute(*cmd, ok=True):
        result = subprocess.run(
            cmd, cwd=project, timeout=120, capture_output=True, check=False
        )
        assert (result.returncode == 0) == ok, (
            cmd,
            result.stderr.decode("utf8", errors="replace")[-700:],
        )
        return result.stdout.decode().strip()

    execute("node", "render.mjs")
    assert (project / "mail.pdf").read_bytes() == (out / "fullbleed.pdf").read_bytes()
    report["node"] = {
        "version": execute("node", "--version"),
        "same_pdf_as_browser": True,
    }
    extra = (
        "ZIP,Name,City,Street,State,InternalNotes\n00812,New Job,Dune,51 Beach Road,NY,"
        + SENTINEL
    )
    (project / "next.csv").write_text(extra, encoding="utf8")
    execute("node", "render.mjs", "next.csv")
    inspect_pdf(project / "mail.pdf", [["New Job", "51 Beach Road", "Dune, NY 00812"]])
    (project / "next.csv").write_text("Name\nTest", encoding="utf8")
    execute("node", "render.mjs", "next.csv", ok=False)
    if typst:
        report["typst"] = {"version": execute(typst, "--version")}
        execute(
            typst,
            "compile",
            "--ignore-system-fonts",
            "--font-path",
            "fonts",
            "mail.typ",
            "../typst.pdf",
        )
        report["typst"].update(
            inspect_pdf(out / "typst.pdf", sample_rows(), preview=out)
        )
        check_project(out / "partial.zip", project)
        execute(
            typst,
            "compile",
            "--ignore-system-fonts",
            "--font-path",
            "fonts",
            "mail.typ",
            "../typst-a4.pdf",
        )
        inspect_pdf(
            out / "typst-a4.pdf",
            [["Alice", "North"], ["Bob", "South"], ["Carla", "East"]],
            a4=True,
            start=21,
            copies=2,
            x=1.5,
            y=-2,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--browser",
        choices=["chrome", "chromium", "firefox", "webkit"],
        default="chrome",
    )
    parser.add_argument("--typst")
    parser.add_argument("--url")
    parser.add_argument("--samples", action="store_true")
    args = parser.parse_args()
    if args.samples and (not args.typst or args.url):
        parser.error("--samples requires a local build and --typst")
    path = SITE.parent.parent / "checks" / "labels" / args.browser
    path.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        out = Path(temp)
        server = nullcontext(args.url) if args.url else local_site(SITE.parent)
        with server as root, sync_playwright() as pw:
            engine = (
                pw.chromium.launch(channel="chrome")
                if args.browser == "chrome"
                else getattr(pw, args.browser).launch()
            )
            try:
                page = engine.new_page(
                    viewport={"width": 1360, "height": 900}, accept_downloads=True
                )
                address = root if args.url else root.rstrip("/") + "/labels/"
                report = exercise(page, address, out, args.browser)
                report["browser"] = {
                    "name": args.browser,
                    "version": engine.version,
                }
            finally:
                engine.close()
        if args.browser in ("chrome", "chromium") or args.typst:
            repeat(out, report, args.typst)
        report["npm_version"] = PIN[0]
        report["archive_sha256"] = digest((out / "example.zip").read_bytes())
        report["scope"] = (
            "Synthetic addresses checked by slot and page size. Whitespace ignored. No physical printer test."
        )
        (out / "verification.json").write_text(
            json.dumps(report, indent=2) + "\n", encoding="utf8"
        )
        for f in out.iterdir():
            if f.suffix in (".pdf", ".json", ".png"):
                (path / f.name).write_bytes(f.read_bytes())
        if args.samples:
            for name in (
                "verification.json",
                "example.zip",
                "fullbleed.pdf",
                "typst.pdf",
                "alignment.pdf",
            ):
                (SITE / name).write_bytes((out / name).read_bytes())
        print(args.browser, report["fullbleed"]["pages"], report["fullbleed"]["sha256"])


if __name__ == "__main__":
    main()
