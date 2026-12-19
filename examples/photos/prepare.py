"""Add the photo editor to the existing static Fullbleed browser distribution."""
from __future__ import annotations

import argparse
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "markdown/output/site"
STATIC = ("app.js", "layout.mjs", "images.js", "index.html", "style.css")


def sample(item):
    if item["license"] != "CC0" or not item["image"].startswith("https://openaccess-cdn.clevelandart.org/"):
        raise ValueError("Expected a CC0 museum image")
    data = (ROOT / "demo" / item["name"]).read_bytes()
    if sha256(data).hexdigest() != item["sha256"]:
        raise ValueError(f"Unexpected artwork bytes for {item['name']}")
    return data


def assemble(site):
    output = site / "photos"
    if output.exists():
        raise ValueError("Choose a fresh site without a photos directory")
    runtime = site / "fullbleed"
    for path in ("client.js", "worker.js", "engine.wasm", "fonts/DMSerifDisplay-Regular.ttf"):
        if not (runtime / path).is_file():
            raise FileNotFoundError("First run python examples/markdown/prepare.py")
    art = json.loads((ROOT / "museum.json").read_bytes())
    if [item["name"] for item in art] != [f"{i:02}.jpg" for i in range(1, 7)]:
        raise ValueError("Unexpected sample inventory")
    entries = {name: (ROOT / name).read_bytes() for name in STATIC}
    project = {name: (ROOT / name).read_text(encoding="utf8")
               for name in ("START.md", "render.mjs", "render.py")}
    project["LICENSE"] = (runtime / "LICENSE.txt").read_text(encoding="utf8")
    project["DMSerifDisplay-OFL.txt"] = (runtime / "fonts/DMSerifDisplay-OFL.txt").read_text(encoding="utf8")
    project["package.json"] = json.dumps({
        "name": "photo-sheet", "private": True, "type": "module",
        "engines": {"node": ">=22"}, "scripts": {"render": "node render.mjs"},
        "dependencies": {"fullbleed": "0.12.1"},
    }, indent=2) + "\n"
    entries["project.js"] = (
        "export const project = " + json.dumps(project) + ";\n" +
        "export const art = " + json.dumps(art) + ";\n"
    ).encode("utf8")
    for item in art:
        entries["demo/" + item["name"]] = sample(item)
    output.mkdir()
    (output / "demo").mkdir()
    for name, data in entries.items():
        with (output / name).open("xb") as f:
            f.write(data)
    print(json.dumps({name: sha256(data).hexdigest() for name, data in entries.items()}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE)
    assemble(parser.parse_args().site.resolve())
