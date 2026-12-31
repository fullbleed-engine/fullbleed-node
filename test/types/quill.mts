import { prepareQuill, downloadQuillPdf, type QuillDelta } from 'fullbleed/quill';
import { renderPdf } from 'fullbleed/download';

const saved: QuillDelta = { ops: [{ insert: 'Heading' }, { insert: '\n', attributes: { header: 2 } }] };
const quill = { getContents: () => saved };
renderPdf(prepareQuill(saved, { paper: 'Letter', css: 'h2 { color: teal }' }));
renderPdf({ ...prepareQuill(saved.ops), maxPages: 3 });
const bytes: Uint8Array = (await downloadQuillPdf(quill, {
  fileName: 'draft.pdf', previewDpi: 96, signal: new AbortController().signal,
})).pdf;
// @ts-expect-error raw HTML does not describe a Quill document
prepareQuill('<p>Example</p>');
// @ts-expect-error invalid paper size
prepareQuill(quill, { paper: 'A3' });
