"""Build a self-contained browser example and editable JSON Resume project."""

import json
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
HOST = ROOT.parent / "markdown/output/site"
OUT = HOST / "resume"
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import fetch, member

PIN = ("0.18.0", "62d022668dc91fbbc74adc746bbcdbd2793ca7253a80110535db5569842ae6ff")


def put(name, data):
    path = OUT / name
    if path.resolve() != path or not path.is_relative_to(OUT) or path.is_symlink():
        raise ValueError(name)
    path.parent.mkdir(exist_ok=True, parents=True)
    path.write_bytes(data)


def assemble():
    if not (HOST / "zip-store.js").is_file():
        raise FileNotFoundError("Run python examples/markdown/prepare.py first")
    with fetch("fullbleed", pin=PIN) as package:
        manifest = json.loads(member(package, "dist/browser/asset-manifest.json"))
        assert manifest["packageVersion"] == PIN[0]
        for name, info in manifest["files"].items():
            data = member(package, info["source"])
            assert (
                len(data) == info["bytes"]
                and sha256(data).hexdigest() == info["sha256"]
            )
            put("runtime/" + name, data)
    for name in [
        "theme.mjs",
        "fields.mjs",
        "index.html",
        "style.css",
        "app.js",
        "mark.svg",
        "example.json",
    ]:
        put(name, (ROOT / name).read_bytes())
    files = {
        k: (ROOT / "starter" / k).read_text("utf8")
        for k in ["package.json", "package-lock.json", "README.md"]
    }
    files.update({k: (ROOT / k).read_text("utf8") for k in ["theme.mjs", "render.mjs"]})
    files["LICENSE"] = (ROOT.parents[1] / "LICENSE").read_text("utf8")
    assert json.loads(files["package.json"])["dependencies"]["fullbleed"] == PIN[0]
    sample = (ROOT / "example.json").read_text("utf8")
    js = (
        "export const sample = "
        + sample.strip()
        + ";\nexport const files = "
        + json.dumps(files)
        + ";\n"
    )
    put("project.js", js.encode())
    put("project.zip", b"")
    files["resume.json"] = sample
    files["settings.json"] = '{"theme":"atelier","paper":"A4"}\n'
    with ZipFile(OUT / "project.zip", "w") as archive:
        for name, content in sorted(files.items()):
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, content.encode(), compress_type=ZIP_DEFLATED)
    print("Prepared the résumé editor and Node starter with Fullbleed", PIN[0])


if __name__ == "__main__":
    assemble()
