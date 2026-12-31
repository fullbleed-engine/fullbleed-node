#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Read the actual packed-package PDF with a test-only independent parser."""
import argparse
import hashlib
from importlib import metadata
import json
import re
from pathlib import Path

from pypdf import PdfReader


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--evidence-root", type=Path,
                    default=Path(__file__).resolve().parents[1] / "output/pack-verification")
args = parser.parse_args()
root = args.evidence_root.resolve()
packed = json.loads((root / "verification.json").read_text())
consumer = (root / packed["installDirectory"]).resolve()
assert consumer.is_relative_to(root), "Consumer must be inside the verification directory"
pdf = consumer / "installed.pdf"
digest = hashlib.sha256(pdf.read_bytes()).hexdigest()
assert digest == packed["smoke"]["pdf"], "PDF differs from the verified packed-package artifact"
# Wide reports must keep the same order, values and identifiers across
# horizontal sections and across vertical page breaks.
table = root / "table/table.pdf"
assert hashlib.sha256(table.read_bytes()).hexdigest() == packed["table"]["pdf"]
pages = [" ".join(p.extract_text().split()) for p in PdfReader(table).pages]
assert len(pages) == 4
for i, page in enumerate(pages):
    headings = "Item Product Units Value" if i < 2 else "Item Bay Order Carrier"
    assert page.count(headings) == 1 and page.endswith(f"43 rows {i + 1} / 4")
    assert "INTERNAL-COST" not in page
for pair in (pages[:2], pages[2:]):
    assert re.findall(r"HC-\d+", " ".join(pair)) == [f"HC-{n}" for n in range(4100, 4143)]
for i in range(43):
    sku = f"HC-{4100 + i}"
    product = ["Maple stand", "Trays", "Linen apron"][i % 3]
    carrier = ["Coast", "Roan", "Harbor"][i % 3]
    cents = (i + 7) * (i % 7 + 4) * 125
    assert f"{sku} {product} {i + 7} ${cents / 100:.2f}" in " ".join(pages[:2])
    assert f"{sku} D{200 + i} SO-{2000 + i} {carrier}" in " ".join(pages[2:])
# A separate newline operation right-aligns both marked runs in the packed Quill export.
quill_pdf = root / "quill/quill.pdf"
assert hashlib.sha256(quill_pdf.read_bytes()).hexdigest() == packed["quill"]["pdf"]
front, back = PdfReader(quill_pdf).pages
positions = {}


def record_position(text, cm, tm, font, size):
    if text.strip() in ("Session", "04", "Paper planets"):
        positions[text.strip()] = (float(tm[4]), float(tm[5]), float(size))


studio = " ".join(front.extract_text(visitor_text=record_position).split())
assert studio.startswith("Saturday studio Session 04 Paper planets / Family workshop")
assert "1. Trace a circle 2. Cut along the line" in studio
assert studio.endswith("Keep the scraps for stars. 1 / 2")
assert abs(float(front.mediabox.width) - 612) < .1
sx, sy, ss = positions["Session"]
nx, ny, ns = positions["04"]
assert 470 < sx < nx < 546 and abs(sy - ny) < .1 and ss == ns == 15, positions
assert 50 < positions["Paper planets"][0] < 59, positions
assert " ".join(back.extract_text().split()) == "Print desk [x] Paper ready [ ] Count copies Use < 20 sheets 2 / 2"
for index in range(2):
    image = quill_pdf.with_name(f"quill-{index + 1}.png")
    assert hashlib.sha256(image.read_bytes()).hexdigest() == packed["quill"]["previews"][index]

# A saved Tiptap draft must keep authored numbering and split at the requested break.
editor = root / "tiptap/editor.pdf"
assert hashlib.sha256(editor.read_bytes()).hexdigest() == packed["tiptap"]["pdf"]
first, second = [" ".join(p.extract_text().split()) for p in PdfReader(editor).pages]
assert first.startswith("The night garden") and first.endswith("1 / 2")
assert "18:30 Open west gate Lin 19:45 Orchid walk Sam" in first
assert "[x] Mark the route [ ] Set out lanterns" in first
assert second.startswith("Closing checklist 3. Count lanterns 4. Return keys")
assert "visitors < 80" in second and second.endswith("2 / 2")
for index in range(2):
    image = editor.with_name(f"editor-{index + 1}.png")
    assert hashlib.sha256(image.read_bytes()).hexdigest() == packed["tiptap"]["previews"][index]

reservation = root / "local-file/reservation.pdf"
assert hashlib.sha256(reservation.read_bytes()).hexdigest() == packed["localFile"]["pdf"]
assert hashlib.sha256(reservation.with_suffix(".png").read_bytes()).hexdigest() == packed["localFile"]["preview"]
[page] = PdfReader(reservation).pages
assert abs(float(page.mediabox.width) - 148 * 72 / 25.4) < 1
assert abs(float(page.mediabox.height) - 210 * 72 / 25.4) < 1
trip = " ".join(page.extract_text().split())
for phrase in ("NI-0482", "Sunset on the inlet", "Mira Reed", "2 paddlers", "trips@example.org"):
    assert trip.count(phrase) == 1, phrase

reader = PdfReader(pdf)
text = " ".join(" ".join(page.extract_text() for page in reader.pages).split())
expected = "Installed package Invoice NS-1042"
report = dict(ok=len(reader.pages) == 1 and text == expected,
              package=packed["package"], engine=packed["smoke"]["engine"],
              reader="pypdf", readerVersion=metadata.version("pypdf"),
              pdfSha256=digest, expected=expected, extracted=text)
(root / "text-extraction.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps(report))
assert report["ok"], "The installed package must emit one extractable copy of the authored text"
