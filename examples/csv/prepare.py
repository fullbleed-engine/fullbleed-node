"""Add the CSV editor and its project files to the static browser distribution."""
import argparse
from hashlib import sha256
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / "markdown/output/site"


def assemble(site):
    runtime = site / "fullbleed"
    for path in ("client.js", "worker.js", "engine.wasm", "fonts/DMSerifDisplay-Regular.ttf"):
        if not (runtime / path).is_file():
            raise FileNotFoundError("First run python examples/markdown/prepare.py")
    project = {name: (ROOT / name).read_text(encoding="utf8")
               for name in ("START.md", "render.mjs", "render.py", "table.mjs")}
    # Keep the ZIP runnable from its own directory with the same parser as the CLI.
    project["csv-reader.mjs"] = (ROOT.parents[1] / "src/csv-reader.mjs").read_text(encoding="utf8")
    project["table.mjs"] = project["table.mjs"].replace("../../src/csv-reader.mjs", "./csv-reader.mjs")
    project["LICENSE"] = (runtime / "LICENSE.txt").read_text(encoding="utf8")
    project["DMSerifDisplay-OFL.txt"] = (runtime / "fonts/DMSerifDisplay-OFL.txt").read_text(encoding="utf8")
    project["package.json"] = json.dumps({
        "name": "table-report", "private": True, "type": "module",
        "engines": {"node": ">=22"}, "scripts": {"render": "node render.mjs"},
        "dependencies": {"fullbleed": "0.12.1"},
    }, indent=2) + "\n"
    entries = {name: (ROOT / name).read_bytes() for name in ("index.html", "style.css", "app.js")}
    for name in ("table.mjs", "csv-reader.mjs"):
        entries[name] = project[name].encode("utf8")
    entries["project.js"] = ("export const project = " + json.dumps(project) + ";\n").encode("utf8")
    output = site / "csv"
    output.mkdir()
    for name, data in entries.items():
        with (output / name).open("xb") as f:
            f.write(data)
    print(json.dumps({name: sha256(data).hexdigest() for name, data in entries.items()}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=SITE)
    assemble(parser.parse_args().site.resolve())
