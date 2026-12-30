import { prepareTiptap } from 'fullbleed/tiptap';
import { renderPdf } from 'fullbleed';
renderPdf(prepareTiptap({ type: 'doc', content: [{ type: 'paragraph' }] }, { theme: 'ink' }));
