import { renderFile, prepareFile, renderPdf, type FileOptions, type RenderFileOptions, type PreparedFile } from 'fullbleed';

const paths: FileOptions = { assetRoot: '.', cssFile: 'app.css', signal: new AbortController().signal };
const job: PreparedFile = await prepareFile('page/index.html', paths);
const result = await renderPdf({ ...job, css: job.css + 'p { color: red }' });
const render: RenderFileOptions = { ...paths, maxPages: 2, previewDpi: 96, isolation: 'process' };
const file: typeof result = await renderFile('page/index.html', render);

// @ts-expect-error Only prepareFile + renderPdf can override a prepared field.
renderFile('page.html', { html: 'override' });
// @ts-expect-error prepareFile reads files, it doesn't run the renderer.
prepareFile('page.html', { maxPages: 1 });
