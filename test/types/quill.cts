import { prepareQuill } from 'fullbleed/quill';
import { renderPdf } from 'fullbleed';
renderPdf(prepareQuill({ ops: [{ insert: 'Proof\n' }] }, { theme: 'studio' }));
