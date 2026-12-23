"""Check the real PDF text, line placement and offline project exports."""

from __future__ import annotations

import json
import shutil
import subprocess
import tempfile
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
SIZES = {"A4": (595.28, 841.89), "Letter": (612, 792)}


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def normalize(text):
    return "".join(text.split())


def inspect(path, paper, expected, pairs=()):
    """Require both readers to find the text, and distinct boxes for role/date pairs."""
    native = pdfium.PdfDocument(path)
    reader = PdfReader(path)
    assert len(reader.pages) == len(native) > 0
    texts, rasters, positions = [], [], []
    w, h = SIZES[paper]
    for number, page in enumerate(native):
        assert all(
            abs(a - b) < 0.1 for a, b in zip(page.get_size(), (w, h), strict=True)
        )
        layer = page.get_textpage()
        source = layer.get_text_bounded()
        text = normalize(source)
        second = normalize(reader.pages[number].extract_text())
        assert text and second
        for phrase in expected:
            assert (normalize(phrase) in text) == (normalize(phrase) in second), (
                number,
                phrase,
            )
        for index in range(layer.count_chars()):
            if not layer.get_text_range(index, 1).strip():
                continue
            left, bottom, right, top = layer.get_charbox(index)
            assert min(left, bottom, w - right, h - top) > 15, (
                number,
                index,
                left,
                bottom,
                right,
                top,
            )
        for role, date in pairs:
            if normalize(role) not in text:
                continue
            a = layer.search(role, match_case=True).get_next()
            b = layer.search(date, match_case=True).get_next()
            assert a and b, (role, date)
            last = layer.get_charbox(a[0] + a[1] - 1)
            first = layer.get_charbox(b[0])
            gap = first[0] - last[2]
            assert gap > 8 and abs(first[1] - last[1]) < 6, (role, date, last, first)
            positions.append(
                {"role": role, "date": date, "horizontal_gap_pt": round(gap, 2)}
            )
        bitmap = page.render(scale=1.5)
        preview = path.with_name(f"{path.stem}-{number + 1}.png")
        bitmap.to_pil().save(preview)
        rasters.append(digest(preview))
        texts.append(text)
        layer.close()
        page.close()
    native.close()
    assert len(positions) == len(pairs)
    for phrase in expected:
        assert any(normalize(phrase) in t for t in texts), phrase
    return {
        "sha256": digest(path),
        "paper": paper,
        "pages": len(texts),
        "checked": list(expected),
        "positions": positions,
        "raster_sha256": rasters,
    }, texts


def project(path, pdf, data, options, repeat=False):
    names = {
        "theme.mjs",
        "render.mjs",
        "resume.json",
        "settings.json",
        "README.md",
        "LICENSE",
        "package.json",
        "package-lock.json",
    }
    with ZipFile(path) as z:
        assert set(z.namelist()) == names and len(z.namelist()) == len(names)
        assert json.loads(z.read("resume.json")) == data
        assert json.loads(z.read("settings.json")) == options
        # Run only locally checked source, even when checking a live download.
        for file in names - {"resume.json", "settings.json"}:
            ref = (
                ROOT.parents[1]
                if file == "LICENSE"
                else ROOT
                if file.endswith(".mjs")
                else ROOT / "starter"
            ) / file
            assert z.read(file).decode().replace("\r\n", "\n") == ref.read_text("utf8")
        if not repeat:
            return
        with tempfile.TemporaryDirectory() as directory:
            folder = Path(directory)
            for name in names:
                (folder / name).write_bytes(z.read(name))
            subprocess.run(
                [
                    shutil.which("npm"),
                    "ci",
                    "--ignore-scripts",
                    "--no-audit",
                    "--no-fund",
                ],
                cwd=folder,
                check=True,
                timeout=180,
            )
            cmd = ["node", "render.mjs"]
            subprocess.run(cmd, cwd=folder, check=True, timeout=115)
            copy = folder / "resume.pdf"
            assert copy.read_bytes() == pdf.read_bytes()
            result = subprocess.run(
                cmd, cwd=folder, check=False, capture_output=True, timeout=115
            )
            assert result.returncode != 0 and b"existing file" in result.stderr
            assert digest(copy) == digest(pdf)
            (folder / "new.json").write_text('{"basics":{"name":"Cove Test"}}', "utf8")
            subprocess.run(
                cmd + ["new.json", "updated.pdf"], cwd=folder, check=True, timeout=115
            )
            inspect(folder / "updated.pdf", options["paper"], ["Cove Test"])
