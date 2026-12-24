# Bound PDF work in a Node application

`createRenderQueue()` adds admission control around the Node renderer. Reuse one
queue across a server's requests or a batch of automation jobs. It starts jobs in
FIFO order, limits active work, and rejects excess waiting work with `QUEUE_FULL`.
Independent queues and standalone `renderPdf()` calls have independent limits.

```javascript
import { createRenderQueue, FullbleedError } from 'fullbleed';

const documents = createRenderQueue({ concurrency: 2, maxQueue: 4, isolation: 'process' });

try {
  const pdf = await documents.renderPdf({
    html: '<h1>Invoice NS-1042</h1><p>Consulting: USD 1,200.00</p>',
    timeoutMs: 30_000,
    signal: AbortSignal.timeout(20_000),
  });
  // Send pdf.pdf to the requesting user or save it in your application's storage.
} catch (error) {
  if (error instanceof FullbleedError && error.code === 'QUEUE_FULL') {
    // The request was not admitted. A web server can return HTTP 503.
  } else {
    throw error;
  }
}

// Close the shared queue at application shutdown.
await documents.close();
```

The factory defaults to `concurrency: 1` and `maxQueue: 16`. Both are safe integers;
concurrency must be positive and the waiting limit can be zero. A zero waiting
limit accepts only immediately available active slots. Unknown options reject
with `INVALID_INPUT`. Invalid document options reject without consuming a slot.

## Queue a report alongside an invoice

In version 0.19.0 and later, choose a single isolation mode for your queue.
The following service gives each document a fresh Node process. It starts
one job at a time and accepts up to four more while that job runs.

```javascript
import { createRenderQueue } from 'fullbleed';

const reports = createRenderQueue({ isolation: 'process', concurrency: 1, maxQueue: 4 });
try {
  const orders = [{ id: 'A-1042', cents: 12750 }, { id: 'A-1043', cents: 8800 }];
  const [ledger, receipt] = await Promise.all([
    reports.renderTablePdf(orders, {
      title: 'Dispatch ledger',
      columns: [
        { header: 'Order', key: 'id' },
        { header: 'Paid', align: 'right', value: row => '$' + (row.cents / 100).toFixed(2) },
      ],
      previewDpi: 72,
    }),
    reports.renderPdf({ html: '<h1>Receipt A-1042</h1><p>Paid $127.50</p>' }),
  ]);
  console.log(ledger.pages, receipt.pages);
} finally {
  await reports.close();
}
```

`renderTablePdf(rows, options)` takes the same [columns and print options](tables.md)
as the standalone function. A full or closed queue rejects the job before reading
rows or calling column selectors. For admitted work the caller formats cells
synchronously at submission. Later edits to rows cannot alter a waiting report.
Keep selectors short and use trusted code. A synchronous selector cannot be
interrupted, and its time counts toward the render deadline.

`queue.isolation` is read-only. Choose `'process'` or `'worker'` when creating
a queue to require that mode for HTML, tables and `renderPdfBatch`. Requests
that specify a different mode reject with `INVALID_INPUT`. Omit the queue
option to keep the original per-request choice with a worker default.

Use [process isolation](process-isolation.md) when a renderer crash must stay
inside a child. A failed child rejects its job with `PROCESS_FAILED`. The
next waiting request can start once cleanup finishes. Starting a separate
process costs time and requires a host that allows child processes.

## Cancellation and deadlines

For all three queue methods, `timeoutMs` starts at submission and includes
input validation, waiting, engine loading and rendering. An expired waiting job
rejects with `TIMEOUT` and never starts a worker. An aborted waiting job rejects
with `ABORTED` and immediately frees its waiting slot. Active cancellation keeps
the active slot occupied until the worker or child process exits.

Accepted inputs snapshot HTML/CSS strings and copy supplied asset/font bytes.
Changing the caller's objects or buffers while a job waits does not change its
output. The same structured render failures are reported as by `renderPdf()`;
a failed job releases its slot so later jobs can proceed. Jobs are never retried
automatically.

`activeCount` and `pendingCount` are read-only counts for this queue. `closed`
becomes true as soon as `close()` is called. Closing rejects new submissions,
rejects accepted unfinished jobs with `QUEUE_CLOSED`, and waits for their
worker/process cleanup. Calling it again returns the same promise. If accepted
jobs must finish normally, await those jobs before closing the queue.

## Server and automation boundaries

Keep the queue at application scope. Creating a new queue for every HTTP request
does not limit concurrency across those requests. A multi-process deployment
has a separate queue in each process; configure each instance for its resources.

The limits count jobs. They do not cap total application memory or establish a
safe production capacity for every document. Waiting jobs retain their input
snapshots, and previews use more memory than PDF-only output. Pick limits for the
host and document sizes and monitor both counts. Use `QUEUE_FULL` as an admission
signal to the caller or your existing job system.

The queue is in memory and is lost on application exit. Durable order events,
scheduled generation, retries, authentication and record storage belong in the
application. `isolation: 'process'` still requires a host that allows child
processes and incurs their startup overhead. The queue does not pool workers,
change the engine, or establish a fix for the native failure in
[issue #7](https://github.com/fullbleed-engine/fullbleed-node/issues/7).

For a runnable batch, build this checkout and execute:

```sh
node examples/render-queue.mjs
```

It renders six fictional invoices using the existing Northstar design, limits
concurrency to two, and writes the PDFs and one preview to `output/queued-invoices`.

## Verification

The installed-tarball checks submit six synthetic invoice renders through two
active slots and four waiting slots, observe actual worker lifetimes, and compare
PDF and preview bytes with standalone rendering. They also exercise overload,
FIFO starts, queued and active cancellation, waiting deadlines, input snapshots,
render failure, shutdown before and after startup, and recovery after terminating
a process-isolated child. CI runs these checks on Node 22, 24 and 26 across Linux,
Windows and macOS. A separate 64-cycle check sweeps cancellation delays after
workers come online, waits for each worker to exit, then compares the next PDF
and preview with an uncancelled baseline. It retains the lifecycle counts and recovery files
in `output/queue-verification/startup-cancellation.json` and `startup-recovery.*`.
The [release evidence](https://github.com/fullbleed-engine/fullbleed-node/releases)
retains the observed results and PDF/PNG fixtures; it is not a general throughput
or memory-capacity claim.
