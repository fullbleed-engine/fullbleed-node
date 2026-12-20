// SPDX-License-Identifier: MIT
import tw = require('fullbleed/tailwind');
import { renderPdf } from 'fullbleed';
tw.prepareTailwind({ html: 'Test' }).then(renderPdf);
