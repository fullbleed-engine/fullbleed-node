"""Read saved action outputs with a separate PDF reader and exercise input errors."""

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

from pypdf import PdfReader


def verify(key, filename, upload):
    result = json.loads(os.environ[key])
    assert result["pdf"] == filename
    assert result["skipped-images"] == "0"
    assert bool(result.get("artifact-url")) == upload
    path = Path(filename)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == result["sha256"]
    pdf = PdfReader(path)
    assert len(pdf.pages) == int(result["pages"]) == 1
    page = pdf.pages[0]
    assert (round(page.mediabox.width), round(page.mediabox.height)) == (595, 842)
    return page


def check_documents():
    assert not Path("node_modules").exists()
    notes = verify("NOTES", "printed notes/Guide.pdf", True)
    text = notes.extract_text()
    assert "Field notes" in text and "Beacon Hill" in text and "1 / 1" in text
    # The words around each inline emphasis/code span must share a line.
    lines = [" ".join(line.split()) for line in notes.extract_text(extraction_mode="layout").splitlines()]
    for phrase in ("Open Saved walks and choose", "Check for the 1.4 badge"):
        assert any(phrase in line for line in lines), lines
    invoice = verify("INVOICE", "invoice.pdf", False)
    assert "NS-1042" in invoice.extract_text()


def check_failures():
    script = Path(__file__).with_name("render.mjs").resolve()
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        work = base / "workspace"
        work.mkdir()
        (work / "draft.md").write_text("# Page one\n\n## Page two\n", encoding="utf8")
        (work / "break.css").write_text("h2 { break-before: page }", encoding="utf8")
        (work / "alias").symlink_to(base, target_is_directory=True)
        (work / "link.md").symlink_to(work / "draft.md")
        (work / "existing.pdf").write_bytes(b"existing")
        output = base / "result"
        env = dict(os.environ, GITHUB_WORKSPACE=str(work), GITHUB_OUTPUT=str(output),
                   PDF_SOURCE="draft.md", PDF_OUTPUT="test.pdf", PDF_PAPER="A4",
                   PDF_THEME="field", PDF_MAX_PAGES="1")

        def reject(reason, **overrides):
            run = subprocess.run(["node", script], env=env | overrides, timeout=30,
                                 capture_output=True, text=True)
            assert run.returncode == 1 and reason in run.stderr, run.stderr
            assert not output.exists() and not (work / "test.pdf").exists()

        for path in ["../out.pdf", "/tmp/other.pdf", "a/*.pdf", "a\nbad.pdf", ".git/file.pdf"]:
            reject("relative paths", PDF_OUTPUT=path)
        reject("regular file", PDF_SOURCE="link.md")
        reject("symlink", PDF_OUTPUT="alias/out.pdf")
        reject("overwrite", PDF_OUTPUT="existing.pdf")
        reject("PAGE_LIMIT", PDF_CSS="break.css")
        assert (work / "existing.pdf").read_bytes() == b"existing"
        assert not (base / "out.pdf").exists()


if __name__ == "__main__":
    if "--errors" in sys.argv:
        check_failures()
    else:
        check_documents()
