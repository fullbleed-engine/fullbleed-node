"""Assemble the static Markdown example using two checksum-pinned browser distributions.

The default build uses Python 3.11+ and its standard library. With --diagrams or --math,
install the pinned build dependencies first (see README.md).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
from pathlib import Path, PurePosixPath

from pinned import PACKAGES, fetch, member


ROOT = Path(__file__).resolve().parent


def assemble(out: Path, *, diagrams: bool = False, math: bool = False) -> None:
    if out.exists() and any(out.iterdir()):
        raise ValueError("Choose an empty output directory")
    entries = {}
    with fetch("fullbleed") as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        if (manifest["packageVersion"], manifest["engineVersion"]) != (PACKAGES["fullbleed"][0], "2.5.51"):
            raise ValueError("Different Fullbleed version")
        for filename, record in manifest["files"].items():
            payload = member(archive, record["source"])
            if len(payload) != record["bytes"] or hashlib.sha256(payload).hexdigest() != record["sha256"]:
                raise ValueError(filename)
            entries["fullbleed/" + filename] = payload
    with fetch("markdown-it") as archive:
        entries["parser.js"] = member(archive, "dist/browser/markdown-it.esm.min.mjs")
        entries["parser-license.txt"] = member(archive, "LICENSE")

    for name in ("index.html", "style.css", "icon.svg", "app.js", "print.js",
                 "parse.js", "document.mjs", "zip-store.js", "github.mjs",
                 "outline.mjs", "print-pdf.svg"):
        entries[name] = (ROOT / name).read_bytes()
    # Make the same converter available in the downloadable Node.js project.
    sources = {name: (ROOT / name).read_text(encoding="utf-8")
               for name in ("document.mjs", "render.mjs", "START.md")}
    sources["package.json"] = json.dumps({
        "name": "fullbleed-markdown", "private": True, "type": "module",
        "engines": {"node": ">=22"}, "scripts": {"render": "node render.mjs"},
        "dependencies": {name: meta[0] for name, meta in PACKAGES.items()},
    }, indent=2) + "\n"
    sources["LICENSE"] = entries["fullbleed/LICENSE.txt"].decode()
    sample = None
    extra = None
    if diagrams:
        plugin = ROOT / "diagrams"
        sample = (plugin / "sample.md").read_text(encoding="utf-8")
        extra = {name: (plugin / name).read_text(encoding="utf-8")
                 for name in ("diagrams.mjs", "package.json", "package-lock.json")}
        packages = json.loads(extra["package-lock.json"])["packages"]
        for name, (version, _) in PACKAGES.items():
            if packages["node_modules/" + name]["version"] != version:
                raise ValueError("Diagram project must use the same " + name + " version")
        extra["START.md"] = (sources["START.md"].replace("npm install --ignore-scripts", "npm ci --ignore-scripts")
                             + "\n" + (plugin / "START.md").read_text(encoding="utf-8"))
        entries["diagrams.js"] = subprocess.check_output(["node", "bundle.mjs"], cwd=plugin)
        entries["diagram-notices.txt"] = b"\n\n".join([
            (plugin / "NOTICE.txt").read_bytes(), (plugin / "SAXES-LICENSE.txt").read_bytes(),
            *((plugin / "node_modules" / path).read_bytes() for path in (
                "beautiful-mermaid/LICENSE", "entities/LICENSE", "xmlchars/LICENSE", "elkjs/LICENSE.md"))
        ])
    equations = None
    if math:
        plugin = ROOT / "math"
        payload = subprocess.check_output(["node", "bundle.mjs"], cwd=plugin)
        entries["math.mjs"] = payload
        entries["math-notices.txt"] = subprocess.check_output(["node", "bundle.mjs", "--notices"], cwd=plugin)
        equations = {
            "sample": (plugin / "sample.md").read_text(encoding="utf-8"),
            "start": (plugin / "START.md").read_text(encoding="utf-8"),
            "integrity": "sha384-" + base64.b64encode(hashlib.sha384(payload).digest()).decode(),
        }
    entries["project.js"] = ("export default " + json.dumps(sources) + ";\n"
                             "export const diagramSample = " + json.dumps(sample) + ";\n"
                             "export const math = " + json.dumps(equations) + ";\n"
                             "export const diagrams = " + json.dumps(extra) + ";\n").encode()

    for name, data in entries.items():
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or "\\" in name or ":" in name:
            raise ValueError(name)
        destination = out.joinpath(*path.parts)
        destination.parent.mkdir(parents=True, exist_ok=True)
        with destination.open("xb") as stream:
            stream.write(data)
    print(json.dumps({name: hashlib.sha256(data).hexdigest() for name, data in entries.items()}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "output/site")
    parser.add_argument("--diagrams", action="store_true", help="Include the optional Mermaid converter")
    parser.add_argument("--math", action="store_true", help="Include the optional TeX converter")
    args = parser.parse_args()
    assemble(args.out.resolve(), diagrams=args.diagrams, math=args.math)
