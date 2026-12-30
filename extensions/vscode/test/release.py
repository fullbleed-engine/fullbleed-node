# SPDX-License-Identifier: MIT
"""Match a public VSIX to its successful push on main before requesting OIDC."""
from hashlib import sha256
from io import BytesIO
import json
import os
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

REPO = 'fullbleed-engine/fullbleed-node'
ROOT = Path(__file__).resolve().parents[1]
FILE = 'fullbleed-markdown-pdf.vsix'


def require(ok, message):
    if not ok:
        raise ValueError(message)


def api(path, binary=False):
    args = ['gh', 'api', f'repos/{REPO}/{path}']
    # Actions archive downloads already return a ZIP. Only the release asset
    # endpoint needs this media type to return file bytes instead of JSON.
    if binary and path.startswith('releases/assets/'):
        args.extend(['-H', 'Accept: application/octet-stream'])
    data = subprocess.check_output(args, timeout=120)
    return data if binary else json.loads(data)


def unique(items, name):
    entry, = [item for item in items if item['name'] == name]
    return entry


def verify(run_id, head, get=api):
    require(re.fullmatch(r'[1-9][0-9]*', run_id), 'Expected a numeric workflow run ID')
    require(re.fullmatch(r'[0-9a-f]{40}', head), 'Expected a commit SHA')
    manifest = json.loads((ROOT / 'package.json').read_bytes())
    version = manifest['version']
    require(re.fullmatch(r'\d+\.\d+\.\d+', version), 'Expected a stable extension version')
    tag = 'vscode-v' + version
    run_path = 'actions/runs/' + run_id
    run = get(run_path)
    require(run['head_repository']['full_name'] == REPO and run['event'] == 'push'
            and run['path'] == '.github/workflows/vscode.yml' and run['head_branch'] == 'main'
            and run['head_sha'] == head and run['conclusion'] == 'success',
            'Expected the successful VS Code push workflow for this main commit')
    release = get('releases/tags/' + tag)
    require(release['tag_name'] == tag and not release['draft'] and not release['prerelease']
            and get('commits/' + tag)['sha'] == head, 'Expected a public release at this commit')
    item = unique(get(run_path + '/artifacts?per_page=100')['artifacts'], 'fullbleed-vscode')
    require(not item['expired'] and item['workflow_run']['id'] == int(run_id)
            and item['workflow_run']['head_sha'] == head, 'Missing or expired test artifact')
    data = get(f"actions/artifacts/{item['id']}/zip", True)
    require('sha256:' + sha256(data).hexdigest() == item['digest'], 'Test archive digest changed')
    with ZipFile(BytesIO(data)) as archive:
        require(len(archive.namelist()) == len(set(archive.namelist())), 'Duplicate archive entries')
        tested = archive.read(FILE)
        report = json.loads(archive.read('verification.json'))
        receipt = json.loads(archive.read('installed.json'))
    digest = sha256(tested).hexdigest()
    require(report['extension'] == receipt['extension'] == version
            and report['fullbleed'] == manifest['dependencies']['fullbleed']
            and report['sha256'][FILE] == digest, 'The test report does not match the package')
    with ZipFile(BytesIO(tested)) as vsix:
        packaged = json.loads(vsix.read('extension/package.json'))
    require(all(packaged[key] == manifest[key] for key in ('name', 'publisher', 'version', 'dependencies')),
            'Unexpected extension identity or runtime')
    asset = unique(release['assets'], FILE)
    require(asset['state'] == 'uploaded' and asset['digest'] == 'sha256:' + digest
            and get(f"releases/assets/{asset['id']}", True) == tested, 'The released VSIX differs from CI')
    return tested


if __name__ == '__main__':
    data = verify(os.environ['CI_RUN'], os.environ['GITHUB_SHA'])
    dest = ROOT / 'verified'
    dest.mkdir()
    (dest / FILE).write_bytes(data)
    digest = sha256(data).hexdigest()
    with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf8') as output:
        print('sha256=' + digest, file=output)
    print('Verified public VSIX', digest)
