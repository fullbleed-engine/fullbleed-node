"""Check the hosted PDF button and the files people actually download."""
import argparse
from contextlib import nullcontext
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from playwright.sync_api import sync_playwright
import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent / "markdown"))
from check import package_files
from serve import SITE, local_site


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def save_download(page, action, dest, filename):
    with page.expect_download(timeout=60_000) as event:
        action()
    item = event.value
    assert item.suggested_filename == filename, item.suggested_filename
    item.save_as(dest)


def read_page(pdf):
    doc = PdfReader(pdf)
    assert len(doc.pages) == 1
    page = doc.pages[0]
    text = " ".join(page.extract_text().split())
    assert "Download PDF" not in text and "Preparing PDF" not in text
    return text, page.mediabox


def receipt(page, out, count, label):
    total = {2: "$50.00", 4: "$86.00"}[count]
    page.locator("#units").select_option(str(count))
    assert page.locator("#total").inner_text() == total
    pdf = out / f"{label}-{count}.pdf"
    save_download(page, lambda: page.locator("#make").press("Enter"), pdf, "grove-1042.pdf")
    text, box = read_page(pdf)
    assert all(t in text for t in ("Grove", f"Field journal {count}", total, "Enjoy the blank pages.")), text
    assert abs(float(box.width) - 148 * 72 / 25.4) < 1 and abs(float(box.height) - 210 * 72 / 25.4) < 1
    assert "Download started" in page.locator("[data-fullbleed-status]").inner_text()
    return digest(pdf)


def verify_zip(archive, build, dest):
    files = ("index.html", "minimal.html", "demo.js", "demo.css", "START.md", "NOTICES.txt", "fullbleed.js")
    with ZipFile(archive) as z:
        assert sorted(z.namelist()) == sorted("fullbleed-button/" + name for name in files)
        for name in files:
            expected = (build / name).read_bytes()
            if name == "index.html":
                expected = expected.replace(b"<body>", b'<body class="offline">', 1)
            entry = z.getinfo("fullbleed-button/" + name)
            assert entry.file_size == len(expected) and z.read(entry) == expected, name
            (dest / name).write_bytes(expected)


def check_amounts(path):
    with pdfium.PdfDocument(path) as pdf:
        page = pdf[0]
        text = page.get_textpage()
        right = []
        for amount in ("$72.00", "$8.00", "$6.00"):
            start, length = text.search(amount).get_next()
            right.append(text.get_charbox(start + length - 1)[2])
        assert max(right) - min(right) < 1, right
        assert min(right) > page.get_width() * 0.75, right
        page.render(scale=4 / 3).to_pil().save(path.with_suffix(".png"))


def compare_node(page, node, work, pdf, *, copy=False):
    if copy:
        job = page.locator("#order").evaluate("""element => Fullbleed.prepareElement(element, {
          copyStyles: true, css: document.getElementById('sheet').textContent
        })""")
        assert "fullbleed-print-" in job["html"] and "rgb(24, 58, 51)" in job["css"]
    else:
        job = dict(html=page.locator("#order").evaluate("element => element.outerHTML"),
                   css=page.locator("#paper").text_content())
        package_files(work)
    (work / "job.json").write_text(json.dumps(job), "utf-8")
    script = """
        const fs = require('node:fs');
        const { renderPdf } = require('fullbleed');
        renderPdf(require('./job.json')).then(r => fs.writeFileSync('node.pdf', r.pdf));
    """
    subprocess.run([node, "-e", script], cwd=work, timeout=60, check=True)
    assert digest(work / "node.pdf") == pdf, "Node and browser receipt bytes differ"


