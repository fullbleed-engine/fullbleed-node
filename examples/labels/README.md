# Print address labels from a spreadsheet

[Open the free editor](https://fullbleed-engine.github.io/fullbleed-node/labels/) and try **Start at #30**. On US Letter paper, the first address lands at the bottom right of the first sheet. The second starts at the top left of the next one.

Paste a table with a header from Excel or Google Sheets, or open UTF-8 CSV or TSV. The editor runs Fullbleed on your device. Check the fields in **Label layout** before you print. Select a heading to insert it where you want it. For example, with the sample headings you can use this layout.

```text
{{Name}}
{{Street}}
{{City}}, {{State}} {{ZIP}}
```

Unrecognized headings require manual selection. Blank address lines drop out. For return addresses, supply one row and set **Copies each** to the number of labels on a sheet. Use the alignment PDF for a test on plain paper. Print at **actual size (100%)** and check the result against your label stock. Set your driver to the matching paper size.

## Reprint the downloaded project

After **Export project**, extract the ZIP. Both routes below read `data.json`. That file contains your layout, settings and printed addresses. Keep it private. You can change the strings inside `addresses` and run either route again. Keep postal codes in quotes. The `template` entry is used when merging a fresh spreadsheet.

### Node.js 22 or newer

```sh
npm install --ignore-scripts
npm run render
```

Fullbleed writes `mail.pdf` beside the script. Run `node render.mjs next.csv` to use new rows with the same headings and template. This leaves `data.json` unchanged. Check the exit status before using the PDF, since an older file may still be present after an error. Edit the HTML and print CSS in `documentFor` in `labels.mjs` to customize the design. The width table comes from the included font files.

### Typst

The independent template uses the same JSON and font files. With [Typst](https://github.com/typst/typst/releases/tag/v0.15.1) 0.15.1 installed, run this in the extracted directory.

```sh
typst compile --ignore-system-fonts --font-path fonts mail.typ mail-typst.pdf
```

Edit `mail.typ` to change the Typst layout. This route takes the merged lines directly. It does not read a new CSV. Check the output if you change fonts, spacing or text. The two renderers measure type independently.

## Sheet sizes and limits

| Stock | Grid | Label | Left and top margins | Horizontal pitch |
| --- | --- | --- | --- | --- |
| [US Letter](https://www.onlinelabels.com/templates/blank/ol2047) | 3 × 10 | 2⅝ × 1 in | 3/16 in, ½ in | 2¾ in |
| [A4](https://mr-label.com/articles/1235) | 3 × 7 | 63.5 × 38.1 mm | 7.25 mm, 15.15 mm | 66 mm |

Labels touch vertically. Count positions from 1, left to right, then down. Only the first sheet skips positions. Copies of a row print together. Adjust `x` and `y` in millimeters from −2 to +2. Positive moves right or down. Check your stock and printer before using a partially used sheet.

Use a table up to 1 MiB, 64 columns and 400 rows. You can print up to 400 labels including copies. Choose 1–5 nonempty lines per Letter label or 1–7 on A4. Use unique headings and text supported by Inter and DM Serif Display. The editor fits long lines down to 8 pt and flags lines that still need shortening. It treats formulas as text. It does not validate addresses or buy postage.

[Fullbleed for JavaScript](https://github.com/fullbleed-engine/fullbleed-node) · [Print a spreadsheet as a table](https://docs.fullbleed.dev/guides/csv-to-pdf/)
