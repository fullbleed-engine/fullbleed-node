# SPDX-License-Identifier: MIT
"""Verify the package, installed-host report, PDF text and actual page sizes."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZipFile

from PIL import Image
from pypdf import PdfReader

root = Path(__file__).resolve().parents[1]
out = root / 'output'
vsix = out / 'fullbleed-markdown-pdf.vsix'
lock = json.loads((root / 'package-lock.json').read_bytes())['packages']
manifest = json.loads((root / 'package.json').read_bytes())
runtime = 'extension/node_modules/fullbleed/'
allowed = ('node_modules/fullbleed/', 'node_modules/@bjorn3/browser_wasi_shim/')
with ZipFile(vsix) as archive:
    names = archive.namelist()
    assert len(set(names)) == len(names) and archive.testzip() is None
    for name in names:
        assert '\\' not in name and '..' not in name.split('/')
        if name in ('extension.vsixmanifest', '[Content_Types].xml',
                    'extension/readme.md', 'extension/LICENSE.txt', 'extension/package.json'):
            continue
        assert name.startswith('extension/')
        rel = name.removeprefix('extension/')
        assert rel.startswith(('media/', 'src/', *allowed)), name
        assert archive.read(name) == (root / rel).read_bytes(), name
    package = json.loads(archive.read('extension/package.json'))
    assert package['publisher'] == manifest['publisher'] and package['version'] == manifest['version']
    assert package['dependencies'] == manifest['dependencies']
    for dep in allowed:
        path = dep.rstrip('/')
        assert json.loads(archive.read('extension/' + dep + 'package.json'))['version'] == lock[path]['version']
    build = json.loads(archive.read(runtime + 'dist/build.json'))
    assert build['packageVersion'] == package['dependencies']['fullbleed']
    for name, item in build['files'].items():
        assert sha256(archive.read(runtime + name)).hexdigest() == item['sha256'], name

installed = json.loads((out / 'installed.json').read_bytes())
assert installed['extension'] == package['version']
assert installed['dialogs'] == ['warning', 'save']
assert installed['edited']['skippedImages'] == 1
pages = PdfReader(out / 'edited.pdf').pages
assert len(pages) == installed['edited']['pages'] > 1
assert 'More notes from the trail.' in pages[-1].extract_text()
for theme in ('field', 'studio', 'ink'):
    page, = PdfReader(out / (theme + '.pdf')).pages
    text = page.extract_text()
    assert all(word in text for word in ('The hour after sunset', 'West ridge', '19:20', '1 / 1')), theme
    w, h = (595.28, 841.89) if theme == 'field' else (612, 792)
    assert abs(float(page.mediabox.width) - w) < 1 and abs(float(page.mediabox.height) - h) < 1
    with Image.open(out / (theme + '.png')) as png:
        assert png.format == 'PNG' and abs(png.width - w * 1.5) < 2 and abs(png.height - h * 1.5) < 2
        png.verify()
first, second = PdfReader(out / 'image.pdf').pages
assert len(first.images) == 1 and 'Second page' in second.extract_text()
assert {item['mode'] for item in json.loads((out / 'panel.json').read_bytes())} == {'light', 'dark'}
hashes = {file.name: sha256(file.read_bytes()).hexdigest() for file in sorted(out.iterdir())
          if file.suffix in {'.vsix', '.pdf', '.png'} and file.name != 'sample.png'}
result = dict(extension=manifest['version'], fullbleed=build['packageVersion'],
              engine=build['engineVersion'], files=len(names), sha256=hashes)
(out / 'verification.json').write_text(json.dumps(result, indent=2) + '\n', encoding='utf8')
print('Verified', len(names), 'entries, SHA-256', hashes[vsix.name])
