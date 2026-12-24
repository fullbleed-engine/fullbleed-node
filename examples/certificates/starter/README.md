# Reprint your certificates

This project contains names and any selected references. Keep it private.
It uses Node.js 22, 24 or 26 and Fullbleed 0.19.0. Open a terminal in the
directory that contains `package.json` and run

```sh
npm ci --ignore-scripts
npm run render
```

Open `combined/certificates.pdf`. To make one file per person, run
`npm run render -- --separate` and look in `individual/`. The leading
number follows the input order so duplicate names have separate files.
Move the relevant output directory before repeating a command.

Edit `certificates.json` to change the wording, paper, colors or people.
Each recipient has a required `name` and an optional `id` string. Preserve
leading zeros by using quotes. Include 1–100 recipients. The script checks
that the supplied fonts cover each line and shrinks longer names to fit.
Review the PDF before sending or printing. The signer line is printed text.

The editor and this project use the same layout in `certificate.mjs`.
Edit the HTML and CSS there, or change the original vector drawings and
colors in `illustration.mjs`. `metrics.mjs` contains widths derived from
the bundled Inter and DM Serif Display fonts. Adjust those measurements
if you change fonts.

[Fullbleed for Node.js](https://docs.fullbleed.dev/getting-started/node/)
· [Edit a new set in your browser](https://fullbleed-engine.github.io/fullbleed-node/certificates/)
