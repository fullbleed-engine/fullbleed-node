"""Assemble the notebook editor and its offline Node project."""
import json
import sys
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOST = ROOT.parent / "markdown/output/site"
OUT = HOST / "notebook"
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import PACKAGES, fetch, member

PIN = ("0.19.0", "fdf93d3eb42f2eb45bb331ded82b3ec7c7f6d54341a41ece87670dc8e636cc16")


def put(name, data):
    path = OUT / name
    if path.resolve() != path or not path.is_relative_to(OUT):
        raise ValueError(name)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def assemble():
    for file in ["parser.js", "zip-store.js", "github.mjs", "print-pdf.svg"]:
        if not (HOST / file).is_file():
            raise FileNotFoundError("Run python examples/markdown/prepare.py first")
    with fetch("fullbleed", pin=PIN) as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        assert manifest["packageVersion"] == PIN[0]
        for name, spec in manifest["files"].items():
            data = member(archive, spec["source"])
            if sha256(data).hexdigest() != spec["sha256"] or len(data) != spec["bytes"]:
                raise ValueError(name)
            put("runtime/" + name, data)
    project = {file: (ROOT / "starter" / file).read_text("utf8")
               for file in ("package.json", "package-lock.json", "README.md")}
    packages = json.loads(project["package-lock.json"])["packages"]
    for package, version in [("fullbleed", PIN[0]), ("markdown-it", PACKAGES["markdown-it"][0])]:
        assert packages["node_modules/" + package]["version"] == version
        assert json.loads(project["package.json"])["dependencies"][package] == version
    for name in ["notebook.mjs", "print.css", "render.mjs", "harbor.ipynb"]:
        project[name] = (ROOT / name).read_text("utf8")
    project["LICENSE.txt"] = (OUT / "runtime/LICENSE.txt").read_text("utf8")
    put("project.js", ("export const project = " + json.dumps(project) + ";\n").encode())
    for name in ["index.html", "style.css", "app.js", "worker.js", "notebook.mjs", "harbor.ipynb", "links.mjs"]:
        put(name, (ROOT / name).read_bytes())
    print("Prepared notebook editor with Fullbleed", PIN[0])


if __name__ == "__main__":
    assemble()
