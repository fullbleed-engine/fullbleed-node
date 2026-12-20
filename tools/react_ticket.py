# SPDX-License-Identifier: MIT
"""Build the same React ticket against the verified tarball or a clean public install."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
EXAMPLE = ROOT / 'examples/react-print'
PROJECT = ('app.jsx', 'server.jsx', 'Ticket.jsx', 'index.html', 'ticket.css',
           'screen.css', 'package.json', 'build.mjs', 'README.md', '.gitignore',
           'Certificate.jsx', 'make-certificate.jsx', 'tailwind.jsx', 'tailwind.html', 'tailwind.css')


def load(file):
    return json.loads(file.read_text('utf8'))


def prepare(publish=False):
    if publish:
        target = ROOT / 'output/react-public'
    else:
        pack = ROOT / 'output/pack-verification'
        verified = load(pack / 'verification.json')
        if not verified['ok']:
            raise ValueError('Run npm run verify:pack first.')
        installed = pack / verified['installDirectory']
        if installed.resolve().parent != pack.resolve():
            raise ValueError('Unexpected package verification directory')
        target = installed / 'ticket'
    target.mkdir(exist_ok=True, parents=True)
    for name in PROJECT:
        shutil.copyfile(EXAMPLE / name, target / name)
    shutil.copyfile(ROOT / 'LICENSE', target / 'LICENSE')

    def run(*args):
        subprocess.run(args, cwd=target, timeout=180, check=True)

    if publish:
        # The public demo and downloadable project use the same registry release.
        run('npm', 'install', '--ignore-scripts', '--no-fund', '--no-audit')
        package = target / 'node_modules/fullbleed'
        expected = load(target / 'package.json')['dependencies']['fullbleed']
    else:
        package = installed / 'node_modules/fullbleed'
        expected = load(ROOT / 'package.json')['version']
    version = load(package / 'package.json')['version']
    if version != expected:
        raise ValueError('Wrong package for the React ticket')
    run('node', package / 'src/copy-browser-assets.cjs', 'public/fullbleed')
    run('node', 'build.mjs')
    # The example refuses to replace an existing ticket. Use a fresh output
    # directory for the server run so testing the same project is repeatable.
    with tempfile.TemporaryDirectory(dir=target) as tmp:
        subprocess.run(['node', target / 'server.mjs'], cwd=tmp, timeout=90, check=True)
        shutil.copyfile(Path(tmp) / 'ticket.pdf', target / 'public/ticket.pdf')
        subprocess.run(['node', target / 'make-certificate.mjs'], cwd=tmp, timeout=90, check=True)
        shutil.copyfile(Path(tmp) / 'certificate.pdf', target / 'public/tailwind/certificate.pdf')
    if publish:
        site = ROOT / 'examples/markdown/output/site/react'
        shutil.copytree(target / 'public', site)
        with zipfile.ZipFile(site / 'fullbleed-react.zip', 'x', zipfile.ZIP_DEFLATED) as archive:
            for name in (*PROJECT, 'LICENSE', 'package-lock.json'):
                archive.write(target / name, 'fullbleed-react/' + name)
    return target / 'public', version
