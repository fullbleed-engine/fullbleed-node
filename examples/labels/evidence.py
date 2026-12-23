"""Compare extracted PDF text inside every expected label, including skipped positions."""

import csv
import json
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "markdown/output/site/labels"
SENTINEL = "not-on-a-label-4937"
MM = 72 / 25.4


def digest(data):
    return sha256(data).hexdigest()


def sample_rows():
    with (ROOT / "example.csv").open(encoding="utf8", newline="") as file:
        return [
            [name, street, city + ", " + state + " " + code]
            for name, street, city, state, code in list(csv.reader(file))[1:]
        ]


def compact(value):
    return "".join(value.split())


def inspect_pdf(
    path, rows, *, a4=False, start=1, copies=1, x=0, y=0, proof=False, preview=None
):
    raw = path.read_bytes()
    assert SENTINEL.encode() not in raw
    reader = PdfReader(BytesIO(raw))
    width, height, edge, top, pitch, w, h, slots = (
        (210 * MM, 297 * MM, 7.25 * MM, 15.15 * MM, 66 * MM, 63.5 * MM, 38.1 * MM, 21)
        if a4
        else (612, 792, 13.5, 36, 198, 189, 72, 30)
    )
    values = [[] for _ in range(start - 1)] + [a for a in rows for _ in range(copies)]
    if proof:
        values = values[:slots]
    expected = (len(values) + slots - 1) // slots
    assert len(reader.pages) == expected
    report = []
    with pdfium.PdfDocument(raw) as f:
        assert len(f) == expected
        for p, page in enumerate(f):
            assert (
                abs(page.get_width() - width) < 0.01
                and abs(page.get_height() - height) < 0.01
            )
            text = page.get_textpage()
            assert SENTINEL not in text.get_text_bounded()
            found = 0
            for i in range(slots):
                row = p * slots + i
                target = values[row] if row < len(values) else []
                left = edge + x * MM + (i % 3) * pitch
                upper = height - top - y * MM - (i // 3) * h
                # A conservative inset catches drift and late line wraps at every slot.
                inside = text.get_text_bounded(
                    left + 3, upper - h + 3, left + w - 3, upper - 3
                )
                assert compact(inside) == compact("".join(target)), (
                    path.name,
                    p + 1,
                    i + 1,
                    inside,
                    target,
                )
                found += bool(target)
            assert len(compact(text.get_text_bounded())) == sum(
                len(compact("".join(a))) for a in values[p * slots : (p + 1) * slots]
            ), (p + 1, "unexpected text outside labels")
            if preview or proof:
                bitmap = page.render(scale=2)
                raster = bitmap.to_pil().convert("RGB")
                if proof:
                    # Every slot has a left and right vertical guide at its midpoint.
                    for i in range(slots):
                        l = edge + x * MM + (i % 3) * pitch
                        t = top + y * MM + (i // 3) * h
                        for a, b in [
                            (l, t + h / 2),
                            (l + w, t + h / 2),
                            (l + w / 2, t),
                            (l + w / 2, t + h),
                        ]:
                            assert any(
                                min(
                                    raster.getpixel(
                                        (round(a * 2) + dx, round(b * 2) + dy)
                                    )
                                )
                                < 224
                                for dx in range(-2, 3)
                                for dy in range(-2, 3)
                            ), (i, a, b)
                if preview:
                    raster.save(preview / f"{path.stem}-{p + 1}.png")
                bitmap.close()
            report.append({"page": p + 1, "addresses": found, "empty": slots - found})
            text.close()
            page.close()
    return {
        "sha256": digest(raw),
        "pages": report,
        "size_pt": [round(width, 3), round(height, 3)],
    }


def check_project(archive, output):
    # Only execute sources that match this checkout's assembled project.
    source = (
        (SITE / "project.js")
        .read_text("utf8")
        .removeprefix("export const project = ")
        .strip()
        .removesuffix(";")
    )
    files = {name: text.encode() for name, text in json.loads(source).items()}
    for name in ("fonts/Inter-Variable.ttf", "fonts/DMSerifDisplay-Regular.ttf"):
        files[name] = (SITE / "runtime" / name).read_bytes()
    with ZipFile(archive) as z:
        assert len(z.namelist()) == len(files) + 1 and set(z.namelist()) == {
            *files,
            "data.json",
        }
        for name, raw in files.items():
            assert z.read(name) == raw and SENTINEL.encode() not in raw
            if output:
                dest = output / name
                assert dest.resolve().is_relative_to(output.resolve())
                dest.parent.mkdir(exist_ok=True, parents=True)
                dest.write_bytes(raw)
        data = z.read("data.json")
        assert SENTINEL.encode() not in data and b"InternalNotes" not in data
        if output:
            (output / "data.json").write_bytes(data)
        return json.loads(data)
