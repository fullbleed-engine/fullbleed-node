# SPDX-License-Identifier: MIT
"""Exercise the Marketplace gate with the actual package and installed-host evidence."""
from hashlib import sha256
from io import BytesIO
import json
import unittest
from unittest.mock import patch
from zipfile import ZipFile

from release import FILE, REPO, ROOT, api, verify

HEAD = 'a' * 40
RUN = 'actions/runs/104'


class PublishTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tag = 'vscode-v' + json.loads((ROOT / 'package.json').read_bytes())['version']
        cls.vsix = (ROOT / 'output' / FILE).read_bytes()
        data = BytesIO()
        with ZipFile(data, 'w') as z:
            for name in (FILE, 'installed.json', 'verification.json'):
                z.write(ROOT / 'output' / name, name)
        cls.archive = data.getvalue()

    def setUp(self):
        self.artifact = dict(name='fullbleed-vscode', id=15, expired=False,
                             workflow_run=dict(id=104, head_sha=HEAD),
                             digest='sha256:' + sha256(self.archive).hexdigest())
        self.asset = dict(name=FILE, id=81, state='uploaded', digest='sha256:' + sha256(self.vsix).hexdigest())
        self.release = dict(tag_name=self.tag, draft=False, prerelease=False, assets=[self.asset])
        self.responses = {
            RUN: dict(head_repository=dict(full_name=REPO), event='push', head_branch='main', head_sha=HEAD,
                      path='.github/workflows/vscode.yml', conclusion='success'),
            RUN + '/artifacts?per_page=100': {'artifacts': [self.artifact]},
            'commits/' + self.tag: {'sha': HEAD},
            'releases/tags/' + self.tag: self.release,
            'actions/artifacts/15/zip': self.archive,
            'releases/assets/81': self.vsix,
        }

    def get(self, path, binary=False):
        result = self.responses[path]
        self.assertEqual(isinstance(result, bytes), binary)
        return result

    @patch('release.subprocess.check_output', return_value=b'content')
    def test_download_headers(self, command):
        for path, headers in [('actions/artifacts/15/zip', []),
                              ('releases/assets/81', ['-H', 'Accept: application/octet-stream'])]:
            with self.subTest(path=path):
                self.assertEqual(api(path, True), b'content')
                command.assert_called_with(['gh', 'api', f'repos/{REPO}/{path}', *headers], timeout=120)

    def test_package(self):
        self.assertEqual(verify('104', HEAD, self.get), self.vsix)

    def test_other_run(self):
        for key, value in [('head_branch', 'dev'), ('event', 'pull_request'), ('conclusion', 'failure'),
                           ('path', 'ci.yml'), ('head_repository', {'full_name': 'other/repo'})]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                verify('104', HEAD, lambda path: self.responses[path] | {key: value})
        for run, head in [('10/4', HEAD), ('104', 'b' * 40)]:
            with self.assertRaises(ValueError):
                verify(run, head, self.get)

    def test_wrong_tag(self):
        self.responses['commits/' + self.tag]['sha'] = 'b' * 40
        with self.assertRaisesRegex(ValueError, 'public release'):
            verify('104', HEAD, self.get)

    def test_draft(self):
        self.release['draft'] = True
        with self.assertRaisesRegex(ValueError, 'public release'):
            verify('104', HEAD, self.get)

    def test_expired(self):
        self.artifact['expired'] = True
        with self.assertRaisesRegex(ValueError, 'expired'):
            verify('104', HEAD, self.get)

    def test_mismatch(self):
        for path in ['actions/artifacts/15/zip', 'releases/assets/81']:
            original = self.responses[path]
            self.responses[path] = original + b'changed'
            with self.assertRaises(ValueError):
                verify('104', HEAD, self.get)
            self.responses[path] = original


if __name__ == '__main__':
    unittest.main()
