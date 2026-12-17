"""Change one cell at a time and check both downloads from the CSV editor."""
from io import BytesIO
import json
from zipfile import ZipFile

from playwright.sync_api import sync_playwright

EDITOR = "https://fullbleed-engine.github.io/fullbleed-node/csv/"


def members(raw):
    with ZipFile(BytesIO(raw)) as archive:
        if len(set(archive.namelist())) != len(archive.infolist()):
            raise ValueError("Duplicate ZIP entry")
        return {entry.filename: archive.read(entry) for entry in archive.infolist()}


def changed(left, right):
    return sorted(k for k in left.keys() | right.keys() if left.get(k) != right.get(k))


def with_source(raw, csv):
    # Deliberately break an in-memory copy of the project for the negative control.
    copy = BytesIO(raw)
    with ZipFile(copy, "a") as archive:
        archive.writestr("input.csv", csv)
    return members(copy.getvalue())


def export(page, url, cost, qty):
    csv = f'SKU,Item,InternalCost,Qty\n0007,"Pears, small",{cost},{qty}\n'.encode()
    page.goto(url, wait_until="domcontentloaded")
    page.locator("#status[data-state=ready]").wait_for()
    page.set_input_files("#file", {"name": "stock.csv", "mimeType": "text/csv", "buffer": csv})
    page.get_by_role("checkbox", name="InternalCost", exact=True).uncheck()
    page.locator("#status[data-state=ready]").wait_for()

    def download(button):
        with page.expect_download() as event:
            page.locator(button).click()
        return event.value.path().read_bytes()

    pdf = download("#download")
    raw = download("#project")
    files = members(raw)
    data = json.loads(files["data.json"])
    assert data["header"] == ["SKU", "Item", "Qty"]
    assert data["rows"] == [["0007", "Pears, small", qty]]
    assert pdf.startswith(b"%PDF-")
    return pdf, files, with_source(raw, csv)


def check(page, url=EDITOR):
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    pdf, files, broken = export(page, url, "COST-7K2P", "4")
    other_pdf, other_files, other_broken = export(page, url, "COST-31BX", "4")
    assert pdf == other_pdf, "A hidden cell changed the PDF"
    delta = changed(files, other_files)
    assert not delta, f"A hidden cell changed project files {delta}"
    print(f"Hidden cost changed. PDF identical, {len(files)} project files identical.")

    delta = changed(broken, other_broken)
    assert delta == ["input.csv"], delta
    print("Using the same PDFs with deliberately broken ZIPs. Changed file", *delta)

    updated_pdf, updated_files, _ = export(page, url, "COST-7K2P", "9")
    assert pdf != updated_pdf, "The visible quantity did not change the PDF"
    delta = changed(files, updated_files)
    assert {"data.json", "report.html"} <= set(delta), delta
    print("Visible quantity changed. PDF changed along with", *delta)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(service_workers="block")
        page.set_default_timeout(120_000)
        check(page)
        browser.close()
