# SPDX-License-Identifier: MIT
"""Package the installed extension, read the PDFs, and exercise the ZIP in n8n."""
import argparse
import base64
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

import pypdfium2 as pdfium
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'output'
IMAGES = {
    '2.50.22': 'sha256:a5f07a6d11c071294a9b54e1401e9247b603bf554b077b14b78c13c49445f25b',
    '3.7.8': 'sha256:17c429f174cac6406a9a6167323bbe1e27716df09cab6e170cfba20384d2ebce',
}
KIT = 'fullbleed-n8n-0.1.0'
SAMPLES = ['invoice', 'markdown', 'html']


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def inspect(path, name):
    doc = PdfReader(path, strict=True)
    pages = [' '.join(p.extract_text().split()) for p in doc.pages]
    text = ' '.join(pages)
    size = {'html': (288, 432), 'markdown': (612, 792)}.get(name, (595.28, 841.89))
    assert len(pages) == (6 if name == 'many' else 1), (name, len(pages))
    for page in doc.pages:
        assert abs(float(page.mediabox.width) - size[0]) < 0.01
        assert abs(float(page.mediabox.height) - size[1]) < 0.01
    tokens = {
        'invoice': ['Hemlock Paper Co.', 'HP-1042', 'Tidewater Field Station', '$434.50', '$222.00'],
        'edited': ['New customer', '$249.50', '$37.00'],
        'markdown': ['Shoreline survey', 'East spit', '5.6 km', 'new sandbar'],
        'html': ['Sketch the shoreline', 'Ren Taylor', 'WEST GATE 017'],
        'many': ['Total / USD $30.00', '100 line items'],
        'max': ['Total / USD $9,999,999.99'],
        'escaped': ['West <b> & Co.', 'Research & <field> tools', 'Total / USD $0.30'],
    }
    for label in tokens[name]:
        assert label in text, (name, label, text[-180:])
    if name == 'many':
        assert re.findall(r'Notebook (\d+)', text) == [str(i) for i in range(1000, 1100)]
        for i, body in enumerate(pages):
            assert 'Description Qty Rate Amount' in body and f'{i + 1} / 6' in body
    if name == 'edited':
        assert 'Tidewater' not in text and '$434.50' not in text
    with pdfium.PdfDocument(path) as pdf:
        for i, page in enumerate(pdf):
            image = page.render(scale=4 / 3).to_pil().convert('RGB')
            if i == 0 or name == 'many':
                suffix = f'-{i+1}' if i else ''
                image.save(path.with_name(path.stem + suffix + '.png'))
            box = image.convert('L').point(lambda p: 255 if p < 220 else 0).getbbox()
            assert box and min(box[:2]) >= 10 and box[2] <= image.width - 10 and box[3] <= image.height - 10
            if i == 0 and name in ('invoice', 'max', 'edited'):
                ink = sum(n for n, value in image.getcolors(image.width * image.height) if value == (22, 68, 56))
                assert ink > 25000
    return {'sha256': digest(path), 'pages': len(pages), 'points': size, 'bytes': path.stat().st_size}


def kit_files():
    files = {}
    for src in [ROOT / 'dist/fullbleed', ROOT / 'workflows', ROOT / 'examples']:
        for path in src.rglob('*'):
            assert not path.is_symlink()
            if path.is_file():
                key = path.relative_to(src.parent).as_posix()
                assert key not in files and not any(p.startswith('.') for p in key.split('/'))
                files[key] = path
    for name in ('README.md', 'compose.yaml', 'LICENSE'):
        files[name] = ROOT / name
    for sample in SAMPLES:
        for ext in ('pdf', 'png'):
            path = OUT / 'samples' / f'{sample}.{ext}'
            files['samples/' + path.name] = path
    return files


