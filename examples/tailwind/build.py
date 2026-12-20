"""Build the Tailwind editor using the public, checksum-pinned npm release."""
import argparse
from hashlib import sha256
import json
from pathlib import Path, PurePosixPath
import sys

ROOT = Path(__file__).resolve().parent
MARKDOWN = ROOT.parent / "markdown"
sys.path.insert(0, str(MARKDOWN))
from pinned import fetch, member

PIN = ("0.15.0", "5978b22f1d45bb51933dea8eaa3ad4c085265667e3b1899d784f374c3bf6d9ca")


def assemble(site):
    files = {name: (ROOT / name).read_bytes() for name in
             ("index.html", "style.css", "app.js", "compile.js")}
    samples = {name: (ROOT / (name + ".html")).read_text("utf8")
               for name in ("pass", "slip")}
    files["samples.js"] = ("export default " + json.dumps(samples) + ";\n").encode()
    with fetch("fullbleed", pin=PIN) as archive:
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        if (manifest["packageVersion"], manifest["engineVersion"]) != (PIN[0], "2.5.51"):
            raise ValueError("Unexpected Fullbleed version")
        for name, info in manifest["files"].items():
            data = member(archive, info["source"])
            if len(data) != info["bytes"] or sha256(data).hexdigest() != info["sha256"]:
                raise ValueError(name)
            files["runtime/" + name] = data
        for name in ("tailwind.js", "TAILWIND_NOTICES.txt"):
            files["runtime/" + name] = member(archive, "dist/" + name)

    output = site / "tailwind"
    output.mkdir()
    for name, data in files.items():
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or "\\" in name or ":" in name:
            raise ValueError(name)
        dest = output.joinpath(*path.parts)
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open("xb") as stream:
            stream.write(data)
    print(json.dumps({name: sha256(data).hexdigest() for name, data in files.items()}, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=MARKDOWN / "output/site")
    assemble(parser.parse_args().site.resolve())
