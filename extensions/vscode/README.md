# Fullbleed for VS Code

Preview a PDF beside your HTML or Markdown as you type. Edit the print CSS in a second tab and watch the pages change. **Save PDF…** writes the previewed PDF, including unsaved edits.

[Try the TeX worksheet](#print-markdown-with-tex-equations) · [Use your own HTML and CSS](#use-your-own-html-and-css) · [Choose a Markdown theme](#print-markdown)

![The one-page After Hours admission ticket in the Fullbleed preview panel](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/ticket-preview-dark.png)

## Install and print a ticket

1. Download the [0.3.0 VSIX](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/fullbleed-markdown-pdf.vsix). Check the [SHA-256 sums](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/SHA256SUMS.txt) and review the source. The filename retains the original Markdown extension ID for upgrades.
2. In desktop VS Code 1.101 or newer, open Extensions, choose **… → Install from VSIX…** and select the file.
3. Run **Fullbleed: Try the HTML PDF Sample** in the Command Palette. Change **After Hours** to **Moonlight** in the HTML tab. In the CSS tab replace `#ffb38d` with `#ffdb75`. Save the PDF from the preview.

[Original ticket](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/ticket.pdf) · [Edited ticket](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/moonlight.pdf) · [Try it in the browser](https://docs.fullbleed.dev/guides/playground-walkthrough/#share-a-ticket)

The WebAssembly engine and fonts run in the VS Code extension host. You can work offline after installation in a local desktop workspace. A remote workspace can run the extension on the remote host.

## Use your own HTML and CSS

Open an HTML editor and run **Fullbleed: Preview HTML as PDF**. Use an inline `<style>` or choose **+ CSS** to follow an open editor, select a file or start a new stylesheet. Control paper size and margins in CSS.

```css
@page { size: A5; margin: 12mm; }
h1 { font: 28pt "DM Serif Display"; color: #063d42; }
```

The pair stays linked while both editors remain open. Use **×** to detach the stylesheet. **Fullbleed: Export HTML to PDF…** also works from the HTML editor. Fullbleed lays out static print content. It does not run page scripts, fetch external stylesheets or search your folders for files.

## Move an example between VS Code and the playground

- From the HTML preview, choose **Copy link…** and confirm. Open the link in a browser to review the source and render it.
- From the [playground](https://docs.fullbleed.dev/playground/), choose **Share → Copy link**. In VS Code run **Fullbleed: Open Playground Link…** and paste it. Review the two new unsaved tabs before running **Fullbleed: Preview HTML as PDF** from the HTML tab.

**Anyone with the link can read the HTML and CSS**, including comments and embedded data. Remove private information first. Links can stay in clipboard and browser history. Each link holds a snapshot of up to 48 KiB of encoded JSON in a URL of at most 8,000 characters. Clear selected images and fonts first, or share the finished PDF instead.

## Print Markdown

Run **Fullbleed: Try the Markdown PDF Sample** and switch the [field guide](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/field.pdf) from Field to Studio. For your own Markdown, run **Fullbleed: Preview Markdown as PDF** or **Fullbleed: Export Markdown to PDF…**. Choose **Fit page** to inspect the sheet. Focus the page and press Page Up or Page Down to turn pages.

Theme and paper choices last for the current preview. New Markdown previews and direct exports use these VS Code settings.

```json
{
  "fullbleed.theme": "field",
  "fullbleed.paper": "A4",
  "fullbleed.math": false,
  "fullbleed.printCss": "h2 { color: #23568a }"
}
```

Choose `field` for serif headings, `studio` for blue accents or `ink` for black and white. Paper can be `A4` or `Letter`. Print CSS comes after the theme. An `@page` rule can override the paper menu. Restricted Mode ignores the `fullbleed.printCss` setting.

## Print Markdown with TeX equations

1. Run **Fullbleed: Try the TeX PDF Sample**. A pendulum experiment opens in an unsaved Markdown editor with **TeX math** checked.
2. In the first display equation, change `\frac{L}{g}` to `\frac{2L}{g}`. Check how the numerator changes in the preview. Undo the edit to restore the original equation.
3. Choose **Save PDF…**. Compare the result with the [reference PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/physics.pdf). The sample uses your theme, paper and CSS. The reference uses Field, A4 and no custom CSS.

![Pendulum worksheet with inline symbols, two display equations and a table in the PDF preview](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/math-preview-light.png)

In your own Markdown file, run **Fullbleed: Preview Markdown as PDF** and check **TeX math**. Use `$...$` for inline math, `$$...$$` for a display block, or a fenced code block marked `math`.

```markdown
A pendulum of length $L$ has period $T$.

$$
T = 2\pi \sqrt{\frac{L}{g}}
$$
```

**TeX math** starts off for ordinary Markdown. Set `"fullbleed.math": true` to enable it for new previews and direct exports. Export uses the open preview’s choices for that document. The sample turns math on for one preview without changing your settings. HTML previews use their own markup.

The installed package includes MathJax, its TeX font and the printer. No TeX installation or network request is needed. Use common TeX and AMS commands, up to 80 expressions per file and 1,024 characters per expression. If the preview reports an equation number, fix the expression before saving. Use backticks for code and `\$` for a literal dollar sign.

Equations print as vector outlines. Keep the Markdown for copying formulas and describe key results in words. [Download the Markdown](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.3.0/physics.md) or [edit the same example in your browser](https://fullbleed-engine.github.io/fullbleed-node/#math).

## Bring your own files

- For HTML with `<img src="assets/logo.png">`, choose **+ Images** and select `logo.png`. A saved HTML file can also use `assets/charts/sales.png` for a selected `charts/sales.png` relative to the document.
- For Markdown with `![Sales](charts/sales.png)` in a saved document, select `charts/sales.png` with **+ Images**. In an untitled editor use just the filename. Use **+ Body font** for a TTF or OTF file you have permission to embed.
- The renderer reads file bytes from your explicit selection. Markdown image paths and URLs never trigger file reads or downloads. In Markdown, unmatched images print as text with a warning, links print their labels and raw HTML prints as text.
- Files are kept in memory for the current preview. Select a file again after editing it, or choose **Clear files**. The extension has no telemetry.
- Use up to 200 KiB of HTML or Markdown, 32 KiB of additional CSS, 12 images and one font (20 MiB of files total), and 50 output pages. A render has a one-minute timeout. Preview images help with visual layout. They do not describe the PDF to a screen reader. This is ordinary PDF output.

## Build and check the extension

From `extensions/vscode` with Node.js 24 and npm installed, run the following. The host test installs the packaged VSIX into an isolated profile, downloads VS Code if necessary and opens a synthetic document. On Linux use `xvfb-run -a npm run test:host` in a headless session.

```sh
npm ci --ignore-scripts
npm test
npm run package
npm run test:host
```

The host test runs the installed sample and preview commands. It saves an edited ticket and an edited TeX worksheet from unsaved editors, substituting dialog responses for the test profile. To check light and dark panel layouts in Chrome with a simulated VS Code bridge, install the test requirements and run the checks below.

```sh
python -m pip install -r ../../tools/browser-requirements.txt
python test/check-ui.py
python test/verify.py
```

The package is written to `output/fullbleed-markdown-pdf.vsix`. It pins the released [fullbleed npm package](https://www.npmjs.com/package/fullbleed/v/0.23.0). Its license, font licenses and parser notices are included in the VSIX. [Report an issue with a small synthetic document](https://github.com/fullbleed-engine/fullbleed-node/issues).
