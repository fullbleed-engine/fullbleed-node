"""Stage the static workbook editor using the example's locked npm install."""

import json
import subprocess
from hashlib import sha256
from pathlib import Path

ROOT = Path(__file__).resolve().parent
HOST = ROOT.parent / "markdown/output/site"
OUT = HOST / "xlsx"
MODULES = ROOT / "node_modules"
SOURCES = ["package.json", "package-lock.json", "render.mjs", "report.mjs", "workbook.mjs"]
PINS = {
    "xlsx/xlsx.mjs": "1a0fb062ee9781b13f6687371b202aaefc53b6ce55b530c027e01f9c087b77db",
    "xlsx/LICENSE": "4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64",
    "fullbleed/dist/table.js": "13cadf120bc67694f4d3ac5bc1bf5afde8fcd9915453dac9ff8222c7beb9cc82",
}


def put(name, data):
    path = OUT / name
    if path.resolve() != path or not path.is_relative_to(OUT) or path.is_symlink():
        raise ValueError(name)
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(data)


def checked(name, digest):
    path = MODULES / name
    if not path.resolve().is_relative_to(MODULES):
        raise ValueError(name)
    data = path.read_bytes()
    if sha256(data).hexdigest() != digest:
        raise ValueError("Unexpected package file " + name)
    return data


def project_files():
    files = {k: (ROOT / k).read_text("utf8") for k in SOURCES}
    files["README.md"] = (ROOT / "START.md").read_text("utf8")
    files["LICENSE"] = (ROOT.parents[1] / "LICENSE").read_text("utf8")
    return files


def assemble():
    if not (HOST / "zip-store.js").is_file():
        raise FileNotFoundError("Run python examples/markdown/prepare.py first")
    files = project_files()
    package = json.loads(files["package.json"])
    manifest = json.loads((MODULES / "fullbleed/dist/browser/asset-manifest.json").read_bytes())
    if manifest["packageVersion"] != package["dependencies"]["fullbleed"]:
        raise ValueError("Run npm ci --ignore-scripts inside examples/xlsx")
    for name, info in manifest["files"].items():
        data = checked("fullbleed/" + info["source"], info["sha256"])
        if len(data) != info["bytes"]:
            raise ValueError(name)
        put("runtime/" + name, data)
    assets = {name: checked(name, digest) for name, digest in PINS.items()}
    put("table.js", assets["fullbleed/dist/table.js"])
    put("xlsx.mjs", assets["xlsx/xlsx.mjs"])
    put("licenses.txt", b"\n".join([
        b"SheetJS Community Edition 0.20.3 | https://sheetjs.com/",
        assets["xlsx/LICENSE"],
        b"Fullbleed | See runtime/THIRD_PARTY_NOTICES.txt for additional licenses.",
        (MODULES / "fullbleed/LICENSE").read_bytes(),
        files["LICENSE"].encode(),
    ]))
    put("mark.svg", (ROOT.parent / "resume/mark.svg").read_bytes())
    for name in ["index.html", "app.js", "reader.js", "style.css", "workbook.mjs", "report.mjs"]:
        put(name, (ROOT / name).read_bytes())
    put("project.js", ("export const files = " + json.dumps(files) + ";\n").encode())
    subprocess.run(["node", str(ROOT / "sample.mjs")], cwd=OUT, check=True)
    print("Prepared the XLSX editor with Fullbleed", manifest["packageVersion"])


if __name__ == "__main__":
    assemble()
