"""Exercise browser downloads, then re-render the downloaded source in Node."""

import argparse
import io
import json
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from contextlib import nullcontext
from hashlib import sha256
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from zipfile import ZipFile

import pypdfium2 as pdfium
from playwright.sync_api import expect, sync_playwright
from pypdf import PdfReader

from prepare import HOST, OUT, PIN, ROOT
from serve import local_site

PRIVATE = "excluded-field-8405"
NAMES = ["Zoë Liang", "Reyes, Ana", "Zoë Liang"]
IDS = ["0017", "0041", "0093"]
FILENAMES = ["001-zoe-liang.pdf", "002-reyes-ana.pdf", "003-zoe-liang.pdf"]


def digest(data):
    return sha256(data).hexdigest()


def normalize(text):
    return "".join(unicodedata.normalize("NFC", text).split())


def inspect_pdf(data, names, references=None, letter=False, preview=None):
    reader = PdfReader(io.BytesIO(data), strict=True)
    assert len(reader.pages) == len(names)
    width, height = (792, 612) if letter else (841.89, 595.28)
    for index, page in enumerate(reader.pages):
        assert abs(float(page.mediabox.width) - width) < 0.02
        assert abs(float(page.mediabox.height) - height) < 0.02
        text = normalize(page.extract_text())
        assert normalize(names[index]) in text and PRIVATE not in text, (index, text)
        assert "Certificate" in text and "WildernessNavigation" in text
        if references:
            assert [ref for ref in IDS if ref in text] == [references[index]], text
            assert "Wood&Stone" in text
    if preview:
        pdf = pdfium.PdfDocument(data)
        page = pdf[0]
        bitmap = page.render(scale=1.5)
        bitmap.to_pil().save(preview)
        bitmap.close()
        page.close()
        pdf.close()
    return digest(data)


def replay(source, output, combined, separate):
    settings = json.loads((ROOT / "example.json").read_bytes())["settings"]
    settings.update(art="Orbit", palette="Ink", issuer="Wood & Stone", paper="Letter")
    expected = {"settings": settings, "recipients": [
        {"name": name, "id": ref} for name, ref in zip(NAMES, IDS)
    ]}
    # Verify every downloaded entry before running any code. Only the selected
    # columns belong in the starter, even when other cells contain long notes.
    trusted = {p.name: p for p in (ROOT / "starter").iterdir() if p.is_file()}
    trusted.update({name: ROOT / name for name in ["certificate.mjs", "render.mjs", "illustration.mjs"]})
    trusted["metrics.mjs"] = OUT / "metrics.mjs"
    for name in ["LICENSE.txt", "fonts/Inter-OFL.txt", "fonts/DMSerifDisplay-OFL.txt"]:
        trusted[name] = OUT / "runtime" / name
    with ZipFile(source) as archive:
        expected_paths = {"certificates/" + name for name in [*trusted, "certificates.json"]}
        assert len(archive.namelist()) == len(expected_paths) and set(archive.namelist()) == expected_paths
        with tempfile.TemporaryDirectory(prefix="fullbleed certificates ") as folder:
            root = Path(folder)
            for name, path in trusted.items():
                data = archive.read("certificates/" + name)
                assert data.decode() == path.read_text("utf8"), name
                (root / name).parent.mkdir(parents=True, exist_ok=True)
                (root / name).write_bytes(data)
            data = archive.read("certificates/certificates.json")
            assert json.loads(data) == expected and PRIVATE.encode() not in data
            (root / "certificates.json").write_bytes(data)
            npm = shutil.which("npm.cmd") if sys.platform == "win32" else shutil.which("npm")
            assert npm
            command = [npm]
            if sys.platform == "win32":
                command = ["node", str(Path(npm).parent / "node_modules/npm/bin/npm-cli.js")]
            assert int(subprocess.check_output(["node", "-p", "process.versions.node.split('.')[0]"])) >= 22
            def run(*args):
                subprocess.run([*command, "--prefix", str(root), *args], cwd=root, check=True, timeout=120)
            run("ci", "--ignore-scripts", "--no-fund", "--no-audit")
            package = json.loads((root / "node_modules/fullbleed/package.json").read_bytes())
            assert package["version"] == PIN[0]
            run("run", "render")
            assert (root / "combined/certificates.pdf").read_bytes() == combined
            run("run", "render", "--", "--separate")
            assert {p.name: p.read_bytes() for p in (root / "individual").iterdir()} == separate
            (output / "project-check.json").write_text(json.dumps({
                "version": package["version"], "combined": digest(combined),
                "individual": [digest(separate[f]) for f in FILENAMES],
            }, indent=2), "utf8")


