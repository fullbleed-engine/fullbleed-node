# SPDX-License-Identifier: MIT
"""Verify the package, installed-host report, PDF text and actual page sizes."""
from hashlib import sha256
import base64
import json
import zlib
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
    assert archive.read('extension/src/physics.md') == (out / 'physics.md').read_bytes()
    for name in ['src/math-worker.cjs', 'node_modules/fullbleed/dist/markdown-math.mjs',
                 'node_modules/fullbleed/dist/MARKDOWN_NOTICES.txt']:
        assert 'extension/' + name in names, name
    for name, item in build['files'].items():
        assert sha256(archive.read(runtime + name)).hexdigest() == item['sha256'], name

installed = json.loads((out / 'installed.json').read_bytes())
assert installed['extension'] == package['version']
assert installed['dialogs'] == ['warning', 'save']
assert installed['edited']['skippedImages'] == 1
assert installed['htmlSample'] == installed['htmlPreview'] == {'pages': 1, 'skippedImages': 0}
for name, heading in [('ticket', 'After Hours'), ('moonlight', 'Moonlight')]:
    pdf = out / (name + '.pdf')
    assert pdf.read_bytes() == (out / ('installed-' + name + '.pdf')).read_bytes()
    ticket, = PdfReader(pdf).pages
    assert heading in ticket.extract_text() and 'NORTH PIER' in ticket.extract_text()
    assert tuple(map(float, ticket.mediabox[2:])) == (420, 180)
    with Image.open(out / (name + '.png')) as preview:
        assert preview.size == (630, 270)
        stub = preview.convert('RGB').getpixel((609, 245))
        expected = (255, 179, 141) if name == 'ticket' else (255, 219, 117)
        assert all(abs(a-b) <= 2 for a, b in zip(stub, expected)), stub
    link = (out / (name + '.url.txt')).read_text('utf8')
    prefix = 'https://docs.fullbleed.dev/playground/#code-v1-'
    assert link.startswith(prefix) and len(link) <= 8000
    decoded = json.loads(zlib.decompress(base64.urlsafe_b64decode(link[len(prefix):] + '===')))
    assert decoded == [(out / (name + ext)).read_text('utf8') for ext in ('.html', '.css')]
assert installed['mathSample'] == installed['mathRevision'] == {'pages': 1, 'skippedImages': 0}
for name, title in [('physics', 'The pendulum clock'), ('swing', 'A clock in the workshop')]:
    pdf = out / (name + '.pdf')
    assert pdf.read_bytes() == (out / ('installed-' + name + '.pdf')).read_bytes()
    page, = PdfReader(pdf).pages
    text = page.extract_text()
    assert title in text and '20.1 s' in text and 'Set the clock' in text
    assert r'\frac' not in text and '$' not in text
    assert not list(page.images), 'Math must not fall back to raster images'
    with Image.open(out / (name + '.png')) as png:
        assert png.width > 890 and png.height > 1260
        png.verify()
assert (out / 'physics.pdf').read_bytes() != (out / 'swing.pdf').read_bytes()
image_page, = PdfReader(out / 'html-image.pdf').pages
assert len(image_page.images) == 1
assert any('DMSerifDisplay-Regular' in str(font.get_object()['/BaseFont'])
           for font in image_page['/Resources']['/Font'].values())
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
