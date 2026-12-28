"""Exercise the prepared or published site and run its exported Node project."""
from __future__ import annotations

import argparse
from base64 import b64encode
from hashlib import sha256, sha512
import io
import json
from pathlib import Path
import shutil
import subprocess
import tarfile
import tempfile
from urllib.parse import urlsplit, unquote
from urllib.request import urlopen
from zipfile import ZipFile

from PIL import Image
from playwright.sync_api import sync_playwright
from pypdf import PdfReader

from prepare import ROOT, PACKAGES, fetch


def wasi_distribution(name, version):
    """Verify the same runtime package pinned by the Node integration."""
    lock = json.loads((ROOT.parents[1] / "package-lock.json").read_bytes())
    record = lock["packages"]["node_modules/" + name]
    url = f"https://registry.npmjs.org/{name}/-/browser_wasi_shim-{version}.tgz"
    assert record["version"] == version and record["resolved"] == url
    with urlopen(url, timeout=45) as response:
        data = response.read(2_000_000)
    assert "sha512-" + b64encode(sha512(data).digest()).decode() == record["integrity"]
    return tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def package_files(location, packages=PACKAGES):
    """Use the pinned browser bundles and the Node engine's explicit WASI dependency."""
    wasi = "@bjorn3/browser_wasi_shim"
    fullbleed = location / "node_modules/fullbleed/package.json"
    for name in [*packages, wasi]:
        if name == wasi:
            dependencies = json.loads(fullbleed.read_bytes())["dependencies"]
            assert set(dependencies) == {wasi}
            archive = wasi_distribution(wasi, dependencies[wasi])
        else:
            archive = fetch(name, pin=packages[name])
        with archive as tar:
            package = location / "node_modules" / name
            for item in tar.getmembers():
                prefix = "package/"
                if not item.isfile() or not item.name.startswith(prefix):
                    continue
                path = item.name[len(prefix):]
                if path == "package.json" or path.startswith(("src/", "dist/", "assets/fonts/")):
                    dest = package / path
                    if not dest.resolve().is_relative_to(package.resolve()):
                        raise ValueError(path)
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    with dest.open("xb") as output:
                        output.write(tar.extractfile(item).read())
    assert (location / "node_modules" / wasi / "dist/index.js").is_file()


