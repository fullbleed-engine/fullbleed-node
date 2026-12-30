# SPDX-License-Identifier: MIT
"""Exercise the shipped panel and its CSP with a simulated VS Code bridge."""
import base64
import json
from pathlib import Path
import subprocess

from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
out = root / 'output'
# Only the extension's assets and generated pages are used. Block all network.
markup = subprocess.check_output(['node', '-e', """
const { html } = require('./src/webview.cjs');
const { pathToFileURL } = require('node:url');
const view = { cspSource: 'file:', asWebviewUri: pathToFileURL };
process.stdout.write(html(view, 'media', require('node:path').join));
"""], cwd=root).decode('utf8')
(out / 'panel.html').write_text(markup, encoding='utf8')
png = 'data:image/png;base64,' + base64.b64encode((out / 'field.png').read_bytes()).decode()
state = dict(type='state', src=png, index=0, pages=1, theme='field', paper='A4',
             status=f"PDF ready · {((out / 'field.pdf').stat().st_size + 1023) // 1024} KiB",
             warning='', images=0, font=False, busy=False)
styles = {
    'light': ['#fff', '#333', '#555', '#eee', '#ddd', '#0065ad', '#f0f2f5', '#bbb'],
    'dark': ['#181818', '#eee', '#ccc', '#333', '#444', '#006fb8', '#242428', '#555'],
}
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel='chrome')
    results = []
    for mode, colors in styles.items():
        page = browser.new_page(viewport={'width': 640, 'height': 884})
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
        page.route('https://**/*', lambda route: route.abort())
        page.route('http://**/*', lambda route: route.abort())
        page.add_init_script("""window.sent = [];
          window.acquireVsCodeApi = () => ({ getState: () => null, setState() {},
            postMessage: msg => window.sent.push(msg) });""")
        page.goto((out / 'panel.html').as_uri())
        assert page.evaluate('sent') == [{'type': 'ready'}], errors
        # VS Code constrains all webview images, including the printed page.
        page.evaluate('''() => {
          const host = new CSSStyleSheet();
          host.replaceSync('img { max-width: 100%; max-height: 100% }');
          document.adoptedStyleSheets = [host];
        }''')
        page.evaluate("""([bg, fg, muted, btn, hover, accent, panel, edge]) => {
          const vars = {
            'editor-background': bg, foreground: fg, descriptionForeground: muted,
            'button-secondaryBackground': btn, 'button-secondaryForeground': fg,
            'button-secondaryHoverBackground': hover, 'button-background': accent,
            'button-foreground': 'white', 'dropdown-background': bg,
            'dropdown-foreground': fg, 'dropdown-border': edge,
            'sideBar-background': panel, 'panel-border': edge, focusBorder: accent
          };
          for (const [name,value] of Object.entries(vars))
            document.documentElement.style.setProperty('--vscode-' + name, value);
        }""", colors)
        def update(**changes):
            page.evaluate("data => window.dispatchEvent(new MessageEvent('message', {data}))", state | changes)
        update()
        page.wait_for_function("document.querySelector('img').naturalWidth > 0")
        assert page.locator('#save').evaluate('e => !e.disabled') and page.locator('#next').evaluate('e => e.disabled')
        for zoom in ('width', 'actual', 'detail', 'page'):
            page.locator('#zoom').select_option(zoom)
            width, height, source_w, source_h, area_w, area_h = page.locator('#page').evaluate('''img => {
              const box = img.getBoundingClientRect(), area = img.parentElement;
              const style = getComputedStyle(area);
              return [box.width, box.height, img.naturalWidth, img.naturalHeight,
                area.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
                area.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom)];
            }''')
            assert abs(height - width * source_h / source_w) < 1, (zoom, width, height)
            target = {'width': area_w, 'actual': source_w, 'detail': 1.5 * source_w,
                      'page': min(source_w, area_w, area_h * source_w / source_h)}
            assert abs(width - target[zoom]) < 1, (zoom, width, target[zoom])
        page.screenshot(path=out / ('preview-' + mode + '.png'))
        for width in [640, 375, 320, 260]:
            page.set_viewport_size({'width': width, 'height': 640})
            for selector in ['header', 'footer', 'body', 'main']:
                assert page.locator(selector).evaluate('e => e.scrollWidth <= e.clientWidth'), (width, selector)
        page.locator('#zoom').select_option('detail')
        assert page.locator('main').evaluate('e => e.scrollWidth > e.clientWidth')
        update(pages=2)
        page.locator('main').press('PageDown')
        assert page.evaluate('sent.at(-1)') == {'type': 'page', 'index': 1}
        update(index=1, pages=2, warning='<b>Warning</b>', images=1)
        assert page.locator('#warning').text_content() == '<b>Warning</b>'
        assert page.locator('#warning b').count() == 0
        for name in ['save', 'clear', 'images', 'font']:
            page.locator('#' + name).click()
            assert page.evaluate('sent.at(-1)') == {'type': name}
        page.locator('#theme').select_option('ink')
        page.locator('#paper').select_option('Letter')
        assert page.evaluate('sent.at(-1)') == {'type': 'layout', 'theme': 'ink', 'paper': 'Letter'}
        assert page.locator('#save').evaluate('e => e.disabled')
        update(src='', busy=True)
        assert page.locator('#save').evaluate('e => e.disabled')
        update(src='', status='Test failure')
        assert page.locator('#empty').is_visible() and not page.locator('#page').is_visible()
        update()
        assert page.locator('#save').evaluate('e => !e.disabled')
        # Toggle TeX by keyboard, cover stale output on errors, then recover.
        worksheet = 'data:image/png;base64,' + base64.b64encode((out / 'physics.png').read_bytes()).decode()
        page.set_viewport_size({'width': 648, 'height': 960})
        toggle = page.get_by_role('checkbox', name='TeX math')
        assert not toggle.is_checked()
        toggle.focus()
        page.keyboard.press('Space')
        assert page.evaluate('sent.at(-1)') == {'type': 'math', 'enabled': True}
        assert page.locator('#save').is_disabled()
        update(src='', math=True, status='Equation 2. Check the TeX syntax or simplify the expression.')
        assert toggle.is_checked() and page.locator('#save').is_disabled()
        assert 'Equation 2.' in page.locator('#empty').inner_text()
        assert page.locator('#page').is_hidden()
        page.locator('#zoom').select_option('page')
        update(math=True, src=worksheet,
               status=f"PDF ready · {((out / 'physics.pdf').stat().st_size + 1023) // 1024} KiB")
        page.wait_for_function("document.querySelector('img').naturalHeight > 1260")
        assert toggle.is_checked() and page.locator('#save').is_enabled()
        page.locator('main').focus()
        page.screenshot(path=out / ('math-preview-' + mode + '.png'))
        for width in [375, 320, 260]:
            page.set_viewport_size({'width': width, 'height': 640})
            for selector in ['body', 'header', 'footer', 'main']:
                assert page.locator(selector).evaluate('e => e.scrollWidth <= e.clientWidth'), (width, selector)
            assert toggle.is_visible()
        toggle.uncheck()
        assert page.evaluate('sent.at(-1)') == {'type': 'math', 'enabled': False}
        assert page.locator('#save').is_disabled()
        # Switch to authored HTML. Untrusted editor names remain text.
        ticket = 'data:image/png;base64,' + base64.b64encode((out / 'ticket.png').read_bytes()).decode()
        page.set_viewport_size({'width': 662, 'height': 488})
        page.locator('#zoom').select_option('width')
        update(isHtml=True, stylesheet='ticket.css', src=ticket,
               status=f"PDF ready · {((out / 'ticket.pdf').stat().st_size + 1023) // 1024} KiB")
        page.wait_for_function("document.querySelector('img').naturalWidth === 630")
        assert page.locator('#stylesheet').text_content() == 'CSS · ticket.css'
        assert page.locator('#paper').is_hidden() and page.locator('#theme').is_hidden()
        assert page.locator('#math').is_hidden()
        page.screenshot(path=out / ('ticket-preview-' + mode + '.png'))
        for name in ('stylesheet', 'copy', 'unlink', 'save'):
            page.locator('#' + name).click()
            assert page.evaluate('sent.at(-1)') == {'type': name}
        update(isHtml=True, src=ticket, stylesheet='<b>Print layout</b>' * 6, images=1)
        assert page.locator('#stylesheet b').count() == 0 and page.locator('#copy').is_disabled()
        for width in (375, 320, 260):
            page.set_viewport_size({'width': width, 'height': 600})
            for selector in ('header', 'footer', 'body', 'main'):
                assert page.locator(selector).evaluate('e => e.scrollWidth <= e.clientWidth'), (width, selector)
        update(isHtml=True, src=ticket)
        assert page.locator('#html-hint').is_visible() and not page.locator('#unlink').is_visible()
        assert page.locator('#copy').is_enabled()
        update()
        assert page.locator('#copy').is_hidden() and page.locator('#theme').is_visible()
        assert not errors, errors
        results.append(dict(mode=mode, browser=browser.version, bridge='simulated', math=True, minWidth=260))
        page.close()
    browser.close()
(out / 'panel.json').write_text(json.dumps(results, indent=2), 'utf8')
print(results)
