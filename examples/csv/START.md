# Your table report

This project contains **the title and all printed values**. Treat it as you would the PDF. Unselected columns and the original source file are left out. Extract the archive, open a terminal in this directory and choose one path.

## Node.js 22 or later

```sh
npm install --ignore-scripts
npm run render
```

This writes `report-node.pdf`. To update it from a fresh comma-separated UTF-8 export, run `node render.mjs next.csv`.

## Python

```sh
python -m pip install fullbleed==2.5.53
python render.py
```

This writes `report-python.pdf`. For a new comma-separated UTF-8 export, run `python render.py next.csv`. The Python and Node packages use different engine versions. Check the layout before distributing a report.

## Change the report

- Edit `data.json` to change the title, headings or rows. Keep values as strings so codes like `0017` retain their leading zeros. Edit `print.css` for colors and typography. Each runner regenerates the table. `report.html` is a snapshot of the original markup.
- Both update commands select the exact printed headings in their original order. Extra columns are ignored. Use unique, nonempty headings for updates. If a required column is missing, the command fails. Check its exit status because an earlier PDF can still exist. Updates leave the original JSON untouched.
- Use up to 1 MiB of UTF-8 CSV with a header, 1–200 data rows and up to 16 columns. Keep headings to 60 characters and three lines, cells to 240 characters and 12 lines, and your title to 80 characters. The browser and Node runners limit reports to 24 pages. Use characters supported by the included fonts.
- Wide tables repeat the first printed column in each section. Values print as text. Formulas are never evaluated. Check the first and last pages and any long values in your output.

[More ways to generate PDFs with Fullbleed](https://docs.fullbleed.dev/guides/browser-pdf/)
