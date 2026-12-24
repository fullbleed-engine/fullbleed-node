"""Assemble the editor and downloadable Node source from the same verified npm release."""

import json
import sys
from hashlib import sha256
from io import BytesIO
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent
HOST = ROOT.parent / "markdown/output/site"
OUT = HOST / "certificates"
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import fetch, member

PIN = ("0.19.0", "fdf93d3eb42f2eb45bb331ded82b3ec7c7f6d54341a41ece87670dc8e636cc16")


def put(name, data):
    path = OUT / name
    if path.resolve() != path or not path.is_relative_to(OUT) or path.is_symlink():
        raise ValueError(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def advances(file):
    with TTFont(BytesIO(file.read_bytes())) as font:
        return {
            str(cp): round(font["hmtx"][glyph][0] / font["head"].unitsPerEm * 10000)
            for cp, glyph in font.getBestCmap().items()
            if font["hmtx"][glyph][0] > 0
        }


def assemble():
    if not (HOST / "zip-store.js").is_file():
        raise FileNotFoundError("Run python examples/markdown/prepare.py first")
    with fetch("fullbleed", pin=PIN) as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        assert manifest["packageVersion"] == PIN[0]
        for name, spec in manifest["files"].items():
            data = member(archive, spec["source"])
            if sha256(data).hexdigest() != spec["sha256"] or len(data) != spec["bytes"]:
                raise ValueError(name)
            put("runtime/" + name, data)
    widths = {
        "serif": advances(OUT / "runtime/fonts/DMSerifDisplay-Regular.ttf"),
        "sans": advances(OUT / "runtime/fonts/Inter-Variable.ttf"),
    }
    metrics = "export default " + json.dumps(widths, separators=(",", ":")) + ";\n"
    project = {name: (ROOT / "starter" / name).read_text("utf8")
               for name in ["README.md", "package.json", "package-lock.json"]}
    assert json.loads(project["package.json"])["dependencies"] == {"fullbleed": PIN[0]}
    lock = json.loads(project["package-lock.json"])["packages"]["node_modules/fullbleed"]
    assert lock["version"] == PIN[0]
    for name in ["certificate.mjs", "illustration.mjs", "render.mjs"]:
        project[name] = (ROOT / name).read_text("utf8")
    project["metrics.mjs"] = metrics
    for name in ["LICENSE.txt", "fonts/Inter-OFL.txt", "fonts/DMSerifDisplay-OFL.txt"]:
        project[name] = (OUT / "runtime" / name).read_text("utf8")
    for name in ["certificate.mjs", "illustration.mjs", "metrics.mjs"]:
        put(name, project[name].encode())
    put("project.js", ("export const project = " + json.dumps(project) + ";\n").encode())
    put("csv-reader.mjs", (ROOT.parents[1] / "src/csv-reader.mjs").read_bytes())
    for name in ["index.html", "style.css", "app.js", "example.csv", "recipients.mjs", "mark.svg"]:
        put(name, (ROOT / name).read_bytes())
    print("Prepared certificate maker with Fullbleed", PIN[0])


if __name__ == "__main__":
    assemble()