def exercise_api(page, out):
    # All error cases must leave the next request usable.
    codes = page.evaluate("""async () => {
      const el = document.getElementById('receipt');
      const button = document.querySelector('button');
      const status = () => document.querySelector('[data-fullbleed-status]').textContent;
      const codes = [];
      const error = async fn => {
        try { await fn(); } catch (e) {
          if (!(e instanceof Fullbleed.FullbleedError)) throw e;
          codes.push(e.code);
          return;
        }
        throw Error('Expected a failure');
      };
      const duplicate = el.cloneNode(true);
      document.body.append(duplicate);
      button.click();
      if (!status().includes('unique ID')) throw Error(status());
      duplicate.remove();
      button.dataset.fullbleedStyle = 'missing';
      button.click();
      if (!status().includes('style element')) throw Error(status());
      delete button.dataset.fullbleedStyle;
      button.dataset.fullbleedFile = '../bad.pdf';
      button.click();
      if (!status().includes('filename')) throw Error(status());
      delete button.dataset.fullbleedFile;
      const template = document.createElement('template');
      for (const url of ['https://example.invalid/image.png', 'assets/missing.png']) {
        template.innerHTML = '<img src="' + url + '">';
        await error(() => Fullbleed.renderElement(template));
      }
      const abort = new AbortController();
      abort.abort();
      await error(() => Fullbleed.renderPdf({html:'intentional', signal:abort.signal}));
      await error(() => Fullbleed.renderPdf({html:'<div>One</div><div>Two</div>',
                                            css:'div{break-after:page}', maxPages:1}));
      const pdf = await Fullbleed.renderPdf({html:'<p>Ready</p>', previewDpi:36});
      if (pdf.pages !== 1 || pdf.previews[0]?.[0] !== 137) throw Error('No preview');
      el.prepend(button);
      button.click();
      button.click();
      el.querySelector('h1').textContent = 'Order 1043';
      return codes;
    }""")
    assert codes == ["INVALID_INPUT", "INVALID_INPUT", "ABORTED", "PAGE_LIMIT"], codes
    page.wait_for_function("""() => document.querySelector('[data-fullbleed-status]')
                              .textContent.includes('document changed')""", timeout=60_000)
    save_download(page, page.locator("button").click, out / "updated.pdf", "document.pdf")
    text, _ = read_page(out / "updated.pdf")
    assert "Order 1043" in text and "1042" not in text and "document changed" not in text, text
    save_download(page, lambda: page.evaluate("""async () => {
      const target = document.createElement('template');
      target.innerHTML = '<h1>Public copy</h1><p hidden>secret</p><p data-fullbleed-skip>secret</p>' +
        '<input value="secret"><textarea>secret</textarea><select><option>secret</option></select>' +
        '<button>secret</button><script>throw Error("secret")</script>';
      const result = await Fullbleed.renderElement(target, {css:'@page{size:4in 6in}'});
      Fullbleed.download(result, 'public.pdf');
    }"""), out / "template.pdf", "public.pdf")
    text, box = read_page(out / "template.pdf")
    assert "Public copy" in text and "secret" not in text and int(box.width) == 288, (text, box)
    return codes


