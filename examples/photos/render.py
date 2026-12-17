"""Render an exported photo sheet with the Python wheel."""
from importlib.resources import files
import os
from pathlib import Path

import fullbleed

root = Path(__file__).resolve().parent
os.chdir(root)
engine = fullbleed.PdfEngine(font_files=[
    str(files("fullbleed_assets").joinpath("fonts/Inter-Variable.ttf")),
    str(root / "DMSerifDisplay-Regular.ttf"),
])
pdf, missing = engine.render_pdf_with_glyph_report(
    (root / "sheet.html").read_text("utf-8"),
    (root / "print.css").read_text("utf-8"),
)
if missing:
    raise ValueError(f"Check the characters in your title or captions: {missing}")
(root / "sheet-python.pdf").write_bytes(pdf)
print("Wrote sheet-python.pdf")
