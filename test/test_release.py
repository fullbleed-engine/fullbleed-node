# SPDX-License-Identifier: MIT
import importlib.util
import copy
import hashlib
import json
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('verify_release', Path(__file__).resolve().parents[1] / 'tools/verify-release.py')
release_check = importlib.util.module_from_spec(spec)
spec.loader.exec_module(release_check)


class CliReleaseTests(unittest.TestCase):
    def setUp(self):
        self.report = dict(package_version='0.10.0', package_sha256='a' * 64, installed_matrix=[
            dict(os=os, node=node, tarball_sha256='a' * 64, cli=dict(version='0.10.0', demoPdf='b' * 64,
                 demoPng='c' * 64, renderMatches=True, projectMatches=True, browserAssets=True))
            for os in ('ubuntu-latest', 'windows-latest', 'macos-latest') for node in ('22', '24', '26')])

    def test_table_report_must_match_on_all_nine_installations(self):
        self.report['package_version'] = '0.16.0'
        for row in self.report['installed_matrix']:
            row['cli'].update(version='0.16.0', isolatedPdf=row['cli']['demoPdf'],
                              markdown=[key * 64 for key in '1231'])
            row['table'] = dict(pdf='f' * 64, previews=[key * 64 for key in '1234'])
        release_check.verify_cli_evidence(self.report)
        for field, value in [('pdf', '1' * 64), ('previews', ['1' * 64] * 4), ('previews', [])]:
            with self.subTest(field=field, value=value):
                copy_report = copy.deepcopy(self.report)
                copy_report['installed_matrix'][-1]['table'][field] = value
                with self.assertRaisesRegex(ValueError, 'Table PDF'):
                    release_check.verify_cli_evidence(copy_report)
        for row in self.report['installed_matrix']:
            del row['table']
        with self.assertRaisesRegex(ValueError, 'Table PDF'):
            release_check.verify_cli_evidence(self.report)

    def test_csv_requires_a_matching_projection_and_a_visible_change(self):
        self.report['package_version'] = '0.17.0'
        for row in self.report['installed_matrix']:
            row['cli'].update(version='0.17.0', isolatedPdf=row['cli']['demoPdf'],
                              markdown=[key * 64 for key in '1231'], csv=[key * 64 for key in '1223'])
            row['table'] = dict(pdf='f' * 64, previews=[key * 64 for key in '1234'])
        release_check.verify_cli_evidence(self.report)
        for hashes in ['', '1234', '1222', '122x', '122', '1224']:
            with self.subTest(hashes=hashes):
                report = copy.deepcopy(self.report)
                report['installed_matrix'][-1]['cli']['csv'] = [v * 64 for v in hashes]
                with self.assertRaisesRegex(ValueError, 'CSV selection|CLI output'):
                    release_check.verify_cli_evidence(report)

    def test_matching_nine_installations(self):
        release_check.verify_cli_evidence(self.report)

    def test_isolated_render_must_reproduce_the_demo_even_if_all_platforms_agree(self):
        self.report['package_version'] = '0.11.0'
        for row in self.report['installed_matrix']:
            row['cli']['version'] = '0.11.0'
        with self.assertRaisesRegex(ValueError, 'Isolated CLI'):
            release_check.verify_cli_evidence(self.report)
        for row in self.report['installed_matrix']:
            row['cli']['isolatedPdf'] = 'd' * 64
        with self.assertRaisesRegex(ValueError, 'Isolated CLI'):
            release_check.verify_cli_evidence(self.report)
        for row in self.report['installed_matrix']:
            row['cli']['isolatedPdf'] = row['cli']['demoPdf']
        release_check.verify_cli_evidence(self.report)

    def test_markdown_requires_three_distinct_hashes_and_a_matching_commonjs_pdf(self):
        self.report['package_version'] = '0.12.0'
        for row in self.report['installed_matrix']:
            cli = row['cli']
            cli.update(version='0.12.0', isolatedPdf=cli['demoPdf'])
        with self.assertRaisesRegex(ValueError, 'Markdown'):
            release_check.verify_cli_evidence(self.report)
        for hashes in ['abca', 'abc', 'aaaa', 'abxa', 'abcd']:
            for row in self.report['installed_matrix']:
                row['cli']['markdown'] = [v * 64 for v in hashes]
            if hashes == 'abca':
                release_check.verify_cli_evidence(self.report)
            else:
                with self.assertRaisesRegex(ValueError, 'Markdown'):
                    release_check.verify_cli_evidence(self.report)

    def test_math_requires_matching_cli_and_api_output_and_a_distinct_plain_pdf(self):
        self.report['package_version'] = '0.23.0'
        for row in self.report['installed_matrix']:
            row['cli'].update(version='0.23.0', isolatedPdf=row['cli']['demoPdf'],
                              markdown=[key * 64 for key in '1231'], csv=[key * 64 for key in '1223'])
            row['table'] = dict(pdf='f' * 64, previews=[key * 64 for key in '1234'])
        for hashes in ['', '112', '111', '123', '11x', '11', '1123']:
            for row in self.report['installed_matrix']:
                row['cli']['math'] = [v * 64 for v in hashes]
            with self.subTest(hashes=hashes):
                if hashes == '112':
                    release_check.verify_cli_evidence(self.report)
                else:
                    with self.assertRaisesRegex(ValueError, 'Markdown math'):
                        release_check.verify_cli_evidence(self.report)

    def test_cli_requires_the_same_demo_in_each_installation(self):
        for key, value in [('version', '0.9.6'), ('demoPdf', 'd' * 64), ('demoPng', 'x'),
                           ('renderMatches', False), ('projectMatches', False), ('browserAssets', False)]:
            report = copy.deepcopy(self.report)
            report['installed_matrix'][4]['cli'][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                release_check.verify_cli_evidence(report)

    def test_duplicate_platform_or_unrelated_tarball_fails(self):
        for field, value in [('os', 'windows-latest'), ('tarball_sha256', 'e' * 64)]:
            report = copy.deepcopy(self.report)
            report['installed_matrix'][0][field] = value
            with self.subTest(field=field), self.assertRaises(ValueError):
                release_check.verify_cli_evidence(report)


class NamedFontEvidenceTests(unittest.TestCase):
    def setUp(self):
        evidence = dict(ok=True, fontSha256=hashlib.sha256(release_check.NAMED_FONT_FILE.read_bytes()).hexdigest(),
                        records=[dict(entry=entry, isolation=isolation, pdf='a'*64, png='b'*64)
                                 for entry in ['esm', 'cjs'] for isolation in ['worker', 'process']])
        self.report = dict(named_font_source_sha256=hashlib.sha256(release_check.NAMED_FONT_SOURCE.read_bytes()).hexdigest(),
                           installed_matrix=[dict(named_fonts=copy.deepcopy(evidence)) for _ in range(9)],
                           browser_matrix=[dict(browser=name, named_font_ok=True) for name in ['chrome', 'firefox', 'webkit']])

    def test_complete_named_font_evidence_is_accepted(self):
        release_check.verify_named_font_evidence(self.report)

    def test_missing_process_case_or_wrong_font_is_rejected(self):
        for change in ['case', 'font', 'output']:
            report = copy.deepcopy(self.report)
            evidence = report['installed_matrix'][0]['named_fonts']
            if change == 'case': evidence['records'].pop()
            elif change == 'font': evidence['fontSha256'] = 'c'*64
            else: evidence['records'][0]['pdf'] = 'c'*64
            with self.subTest(change=change), self.assertRaises(ValueError):
                release_check.verify_named_font_evidence(report)

    def test_other_source_or_missing_browser_is_rejected(self):
        for change in ['source', 'browser']:
            report = copy.deepcopy(self.report)
            if change == 'source': report['named_font_source_sha256'] = 'c'*64
            else: report['browser_matrix'][0]['named_font_ok'] = False
            with self.subTest(change=change), self.assertRaises(ValueError):
                release_check.verify_named_font_evidence(report)


class ReleaseBindingTests(unittest.TestCase):
    def setUp(self):
        self.commit = 'a' * 40
        self.run = dict(status='completed', conclusion='success', name='Node integration',
            headRepository={'nameWithOwner': release_check.REPO}, headSha=self.commit,
            jobs=[{'conclusion': 'success'} for _ in range(10)])
        self.release = dict(draft=False, prerelease=False, tag_name='v0.1.2')
        self.report = dict(ok=True, package_version='0.1.2', source_commit=self.commit,
            ci_run=f'https://github.com/{release_check.REPO}/actions/runs/123', ci_jobs=10,
            installed_matrix=[{} for _ in range(9)])

    def verify(self, version='0.1.2', run_id='123', commit=None):
        release_check.verify_binding(version, run_id, self.run, self.release,
                                     commit or self.commit, self.report)

    def test_matching_successful_source_is_accepted(self):
        self.verify()

    def test_incomplete_or_failed_matrix_is_rejected(self):
        for conclusion in ['failure', 'skipped', 'cancelled', '']:
            with self.subTest(conclusion=conclusion):
                self.run['jobs'][4]['conclusion'] = conclusion
                with self.assertRaises(ValueError): self.verify()

    def test_source_mismatch_is_rejected(self):
        with self.assertRaisesRegex(ValueError, 'Source commit'): self.verify(commit='b' * 40)
        self.report['source_commit'] = 'c' * 40
        with self.assertRaisesRegex(ValueError, 'Source commit'): self.verify()

    def test_other_repository_is_rejected(self):
        self.run['headRepository']['nameWithOwner'] = 'example/fork'
        with self.assertRaisesRegex(ValueError, 'repository'): self.verify()

    def test_unpublished_release_is_rejected(self):
        self.release['draft'] = True
        with self.assertRaisesRegex(ValueError, 'published stable'): self.verify()

    def test_wrong_run_or_injected_arguments_are_rejected(self):
        with self.assertRaisesRegex(ValueError, 'CI run differs'): self.verify(run_id='456')
        for version in ['../0.1.2', '0.1.2\nnext', '--help']:
            with self.subTest(version=version), self.assertRaises(ValueError): self.verify(version=version)

    def test_changed_tarball_is_rejected_before_archive_read(self):
        info = {'integrity': 'sha512-unused'}
        report = {'package_sha256': '0' * 64}
        with self.assertRaisesRegex(ValueError, 'SHA-256'):
            release_check.verify_tarball(b'modified tarball', info, report)

    def browser_release(self):
        names = ['Build published engine and verify native output']
        names += [f'Packed package ({os}, Node {node})' for os in ['ubuntu-latest', 'windows-latest', 'macos-latest'] for node in ['22', '24', '26']]
        names += [f'Browser package ({browser})' for browser in ['chrome', 'firefox', 'webkit']]
        self.run['jobs'] = [{'name': name, 'conclusion': 'success'} for name in names]
        self.release['tag_name'] = 'v0.3.0'
        self.report.update(package_version='0.3.0', ci_jobs=13,
            browser_matrix=[{'browser': browser, 'ok': True, 'package_version': '0.3.0', 'checks': 30} for browser in ['chrome', 'firefox', 'webkit']])

    def test_browser_release_requires_every_named_browser_job(self):
        self.browser_release()
        self.verify(version='0.3.0')
        self.run['jobs'][-1]['name'] = 'Unrelated green job'
        with self.assertRaisesRegex(ValueError, 'Required browser'): self.verify(version='0.3.0')

    def test_browser_release_rejects_incomplete_or_wrong_package_evidence(self):
        for change in [{'checks': 0}, {'ok': False}, {'package_version': '0.2.0'}, {'browser': 'chrome'}]:
            with self.subTest(change=change):
                self.browser_release()
                self.report['browser_matrix'][-1].update(change)
                with self.assertRaises(ValueError): self.verify(version='0.3.0')

    def test_inline_release_requires_the_expanded_browser_checks(self):
        self.browser_release()
        self.release['tag_name'] = 'v0.3.1'
        self.report['package_version'] = '0.3.1'
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.3.1', checks=66)
        self.verify(version='0.3.1')
        self.report['browser_matrix'][0]['checks'] = 30
        with self.assertRaisesRegex(ValueError, 'Browser verification is incomplete'):
            self.verify(version='0.3.1')

    def test_standard_font_release_requires_its_browser_cases(self):
        self.browser_release()
        self.release['tag_name'] = 'v0.3.2'
        self.report['package_version'] = '0.3.2'
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.3.2', checks=105)
        self.verify(version='0.3.2')
        self.report['browser_matrix'][0]['checks'] = 66
        with self.assertRaisesRegex(ValueError, 'Browser verification is incomplete'):
            self.verify(version='0.3.2')

    def test_table_queue_release_requires_the_additional_installed_checks(self):
        self.browser_release()
        self.release['tag_name'] = 'v0.19.0'
        self.report['package_version'] = '0.19.0'
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.19.0', checks=816)
        for installed in self.report['installed_matrix']:
            installed.update(queue_checks=20, queue_peak_workers=2)
        self.report['installed_matrix'][-1]['queue_checks'] = 19
        with self.assertRaisesRegex(ValueError, 'Installed queue verification is incomplete'):
            self.verify(version='0.19.0')

    def test_queue_release_requires_installed_queue_evidence(self):
        self.browser_release()
        self.release['tag_name'] = 'v0.4.0'
        self.report['package_version'] = '0.4.0'
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.4.0', checks=105)
        for installed in self.report['installed_matrix']:
            installed.update(queue_checks=14, queue_peak_workers=2)
        self.verify(version='0.4.0')
        for change in [{'queue_checks': 13}, {'queue_peak_workers': 6}]:
            with self.subTest(change=change):
                self.report['installed_matrix'][0].update(queue_checks=14, queue_peak_workers=2)
                self.report['installed_matrix'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'Installed queue verification'):
                    self.verify(version='0.4.0')

    def engine_release(self):
        self.browser_release()
        self.release['tag_name'] = 'v0.4.1'
        source = release_check.ENGINE_REGRESSION_SOURCE.read_bytes()
        cases = json.loads(source)['cases']
        source_sha = hashlib.sha256(source).hexdigest()
        self.report.update(package_version='0.4.1', engine_version='2.5.22',
            engine_regressions=[dict(platform=platform, ok=True, package_version='0.4.1', engine_version='2.5.22',
                source_sha256=source_sha, cases=2*len(cases), families=sorted({case['family'] for case in cases})) for platform in ['win32','linux']],
            native_wasi_fixtures=[dict(name=case['name'], nativeWasiPdfEqual=True, nativeWasiPreviewsEqual=True) for case in cases])
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.4.1', checks=144, engine_regression_ok=True,
                engine_regression_cases=len(cases), engine_regression_source_sha256=source_sha)
        for installed in self.report['installed_matrix']:
            installed.update(queue_checks=14, queue_peak_workers=2)

    def test_engine_release_requires_independent_windows_and_linux_evidence(self):
        self.engine_release()
        self.verify(version='0.4.1')
        for change in [{'ok':False}, {'cases':2}, {'source_sha256':'0'*64}, {'engine_version':'2.5.11'}, {'families':['counter']}, {'platform':'linux'}]:
            with self.subTest(change=change):
                self.engine_release()
                self.report['engine_regressions'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'engine regression|Engine regression'):
                    self.verify(version='0.4.1')

    def test_engine_release_rejects_browser_or_native_evidence_gaps(self):
        for change in [{'engine_regression_ok':False}, {'engine_regression_cases':0}, {'engine_regression_source_sha256':'0'*64}]:
            with self.subTest(change=change):
                self.engine_release()
                self.report['browser_matrix'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'Browser engine regression'):
                    self.verify(version='0.4.1')
        self.engine_release()
        self.report['native_wasi_fixtures'].pop()
        with self.assertRaisesRegex(ValueError, 'Native/WASI'):
            self.verify(version='0.4.1')
        self.engine_release()
        self.report['native_wasi_fixtures'][0]['nativeWasiPreviewsEqual'] = False
        with self.assertRaisesRegex(ValueError, 'Native/WASI'):
            self.verify(version='0.4.1')

    def hidden_text_release(self):
        self.engine_release()
        self.release['tag_name'] = 'v0.5.1'
        decoration = release_check.DECORATION_SOURCE.read_bytes()
        decoration_sha = hashlib.sha256(decoration).hexdigest()
        decoration_cases = json.loads(decoration)['cases']
        hidden = release_check.HIDDEN_TEXT_SOURCE.read_bytes()
        hidden_sha = hashlib.sha256(hidden).hexdigest()
        hidden_fixture = json.loads(hidden)
        engine = hidden_fixture['engineVersion']
        self.report.update(package_version='0.5.1', engine_version=engine, package_sha256='d' * 64)
        for item in self.report['engine_regressions']:
            item.update(package_version='0.5.1', engine_version=engine,
                cases=item['cases'] + 2 * len(decoration_cases),
                families=sorted(set(item['families']) | {'decoration'}),
                decoration_source_sha256=decoration_sha, tarball_sha256='d' * 64, negative_control=False)
        self.report['hidden_text'] = [dict(platform=platform, ok=True, package_version='0.5.1',
            engine_version=engine, source_sha256=hidden_sha, cases=2 * len(hidden_fixture['cases']),
            tarball_sha256='d' * 64, negative_control=False) for platform in ['win32', 'linux']]
        for browser in self.report['browser_matrix']:
            browser.update(package_version='0.5.1', checks=816,
                engine_regression_cases=browser['engine_regression_cases'] + len(decoration_cases),
                decoration_source_sha256=decoration_sha, hidden_text_ok=True,
                hidden_text_cases=len(hidden_fixture['cases']), hidden_text_source_sha256=hidden_sha,
                hidden_text_negative_control=False)
        names = [case['name'] for case in decoration_cases]
        names += [f'visibility-{case["name"]}-{variant}' for case in hidden_fixture['cases']
                  for variant in ['source', 'control']]
        self.report['native_wasi_fixtures'] += [dict(name=name, nativeWasiPdfEqual=True,
            nativeWasiPreviewsEqual=True) for name in names]

    def test_hidden_text_release_accepts_complete_current_evidence(self):
        self.hidden_text_release()
        self.verify(version='0.5.1')

    def test_hidden_text_release_rejects_missing_platform_or_wrong_evidence(self):
        for change in [{'ok': False}, {'cases': 94}, {'source_sha256': '0' * 64},
                       {'engine_version': '2.5.22'}, {'package_version': '0.5.0'},
                       {'tarball_sha256': '0' * 64}, {'negative_control': True}, {'platform': 'linux'}]:
            with self.subTest(change=change):
                self.hidden_text_release()
                self.report['hidden_text'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'hidden-text|Hidden-text'):
                    self.verify(version='0.5.1')
        self.hidden_text_release()
        self.report['hidden_text'].pop()
        with self.assertRaisesRegex(ValueError, 'Windows and Linux hidden-text'):
            self.verify(version='0.5.1')

    def test_hidden_text_release_rejects_browser_or_native_gaps(self):
        for change in [{'hidden_text_ok': False}, {'hidden_text_cases': 0},
                       {'hidden_text_source_sha256': '0' * 64}, {'hidden_text_negative_control': True}]:
            with self.subTest(change=change):
                self.hidden_text_release()
                self.report['browser_matrix'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'Browser hidden-text'):
                    self.verify(version='0.5.1')
        for mutation in ['missing', 'changed', 'duplicate']:
            with self.subTest(mutation=mutation):
                self.hidden_text_release()
                fixtures = self.report['native_wasi_fixtures']
                if mutation == 'missing': fixtures.pop()
                elif mutation == 'changed': fixtures[-1]['nativeWasiPreviewsEqual'] = False
                else: fixtures.append(dict(fixtures[-1]))
                with self.assertRaisesRegex(ValueError, 'Native/WASI hidden-text'):
                    self.verify(version='0.5.1')

    def test_hidden_text_release_rejects_stale_decoration_or_browser_coverage(self):
        for change in [{'decoration_source_sha256': '0' * 64}, {'tarball_sha256': '0' * 64},
                       {'negative_control': True}]:
            with self.subTest(change=change):
                self.hidden_text_release()
                self.report['engine_regressions'][0].update(change)
                with self.assertRaisesRegex(ValueError, 'Decoration evidence'):
                    self.verify(version='0.5.1')
        self.hidden_text_release()
        self.report['browser_matrix'][0]['decoration_source_sha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'Browser decoration'):
            self.verify(version='0.5.1')
        self.hidden_text_release()
        self.report['browser_matrix'][0]['checks'] = 180
        with self.assertRaisesRegex(ValueError, 'Browser verification is incomplete'):
            self.verify(version='0.5.1')


class ComponentReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        source = hashlib.sha256(release_check.COMPONENT_SOURCE.read_bytes()).hexdigest()
        self.report = dict(package_version='0.6.0', engine_version='2.5.24', package_sha256='a' * 64,
            component_authoring=[dict(platform=platform, ok=True, package_version='0.6.0', engine_version='2.5.24',
                tarball_sha256='a' * 64, source_sha256=source, documents=7, pages=13) for platform in ['win32', 'linux']],
            installed_matrix=[dict(component_documents=7, component_pages=13, component_jsx_equal=True, component_recovery=True) for _ in range(9)],
            browser_matrix=[dict(component_cases=7, component_editor_download=True, component_source_sha256=source) for _ in range(3)])

    def test_matching_component_evidence_is_accepted(self):
        release_check.verify_component_evidence(self.report)

    def test_stale_or_incomplete_pdf_inspections_are_rejected(self):
        for key, value in [('package_version', '0.5.1'), ('engine_version', 'old'), ('tarball_sha256', 'b' * 64),
                           ('source_sha256', 'b' * 64), ('documents', 6), ('pages', 12), ('ok', False)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['component_authoring'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Component PDF evidence'):
                    release_check.verify_component_evidence(self.report)

    def test_missing_platform_inspection_is_rejected(self):
        self.report['component_authoring'].pop()
        with self.assertRaisesRegex(ValueError, 'Windows and Linux'):
            release_check.verify_component_evidence(self.report)

    def test_missing_installed_jsx_or_recovery_is_rejected(self):
        for key, value in [('component_documents', 6), ('component_pages', 12), ('component_jsx_equal', False), ('component_recovery', False)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['installed_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Installed component'):
                    release_check.verify_component_evidence(self.report)

    def test_missing_browser_edit_or_wrong_fixture_is_rejected(self):
        for key, value in [('component_cases', 0), ('component_editor_download', False), ('component_source_sha256', 'b' * 64)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['browser_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Browser component'):
                    release_check.verify_component_evidence(self.report)


class HtmlExportReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        source = hashlib.sha256(release_check.HTML_EXPORT_SOURCE.read_bytes()).hexdigest()
        self.report = dict(package_version='0.7.0', package_sha256='a' * 64,
            html_export=[dict(browser=browser, ok=True, package_version='0.7.0', tarball_sha256='a' * 64,
                source_sha256=source, documents=8, checks=48) for browser in ['chrome', 'firefox', 'webkit']],
            installed_matrix=[dict(component_html_exports_equal=True, html_export_fixtures=8) for _ in range(9)])

    def test_matching_html_export_evidence_is_accepted(self):
        release_check.verify_html_export_evidence(self.report)

    def test_missing_or_duplicate_browser_is_rejected(self):
        self.report['html_export'][2]['browser'] = 'chrome'
        with self.assertRaisesRegex(ValueError, 'all three browser'):
            release_check.verify_html_export_evidence(self.report)

    def test_stale_or_incomplete_exports_are_rejected(self):
        for key, value in [('package_version', '0.6.0'), ('tarball_sha256', 'b' * 64),
                           ('source_sha256', 'b' * 64), ('documents', 7), ('checks', 0), ('ok', False)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['html_export'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Static HTML export evidence'):
                    release_check.verify_html_export_evidence(self.report)

    def test_missing_installed_export_evidence_is_rejected(self):
        for key, value in [('component_html_exports_equal', False), ('html_export_fixtures', 7)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['installed_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Installed styled and unstyled'):
                    release_check.verify_html_export_evidence(self.report)


class PaintReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        data = release_check.ENGINE_PAINT_SOURCE.read_bytes()
        fixture = json.loads(data)
        digest = hashlib.sha256(data).hexdigest()
        names = sorted(case['name'] for case in fixture['cases'])
        families = sorted({case['family'] for case in fixture['cases']})
        self.report = dict(package_version='0.7.1', engine_version=fixture['engineVersion'], package_sha256='a'*64,
            engine_paint=[dict(platform=platform, ok=True, package_version='0.7.1',
                engine_version=fixture['engineVersion'], tarball_sha256='a'*64, source_sha256=digest,
                negative_control=False, cases=2*len(names), families=families, case_names=names)
                for platform in ['win32', 'linux']],
            browser_matrix=[dict(browser=browser, paint_ok=True, paint_cases=len(names),
                paint_source_sha256=digest, paint_negative_control=False) for browser in ['chrome', 'firefox', 'webkit']],
            native_wasi_fixtures=[dict(name=name, nativeWasiPdfEqual=True, nativeWasiPreviewsEqual=True) for name in names])

    def test_complete_paint_evidence_is_accepted(self):
        release_check.verify_engine_paint_evidence(self.report)

    def test_missing_or_duplicate_platform_is_rejected(self):
        self.report['engine_paint'][0]['platform'] = 'linux'
        with self.assertRaisesRegex(ValueError, 'Windows and Linux'):
            release_check.verify_engine_paint_evidence(self.report)

    def test_wrong_package_or_incomplete_evidence_is_rejected(self):
        for key, value in [('ok', False), ('package_version', '0.7.0'), ('engine_version', '2.5.24'),
                           ('tarball_sha256', 'b'*64), ('source_sha256', 'b'*64), ('negative_control', True),
                           ('cases', 1), ('families', ['svg-cascade']), ('case_names', [])]:
            with self.subTest(key=key):
                self.setUp()
                self.report['engine_paint'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Paint inspection is incomplete'):
                    release_check.verify_engine_paint_evidence(self.report)

    def test_browser_gaps_and_negative_controls_are_rejected(self):
        for key, value in [('paint_ok', False), ('paint_cases', 0), ('paint_source_sha256', 'b'*64),
                           ('paint_negative_control', True)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['browser_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Browser paint inspection'):
                    release_check.verify_engine_paint_evidence(self.report)
        self.setUp()
        self.report['browser_matrix'].pop()
        with self.assertRaisesRegex(ValueError, 'all three browser'):
            release_check.verify_engine_paint_evidence(self.report)

    def test_native_gaps_and_differences_are_rejected(self):
        for change in ['missing', 'duplicate', 'pdf', 'preview']:
            with self.subTest(change=change):
                self.setUp()
                rows = self.report['native_wasi_fixtures']
                if change == 'missing': rows.pop()
                elif change == 'duplicate': rows.append(dict(rows[-1]))
                elif change == 'pdf': rows[-1]['nativeWasiPdfEqual'] = False
                else: rows[-1]['nativeWasiPreviewsEqual'] = False
                with self.assertRaisesRegex(ValueError, 'Native/WASI paint comparison'):
                    release_check.verify_engine_paint_evidence(self.report)


class CloudflareReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.report = dict(package_version='0.8.0', engine_version='2.5.29', package_sha256='a' * 64)
        for key, source, documents in [('cloudflare_workers', release_check.CLOUDFLARE_SOURCE, 7),
                                       ('cloudflare_starter', release_check.CLOUDFLARE_STARTER_SOURCE, 6)]:
            digest = hashlib.sha256(source.read_bytes()).hexdigest()
            self.report[key] = [dict(platform=platform, ok=True, package_version='0.8.0', engine_version='2.5.29',
                tarball_sha256='a' * 64, source_sha256=digest, documents=documents, error_cases=10,
                node_bytes_identical=True, recovery=True, server_stopped=True, independent_reader=True,
                local_only=True, hosted_verified=False, free_plan_verified=False, wrangler='4.151.3', workerd='1.20261019.1',
                synchronous_instantiation=True, no_runtime_fetching_or_compilation=True, standalone_config=True, input_tests=5)
                for platform in ['win32', 'linux']]

    def test_complete_local_evidence_is_accepted(self):
        release_check.verify_cloudflare_evidence(self.report)

    def test_missing_or_duplicate_platform_is_rejected(self):
        for key in ['cloudflare_workers', 'cloudflare_starter']:
            self.setUp()
            self.report[key][0]['platform'] = 'linux'
            with self.assertRaisesRegex(ValueError, 'Windows and Linux'):
                release_check.verify_cloudflare_evidence(self.report)

    def test_stale_incomplete_or_overstated_evidence_is_rejected(self):
        changes = [('ok', False), ('package_version', '0.7.1'), ('engine_version', 'old'),
                   ('tarball_sha256', 'b' * 64), ('source_sha256', 'b' * 64), ('documents', 0), ('error_cases', 9),
                   ('node_bytes_identical', False), ('recovery', False), ('server_stopped', False),
                   ('independent_reader', False), ('local_only', False), ('hosted_verified', True),
                   ('free_plan_verified', True), ('workerd', ''), ('wrangler', '')]
        for key in ['cloudflare_workers', 'cloudflare_starter']:
            for field, value in changes:
                with self.subTest(key=key, field=field):
                    self.setUp()
                    self.report[key][0][field] = value
                    with self.assertRaisesRegex(ValueError, 'Workers evidence is incomplete'):
                        release_check.verify_cloudflare_evidence(self.report)

    def test_runtime_boundary_and_standalone_checks_are_required(self):
        for key, field, value in [('cloudflare_workers', 'synchronous_instantiation', False),
                                  ('cloudflare_workers', 'no_runtime_fetching_or_compilation', False),
                                  ('cloudflare_starter', 'standalone_config', False),
                                  ('cloudflare_starter', 'input_tests', 0)]:
            with self.subTest(field=field):
                self.setUp()
                self.report[key][0][field] = value
                with self.assertRaisesRegex(ValueError, 'checks are incomplete'):
                    release_check.verify_cloudflare_evidence(self.report)


class PaginationReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        digest = hashlib.sha256(release_check.PAGINATION_SOURCE.read_bytes()).hexdigest()
        self.report = dict(package_version='0.8.1', engine_version='2.5.35', package_sha256='a' * 64,
            pagination=[dict(platform=platform, ok=True, package_version='0.8.1', engine_version='2.5.35',
                tarball_sha256='a' * 64, source_sha256=digest, negative_control=False, cases=18, passed=18, failed=0)
                for platform in ['win32', 'linux']],
            browser_matrix=[dict(browser=browser, pagination_ok=True, pagination_cases=9,
                pagination_source_sha256=digest, pagination_passed=9, pagination_failed=0,
                pagination_negative_control=False) for browser in ['chrome', 'firefox', 'webkit']],
            pagination_negative_controls=[dict(platform='linux', ok=True, negative_control=True,
                package_version='0.8.0', engine_version='2.5.29', source_sha256=digest, cases=18, passed=2, failed=16)])

    def test_complete_calibrated_evidence_is_accepted(self):
        release_check.verify_pagination_evidence(self.report)

    def test_missing_or_duplicate_platform_is_rejected(self):
        self.report['pagination'][0]['platform'] = 'linux'
        with self.assertRaisesRegex(ValueError, 'Windows and Linux'):
            release_check.verify_pagination_evidence(self.report)

    def test_stale_failed_or_wrong_package_evidence_is_rejected(self):
        for key, value in [('ok', False), ('package_version', '0.8.0'), ('engine_version', '2.5.29'),
                           ('tarball_sha256', 'b' * 64), ('source_sha256', 'b' * 64),
                           ('negative_control', True), ('cases', 17), ('passed', 17), ('failed', 1)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['pagination'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Pagination evidence'):
                    release_check.verify_pagination_evidence(self.report)

    def test_missing_browser_and_failed_downloads_are_rejected(self):
        for key, value in [('browser', 'firefox'), ('pagination_ok', False), ('pagination_cases', 8),
                           ('pagination_source_sha256', 'b' * 64), ('pagination_passed', 8),
                           ('pagination_failed', 1), ('pagination_negative_control', True)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['browser_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'browser|Browser'):
                    release_check.verify_pagination_evidence(self.report)

    def test_unreproduced_or_substituted_failure_control_is_rejected(self):
        for key, value in [('ok', False), ('negative_control', False), ('platform', 'win32'),
                           ('package_version', '0.8.1'), ('engine_version', '2.5.35'),
                           ('source_sha256', 'b' * 64), ('cases', 16), ('passed', 0), ('failed', 18)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['pagination_negative_controls'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'failure control'):
                    release_check.verify_pagination_evidence(self.report)
        self.report['pagination_negative_controls'] = []
        with self.assertRaisesRegex(ValueError, 'failure control'):
            release_check.verify_pagination_evidence(self.report)


class TableWrappingReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        source = release_check.TABLE_WRAPPING_SOURCE.read_bytes()
        digest = hashlib.sha256(source).hexdigest()
        fixtures = json.loads(source)['cases']
        names = sorted(case['name'] for case in fixtures)
        failures = sorted(case['name'] for case in fixtures if case['public081Fails'])
        self.report = dict(package_version='0.8.2', engine_version='2.5.37', package_sha256='a' * 64,
            table_wrapping=[dict(platform=platform, ok=True, package_version='0.8.2', engine_version='2.5.37',
                tarball_sha256='a' * 64, source_sha256=digest, negative_control=False, cases=70, passed=70,
                failed=0, case_names=names, unchanged_controls=34 if platform == 'linux' else 0)
                for platform in ['win32', 'linux']],
            browser_matrix=[dict(browser=browser, table_wrapping_ok=True, table_wrapping_cases=35,
                table_wrapping_source_sha256=digest, table_wrapping_passed=35, table_wrapping_failed=0,
                table_wrapping_negative_control=False) for browser in ['chrome', 'firefox', 'webkit']],
            table_wrapping_negative_controls=[dict(platform='linux', ok=True, negative_control=True,
                package_version='0.8.1', engine_version='2.5.35', source_sha256=digest, cases=70,
                passed=34, failed=36, failed_case_names=failures)])

    def test_complete_calibrated_evidence_is_accepted(self):
        release_check.verify_table_wrapping_evidence(self.report)

    def test_absent_platform_or_substituted_candidate_is_rejected(self):
        for key, value in [('platform', 'linux'), ('ok', False), ('package_version', '0.8.1'),
                           ('engine_version', '2.5.35'), ('tarball_sha256', 'b' * 64),
                           ('source_sha256', 'b' * 64), ('negative_control', True),
                           ('cases', 68), ('passed', 68), ('failed', 2), ('case_names', [])]:
            with self.subTest(key=key):
                self.setUp()
                self.report['table_wrapping'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Table wrapping'):
                    release_check.verify_table_wrapping_evidence(self.report)

    def test_changed_healthy_controls_are_rejected(self):
        self.report['table_wrapping'][1]['unchanged_controls'] = 32
        with self.assertRaisesRegex(ValueError, 'healthy controls'):
            release_check.verify_table_wrapping_evidence(self.report)

    def test_missing_browser_or_wrong_browser_source_is_rejected(self):
        for key, value in [('browser', 'firefox'), ('table_wrapping_ok', False), ('table_wrapping_cases', 34),
                           ('table_wrapping_source_sha256', 'b' * 64), ('table_wrapping_passed', 34),
                           ('table_wrapping_failed', 1), ('table_wrapping_negative_control', True)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['browser_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'browser|Browser'):
                    release_check.verify_table_wrapping_evidence(self.report)

    def test_unreproduced_or_substituted_failure_control_is_rejected(self):
        for key, value in [('ok', False), ('negative_control', False), ('platform', 'win32'),
                           ('package_version', '0.8.2'), ('engine_version', '2.5.37'),
                           ('source_sha256', 'b' * 64), ('cases', 68), ('passed', 32),
                           ('failed', 38), ('failed_case_names', [])]:
            with self.subTest(key=key):
                self.setUp()
                self.report['table_wrapping_negative_controls'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'failure control'):
                    release_check.verify_table_wrapping_evidence(self.report)
        self.report['table_wrapping_negative_controls'] = []
        with self.assertRaisesRegex(ValueError, 'failure control'):
            release_check.verify_table_wrapping_evidence(self.report)


class GeneratedQuotesReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        source = release_check.GENERATED_QUOTES_SOURCE.read_bytes()
        digest = hashlib.sha256(source).hexdigest()
        fixtures = json.loads(source)['cases']
        names = sorted(case['name'] for case in fixtures)
        failures = sorted(case['name'] for case in fixtures if case['previousEngineFails'])
        self.report = dict(package_version='0.8.3', engine_version='2.5.38', package_sha256='a' * 64,
            generated_quotes=[dict(platform=platform, ok=True, package_version='0.8.3', engine_version='2.5.38',
                tarball_sha256='a' * 64, source_sha256=digest, negative_control=False,
                cases=82, passed=82, failed=0, case_names=names, unchanged_controls=32 if platform == 'linux' else 0)
                for platform in ['win32', 'linux']],
            browser_matrix=[dict(browser=browser, generated_quotes_ok=True, generated_quotes_cases=41,
                generated_quotes_passed=41, generated_quotes_failed=0, generated_quotes_source_sha256=digest,
                generated_quotes_case_names=names, generated_quotes_negative_control=False)
                for browser in ['chrome', 'firefox', 'webkit']],
            generated_quotes_negative_controls=[dict(platform='linux', ok=True, negative_control=True,
                package_version='0.8.2', engine_version='2.5.37', source_sha256=digest,
                cases=82, passed=32, failed=50, failed_case_names=failures)])

    def test_complete_evidence_is_accepted(self):
        release_check.verify_generated_quotes_evidence(self.report)

    def test_missing_platform_or_substituted_candidate_is_rejected(self):
        for key, value in [('platform', 'linux'), ('ok', False), ('package_version', '0.8.2'),
                           ('engine_version', '2.5.37'), ('tarball_sha256', 'b' * 64),
                           ('source_sha256', 'b' * 64), ('negative_control', True),
                           ('cases', 80), ('passed', 80), ('failed', 2), ('case_names', [])]:
            with self.subTest(key=key):
                self.setUp()
                self.report['generated_quotes'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'Generated quotations'):
                    release_check.verify_generated_quotes_evidence(self.report)

    def test_changed_healthy_controls_are_rejected(self):
        self.report['generated_quotes'][1]['unchanged_controls'] = 30
        with self.assertRaisesRegex(ValueError, 'healthy controls'):
            release_check.verify_generated_quotes_evidence(self.report)

    def test_missing_browser_cases_or_substituted_input_are_rejected(self):
        for key, value in [('browser', 'firefox'), ('generated_quotes_ok', False),
                           ('generated_quotes_cases', 40), ('generated_quotes_passed', 40),
                           ('generated_quotes_failed', 1), ('generated_quotes_source_sha256', 'b' * 64),
                           ('generated_quotes_case_names', []), ('generated_quotes_negative_control', True)]:
            with self.subTest(key=key):
                self.setUp()
                self.report['browser_matrix'][0][key] = value
                with self.assertRaisesRegex(ValueError, '[Gg]enerated quotations'):
                    release_check.verify_generated_quotes_evidence(self.report)

    def test_uncalibrated_public_failure_control_is_rejected(self):
        for key, value in [('ok', False), ('negative_control', False), ('platform', 'win32'),
                           ('package_version', '0.8.3'), ('engine_version', '2.5.38'),
                           ('source_sha256', 'b' * 64), ('cases', 80), ('passed', 30),
                           ('failed', 52), ('failed_case_names', [])]:
            with self.subTest(key=key):
                self.setUp()
                self.report['generated_quotes_negative_controls'][0][key] = value
                with self.assertRaisesRegex(ValueError, 'failure control'):
                    release_check.verify_generated_quotes_evidence(self.report)


if __name__ == '__main__':
    unittest.main()
