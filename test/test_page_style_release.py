# SPDX-License-Identifier: MIT
import copy
from hashlib import sha256
from importlib.util import module_from_spec, spec_from_file_location
import json
from pathlib import Path
import unittest

spec = spec_from_file_location('release_page_styles', Path(__file__).resolve().parents[1]/'tools/verify-release.py')
release = module_from_spec(spec)
spec.loader.exec_module(release)


class PageStyleReleaseTests(unittest.TestCase):
    def setUp(self):
        data = release.PAGE_STYLES_SOURCE.read_bytes()
        fixtures = json.loads(data)['cases']
        self.report = {'package_version':'0.9.6', 'engine_version':'2.5.51', 'package_sha256':'a'*64, 'wasm_sha256':'b'*64}
        shared = {'ok':True, 'packageVersion':'0.9.6', 'engineVersion':'2.5.51', 'sourceSha256':sha256(data).hexdigest(),
                  'installedTarballSha256':'a'*64, 'wasmSha256':'b'*64}
        cases = [dict(name=f['name'],pages=f['pages'],engineVersion='2.5.51',pdfSha256='c'*64,
                      previewSha256=['d'*64]*f['pages'],explicitPageRulePdfAndPreviewsEqual=True,
                      styledHtmlPdfAndPreviewsEqual=True) for f in fixtures]
        installed = [dict(shared,platform=p,nodeVersion=n+'.1.0',cases=copy.deepcopy(cases))
                     for p in ['linux','win32','darwin'] for n in ['22','24','26']]
        records = [dict(name=f['name'],pages=f['pages'],textWithinPage=True,embeddedFonts=['Inter'],pdfSha256='c'*64,
                        paperSizePt=[mm*72/25.4 for mm in f['sizeMm']]) for f in fixtures]
        inspections = [dict(shared,platform=p,records=copy.deepcopy(records)) for p in ['linux','win32']]
        browser_cases = [dict(name=f['name'],pages=f['pages'],pdfSha256='c'*64,nodePdfAndPreviewsEqual=True,
                             htmlCssExportsEqual=True,cssomPageRules=['@page { size: A4; }']) for f in fixtures]
        browsers = [dict(shared,browsers=[dict(browser=b,version='test',errors=[],cases=copy.deepcopy(browser_cases))])
                    for b in ['chrome','firefox','webkit']]
        self.report['page_styles'] = dict(sourceSha256=shared['sourceSha256'],installed=installed,
                                         inspections=inspections,browsers=browsers)

    def test_complete_installed_and_independent_browser_evidence_passes(self):
        release.verify_page_style_evidence(self.report)

    def test_missing_or_mismatched_evidence_is_rejected(self):
        for name in ['source','node','platform','tarball','wasm','missing-case','duplicate-case','pdf',
                     'preview','styled-html','paper','inspection','font','text','browser','empty-browser',
                     'browser-case','browser-pdf','cssom','browser-error']:
            report = copy.deepcopy(self.report)
            evidence = report['page_styles']
            installed = evidence['installed'][0]
            inspection = evidence['inspections'][0]
            browser = evidence['browsers'][0]['browsers'][0]
            if name=='source': evidence['sourceSha256']='0'*64
            elif name=='node': installed['nodeVersion']='20.0.0'
            elif name=='platform': installed['platform']='win32'
            elif name=='tarball': installed['installedTarballSha256']='0'*64
            elif name=='wasm': installed['wasmSha256']='0'*64
            elif name=='missing-case': installed['cases'].pop()
            elif name=='duplicate-case': installed['cases'][1]=installed['cases'][0]
            elif name=='pdf': installed['cases'][0]['pdfSha256']='0'*64
            elif name=='preview': installed['cases'][0]['previewSha256']=[]
            elif name=='styled-html': installed['cases'][0]['styledHtmlPdfAndPreviewsEqual']=False
            elif name=='paper': inspection['records'][0]['paperSizePt']=[1,1]
            elif name=='inspection': evidence['inspections'].pop()
            elif name=='font': inspection['records'][0]['embeddedFonts']=[]
            elif name=='text': inspection['records'][0]['textWithinPage']=False
            elif name=='browser': evidence['browsers'].pop()
            elif name=='empty-browser': evidence['browsers'][0]['browsers']=[]
            elif name=='browser-case': browser['cases'].pop()
            elif name=='browser-pdf': browser['cases'][0]['pdfSha256']='0'*64
            elif name=='cssom': browser['cases'][0]['cssomPageRules']=[]
            elif name=='browser-error': browser['errors']=['unexpected error']
            with self.subTest(name=name), self.assertRaises(ValueError):
                release.verify_page_style_evidence(report)


