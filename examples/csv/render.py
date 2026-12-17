"""Render data.json or project the printed headings from a fresh UTF-8 CSV."""
import csv
from html import escape
from importlib.resources import files
import json
from pathlib import Path
import sys

import fullbleed

ROOT = Path(__file__).resolve().parent


def read_csv(path, headings):
    if path.stat().st_size > 1024 * 1024:
        raise ValueError("Use a CSV up to 1 MiB.")
    with path.open(encoding="utf-8-sig", newline="") as f:
        records = (r for r in csv.reader(f, strict=True) if r)
        source = next(records, [])
        for names in (headings, source):
            if not 1 <= len(names) <= 16 or len(set(names)) != len(names) or not all(s.strip() for s in names):
                raise ValueError("Provide up to 16 unique, nonempty headings.")
        if not set(headings) <= set(source):
            raise ValueError("Include every printed column.")
        columns = [source.index(name) for name in headings]
        rows = []
        for row in records:
            if len(row) != len(source) or len(rows) >= 200:
                raise ValueError("Provide up to 200 complete rows.")
            rows.append([row[i].replace("\r\n", "\n").replace("\r", "\n") for i in columns])
        return rows


def text(value):
    return escape(value, quote=False).replace("\n", "<br>")


def report(header, rows, title, capacity):
    if (capacity not in (5, 7) or not 1 <= len(header) <= 16 or not 1 <= len(rows) <= 200
            or len(title) > 80 or any(len(row) != len(header) for row in rows)
            or any(len(v) > 240 or v.count("\n") >= 12 for row in [header, *rows] for v in row)
            or any(len(v) > 60 or v.count("\n") >= 3 for v in header)):
        raise ValueError("Check table size, headings, row lengths and cell lengths in START.md.")
    width = capacity - 1
    sections = max(1, (len(header) - 1 + width - 1) // width)
    html = ["<!doctype html><html><body>"]
    for i in range(sections):
        start = 1 + i * width

        def line(row, tag):
            values = [row[0], *row[start:start + width]]
            return "<tr>" + "".join(f"<{tag}>{text(v)}</{tag}>" for v in values) + "</tr>"

        html.append('<div class="next">' if i else "<div>")
        label = "ROW" if len(rows) == 1 else "ROWS"
        section = f"   /   SECTION {i + 1} OF {sections}" if sections > 1 else ""
        html.append(f"<p>{len(rows)} {label}{section}</p>")
        if title:
            html.append(f"<h1>{text(title)}</h1>")
        html.append("<table><thead>" + line(header, "th") + "</thead><tbody>")
        html.extend(line(row, "td") for row in rows)
        html.append("</tbody></table></div>")
    return "".join(html) + "</body></html>"


if __name__ == "__main__":
    data = json.loads((ROOT / "data.json").read_bytes())
    if len(sys.argv) > 1:
        data["rows"] = read_csv(Path(sys.argv[1]), data["header"])
    engine = fullbleed.PdfEngine(font_files=[
        str(files("fullbleed_assets").joinpath("fonts/Inter-Variable.ttf")),
        str(ROOT / "DMSerifDisplay-Regular.ttf"),
    ])
    pdf, missing = engine.render_pdf_with_glyph_report(report(**data), (ROOT / "print.css").read_text("utf-8"))
    if missing:
        raise ValueError(f"Check the characters in your report: {missing}")
    (ROOT / "report-python.pdf").write_bytes(pdf)
    print("Wrote report-python.pdf")
