# Print a bike repair ticket from a filled HTML form

[Open the editor](https://fullbleed-engine.github.io/fullbleed-node/forms/) ·
[Get the offline starter](https://fullbleed-engine.github.io/fullbleed-node/forms/repair-ticket.zip) ·
[Use the npm API](https://github.com/fullbleed-engine/fullbleed-node/blob/main/docs/download.md#save-a-filled-form)

Unzip the starter and open `index.html` in a modern desktop browser. Keep
`fullbleed.js` beside the HTML. Try changing the service and unchecking
**Return replaced parts**. Search the downloaded PDF for the service.
The shop note stays in the editor. Use sample data.

## Adapt the ticket

- Mark each printable control with `data-fullbleed-value`. The script passes
  `copyFormValues: true` to `Fullbleed.prepareElement`. The result contains
  the chosen answers as static text. Keep private data outside the print area.
- Use `data-fullbleed-skip` to drop a whole row. Avoid `display: none`
  on anything that belongs on paper. The workshop masthead is clipped on
  screen, so the snapshot can still include it.
- Change `screen.css` to edit the form. For the ticket design, edit the
  `style` element with ID `print` in the offline HTML. In the repository
  the same CSS lives in `print.css`. Use `.fullbleed-value` to style answers.
- `ticket.js` cancels work after edits, shows each page from the render and
  saves the PDF from that same result. It never submits the form.

## Build from the repository

With Node.js 22.12+ and Python 3.11+, run these commands at the repository
root on a clean checkout. The button build downloads a pinned engine and fonts.

```sh
npm ci --ignore-scripts
python examples/button/prepare.py
python examples/forms/prepare.py
python -m http.server --directory examples/markdown/output/site --bind 127.0.0.1 8080
```

Open [the local form](http://127.0.0.1:8080/forms/). Keep the included
license and notices when redistributing the offline bundle.
