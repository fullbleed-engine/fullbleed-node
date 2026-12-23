"""Build the address-label demo and ZIP sources with one verified browser package."""

from __future__ import annotations

import argparse
import json
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "markdown/output/site"
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import fetch, member

PIN = ("0.18.0", "62d022668dc91fbbc74adc746bbcdbd2793ca7253a80110535db5569842ae6ff")


def advances(data):
    with TTFont(BytesIO(data)) as font:
        metrics = font["hmtx"]
        units = font["head"].unitsPerEm
        return {
            str(cp): round(metrics[name][0] / units * 10000)
            for cp, name in font.getBestCmap().items()
            if metrics[name][0] > 0
        }


def assemble(site):
    if not (site / "zip-store.js").is_file():
        raise FileNotFoundError("Run python examples/markdown/prepare.py first")
    files = {}
    with fetch("fullbleed", pin=PIN) as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        assert manifest["packageVersion"] == PIN[0]
        for name, record in manifest["files"].items():
            data = member(archive, record["source"])
            if (
                sha256(data).hexdigest() != record["sha256"]
                or len(data) != record["bytes"]
            ):
                raise ValueError(name)
            files["runtime/" + name] = data
    widths = {
        "serif": advances(files["runtime/fonts/DMSerifDisplay-Regular.ttf"]),
        "sans": advances(files["runtime/fonts/Inter-Variable.ttf"]),
    }
    project = {
        name: (ROOT / name).read_text(encoding="utf8")
        for name in ["labels.mjs", "render.mjs", "mail.typ", "README.md"]
    }
    project["widths.mjs"] = (
        "export default " + json.dumps(widths, separators=(",", ":")) + ";\n"
    )
    project["csv-reader.mjs"] = (ROOT.parents[1] / "src/csv-reader.mjs").read_text(
        encoding="utf8"
    )
    project["package.json"] = (
        json.dumps(
            {
                "name": "address-labels",
                "private": True,
                "type": "module",
                "engines": {"node": ">=22"},
                "scripts": {"render": "node render.mjs"},
                "dependencies": {"fullbleed": PIN[0]},
            },
            indent=2,
        )
        + "\n"
    )
    project["LICENSE"] = files["runtime/LICENSE.txt"].decode()
    for font in ("DMSerifDisplay", "Inter"):
        name = f"fonts/{font}-OFL.txt"
        project[name] = files["runtime/" + name].decode()
    for name in ("index.html", "style.css", "app.js", "example.csv"):
        files[name] = (ROOT / name).read_bytes()
    for name in ("labels.mjs", "widths.mjs", "csv-reader.mjs"):
        files[name] = project[name].encode()
    files["project.js"] = (
        "export const project = " + json.dumps(project) + ";\n"
    ).encode()
    output = site / "labels"
    for name, value in files.items():
        path = output / name
        if not path.resolve().is_relative_to(output.resolve()) or path.is_symlink():
            raise ValueError(name)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(value)
    print("Prepared", len(files), "label files with Fullbleed", PIN[0])


if __name__ == "__main__":
    flags = argparse.ArgumentParser(description=__doc__)
    flags.add_argument("--site", type=Path, default=SITE)
    assemble(flags.parse_args().site.resolve())
