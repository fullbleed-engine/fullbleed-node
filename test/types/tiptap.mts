import { prepareTiptap, downloadTiptapPdf, type TiptapNode } from 'fullbleed/tiptap';
import { renderPdf } from 'fullbleed/download';

const json: TiptapNode = { type: 'doc', content: [{ type: 'paragraph' }] };
const editor = { getJSON: () => json, isDestroyed: false };
renderPdf(prepareTiptap(json, { paper: 'Letter', css: 'h1 { color: teal }' }));
renderPdf({ ...prepareTiptap(editor), maxPages: 12 });
const result = await downloadTiptapPdf(editor, { fileName: 'content.pdf',
  theme: 'studio', signal: new AbortController().signal, previewDpi: 96 });
const pdf: Uint8Array = result.pdf;
// @ts-expect-error cannot silently substitute another paper size
prepareTiptap(editor, { paper: 'A3' });
// @ts-expect-error the input is structured content, not an HTML string
prepareTiptap('<p>example</p>');
// @ts-expect-error images need explicit bytes, never a remote fetch
downloadTiptapPdf(editor, { images: { cover: 'https://example.org' } });
