"""Exercise the deployed files and downloads with fictional data only."""

from __future__ import annotations

import argparse
import json
from contextlib import nullcontext
from urllib.parse import urljoin, urlsplit
from zipfile import ZipFile

from evidence import digest, inspect, project
from playwright.sync_api import expect, sync_playwright
from prepare import HOST, OUT, PIN, ROOT
from serve import local_site


def save(page, selector, file):
    if selector in ("#html", "#json", "#project"):
        page.locator("#exports summary").click()
    with page.expect_download() as event:
        page.locator(selector).click()
    event.value.save_as(file)


def exercise(browser, base, folder):
    page = browser.new_page(
        viewport={"width": 1390, "height": 920}, accept_downloads=True
    )
    page.set_default_timeout(50000)
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("dialog", lambda dialog: dialog.accept())
    page.context.on("request", lambda r: requests.append((r.method, r.url)))
    assert page.goto(base, wait_until="domcontentloaded").ok

    def ready():
        page.locator("#pdf:enabled").wait_for()
        page.locator("#page").evaluate("img => img.decode()")
        assert page.locator("#page").evaluate("img => img.naturalWidth") > 900

    ready()
    result = {}
    expect(page.locator("#count")).to_have_text("1 / 1")
    example = json.loads((ROOT / "example.json").read_text("utf8"))
    sample = folder / "example.pdf"
    page.screenshot(path=folder / "editor.png")
    save(page, "#pdf", sample)
    save(page, "#project", folder / "download.zip")
    save(page, "#html", folder / "example.html")
    assert "Pine &amp; Field Studio" in (folder / "example.html").read_text("utf8")
    result["sample"], _ = inspect(
        sample,
        "A4",
        ["Mara Ellis", "Shoreline", "InDesign"],
        [
            ("Senior exhibition designer", "Apr 2022 – Present"),
            ("Spatial designer", "Jun 2018 – Mar 2022"),
        ],
    )
    assert result["sample"]["pages"] == 1
    project(
        folder / "download.zip", sample, example, {"theme": "atelier", "paper": "A4"}
    )

    # Edit and recover, including updates that supersede an unfinished preview.
    name = page.get_by_label("Full name", exact=True)
    name.fill("First edit")
    name.fill("Casey Reed")
    page.locator('[data-theme="signal"]').click()
    page.locator("#paper").select_option("Letter")
    ready()
    save(page, "#pdf", folder / "letter.pdf")
    result["letter"], text = inspect(
        folder / "letter.pdf", "Letter", ["Casey Reed", "Shoreline"]
    )
    assert "MaraEllis" not in "".join(text)
    page.locator("#code").click()
    source = page.locator("#source")
    source.fill('{"basics":[')
    expect(page.locator("#alert")).to_be_visible()
    for key in ("pdf", "project", "html", "zip", "json"):
        expect(page.locator("#" + key)).to_be_disabled()
    page.locator("#fields").click()
    expect(source).to_be_visible()

    # A profile URL and markup-like text must not be fetched or become live HTML.
    data = {
        "basics": {
            "name": "Jo Lin",
            "image": "https://image.invalid/photo.png",
            "summary": "<img src=x> & <script>broken()</script>",
        },
        "custom": {"source": "Hidden field"},
    }
    source.fill(json.dumps(data))
    page.locator("#fields").click()
    page.locator('[data-theme="classic"]').click()
    page.locator("#form details").filter(has_text="Experience").locator(
        "summary"
    ).click()
    page.locator("#form .new:visible").click()
    page.get_by_label("Job title").fill("Glass artist")
    page.locator("#form .new:visible").click()
    page.get_by_label("Job title").last.fill("Model maker")
    page.get_by_role("button", name="Move Experience entry 2 up").click()
    expect(page.get_by_label("Job title").first).to_have_value("Model maker")
    page.locator("#form .remove:visible").last.click()
    ready()
    save(page, "#json", folder / "reopened.json")
    data["work"] = [{"position": "Model maker"}]
    assert json.loads((folder / "reopened.json").read_text("utf8")) == data
    save(page, "#html", folder / "escaped.html")
    html = (folder / "escaped.html").read_text("utf8")
    assert (
        "&lt;script&gt;" in html
        and "<script" not in html
        and "image.invalid" not in html
    )
    save(page, "#pdf", folder / "edited.pdf")
    result["edited"], texts = inspect(
        folder / "edited.pdf", "Letter", ["Jo Lin", "Model maker", "broken()"]
    )
    assert "Hiddenfield" not in "".join(texts)
    page.locator("#blank").click()
    expect(page.locator("#pdf")).to_be_disabled()
    name.fill("New document")
    ready()

    # Import a long history. Each short role, including its last line, must
    # appear on a single page and each page must contain the expected text.
    history = {
        "basics": {"name": "Casey Morgan"},
        "work": [
            {
                "position": f"Role {i:02d}",
                "name": f"Workshop {i:02d}",
                "startDate": "2019",
                "endDate": "2023",
                "highlights": [*example["work"][0]["highlights"], f"END-{i:02d}"],
            }
            for i in range(12)
        ],
    }
    page.locator("#file").set_input_files(
        {
            "name": "long.json",
            "mimeType": "application/json",
            "buffer": json.dumps(history).encode(),
        }
    )
    expect(name).to_have_value("Casey Morgan")
    ready()
    save(page, "#pdf", folder / "long.pdf")
    save(page, "#zip", folder / "long.zip")
    markers = [f"{i:02d}" for i in range(12)]
    expected = (
        ["Casey Morgan"]
        + [f"Role {i}" for i in markers]
        + [f"END-{i}" for i in markers]
    )
    result["history"], pages = inspect(folder / "long.pdf", "Letter", expected)
    assert len(pages) >= 2
    for i in markers:
        assert (
            sum(
                f"Role{i}" in t and f"Workshop{i}" in t and f"END-{i}" in t
                for t in pages
            )
            == 1
        )
    project(
        folder / "long.zip",
        folder / "long.pdf",
        history,
        {"theme": "classic", "paper": "Letter"},
    )
    page.locator("#next").click()
    expect(page.locator("#count")).to_have_text(f"2 / {len(pages)}")
    page.locator("#prev").click()
    page.set_viewport_size({"width": 375, "height": 812})
    page.locator("#preview").click()
    expect(page.locator("#page")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.locator("#enlarge").click()
    assert page.locator("#desk").evaluate("el => el.scrollWidth > el.clientWidth")
    page.locator("#enlarge").click()
    page.screenshot(path=folder / "phone.png")
    page.locator("#edit").click()
    expect(name).to_be_visible()
    page.locator("#file").set_input_files(
        {"name": "broken.json", "mimeType": "application/json", "buffer": b"{"}
    )
    expect(page.locator("#alert")).to_contain_text("File not opened")
    expect(name).to_have_value("Casey Morgan")
    assert not errors, errors
    allowed = {
        urlsplit(urljoin(base, name)).path
        for name in (
            "",
            "index.html",
            "mark.svg",
            "app.js",
            "fields.mjs",
            "project.js",
            "theme.mjs",
            "style.css",
            "../zip-store.js",
            *("runtime/" + name for name in ("worker.js", "client.js", "engine.wasm")),
            *("runtime/fonts/" + p.name for p in (OUT / "runtime/fonts").glob("*.ttf")),
        )
    }
    assert requests
    for method, url in requests:
        parts = urlsplit(url)
        if parts.scheme == "blob":
            continue
        assert method == "GET" and parts.netloc == urlsplit(base).netloc, url
        assert parts.path in allowed and parts.query in ("", "v=" + PIN[0]), url
    result["network"] = {
        "observed_requests": len(requests),
        "only_local_assets_and_blob_downloads": True,
    }
    page.close()
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--browser",
        choices=["chrome", "chromium", "firefox", "webkit"],
        default="chrome",
    )
    parser.add_argument("--samples", action="store_true")
    parser.add_argument("--live", action="store_true")
    args = parser.parse_args()
    if not __debug__ or (args.live and args.samples):
        raise ValueError("Enable assertions and write samples only from local builds.")
    folder = (
        HOST.parent
        / "checks"
        / ("resume-" + args.browser + ("-live" if args.live else ""))
    )
    folder.mkdir(parents=True, exist_ok=True)
    public = "https://fullbleed-engine.github.io/fullbleed-node/"
    local = nullcontext(public) if args.live else local_site(HOST)
    with local as site, sync_playwright() as pw:
        browser = (
            pw.chromium.launch(channel="chrome")
            if args.browser == "chrome"
            else getattr(pw, args.browser).launch()
        )
        report = exercise(browser, urljoin(site, "resume/"), folder)
        report["browser"] = args.browser + " " + browser.version
        browser.close()
    report["fullbleed"] = PIN[0]
    if args.samples or args.live:
        project(
            folder / "download.zip",
            folder / "example.pdf",
            json.loads((ROOT / "example.json").read_text("utf8")),
            {"theme": "atelier", "paper": "A4"},
            repeat=True,
        )
        with ZipFile(folder / "long.zip") as archive:
            data = json.loads(archive.read("resume.json"))
        project(
            folder / "long.zip",
            folder / "long.pdf",
            data,
            {"theme": "classic", "paper": "Letter"},
            repeat=True,
        )
        report["node_matches"] = ["sample", "history"]
    if args.samples:
        project(
            OUT / "project.zip",
            folder / "example.pdf",
            json.loads((ROOT / "example.json").read_text("utf8")),
            {"theme": "atelier", "paper": "A4"},
            repeat=True,
        )
        report["project_sha256"] = digest(OUT / "project.zip")
    (folder / "verification.json").write_text(
        json.dumps(report, indent=2) + "\n", "utf8"
    )
    if args.samples:
        for name in ["verification.json", "example.pdf", "example-1.png"]:
            (OUT / name).write_bytes((folder / name).read_bytes())
    print(report["browser"], report["sample"]["sha256"], report["history"]["pages"])


if __name__ == "__main__":
    main()
