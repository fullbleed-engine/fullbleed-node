# Fullbleed for VS Code

Turn the current Markdown editor into a printable PDF. See line breaks, tables and page numbers beside your draft while you write. Save the PDF you previewed, including unsaved edits.

The extension bundles the Fullbleed WebAssembly engine and fonts. It runs in the VS Code extension host. A local desktop workspace needs no browser download, separate Node installation, account or PDF service.

## Try a one-page field guide

1. Download the **fullbleed-markdown-pdf.vsix** file from the [Fullbleed for VS Code 0.1.0 release](https://github.com/fullbleed-engine/fullbleed-node/releases/tag/vscode-v0.1.0). Check its SHA-256 against the release checksum.
2. In desktop VS Code 1.101 or newer, open Extensions, choose **… → Install from VSIX…** and select the file. Review the publisher and source before installing. [VS Code installation guide](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix).
3. Open the Command Palette and run **Fullbleed: Try the Markdown PDF Sample**. Edit the title, change Field to Studio, then choose **Save PDF…**.

For an existing file, open a Markdown editor and run **Fullbleed: Preview Markdown as PDF**, or use the preview button in the editor title bar. Choose **Fit page** to inspect the whole sheet. Focus the page and use Page Up and Page Down to move between sheets. You can also run **Fullbleed: Export Markdown to PDF…** directly.

[See the Field PDF](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.1.0/field.pdf) · [Preview the controls](https://github.com/fullbleed-engine/fullbleed-node/releases/download/vscode-v0.1.0/preview-dark.png)

## Control the printed page

The preview keeps its own choices until you close it or preview another document. Export from the same editor uses those choices. New previews and direct exports use these VS Code settings.

```json
{
  "fullbleed.theme": "field",
  "fullbleed.paper": "A4",
  "fullbleed.printCss": "h2 { color: #23568a }"
}
```

Choose `field` for serif headings, `studio` for blue accents or `ink` for black and white. Paper can be `A4` or `Letter`. Print CSS comes after the theme. An `@page` rule can override the paper menu. Restricted Mode ignores custom CSS.

## Bring your own files

- For `![Sales](charts/sales.png)` in a saved document, select `charts/sales.png` with **+ Images**. In an untitled editor use just the filename. Use **+ Body font** for a TTF or OTF file you have permission to embed.
- The renderer reads file bytes from your explicit selection. Markdown image paths and URLs never trigger file reads or downloads. Unmatched images print as text with a warning. Links print their labels. Raw HTML prints as text.
- Files are kept in memory for the current preview. Select a file again after editing it, or choose **Clear files**. Rendering runs on the extension host, which may be remote in a remote workspace. The extension has no telemetry.
- Use up to 200 KiB of Markdown, 32 KiB of additional CSS, 12 images and one font (20 MiB of files total), and 50 output pages. A render has a one-minute timeout. Preview images help with visual layout. They do not describe the PDF to a screen reader. This is ordinary PDF output.

## Build and check the extension

From `extensions/vscode` with Node.js 24 and npm installed, run the following. The host test installs the packaged VSIX into an isolated profile, downloads VS Code if necessary and opens a synthetic document. On Linux use `xvfb-run -a npm run test:host` in a headless session.

```sh
npm ci --ignore-scripts
npm test
npm run package
npm run test:host
```

The host test runs the installed sample and preview commands, then uses simulated dialog answers to export to the test profile. To check light and dark panel layouts in Chrome with a simulated VS Code bridge, install the test requirements and run the checks below.

```sh
python -m pip install -r ../../tools/browser-requirements.txt
python test/check-ui.py
python test/verify.py
```

The package is written to `output/fullbleed-markdown-pdf.vsix`. It pins the released [fullbleed npm package](https://www.npmjs.com/package/fullbleed/v/0.12.0). Its license, font licenses and parser notices are included in the VSIX. [Report an issue with a small synthetic document](https://github.com/fullbleed-engine/fullbleed-node/issues).
