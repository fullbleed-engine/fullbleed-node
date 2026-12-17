#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Fetch checksum-pinned published engine/evidence for JavaScript-only builds."""
from hashlib import sha256
from pathlib import Path, PurePosixPath
import argparse
import base64
import hashlib
import io
import json
import os
import re
import tarfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
NATIVE_PREFIX = 'evidence/node-native-evidence/native-verification/'


def safe_relative(name):
    path = PurePosixPath(name)
    assert not path.is_absolute() and path.parts and '..' not in path.parts
    assert not any(':' in part or '\\' in part or part=='.git' for part in path.parts)
    return Path(*path.parts)


def save(root, name, data):
    destination = root/safe_relative(name)
    assert destination.is_relative_to(root) and destination!=root
    destination.parent.mkdir(parents=True, exist_ok=True)
    assert destination.resolve()==destination, 'Redirected evidence path'
    if destination.exists():
        assert destination.read_bytes()==data, f'Existing evidence differs: {name}'
    else:
        with destination.open('xb') as handle:
            handle.write(data)


def fetch(url, *, token=None):
    request = urllib.request.Request(url, headers={'User-Agent': 'Fullbleed-engine-baseline/1.0'})
    if token:
        request.add_unredirected_header('Authorization', 'Bearer '+token)
    with urllib.request.urlopen(request, timeout=60) as response:
        assert response.status==200
        return response.read()


def release_metadata(version):
    # Hosted runners can exhaust the unauthenticated API quota. Only the
    # fixed GitHub API endpoint gets the job's read-only credential.
    url = f'https://api.github.com/repos/fullbleed-engine/fullbleed-node/releases/tags/v{version}'
    return json.loads(fetch(url, token=os.environ.get('FULLBLEED_RELEASE_READ_TOKEN')))


def download(url, path, expected):
    if not path.exists():
        partial = path.with_suffix(path.suffix+'.part')
        assert not partial.exists(), 'Inspect the existing interrupted download before retrying'
        request = urllib.request.Request(url, headers={'User-Agent': 'Fullbleed-engine-baseline/1.0'})
        with urllib.request.urlopen(request, timeout=60) as response, partial.open('xb') as handle:
            assert response.status==200
            while block := response.read(1024*1024):
                handle.write(block)
        with partial.open('rb') as handle:
            assert hashlib.file_digest(handle, 'sha256').hexdigest()==expected
        assert partial.resolve()==partial and path.parent.resolve()==path.parent
        partial.replace(path)
    assert path.resolve()==path
    with path.open('rb') as handle:
        assert hashlib.file_digest(handle, 'sha256').hexdigest()==expected
    return path


