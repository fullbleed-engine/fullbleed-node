# SPDX-License-Identifier: MIT
from hashlib import sha256
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
import copy
import io
import json
import os
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = spec_from_file_location('engine_baseline', Path(__file__).resolve().parents[1]/'tools/prepare-engine-baseline.py')
baseline = module_from_spec(spec)
spec.loader.exec_module(baseline)


class EngineBaselineTests(unittest.TestCase):
    def test_release_credential_is_limited_to_the_initial_api_request(self):
        def response(request, timeout):
            body = io.BytesIO(b'{}')
            body.status = 200
            return body

        with patch.dict(os.environ, {'FULLBLEED_RELEASE_READ_TOKEN': 'example'}), \
                patch.object(baseline.urllib.request, 'urlopen', side_effect=response) as urlopen:
            baseline.release_metadata('0.9.5')
            request = urlopen.call_args.args[0]
            self.assertEqual(request.host, 'api.github.com')
            self.assertEqual(request.get_header('Authorization'), 'Bearer example')
            redirected = baseline.urllib.request.HTTPRedirectHandler().redirect_request(
                request, None, 302, 'Found', {}, 'https://example.invalid/asset')
            self.assertFalse(redirected.has_header('Authorization'))
            baseline.fetch('https://registry.npmjs.org/fullbleed/0.9.5')
            self.assertFalse(urlopen.call_args.args[0].has_header('Authorization'))
            with tempfile.TemporaryDirectory() as folder:
                baseline.download('https://github.com/example/asset', Path(folder).resolve()/'asset', sha256(b'{}').hexdigest())
                self.assertFalse(urlopen.call_args.args[0].has_header('Authorization'))
            del os.environ['FULLBLEED_RELEASE_READ_TOKEN']
            baseline.release_metadata('0.9.5')
            self.assertFalse(urlopen.call_args.args[0].has_header('Authorization'))

    def test_paths_cannot_escape_or_target_git(self):
        for name in ['', '.', '../escape', '/absolute', 'a/../../escape', 'C:/escape', 'a\\escape', '.git/config']:
            with self.subTest(name=name), self.assertRaises(AssertionError):
                baseline.safe_relative(name)

    def test_save_does_not_replace_different_existing_evidence(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            baseline.save(root, 'evidence/file', b'original')
            baseline.save(root, 'evidence/file', b'original')
            with self.assertRaises(AssertionError):
                baseline.save(root, 'evidence/file', b'changed')
            self.assertEqual((root/'evidence/file').read_bytes(), b'original')

    def test_cached_download_is_rechecked_without_network(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory).resolve()/'package.tgz'
            path.write_bytes(b'package')
            self.assertEqual(baseline.download('invalid://no-network', path, sha256(b'package').hexdigest()), path)
            with self.assertRaises(AssertionError):
                baseline.download('invalid://no-network', path, sha256(b'other').hexdigest())

    def test_native_evidence_binds_archive_report_engine_and_pdf(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            fixture = {'name':'sample', 'directory':'sample-output', 'pages':1,
                       'pdfSha256':sha256(b'pdf').hexdigest(), 'previewsSha256':[sha256(b'png').hexdigest()]}
            native = {'ok':True, 'platform':'linux', 'engine':'2.5.51', 'wasmSha256':sha256(b'wasm').hexdigest(), 'fixtures':[fixture]}
            native_bytes = json.dumps(native).encode()
            release = {'ok':True, 'package_version':'0.9.5', 'source_commit':'a'*40, 'engine_version':'2.5.51',
                       'package_sha256':sha256(b'tarball').hexdigest(), 'native_wasi_fixtures':[fixture]}
            release_bytes = json.dumps(release).encode()
            archive = root/'evidence.zip'
            with zipfile.ZipFile(archive, 'w') as bundle:
                bundle.writestr(baseline.NATIVE_PREFIX+'verification.json', native_bytes)
                for name, value in {'input.html':b'<p>sample</p>', 'style.css':b'', 'result.json':b'{}',
                                    'document.pdf':b'pdf', 'preview-1.png':b'png'}.items():
                    bundle.writestr(baseline.NATIVE_PREFIX+'sample-output/'+name, value)
            pin = {'packageVersion':'0.9.5', 'sourceCommit':'a'*40, 'engineVersion':'2.5.51',
                   'tarballSha256':release['package_sha256'], 'wasmSha256':native['wasmSha256'],
                   'verificationArchiveSha256':sha256(archive.read_bytes()).hexdigest(),
                   'releaseVerificationSha256':sha256(release_bytes).hexdigest(),
                   'nativeVerificationSha256':sha256(native_bytes).hexdigest()}
            first = baseline.extract_native(archive, root/'native', pin, release_bytes)
            second = baseline.extract_native(archive, root/'native', pin, release_bytes)
            self.assertEqual(first, second)
            self.assertEqual(len(json.loads(first)['files']), 6)
            self.assertEqual((root/'native/sample-output/document.pdf').read_bytes(), b'pdf')
            for field in ['verificationArchiveSha256', 'releaseVerificationSha256', 'nativeVerificationSha256',
                          'sourceCommit', 'engineVersion', 'tarballSha256', 'wasmSha256']:
                changed = copy.deepcopy(pin)
                changed[field] = 'changed'
                with self.subTest(field=field), self.assertRaises(AssertionError):
                    baseline.extract_native(archive, root/'rejected', changed, release_bytes)


if __name__=='__main__':
    unittest.main()