def check(page, url, out, browser, samples):
    errors, requests = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.context.on("request", lambda r: requests.append((r.method, r.url)))
    page.set_default_timeout(45000)
    page.goto(url)
    def control(key):
        return page.locator("#" + key)
    def ready(position):
        expect(control("pdf")).to_be_enabled(timeout=45000)
        expect(control("zip")).to_be_enabled()
        expect(control("count")).to_have_text(position)
        expect(control("proof")).to_be_visible()
    def grab(key, filename):
        with page.expect_download(timeout=90000) as event:
            control(key).click()
        assert event.value.suggested_filename == filename
        target = out / filename
        event.value.save_as(target)
        assert target.stat().st_size > 500
        return target

    ready("1 of 3")
    assert page.evaluate("new Set([...document.querySelectorAll('[id]')].map(n=>n.id)).size === document.querySelectorAll('[id]').length")
    for width in [320,390,768,1024,1400]:
        page.set_viewport_size({"width": width, "height": 900})
        page.evaluate("document.fonts.ready")
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), width
        if width in (390,1400):
            page.screenshot(path=out / f"view-{width}.png", full_page=True)
    initial = grab("pdf", "certificates.pdf")
    example = initial.read_bytes()
    initial.replace(out / "sample.pdf")
    sample = inspect_pdf(example, ["Sofia Calderón", "Theo Okafor", "Maya Chen"],
                         preview=out / "sample.png")
    if samples:
        assert browser == "chrome" and urlsplit(url).hostname == "127.0.0.1"
        (OUT / "sample.pdf").write_bytes(example)
        (OUT / "sample.png").write_bytes((out / "sample.png").read_bytes())

    control("forward").click()
    ready("2 of 3")
    expect(control("proof")).to_have_attribute("alt", re.compile("Theo Okafor"))
    control("zoom").click()
    expect(control("largeProof")).to_be_visible()
    page.keyboard.press("Escape")
    expect(control("large")).to_be_hidden()
    control("prev").click()
    ready("1 of 3")

    control("names").fill("Too long " * 14)
    expect(control("status")).to_contain_text("Shorten")
    expect(control("pdf")).to_be_disabled()
    expect(control("proof")).to_be_hidden()
    control("names").fill("Unknown 💡")
    expect(control("status")).to_contain_text("U+1F4A1")
    control("file").set_input_files({"name": "bad.csv", "mimeType": "text/csv", "buffer": b"\xff"})
    expect(control("status")).to_contain_text("UTF-8")
    expect(control("zip")).to_be_disabled()

    control("mode").select_option("table")
    control("names").fill("Kim\t01\nLin\t02")
    control("headings").uncheck()
    ready("1 of 2")
    expect(control("person")).to_have_value("0")
    expect(control("proof")).to_have_attribute("alt", re.compile("Kim"))
    control("names").fill("Kim\t01\n\t02")
    expect(control("status")).to_contain_text("recipient 2")

    csv = f'Note,Name,Number\n{PRIVATE},Zoë Liang,0017\nx,"Reyes, Ana",0041\ny,Zoë Liang,0093'
    control("file").set_input_files({"name": "class.csv", "mimeType": "text/csv", "buffer": csv.encode()})
    ready("1 of 3")
    expect(control("nameColumn")).to_have_value("1")
    control("idColumn").select_option("2")
    control("issuer").fill("Wood & Stone")
    page.locator("[data-color=Ink]").click()
    page.locator("[data-art=Orbit]").click()
    control("paper").select_option("Letter")
    ready("1 of 3")
    control("person").select_option("1")
    ready("2 of 3")
    expect(control("proof")).to_have_attribute("alt", re.compile("Reyes, Ana"))

    control("zip").click()
    control("cancel").click()
    expect(control("status")).to_have_text("Export cancelled.")
    ready("2 of 3")
    combined = grab("pdf", "certificates.pdf").read_bytes()
    edited = inspect_pdf(combined, NAMES, IDS, letter=True, preview=out / "edited.png")
    with ZipFile(grab("zip", "certificates.zip")) as archive:
        assert archive.namelist() == FILENAMES
        separate = {k: archive.read(k) for k in FILENAMES}
        for i, filename in enumerate(FILENAMES):
            inspect_pdf(separate[filename], [NAMES[i]], [IDS[i]], letter=True)
    control("codeOpen").click()
    project = grab("projectZip", "fullbleed-certificates.zip")
    replay(project, out, combined, separate)
    if browser == "chrome" and samples:
        control("mode").select_option("lines")
        hundred = [f"Participant {i:03d}" for i in range(1, 101)]
        control("names").fill("\n".join(hundred))
        ready("1 of 100")
        control("person").select_option("99")
        ready("100 of 100")
        with page.expect_download(timeout=150000) as event:
            control("pdf").click()
        event.value.save_as(out / "hundred.pdf")
        inspect_pdf((out / "hundred.pdf").read_bytes(), hundred, letter=True)
    assert not errors, errors
    allowed = {urlsplit(url).path, urlsplit(urljoin(url, "../zip-store.js")).path}
    allowed.update(urlsplit(urljoin(url, f.relative_to(OUT).as_posix())).path
                   for f in OUT.rglob("*") if f.is_file())
    for method, path in requests:
        split = urlsplit(path)
        if split.scheme == "blob":
            continue
        assert method == "GET" and split.netloc == urlsplit(url).netloc, (method, split.netloc)
        assert split.path in allowed and split.query in ("", "v=" + PIN[0]), (split.path, split.query)
    result = {"browser": browser, "package": PIN[0], "sample": sample, "edited": edited,
              "sameOriginGets": sum(urlsplit(path).scheme != "blob" for _, path in requests), "widths": [320,390,768,1024,1400]}
    (out / "verification.json").write_text(json.dumps(result, indent=2), "utf8")
    print(json.dumps(result))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base")
    parser.add_argument("--browser", required=True, choices=["chrome", "firefox", "webkit"])
    parser.add_argument("--samples", action="store_true")
    args = parser.parse_args()
    out = HOST.parent / "checks" / ("certificates-" + args.browser + ("-live" if args.base else ""))
    out.mkdir(exist_ok=True, parents=True)
    with (nullcontext(args.base) if args.base else local_site(HOST)) as site:
        with sync_playwright() as driver:
            app = driver.chromium.launch(channel="chrome") if args.browser == "chrome" else getattr(driver, args.browser).launch()
            try:
                check(app.new_page(), urljoin(site, "certificates/"), out, args.browser, args.samples)
            finally:
                app.close()