def check_project(node, archive, pdf, expected, directory, changed=None, replacement=None):
    with ZipFile(archive) as z:
        assert z.testzip() is None and set(z.namelist()) == expected
        for script in ("render.mjs", "document.mjs"):
            assert z.read(script) == (ROOT / script).read_text(encoding="utf-8").encode()
        for name in expected:
            target = directory / name
            target.parent.mkdir(parents=True, exist_ok=True)
            with target.open("xb") as destination:
                destination.write(z.read(name))
        config = json.loads(z.read("package.json"))
        if "diagrams.mjs" in expected:
            for name in ("package.json", "package-lock.json", "diagrams.mjs"):
                assert z.read(name) == (ROOT / "diagrams" / name).read_text(encoding="utf-8").encode()
            assert json.loads(z.read("assets.json"))["diagrams"] is True
            assert z.read("document.md") == (ROOT / "diagrams/sample.md").read_text(encoding="utf-8").encode()
        else:
            assert config["dependencies"] == {name: pins[0] for name, pins in PACKAGES.items()}
    if "diagrams.mjs" in expected:
        subprocess.run([shutil.which("npm"), "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
                       check=True, cwd=directory, timeout=120)
    else:
        package_files(directory)
    subprocess.run([node, "render.mjs"], check=True, cwd=directory, timeout=90)
    assert (directory / "document.pdf").read_bytes() == pdf.read_bytes(), "Node and browser PDF bytes differ"
    if changed:
        source = directory / "document.md"
        before, after = replacement
        assert source.read_bytes().count(before) == 1
        source.write_bytes(source.read_bytes().replace(before, after))
        subprocess.run([node, "render.mjs"], check=True, cwd=directory, timeout=90)
        assert (directory / "document.pdf").read_bytes() == changed.read_bytes() != pdf.read_bytes()


def check(args):
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    site = args.site.resolve(strict=True)
    out = args.out
    out.mkdir(parents=True, exist_ok=False)
    url = args.url or "http://127.0.0.1:38965/fullbleed-node/"
    prefix = urlsplit(url)
    assert url.endswith("/")
    pages, requests, errors, unexpected = {}, set(), [], []
    # Use Playwright's route handler for local assets, with the same URL layout as Pages.
    types = {".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html; charset=utf-8",
             ".css": "text/css", ".svg": "image/svg+xml", ".wasm": "application/wasm", ".ttf": "font/ttf"}

    def route(handler):
        request = handler.request
        parts = urlsplit(request.url)
        name = unquote(parts.path.removeprefix(prefix.path)) or "index.html"
        path = (site / name).resolve()
        if (request.method != "GET" or parts.netloc != prefix.netloc or parts.scheme != prefix.scheme
                or not parts.path.startswith(prefix.path) or parts.query not in ("", "v=" + PACKAGES["fullbleed"][0])
                or not path.is_relative_to(site) or not path.is_file()):
            unexpected.append((request.method, parts.path[:80]))
            handler.abort()
            return
        requests.add(name)
        if args.url:
            handler.continue_()
        else:
            handler.fulfill(body=path.read_bytes(), content_type=types[path.suffix])

    def download(page, selector, name):
        with page.expect_download(timeout=45000) as got:
            page.click("#" + selector)
        destination = out / name
        got.value.save_as(destination)
        return destination

    def ready(page):
        page.wait_for_selector("#status[data-kind=ok], #status[data-kind=error]", timeout=70000)
        assert page.get_attribute("#status", "data-kind") == "ok", page.text_content("#status")
        page.locator("#page").evaluate("image => image.decode()")
        assert page.evaluate("!document.querySelector('#download').disabled")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    def text(path, size, count=None):
        reader = PdfReader(path)
        if count:
            assert len(reader.pages) == count
        for doc_page in reader.pages:
            assert abs(float(doc_page.mediabox.width) - size[0]) < 1
            assert abs(float(doc_page.mediabox.height) - size[1]) < 1
        pages[path.name] = len(reader.pages)
        return " ".join(" ".join(p.extract_text() for p in reader.pages).split())

    def new_tab(browser, width, height, suffix=""):
        ctx = browser.new_context(viewport={"width": width, "height": height}, accept_downloads=True)
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.set_default_timeout(45000)
        page.on("pageerror", lambda error: errors.append(str(error)[:220]))
        page.on("console", lambda msg: errors.append(msg.text[:220]) if msg.type == "error" else None)
        response = page.goto(url + suffix, wait_until="domcontentloaded", timeout=65000)
        assert response.status == 200
        ready(page)
        return page

    diagrams = (site / "diagrams.js").is_file()
    math = (site / "math.mjs").is_file()
    letter, a4 = (612, 792), (595, 842)
    common = {"START.md", "LICENSE", "package.json", "render.mjs", "document.mjs", "document.md",
              "print.css", "assets.json"}
    sample_pdf = out / "sample.pdf"
    custom_pdf = out / "custom.pdf"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome", headless=True)
        page = new_tab(browser, 1370, 945)
        assert page.is_visible("#typeset") == math and "math.mjs" not in requests
        assert page.is_visible("#diagrams") == diagrams and "diagrams.js" not in requests
        page.screenshot(path=out / "desktop.png")
        download(page, "download", sample_pdf.name)
        sample_text = text(sample_pdf, a4, 1)
        assert all(s in sample_text for s in ("A field guide to dusk", "18:55", "One last sketch"))
        standard = download(page, "export", "sample.zip")
        print("Sample PDF and project downloaded", flush=True)

        page.set_input_files("#file", {"name": "brief.md", "mimeType": "text/markdown",
                             "buffer": b"# Flight log\n\nLocal sample 37\n\n<script>1</script>\n\n![Remote](https://example.invalid/a.png)\n\n![Chart](chart.png)\n\n**End marker**"})
        page.wait_for_selector('#filename:has-text("brief.md")')
        ready(page)
        assert "2 image label" in page.text_content("#status")
        page.select_option("#theme", "studio")
        page.select_option("#paper", "Letter")
        page.click("#css-tab")
        page.fill("#custom", "h1 { color: #ad3915; } p { font-size: 13pt; }")
        css = download(page, "save", "print.css").read_text(encoding="utf-8")
        assert "size: Letter" in css and "#ad3915" in css and "Bebas Neue" in css
        page.click("#md-tab")
        image = io.BytesIO()
        Image.new("RGB", (100, 32), color=(205, 64, 39)).save(image, "PNG")
        page.set_input_files("#image-file", {"name": "chart.png", "mimeType": "image/png", "buffer": image.getvalue()})
        page.wait_for_selector('#status:has-text("1 image label"), #status[data-kind=error]')
        ready(page)
        font = ROOT.parents[1] / "test/fonts/family/LibreCaslonText[wght].ttf"
        page.set_input_files("#font-file", str(font))
        page.wait_for_selector("#remove-font:visible")
        ready(page)
        download(page, "download", custom_pdf.name)
        custom_text = text(custom_pdf, letter, 1)
        assert "Local sample 37" in custom_text and "<script>1</script>" in custom_text and "[Remote]" in custom_text
        assert "End marker" in custom_text and b"LibreCaslon" in custom_pdf.read_bytes()
        assert b"/Subtype /Image" in custom_pdf.read_bytes()
        custom = download(page, "export", "custom.zip")
        print("Local PNG, uploaded font, escaped HTML, print CSS, and Letter passed", flush=True)

        # Editing invalidates the previous PDF immediately, even before a new worker is started.
        page.fill("#markdown", "")
        assert page.evaluate("document.querySelector('#download').disabled && document.querySelector('#export').disabled")
        page.wait_for_selector('#status:has-text("Waiting")')
        page.fill("#markdown", "## Lines\n\n" + "\n\n".join(f"Line {i:03}" for i in range(75)))
        ready(page)
        many = download(page, "download", "pages.pdf")
        long_text = text(many, letter)
        assert pages[many.name] >= 2 and all(f"Line {i:03}" in long_text for i in range(75))
        page.click("#next")
        assert page.text_content("#position").startswith("2 /")
        page.click("#prev")
        page.click("#zoom")
        assert page.get_attribute("#zoom", "aria-pressed") == "true"
        page.set_input_files("#file", {"name": "broken.md", "mimeType": "text/markdown", "buffer": b"\xff"})
        page.wait_for_selector("#notice:visible")
        assert "UTF-8" in page.text_content("#notice")
        assert "Line 074" in page.input_value("#markdown")
        # Cancel as soon as rendering starts, before either worker can finish.
        page.evaluate("""() => {
            const action = document.getElementById('action');
            const observer = new MutationObserver(() => {
                if (!action.hidden && action.textContent === 'Cancel') {
                    observer.disconnect();
                    action.click();
                }
            });
            observer.observe(action, {attributes:true, childList:true});
        }""")
        page.fill("#markdown", "# Recovery check")
        page.wait_for_selector('#status:has-text("Cancelled")')
        assert page.evaluate("document.querySelector('#download').disabled")
        page.click("#action")
        ready(page)
        page.fill("#markdown", "x" * (201 * 1024))
        page.wait_for_selector("#status[data-kind=error]")
        assert "200 KiB" in page.text_content("#status")
        assert page.evaluate("document.querySelector('#download').disabled")
        page.fill("#markdown", "# Recovered")
        ready(page)
        print("Stale download, pagination, zoom and invalid import checks passed", flush=True)
        mobile = new_tab(browser, 390, 844)
        mobile.screenshot(path=out / "mobile-edit.png")
        mobile.click("#preview-view")
        mobile.wait_for_selector("#page:visible")
        mobile.screenshot(path=out / "mobile-preview.png")
        assert download(mobile, "download", "mobile.pdf").read_bytes() == sample_pdf.read_bytes()
        mobile.click("#edit-view")
        mobile.select_option("#theme", "ink")
        ready(mobile)
        ink = download(mobile, "download", "ink.pdf")
        assert ink.read_bytes() != sample_pdf.read_bytes()
        assert "One last sketch" in text(ink, a4)
        for width in (320, 768, 800, 1024):
            mobile.set_viewport_size({"width": width, "height": 800})
            assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        # Exercise public-file links without giving the CI job network access
        # to GitHub. All other routes retain the original same-site allowlist.
        public = browser.new_context(viewport={"width": 1270, "height": 930}, accept_downloads=True,
                                     permissions=["clipboard-write", "clipboard-read"])
        public.route("**/*", route)
        allowed = "https://raw.githubusercontent.com/example/demo/HEAD/README.md"
        imports = []
        source = """# Handbook

Outside the selected section.

## Field **notes**

Boat launch at 07:00.

```sh
# A comment
```

### Cargo

> ## Quoted heading

![External](https://example.invalid/photo.jpg)

Final marker.

<a id="legacy-link"></a>

## Return

After the selected section.
""".replace("\n", "\r\n")

        def github(handler):
            request = handler.request
            assert request.url == allowed and request.method == "GET"
            assert not {"cookie", "authorization", "referer"}.intersection(request.all_headers())
            imports.append(request.url)
            handler.fulfill(content_type="text/plain", body=source.encode(),
                            headers={"Access-Control-Allow-Origin": "*"})

        public.route("https://raw.githubusercontent.com/**", github)
        shared = public.new_page()
        shared.on("pageerror", lambda error: errors.append(str(error)[:220]))
        shared.goto(url + "#github=example/demo&theme=ink&paper=Letter&section=field-notes")
        shared.wait_for_selector("#github-dialog[open]")
        ready(shared)
        assert not imports
        shared.screenshot(path=out / "github-prompt.png")
        shared.click("#github-fetch")
        shared.wait_for_selector("#repository:visible")
        ready(shared)
        assert imports == [allowed]
        assert shared.input_value("#theme") == "ink" and shared.input_value("#paper") == "Letter"
        assert shared.input_value("#section") == "field-notes"
        assert shared.locator("#section option").count() == 5
        assert "1 image label" in shared.inner_text("#status")
        assert shared.input_value("#markdown").startswith("## Field")
        assert shared.input_value("#markdown").rstrip().endswith("Final marker.")
        excerpt = download(shared, "download", "section.pdf")
        body = text(excerpt, letter, 1)
        assert "Boat launch" in body and "Final marker" in body
        assert "Outside" not in body and "After the selected" not in body
        section_project = download(shared, "export", "section.zip")
        with ZipFile(section_project) as z:
            assert z.read("document.md").decode() == shared.input_value("#markdown")
        shared.screenshot(path=out / "github-section.png")
        shared.select_option("#section", "")
        ready(shared)
        assert "Outside" in shared.input_value("#markdown")
        shared.select_option("#section", "cargo")
        ready(shared)
        assert "Boat launch" not in shared.input_value("#markdown")
        shared.fill("#markdown", "# Private local edit")
        shared.select_option("#theme", "studio")
        ready(shared)
        shared.click("#copy-link")
        shared.wait_for_selector('#share-status:has-text("Copied")')
        link = shared.evaluate("navigator.clipboard.readText()")
        assert link == url + "#github=example/demo/blob/HEAD/README.md&theme=studio&paper=Letter&section=cargo"
        shared.click("#copy-badge")
        shared.wait_for_selector('#share-status:has-text("Badge copied")')
        badge = shared.evaluate("navigator.clipboard.readText()")
        assert badge == f"[![Print PDF with Fullbleed]({url}print-pdf.svg)]({link})"
        # Declining replacement must keep the selection and current PDF.
        shared.once("dialog", lambda confirm: confirm.dismiss())
        shared.select_option("#section", "return")
        assert shared.input_value("#section") == "cargo"
        assert shared.input_value("#markdown") == "# Private local edit"
        assert "Private local edit" in text(download(shared, "download", "edited.pdf"), letter, 1)
        shared.set_viewport_size({"width": 320, "height": 820})
        ready(shared)
        shared.screenshot(path=out / "github-mobile.png")
        shared.click("#open-github")
        shared.fill("#github-source", "https://example.invalid/secret.md")
        shared.click("#github-fetch")
        shared.wait_for_selector("#github-result[data-error]")
        shared.press("#github-source", "Escape")
        assert shared.input_value("#markdown") == "# Private local edit"
        assert imports == [allowed]
        if diagrams:
            assert "diagrams.js" not in requests
            demo = new_tab(browser, 1370, 945, "#mermaid")
            assert demo.is_checked("#diagrams") and "diagrams.js" in requests
            demo.screenshot(path=out / "diagrams.png")
            dispatch = download(demo, "download", "dispatch.pdf")
            contents = text(dispatch, a4, 1)
            assert "One order, two paths" in contents and "flowchart" not in contents
            images = PdfReader(dispatch).pages[0].images
            assert len(images) == 2
            for i, image in enumerate(images):
                rgb = image.image.convert("RGB")
                assert rgb.width > 250 and rgb.height > 150
                assert all(low < 70 and high > 210 for low, high in rgb.getextrema())
                image.image.save(out / f"diagram-{i}.png")
            diagram_project = download(demo, "export", "dispatch.zip")
            demo.fill("#markdown", demo.input_value("#markdown").replace("C[Pack]", "C[Ship]"))
            ready(demo)
            changed = download(demo, "download", "changed.pdf")
            demo.fill("#markdown", "# Timeline\n\n```mermaid\ngantt\n```")
            demo.wait_for_selector("#status[data-kind=error]")
            assert "Mermaid at line 3" in demo.text_content("#status")
            assert demo.is_disabled("#download") and demo.is_disabled("#export")
            demo.uncheck("#diagrams")
            ready(demo)
            assert "gantt" in text(download(demo, "download", "code.pdf"), a4, 1)
            phone = new_tab(browser, 320, 820)
            phone.click("#diagram-sample")
            ready(phone)
            assert phone.get_attribute("#preview-view", "aria-pressed") == "true"
            phone.wait_for_selector("#page:visible")
            assert phone.evaluate("scrollY === 0")
            assert download(phone, "download", "diagram-phone.pdf").read_bytes() == dispatch.read_bytes()
            phone.screenshot(path=out / "diagram-phone.png")

            source = (ROOT / "diagrams/sample.md").read_text(encoding="utf-8")
            via = public.new_page()
            via.goto(url + "#github=example/demo&theme=field&paper=A4&diagrams=mermaid")
            via.wait_for_selector("#github-dialog[open]")
            assert "Mermaid enabled" in via.text_content("#github-result") and imports == [allowed]
            via.click("#github-fetch")
            via.wait_for_selector("#repository:visible")
            ready(via)
            assert via.is_checked("#diagrams") and imports == [allowed, allowed]
            assert download(via, "download", "diagram-github.pdf").read_bytes() == dispatch.read_bytes()
            via.select_option("#section", "booking-a-pickup")
            ready(via)
            via.click("#copy-badge")
            via.wait_for_selector('#share-status:has-text("Badge copied")')
            assert "&diagrams=mermaid&section=booking-a-pickup)" in via.evaluate("navigator.clipboard.readText()")
        if math:
            assert "math.mjs" not in requests
            lab = new_tab(browser, 1370, 945, "#math")
            assert lab.is_checked("#typeset") and not lab.is_checked("#diagrams") and "math.mjs" in requests
            assert lab.evaluate("scrollY === 0")
            lab.screenshot(path=out / "math.png")
            original = download(lab, "download", "pendulum.pdf")
            contents = text(original, a4, 1)
            assert "The pendulum clock" in contents and "Set the clock" in contents and "\\sqrt" not in contents
            # Require visible vector paths. A missing equation is also absent
            # from text extraction, so text alone cannot catch blank output.
            pdf_page = PdfReader(original).pages[0]
            assert not pdf_page.images
            assert sum(op == b"c" for _, op in pdf_page.get_contents().operations) > 500
            math_project = download(lab, "export", "pendulum.zip")
            with ZipFile(math_project) as archive:
                assert json.loads(archive.read("assets.json"))["math"] is True
                assert archive.read("math.mjs") == (site / "math.mjs").read_bytes()
            replacement = (r"\frac{L}{g}", r"\frac{2L}{g}")
            lab.fill("#markdown", lab.input_value("#markdown").replace(*replacement))
            ready(lab)
            revised = download(lab, "download", "pendulum-edit.pdf")
            lab.fill("#markdown", r"$$\frac{1}$$")
            lab.wait_for_selector("#status[data-kind=error]")
            assert "Equation 1." in lab.text_content("#status")
            assert lab.is_disabled("#download") and lab.is_disabled("#export")
            lab.uncheck("#typeset")
            ready(lab)
            assert "\\frac" in text(download(lab, "download", "plain-math.pdf"), a4, 1)
            phone = new_tab(browser, 320, 820)
            phone.click("#math-sample")
            ready(phone)
            phone.wait_for_selector("#page:visible")
            assert download(phone, "download", "math-phone.pdf").read_bytes() == original.read_bytes()
            phone.screenshot(path=out / "math-phone.png")
        public.close()
        print("Verified opt-in GitHub import, section links, badge, downloads and edit recovery", flush=True)
        browser.close()
    assert not errors and not unexpected, (errors, unexpected)
    for pdf, archive, expected in [(sample_pdf, standard, common), (excerpt, section_project, common),
                                   (custom_pdf, custom, common | {"images/1.png", "body.ttf"})]:
        with tempfile.TemporaryDirectory(prefix="fullbleed-md-") as folder:
            check_project(args.node, archive, pdf, expected, Path(folder))
    if diagrams:
        with tempfile.TemporaryDirectory(prefix="fullbleed-diagrams-") as folder:
            check_project(args.node, diagram_project, dispatch, common | {"package-lock.json", "diagrams.mjs"},
                          Path(folder), changed, (b"C[Pack]", b"C[Ship]"))
        print("Verified diagram export and edited PDF in Chrome and Node", flush=True)
    if math:
        with tempfile.TemporaryDirectory(prefix="fullbleed-math-") as folder:
            check_project(args.node, math_project, original, common | {"math.mjs"}, Path(folder),
                          revised, tuple(s.encode() for s in replacement))
        print("Verified equation export and edited PDF in Chrome and Node", flush=True)
    record = {"mathProjectAndEdit": math, "diagramProjectAndEdit": diagrams, "url": args.url or "local", "pages": pages, "observedGets": sorted(requests),
              "unexpectedRequests": unexpected, "browserErrors": errors, "nodeMatchesBothPdfs": True,
              "github": {"mockedRequests": imports, "exportMatches": True, "link": link, "badge": badge},
              "evidence": {f.name: sha256(f.read_bytes()).hexdigest() for f in out.iterdir() if f.is_file()}}
    (out / "verification.json").write_text(json.dumps(record, indent=2) + "\n", encoding="utf-8")
    print("Verified desktop, mobile, all requests and standard project exports", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=ROOT / "output/site")
    parser.add_argument("--out", type=Path, default=ROOT / "output/checks")
    parser.add_argument("--url")
    parser.add_argument("--node", default="node")
    check(parser.parse_args())