def verify(args, url, temp):
    out = args.out / args.browser
    out.mkdir(parents=True, exist_ok=True)
    build = args.site / "button"
    base = url.rstrip("/") + "/button/"
    manifest = json.loads((build / "checksums.json").read_bytes())
    assert list(manifest["sha256"]) == sorted(manifest["sha256"]), "Use the same filename order on every OS"
    for name, expected in manifest["sha256"].items():
        assert digest(build / name) == expected, name
    requests, errors, downloads = [], [], []
    with sync_playwright() as pw:
        browser = (pw.chromium.launch(channel="chrome") if args.browser == "chrome"
                   else getattr(pw, args.browser).launch())
        context = browser.new_context(accept_downloads=True, viewport={"width": 1280, "height": 900})
        context.on("request", lambda r: requests.append((r.method, r.url))
                   if not r.url.startswith(("file:", "blob:", "data:")) else None)

        def open_page():
            tab = context.new_page()
            tab.on("pageerror", lambda exc: errors.append(str(exc)))
            tab.on("download", lambda item: downloads.append(item.suggested_filename))
            return tab

        page = open_page()
        page.goto(base, timeout=90_000)
        assert page.evaluate("Fullbleed.version") == manifest["buttonVersion"]
        assert page.evaluate("Fullbleed.engineVersion") == manifest["engineVersion"]
        allowed = {("GET", base + f) for f in ("", "demo.js", "demo.css", "fullbleed.js")}
        assert set(requests) == allowed, requests
        before = len(requests)
        page.screenshot(path=out / "desktop.png", full_page=True)
        initial = receipt(page, out, 2, "online")
        page.set_viewport_size({"width": 390, "height": 844})
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        updated = receipt(page, out, 4, "online")
        page.screenshot(path=out / "mobile.png", full_page=True)
        assert initial != updated and len(requests) == before
        if args.browser == "chrome":
            compare_node(page, args.node, temp, updated)
        page.locator("#match").check()
        styled = receipt(page, out, 4, "styles")
        assert styled != updated and len(requests) == before
        check_amounts(out / "styles-4.pdf")
        if args.browser == "chrome":
            compare_node(page, args.node, temp, styled, copy=True)
        archive = temp / "download.zip"
        save_download(page, page.locator('a[href="fullbleed-button.zip"]').first.click,
                      archive, "fullbleed-button.zip")
        verify_zip(archive, build, temp)
        assert set(requests) <= allowed | {("GET", base + "fullbleed-button.zip")}, requests
        before = len(requests)
        page.close()
        # Playwright WebKit's offline switch also rejects file: navigations.
        # Block web requests explicitly there and check the request log as well.
        if args.browser == "webkit":
            context.route("http://**/*", lambda route: route.abort())
            context.route("https://**/*", lambda route: route.abort())
        else:
            context.set_offline(True)
        page = open_page()
        # Copied padding and font sizes honor the width of this responsive design.
        page.set_viewport_size({"width": 390, "height": 844})
        page.goto((temp / "index.html").as_uri())
        assert not page.locator(".hosted:visible").count()
        assert receipt(page, out, 4, "offline") == updated
        page.locator("#match").check()
        assert receipt(page, out, 4, "offline-styles") == styled
        page.goto((temp / "minimal.html").as_uri())
        save_download(page, page.locator("button").click, out / "minimal.pdf", "document.pdf")
        text, _ = read_page(out / "minimal.pdf")
        assert "Order 1042" in text and "Field journal" in text, text
        codes = exercise_api(page, out)
        assert downloads == ["grove-1042.pdf"] * 3 + ["fullbleed-button.zip", "grove-1042.pdf", "grove-1042.pdf",
                                                     "document.pdf", "document.pdf", "public.pdf"], downloads
        assert not errors and len(requests) == before, (errors, requests[before:])
        version = browser.version
        browser.close()
    report = dict(browser=args.browser, version=version, package=manifest["packageVersion"],
                  engine=manifest["engineVersion"], script=digest(temp / "fullbleed.js"), zip=digest(archive),
                  pdf={p.name: digest(p) for p in sorted(out.glob("*.pdf"))}, downloads=downloads,
                  nodeCompared=args.browser == "chrome", errorsTested=codes, requests=requests)
    (out / "verification.json").write_text(json.dumps(report, indent=2) + "\n", "utf-8")
    print(args.browser, version, "hosted and offline checks passed", updated)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE)
    parser.add_argument("--url", help="Published root of the examples, including trailing slash")
    parser.add_argument("--out", type=Path, default=SITE.parent / "checks/button")
    parser.add_argument("--browser", choices=("chrome", "firefox", "webkit"), default="chrome")
    parser.add_argument("--node", default="node")
    args = parser.parse_args()
    with TemporaryDirectory() as folder, (nullcontext(args.url) if args.url else local_site(args.site)) as root:
        verify(args, root, Path(folder))