class EngineReuseReleaseTests(unittest.TestCase):
    def setUp(self):
        p = json.loads(release.ENGINE_BASELINE.read_bytes())
        self.pin = p
        provenance = dict(schema='fullbleed.reused-engine.v1',sourceCommit=p['sourceCommit'],packageVersion=p['packageVersion'],
                          packageSha256=p['tarballSha256'],buildManifestSha256=p['buildManifestSha256'],
                          wasmSha256=p['wasmSha256'],engineInputs=p['engineInputs'])
        native_source = dict(kind='published-native-reference',packageVersion=p['packageVersion'],sourceCommit=p['sourceCommit'],
                             platform='linux',archiveSha256=p['verificationArchiveSha256'],manifestSha256=p['nativeEvidenceManifestSha256'],
                             nativeReportSha256=p['nativeVerificationSha256'],wasmSha256=p['wasmSha256'])
        self.report = dict(engine_reuse=provenance,engine_version=p['engineVersion'],wasm_sha256=p['wasmSha256'],
                           native_source=native_source,native_wasi_fixtures=[dict(name=f'fixture-{i}',
                           nativeEvidenceSource='published:'+p['packageVersion'],nativeWasiPdfEqual=True,nativeWasiPreviewsEqual=True)
                           for i in range(421)])
        self.build = dict(engineProvenance=copy.deepcopy(provenance),adapterVersion=p['adapterVersion'],engineVersion=p['engineVersion'])
        self.package = {'fullbleed':{'adapterVersion':p['adapterVersion']}}

    def test_complete_reused_engine_evidence_passes(self):
        release.verify_engine_reuse_evidence(self.report,self.build,self.package)

    def test_native_builds_remain_supported_without_reuse_claims(self):
        release.verify_engine_reuse_evidence({}, {}, {})

    def test_reuse_cannot_be_hidden_or_claim_fresh_native_execution(self):
        for name in ['missing-report','missing-build','source','wasm','adapter','native-source','native-report',
                     'missing-native-case','duplicate-native-case','fresh-native','different-output']:
            report,build,package = copy.deepcopy((self.report,self.build,self.package))
            if name=='missing-report': del report['engine_reuse']
            elif name=='missing-build': del build['engineProvenance']
            elif name=='source': build['engineProvenance']['sourceCommit']='0'*40
            elif name=='wasm': report['wasm_sha256']='0'*64
            elif name=='adapter': package['fullbleed']['adapterVersion']='0.0.0'
            elif name=='native-source': report['native_source']['kind']='fresh'
            elif name=='native-report': report['native_source']['nativeReportSha256']='0'*64
            elif name=='missing-native-case': report['native_wasi_fixtures'].pop()
            elif name=='duplicate-native-case': report['native_wasi_fixtures'][1]=report['native_wasi_fixtures'][0]
            elif name=='fresh-native': del report['native_wasi_fixtures'][0]['nativeEvidenceSource']
            elif name=='different-output': report['native_wasi_fixtures'][0]['nativeWasiPdfEqual']=False
            with self.subTest(name=name), self.assertRaises(ValueError):
                release.verify_engine_reuse_evidence(report,build,package)


if __name__=='__main__':
    unittest.main()