def extract_native(archive, destination, pin, published_report):
    """Index only native inputs/outputs authenticated by the published ZIP."""
    with archive.open('rb') as handle:
        assert hashlib.file_digest(handle, 'sha256').hexdigest()==pin['verificationArchiveSha256']
    assert sha256(published_report).hexdigest()==pin['releaseVerificationSha256']
    release = json.loads(published_report)
    assert release['ok'] and release['package_version']==pin['packageVersion']
    assert release['source_commit']==pin['sourceCommit'] and release['engine_version']==pin['engineVersion']
    assert release['package_sha256']==pin['tarballSha256']
    reference = {row['name']: row for row in release['native_wasi_fixtures']}
    assert len(reference)==len(release['native_wasi_fixtures'])
    files = {}
    with zipfile.ZipFile(archive) as bundle:
        raw = bundle.read(NATIVE_PREFIX+'verification.json')
        assert sha256(raw).hexdigest()==pin['nativeVerificationSha256']
        native = json.loads(raw)
        assert native['ok'] and native['engine']==pin['engineVersion'] and native['platform']=='linux'
        assert native['wasmSha256']==pin['wasmSha256']
        assert {row['name'] for row in native['fixtures']}==set(reference)
        assert len(native['fixtures'])==len(reference)
        def retain(name, data):
            assert name not in files
            save(destination, name, data)
            files[name] = {'bytes': len(data), 'sha256': sha256(data).hexdigest()}
        retain('verification.json', raw)
        for row in native['fixtures']:
            expected = reference[row['name']]
            for key in ['pages', 'pdfSha256', 'previewsSha256']:
                assert row[key]==expected[key]
            directory = row['directory']
            assert re.fullmatch(r'[A-Za-z0-9._-]+', directory)
            names = ['input.html', 'style.css', 'result.json', 'document.pdf']
            names += [f'preview-{i+1}.png' for i in range(len(row['previewsSha256']))]
            if row.get('batch'):
                names.append('records.json')
            for name in names:
                relative = directory+'/'+name
                info = bundle.getinfo(NATIVE_PREFIX+relative)
                assert not info.is_dir() and (info.external_attr>>16)&0o170000 != 0o120000
                data = bundle.read(info)
                if name=='document.pdf':
                    assert sha256(data).hexdigest()==row['pdfSha256']
                elif name.startswith('preview-'):
                    assert sha256(data).hexdigest()==row['previewsSha256'][int(name[8:-4])-1]
                retain(relative, data)
    manifest = {'schema': 'fullbleed.native-baseline.v1', 'packageVersion': pin['packageVersion'],
        'sourceCommit': pin['sourceCommit'], 'engineVersion': pin['engineVersion'],
        'archiveSha256': pin['verificationArchiveSha256'], 'wasmSha256': pin['wasmSha256'],
        'nativeReportSha256': pin['nativeVerificationSha256'], 'files': files}
    return (json.dumps(manifest, sort_keys=True, separators=(',', ':'))+'\n').encode()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT/'target/published-engine-baseline')
    parser.add_argument('--native-evidence', action='store_true')
    args = parser.parse_args()
    out = args.out.absolute()
    out.mkdir(parents=True, exist_ok=True)
    assert out.resolve()==out
    pin = json.loads((ROOT/'tools/engine-baseline.json').read_bytes())
    version = pin['packageVersion']
    assert re.fullmatch(r'\d+\.\d+\.\d+', version)
    release = release_metadata(version)
    assert release['tag_name']=='v'+version and not release['draft'] and not release['prerelease']
    assert release['target_commitish']==pin['sourceCommit']
    assets = {a['name']: a for a in release['assets']}
    def asset(name, digest):
        record = assets[name]
        assert record['digest']=='sha256:'+digest
        assert record['browser_download_url']==f'https://github.com/fullbleed-engine/fullbleed-node/releases/download/v{version}/{name}'
        return download(record['browser_download_url'], out/name, digest)
    tarball = asset(f'fullbleed-{version}.tgz', pin['tarballSha256'])
    registry = json.loads(fetch(f'https://registry.npmjs.org/fullbleed/{version}'))
    integrity = 'sha512-'+base64.b64encode(hashlib.sha512(tarball.read_bytes()).digest()).decode()
    assert registry['dist']['integrity']==integrity
    with tarfile.open(tarball, mode='r:gz') as bundle:
        for entry in bundle.getmembers():
            path = safe_relative(entry.name)
            assert path.parts[0]=='package'
            if entry.isdir():
                continue
            assert entry.isfile()
            save(out/'baseline', Path(*path.parts[1:]).as_posix(), bundle.extractfile(entry).read())
    if args.native_evidence:
        report = asset('release-verification.json', pin['releaseVerificationSha256'])
        archive = asset(f'fullbleed-{version}-verification.zip', pin['verificationArchiveSha256'])
        data = extract_native(archive, out/'native-evidence', pin, report.read_bytes())
        assert sha256(data).hexdigest()==pin['nativeEvidenceManifestSha256'], 'Native evidence index differs from its pinned digest'
        save(out/'native-evidence', 'manifest.json', data)
    print(json.dumps({'ok': True, 'packageVersion': version, 'engineVersion': pin['engineVersion'],
        'tarballSha256': pin['tarballSha256'], 'nativeEvidence': args.native_evidence, 'nativeBuildsRun': False}))


if __name__=='__main__':
    main()
