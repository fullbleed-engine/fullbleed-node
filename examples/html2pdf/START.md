# Export a searchable workshop pass

Extract the whole folder, open `workshop.html` and click **Download PDF**.
Try searching for `INK-2048` in your PDF reader, then change the booking and
download a fresh pass. Both pages should contain the new code.

All files run locally. Keep the two scripts `fullbleed.js` and
`searchable-pdf.js` together and load them in that order before your handler.
The example works with no package manager or server.

[Source and migration notes](https://github.com/fullbleed-engine/fullbleed-node/tree/main/examples/html2pdf)
