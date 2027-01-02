"""Bundle the ticket with the already verified standalone renderer and notices."""
from base64 import b64encode
from hashlib import sha384
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import json

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent / 'markdown/output/site'


def build(site=SITE):
    button = site / 'button'
    script = (button / 'fullbleed.js').read_bytes()
    integrity = 'sha384-' + b64encode(sha384(script).digest()).decode()
    assert integrity == json.loads((button / 'checksums.json').read_bytes())['integrity']
    html = (ROOT / 'index.html').read_text('utf8').replace('{{PRINT_CSS}}', (ROOT / 'print.css').read_text('utf8'))
    assets = {name: (ROOT / name).read_text('utf8').encode() for name in ['ticket.js', 'screen.css', 'README.md']}
    assets['index.html'] = html.replace('{{INTEGRITY}}', integrity).encode()
    assets['fullbleed.js'] = script
    assets['NOTICES.txt'] = (button / 'NOTICES.txt').read_bytes()
    assets['LICENSE'] = (ROOT.parents[1] / 'LICENSE').read_bytes()
    out = site / 'forms'
    out.mkdir(exist_ok=True)
    with ZipFile(out / 'repair-ticket.zip', 'w') as archive:
        for name, data in assets.items():
            (out / name).write_bytes(data)
            if name == 'index.html':
                # Local file URLs do not support subresource integrity.
                data = html.replace(' integrity="{{INTEGRITY}}"', '').replace('<body>', '<body class="offline">').encode()
            item = ZipInfo('repair-ticket/' + name)
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            archive.writestr(item, data, compress_type=ZIP_DEFLATED, compresslevel=9)


if __name__ == '__main__':
    build()
