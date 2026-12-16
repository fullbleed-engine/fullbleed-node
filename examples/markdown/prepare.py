"""Assemble the static Markdown example using two checksum-pinned browser distributions.

Only Python 3.11+ and the standard library are required. No build scripts from
npm run. The output must be an empty, dedicated directory.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
from pathlib import Path, PurePosixPath
import tarfile
from urllib.request import urlopen


ROOT = Path(__file__).resolve().parent
PACKAGES = {
    "fullbleed": ("0.9.6", "44e36ba113d22ba09b087c2b30e9159ff146fdb4935cd38d21d54fe99ef559a2"),
    "markdown-it": ("15.1.0", "78843d5de9cb8f96d57c544fe737ec9b0bde8dd9389c7c1966bdd61fd7cfadc3"),
}


def fetch(name: str) -> tarfile.TarFile:
    version, digest = PACKAGES[name]
    url = f"https://registry.npmjs.org/{name}/-/{name}-{version}.tgz"
    with urlopen(url, timeout=45) as remote:
        data = remote.read(15_000_000)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError(f"Unexpected archive for {name}")
    return tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def member(archive: tarfile.TarFile, name: str) -> bytes:
    item = archive.getmember("package/" + name)
    if not item.isfile() or item.size > 12_000_000:
        raise ValueError(name)
    return archive.extractfile(item).read()


def assemble(out: Path) -> None:
    if out.exists() and any(out.iterdir()):
        raise ValueError("Choose an empty output directory")
    entries = {}
    with fetch("fullbleed") as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        if (manifest["packageVersion"], manifest["engineVersion"]) != ("0.9.6", "2.5.51"):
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
                 "parse.js", "document.mjs", "zip-store.js"):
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
    entries["project.js"] = ("export default " + json.dumps(sources) + ";\n").encode()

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
    assemble(parser.parse_args().out.resolve())
