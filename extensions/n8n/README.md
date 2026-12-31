# Fullbleed PDF for self-hosted n8n

Turn each incoming item into a PDF attachment. Use HTML and print CSS, a Markdown
report, or a USD invoice object. Fullbleed renders on the n8n host. The node needs
no API key, browser, external PDF service or npm installation step in the host.

[Get the ZIP](https://github.com/fullbleed-engine/fullbleed-node/releases/download/n8n-v0.1.0/fullbleed-n8n-0.1.0.zip) ·
[Sample invoice](https://github.com/fullbleed-engine/fullbleed-node/releases/download/n8n-v0.1.0/invoice.pdf) ·
[Report](https://github.com/fullbleed-engine/fullbleed-node/releases/download/n8n-v0.1.0/markdown.pdf) ·
[Workshop pass](https://github.com/fullbleed-engine/fullbleed-node/releases/download/n8n-v0.1.0/html.pdf)

This is an independent [custom node for self-hosted n8n](https://docs.n8n.io/integrations/creating-nodes/deploy/install-private-nodes/).
It is unavailable on n8n Cloud. It has no n8n review or endorsement.

## Try a workflow on your computer

1. Check the ZIP against `SHA256SUMS` in the release. Extract it and open a
   terminal in `fullbleed-n8n-0.1.0`. The kit includes the node and its pinned
   runtime, example workflows, sample PDFs and a Compose file.
2. For a **new local demo** with Docker Compose v2, run
   `docker compose -p fullbleed-n8n-demo up -d`. The first run downloads the n8n
   image. Open [localhost:5678](http://localhost:5678) and finish local setup.
   This demo binds only to loopback and disables secure cookies for local HTTP.
   Keep it off public networks.
3. In a new workflow, choose **Import** then **From file** in the workflow
   menu. Open `workflows/invoice.json`. Skip the optional connector prompt.
   Run the workflow. Select **Fullbleed PDF**, then open the **Binary** tab
   and download `data`. The total on `HP-1042.pdf` is **$434.50**.
4. Open **Sample data**. Change the first quantity from 12 to 2, run the
   workflow again and download the new file. The total becomes **$249.50**.
   Try `workflows/markdown.json` or `workflows/html.json` in another workflow.
5. Run `docker compose -p fullbleed-n8n-demo down` when finished. This leaves your
   local demo account and workflows in the demo volume.

The workflows start manually. They contain fictional data, require no credentials
and send no messages. Replace **Sample data** with your own trusted input and
connect an upload node or set an email node's attachment field to `data` when
you choose to distribute the result.

## Install in an existing instance

Use a supported Node.js runtime for your n8n version (Fullbleed requires Node 22+).
Before installing, review the source. Custom nodes execute with your n8n process's
access. Test in an isolated instance first.

- For Docker, mount the extracted `fullbleed` directory read-only into each
  process that loads or executes workflows. These lines assume the directory
  sits next to your Compose file. Merge them into your existing n8n service,
  preserving your existing settings and volumes.

  ```yaml
  volumes:
    - ./fullbleed:/opt/n8n-custom/fullbleed:ro
  environment:
    N8N_CUSTOM_EXTENSIONS: /opt/n8n-custom
  ```

- For a local installation, copy the entire extracted `fullbleed` directory
  into `~/.n8n/custom/` for the account running n8n. You should have
  `~/.n8n/custom/fullbleed/FullbleedPdf.node.js` and its adjacent `node_modules`.
  If your custom directory differs, use the configured location.

Restart n8n and any workers with the same extension. Search for **Fullbleed PDF**.
If an import shows an unknown node, confirm the folder and file permissions and
check the startup log. Keep only one copy of this custom node per instance.

## Choose what to print

| Document | Example input expression | What to expect |
| --- | --- | --- |
| HTML | `{{ $json.html }}` | Trusted static HTML. Add rules in **Print CSS**. The pass example uses `@page { size: 4in 6in }`. |
| Markdown | `{{ $json.output }}` | Headings, lists, code and tables. Raw HTML appears as text. Remove image references. |
| Invoice (USD) | `{{ $json.invoice }}` | One object per item with the fields below. The built-in template escapes customer text. |

```json
{
  "seller": "Hemlock Paper Co.",
  "customer": "Tidewater Field Station",
  "number": "HP-1042",
  "date": "2026-10-19",
  "currency": "USD",
  "items": [
    { "description": "Waterproof field journal", "quantity": 12, "unitPrice": "18.50" }
  ]
}
```

Provide a real calendar date, 1–100 lines, integer quantities from 1 to 9,999
and nonnegative unit prices as decimal strings with two digits after the point.
Calculations use integer cents. The template accepts USD only, up to $999,999.99
per unit and $9,999,999.99 in total. It excludes tax and discounts. Map fields
explicitly and use an appropriate HTML template for other financial rules.

## File handling and limits

- Set **File Name** to a name or an expression such as `{{ $json.fileName }}`.
  The node adds `.pdf` if needed. Do not include a path.
- **Output Binary Field** defaults to `data`. Choose an unused field. Success
  preserves incoming JSON, other binary fields and the input item link. On
  **Continue** an error item carries `json.error` and no file. Branch on the
  presence of the binary field before downstream delivery.
- The default paper is A4. Pick Letter or override the size in print CSS.
  Use 256 KiB or less for HTML or Markdown and 64 KiB or less for CSS.
  The node limits output to 50 pages and allows 30 seconds for a queued render.
  The renderer handles one document at a time with up to four waiting per
  loaded instance. For larger batches use **Loop Over Items**.
- Run only trusted workflows and templates. Rendering uses a child Node
  process for failure isolation. It is not a security sandbox. No scripts run
  from the HTML. Remote styles, fonts and images are not fetched. Use the
  bundled fonts and review the print result.
- n8n controls execution history and storage, including the original item,
  file and errors. Check retention and downstream destinations before working
  with sensitive data.

## Source and checks

The [source](https://github.com/fullbleed-engine/fullbleed-node/tree/n8n-v0.1.0/extensions/n8n)
uses `fullbleed@0.25.0` with engine 2.5.51. From a clean source checkout in
`extensions/n8n`, run `npm ci --ignore-scripts`, `npm test`, `npm run build`
and `npm run examples`. The build expects a fresh `dist/` directory.
Install the PDF readers from `../../tools/browser-requirements.txt` in a test
environment, then run `python test/verify.py` to assemble and recheck the ZIP.
The [integration workflow](https://github.com/fullbleed-engine/fullbleed-node/actions/workflows/n8n.yml)
also tests the extracted node in Docker. It adds a downstream **Extract From File**
step to read the actual binary from each example and compare the PDF bytes.
