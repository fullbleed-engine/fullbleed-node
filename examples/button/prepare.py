"""Build the standalone download and static example using the published Wasm and fonts."""
from __future__ import annotations

import argparse
import base64
from hashlib import sha256, sha384
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parent
REPO = ROOT.parents[1]
sys.path.insert(0, str(ROOT.parent / "markdown"))
from pinned import PACKAGES, fetch, member

VERSION = "0.2.0"


def inputs(work: Path) -> None:
    files, licenses = {}, []
    with fetch("fullbleed") as archive:
        build = json.loads(member(archive, "dist/build.json"))
        manifest = json.loads(member(archive, "dist/browser/asset-manifest.json"))
        baseline = json.loads((REPO / "tools/engine-baseline.json").read_bytes())
        if (manifest["packageVersion"] != PACKAGES["fullbleed"][0] or
                manifest["engineVersion"] != baseline["engineVersion"] or
                manifest["files"]["engine.wasm"]["sha256"] != baseline["wasmSha256"]):
            raise ValueError("Review the published engine before changing the button runtime.")
        fonts = build["fonts"]
        runtime = {"engine.wasm", *("fonts/" + name for name in fonts)}
        for name, record in sorted(manifest["files"].items()):
            path = PurePosixPath(name)
            if path.is_absolute() or ".." in path.parts or "\\" in name or ":" in name:
                raise ValueError(name)
            data = member(archive, record["source"])
            if len(data) != record["bytes"] or sha256(data).hexdigest() != record["sha256"]:
                raise ValueError(name)
            if name in runtime:
                dest = work / name
                dest.parent.mkdir(exist_ok=True, parents=True)
                dest.write_bytes(data)
                files[name] = {"bytes": len(data), "sha256": record["sha256"]}
            elif name.endswith(".txt"):
                licenses.append((name, name + "\n\n" + data.decode()))
        if set(files) != runtime or not {"LICENSE.txt", "THIRD_PARTY_NOTICES.txt",
                                         "fonts/Inter-OFL.txt", "fonts/BebasNeue-OFL.txt",
                                         "fonts/DMSerifDisplay-OFL.txt"} <= {k for k, v in licenses}:
            raise ValueError("Missing runtime files or license notices.")
    (work / "NOTICES.txt").write_bytes("\n\n".join(text for _, text in licenses).encode())
    info = dict(buttonVersion=VERSION, packageVersion=manifest["packageVersion"],
                engineVersion=manifest["engineVersion"], fonts=fonts, files=files)
    (work / "assets.json").write_bytes(json.dumps(info, indent=2).encode())


def build(site: Path) -> None:
    out = site / "button"
    if out.exists():
        raise ValueError("Choose a fresh output directory.")
    with TemporaryDirectory() as folder:
        work = Path(folder)
        inputs(work)
        subprocess.run(["node", "examples/button/build.mjs", str(work)], cwd=REPO, check=True)
        script = (work / "fullbleed.js").read_bytes()
        integrity = "sha384-" + base64.b64encode(sha384(script).digest()).decode()
        css = (ROOT / "print.css").read_text("utf-8").strip()
        sheet = "@page { size: A5; margin: 12mm } table { width: 100% }"
        sheet_hash = "sha256-" + base64.b64encode(sha256(sheet.encode()).digest()).decode()
        style_hash = "sha256-" + base64.b64encode(sha256(css.encode()).digest()).decode()

        def html(name):
            content = (ROOT / name).read_text("utf-8")
            return (content.replace("{{PRINT_CSS}}", css).replace("{{STYLE_HASH}}", style_hash)
                    .replace("{{SHEET_CSS}}", sheet).replace("{{SHEET_HASH}}", sheet_hash).encode())

        entries = {"fullbleed.js": script, "index.html": html("index.html"),
                   "demo.css": (ROOT / "demo.css").read_text("utf-8").encode(), "demo.js": (ROOT / "demo.js").read_text("utf-8").encode(),
                   "minimal.html": html("minimal.html"), "START.md": (ROOT / "START.md").read_text("utf-8").encode(),
                   "NOTICES.txt": (work / "NOTICES.txt").read_bytes()}
        out.mkdir(parents=True)
        with ZipFile(out / "fullbleed-button.zip", "x") as archive:
            for name, data in entries.items():
                (out / name).write_bytes(data)
                if name == "index.html":
                    # The ZIP can be opened from disk or served from an arbitrary directory.
                    data = data.replace(b"<body>", b'<body class="offline">', 1)
                item = ZipInfo("fullbleed-button/" + name)
                item.create_system = 3
                item.external_attr = 0o100644 << 16
                archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)
        report = json.loads((work / "assets.json").read_bytes())
        # WindowsPath sorts without regard to case. Sort the literal filenames
        # so NOTICES.txt and START.md have the same position on every host.
        paths = sorted(out.iterdir(), key=lambda path: path.name)
        report.update(integrity=integrity, sha256={p.name: sha256(p.read_bytes()).hexdigest() for p in paths})
        (out / "checksums.json").write_bytes((json.dumps(report, indent=2) + "\n").encode())
        print("Script", len(script), "bytes", report["sha256"]["fullbleed.js"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--site", type=Path, default=ROOT.parent / "markdown/output/site")
    build(parser.parse_args().site.resolve())
