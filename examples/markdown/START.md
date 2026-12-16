# Your Markdown PDF project

With Node.js 22 or later, open a terminal in the extracted folder and run

```sh
npm install --ignore-scripts
npm run render
```

Open `document.pdf`. Edit `document.md` or `print.css` and run `npm run render` again.
Each successful run replaces the PDF. Keep the resulting package-lock.json for
further installations with `npm ci --ignore-scripts`.

The web editor and this project share the converter in `document.mjs`. The print
stylesheet includes your paper and theme choices followed by your CSS overrides.
Raw HTML prints as text. Markdown links print their labels. Only the local
images listed in `assets.json` can appear. To add a picture, put it in
`images/2.png` with a new numeric filename, add a mapping such as
`{"name":"lake.png","path":"images/2.png"}` to the pictures array and use
`![Lake](lake.png)` in Markdown. Use PNG or JPEG with a .png or .jpg path.

The archive includes your text, referenced local pictures and any selected body
font. Review the files and your font and image permissions before sharing them.
The engine and parser are downloaded by npm. Rendering runs on this machine.

[Fullbleed in Node.js](https://docs.fullbleed.dev/getting-started/node/) ·
[Python Markdown guide](https://docs.fullbleed.dev/guides/markdown-pdf/)
