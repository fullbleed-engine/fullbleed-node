# North Inlet trip pass

Print this fictional reservation on one A5 page. Run the command inside this
folder with Node.js 22 or later.

```sh
npx fullbleed@0.27.0 render reservation.html --asset-root .
```

Open `reservation.pdf`. Change the guest and trip details in `reservation.html`,
edit the type in `styles/type.css` or replace `art/inlet.svg`. Keep the image
at the same aspect ratio for a close fit. To compare versions, run the command
again with `-o revised.pdf`.

`styles/print.css` sets the paper size, margins and layout. It imports
`styles/type.css`. Both font families ship with Fullbleed. The only image is
the local SVG. Use `--asset-root` only with trusted files.

[Use the Node.js API and add custom fonts](https://github.com/fullbleed-engine/fullbleed-node/blob/v0.27.0/docs/local-files.md)
