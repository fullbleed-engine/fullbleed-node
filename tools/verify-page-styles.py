#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Check actual paper geometry, margins and pagination with independent PDF readers."""
from hashlib import sha256
from importlib.metadata import version
from pathlib import Path
import argparse
import json
import math
import re
import sys

from PIL import Image, ImageChops
from pypdf import PdfReader
import pypdfium2 as pdfium

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('out', type=Path, nargs='?', default=ROOT/'output/page-styles')
args = parser.parse_args()
out = args.out.resolve()
source = (ROOT/'test/fixtures/page-styles.json').read_bytes()
fixtures = json.loads(source)['cases']
rendered = json.loads((out/'render-verification.json').read_bytes())
assert rendered['ok'] and rendered['sourceSha256']==sha256(source).hexdigest()
assert {r['name'] for r in rendered['cases']}=={r['name'] for r in fixtures}
records = []
for fixture in fixtures:
    evidence = next(r for r in rendered['cases'] if r['name']==fixture['name'])
    directory = out/fixture['name']
    pdf = directory/'document.pdf'
    assert sha256(pdf.read_bytes()).hexdigest()==evidence['pdfSha256']
    reader = PdfReader(pdf)
    assert len(reader.pages)==fixture['pages']
    width, height = [mm*72/25.4 for mm in fixture['sizeMm']]
    top, right, bottom, left = [mm*72/25.4 for mm in fixture['marginsMm']]
    page_rows, markers = [], []
    fonts = set()
    for page in reader.pages:
        assert abs(float(page.mediabox.width)-width)<0.05, (fixture['name'], 'PDF width')
        assert abs(float(page.mediabox.height)-height)<0.05, (fixture['name'], 'PDF height')
        text = page.extract_text()
        page_rows.append([int(n) for n in re.findall(r'ROW\s+(\d{2})', text)])
        for reference in page['/Resources'].get('/Font', {}).values():
            font = reference.get_object()
            for descendant in font.get('/DescendantFonts', [font]):
                descriptor = descendant.get_object()['/FontDescriptor'].get_object()
                embedded = descriptor.get('/FontFile2', descriptor.get('/FontFile3'))
                assert embedded and embedded.get_object().get_data(), 'A used font must be embedded'
                fonts.add(str(descriptor['/FontName']))
    if fixture.get('flowRows'):
        expected_first = math.floor((height-top-bottom-2)/fixture['rowHeightPt'])
        assert page_rows[0]==list(range(1, expected_first+1)), (fixture['name'], page_rows[0], expected_first)
        assert sum(page_rows, [])==list(range(1, fixture['flowRows']+1)), 'Flow rows missing or duplicated'
    with pdfium.PdfDocument(pdf) as document:
        for index, page in enumerate(document):
            actual_width, actual_height = page.get_size()
            assert abs(actual_width-width)<0.05 and abs(actual_height-height)<0.05
            tp = page.get_textpage()
            for char in range(tp.count_chars()):
                if not tp.get_text_range(char, 1).strip():
                    continue
                x0, y0, x1, y1 = tp.get_charbox(char)
                assert x0>=-0.5 and y0>=-0.5 and x1<=width+0.5 and y1<=height+0.5, 'Text leaves the physical page'
            tp.close()
            bitmap = page.render(scale=2)
            image = bitmap.to_pil().convert('RGB')
            mask = Image.new('L', image.size, 255)
            for channel, target in zip(image.split(), (217, 49, 42)):
                threshold = channel.point(lambda value, target=target: 255 if abs(value-target)<=3 else 0)
                updated = ImageChops.multiply(mask, threshold)
                mask.close(); threshold.close(); channel.close()
                mask = updated
            bounds = mask.getbbox()
            mask.close()
            expect_marker = index==0 or fixture.get('forceSecondPage')
            if expect_marker:
                assert bounds is not None, (fixture['name'], index, 'Missing margin marker')
                page_top = fixture.get('firstTopMm', fixture['marginsMm'][0])*72/25.4 if index==0 else top
                expected = [left*2, page_top*2, (width-right)*2, (page_top+2)*2]
                assert all(abs(a-b)<=2 for a, b in zip(bounds, expected)), (fixture['name'], index, bounds, expected)
                markers.append({'page': index+1, 'pixelBounds144Dpi': list(bounds), 'expectedBounds': expected})
            else:
                assert bounds is None
            image.save(directory/f'independent-{index+1}.png')
            image.close(); bitmap.close(); page.close()
    records.append({'name': fixture['name'], 'pages': fixture['pages'],
        'paperSizePt': [width, height], 'marginMarkers': markers, 'flowRowsByPage': page_rows,
        'embeddedFonts': sorted(fonts), 'textWithinPage': True, 'pdfSha256': evidence['pdfSha256']})
report = {'ok': True, 'packageVersion': rendered['packageVersion'], 'engineVersion': rendered['engineVersion'],
    'platform': sys.platform, 'installedTarballSha256': rendered.get('installedTarballSha256'),
    'sourceSha256': sha256(source).hexdigest(),
    'versions': {name: version(name) for name in ['pypdf', 'pypdfium2', 'pillow']},
    'records': records, 'scope': 'Nine authored page-style fixtures: physical paper sizes, top/left/right margins, first-page overrides, bottom-margin pagination, embedded fonts and text bounds. No general standards or browser-layout parity claim.'}
(out/'inspection.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'ok': True, 'documents': len(records), 'pages': sum(r['pages'] for r in records)}))