def pack(archive):
    files = kit_files()
    for path in ('fullbleed/FullbleedPdf.node.js', 'fullbleed/icons/fullbleed.svg', 'fullbleed/invoice.cjs',
                 'fullbleed/node_modules/fullbleed/dist/THIRD_PARTY_NOTICES.txt',
                 'fullbleed/node_modules/fullbleed/dist/MARKDOWN_NOTICES.txt',
                 'fullbleed/node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT'):
        assert path in files, path
    with ZipFile(archive, 'w') as bundle:
        for key, path in sorted(files.items()):
            item = ZipInfo(KIT + '/' + key, date_time=(2026, 1, 1, 0, 0, 0))
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            bundle.writestr(item, path.read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
    with ZipFile(archive) as bundle:
        assert bundle.testzip() is None
        assert sorted(bundle.namelist()) == sorted(KIT + '/' + key for key in files)
        for key, path in files.items():
            assert bundle.read(KIT + '/' + key) == path.read_bytes()
    return files

def in_container(kit, version, local):
    image = 'n8nio/n8n:' + version + '@' + IMAGES[version]
    cmd = [
        'docker', 'run', '--rm', '--network', 'none', '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges:true', '--pids-limit', '256',
        '--mount', f'type=bind,src={kit},dst=/kit,readonly',
        '--mount', f'type=bind,src={ROOT / "test/drive.cjs"},dst=/drive.cjs,readonly',
        '-e', 'N8N_CUSTOM_EXTENSIONS=/kit/fullbleed', '-e', 'N8N_DIAGNOSTICS_ENABLED=false',
        '-e', 'N8N_VERSION_NOTIFICATIONS_ENABLED=false', '-e', 'N8N_PERSONALIZATION_ENABLED=false',
        '-e', 'N8N_TEMPLATES_ENABLED=false', '-e', 'N8N_LOG_LEVEL=info',  # n8n logs --rawOutput at info level
        '--entrypoint', 'node', image, '/drive.cjs', version,
    ]
    subprocess.run(['docker', 'pull', image], check=True, timeout=360)
    result = subprocess.run(cmd, stdout=subprocess.PIPE, text=True, timeout=900)
    if result.returncode:
        for line in result.stdout.splitlines():
            if not line.startswith('RESULT '):
                print(line[:220])
        result.check_returncode()
    delivered = {}
    dest = OUT / 'proof' / version
    dest.mkdir(parents=True, exist_ok=True)
    for line in result.stdout.splitlines():
        if not line.startswith('RESULT '):
            continue
        record = json.loads(line[7:])
        name = record['name']
        assert name in [*SAMPLES, 'edited', 'invalid'] and name not in delivered
        assert record['version'] == version
        if name == 'invalid':
            assert record['rejected']
            delivered[name] = record
            continue
        path = dest / (name + '.pdf')
        path.write_bytes(base64.b64decode(record.pop('encoded'), validate=True))
        assert digest(path) == record['sha256']
        if name in SAMPLES:
            assert record['sha256'] == local[name]['sha256'], name
        delivered[name] = {**record, **inspect(path, name)}
    assert set(delivered) == {*SAMPLES, 'edited', 'invalid'}
    print('Verified workflow attachments and invalid invoice in', version)
    return {'image': image, 'network': 'none', 'checks': delivered}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--n8n', choices=IMAGES)
    parser.add_argument('--output', type=Path, default=OUT / 'kit')
    args = parser.parse_args()
    subprocess.run(['node', 'test/workflows.cjs'], cwd=ROOT, check=True)
    local = {name: inspect(OUT / 'samples' / (name + '.pdf'), name)
             for name in [*SAMPLES, 'many', 'max', 'escaped']}
    dest = args.output.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    archive = dest / (KIT + '.zip')
    files = pack(archive)
    report = {'archive': digest(archive), 'files': {key: digest(path) for key, path in sorted(files.items())},
              'samples': local, 'node': subprocess.check_output(['node', '-v'], text=True).strip()}
    extracted = dest / 'unpacked'
    assert not extracted.exists(), 'Use a fresh --output directory'
    with ZipFile(archive) as bundle:
        bundle.extractall(extracted)
    kit = extracted / KIT
    replay = dest / 'replay'
    subprocess.run(['node', 'test/samples.cjs', kit / 'fullbleed', replay], cwd=ROOT, check=True)
    for name, record in local.items():
        assert digest(replay / (name + '.pdf')) == record['sha256']
    if args.n8n:
        report['container'] = in_container(kit, args.n8n, local)
    (dest / 'verification.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf8')
    print('Verified', len(files), 'files', report['archive'])


if __name__ == '__main__':
    main()
