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
