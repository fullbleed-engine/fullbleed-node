// SPDX-License-Identifier: MIT
// Static template for the demo. Embed the type layer so the original page
// looks the same even when the viewer has no Helvetica installed.
import { PDFDocument, rgb } from 'pdf-lib';
import { renderPdf } from 'fullbleed';

const ink = '#142e31';
const color = hex => rgb(...hex.slice(1).match(/../g).map(s => parseInt(s, 16) / 255));

export async function original() {
  const { pdf } = await renderPdf({
    html: `
      <p class="brand">NORTHLINE</p>
      <p class="series">FIELD GUIDES &nbsp; / &nbsp; 04</p>
      <p class="route">ROUTE &nbsp; 04 &nbsp; / &nbsp; LARCH RANGE</p>
      <h1>Larch Pass</h1>
      <p class="distance">11.4 km &nbsp; / &nbsp; 740 m ascent &nbsp; / &nbsp; 5 hours</p>
      <p class="footer">NORTHLINE &nbsp; / &nbsp; WALKING NOTES</p>
      <p class="number">04</p>`,
    css: `
      @page {size: 420pt 550pt; margin: 0}
      body {margin: 0; font: bold 8pt/1 Inter; color: #142e31}
      p,h1 {margin: 0; position: absolute; left: 28pt;}
      .brand {left: 55pt; top: 24pt; font-size: 13pt}
      .series {top: 28pt; left: 320pt}
      .route {top: 253pt; color: #31706a}
      h1 {top: 264pt; font: bold 36pt/1 Inter}
      .distance {top: 308pt; font: 11pt/1 Inter}
      .footer {top: 517pt; font-size: 7pt}
      .number {top: 516pt; left: 380pt; font-size: 9pt}`,
    maxPages: 1,
  });
  const doc = await PDFDocument.load(pdf, { updateMetadata: false });
  doc.setTitle('Northline Field Guides | Larch Pass');
  const page = doc.getPage(0);
  const shape = (path, x, y, hex) => page.drawSvgPath(path, { x, y: 550 - y, color: color(hex) });
  const line = y => page.drawLine({ start: { x: 28, y: 550 - y },
    end: { x: 392, y: 550 - y }, color: color('#8d9e99'), thickness: 0.55 });
  shape('M0 14 L8 0 L11 5 L6 14 Z M9 14 L15 3 L21 14 Z', 28, 23, ink);

  // All artwork stays as paths, including the ridges, firs and sun.
  const art = (path, hex) => shape(path, 28, 54, hex);
  art('M0 0 H364 V184 H0 Z', '#e0e9db');
  page.drawCircle({ x: 309, y: 438, size: 34, color: color('#f65e34') });
  art('M0 42 L56 78 91 58 143 82 201 49 226 62 242 57 272 85 322 43 364 71 V184 H0 Z', '#b6cfc1');
  art('M0 86 L43 66 58 70 125 14 149 44 158 41 194 80 209 78 251 103 298 81 364 126 V184 H0 Z', '#739e93');
  art('M43 66 L58 70 125 14 111 46 98 47 84 64 72 60 63 75 Z M125 14 L149 44 158 41 178 64 154 52 142 57 139 44 Z', '#fffaf0');
  art('M0 57 L23 79 52 89 64 84 121 121 192 85 226 98 241 101 311 75 364 60 V184 H0 Z', '#35756f');
  art('M0 121 L47 114 67 118 119 105 167 110 213 126 243 130 272 124 314 94 364 87 V184 H0 Z', '#244f4e');
  art('M0 130 L42 124 95 131 149 127 191 132 248 131 298 142 364 148 V184 H0 Z', '#90bbad');
  art('M0 131 L64 135 170 136 117 139 239 140 77 144 172 148 91 151 23 155 0 154 Z', '#cee1ca');
  art('M0 105 L43 136 67 137 152 171 217 184 H0 Z M364 105 L301 151 237 158 181 184 H364 Z', ink);
  for (const [x, base, h] of [[9,122,64],[30,134,43],[42,141,53],[56,144,34],
    [70,147,49],[87,152,28],[99,158,21],[107,164,27],[119,168,22],[249,167,21],
    [267,163,28],[282,162,47],[302,158,40],[314,150,59],[334,146,74],[352,136,77]]) {
    const crown = [[0,0],[.08,.33],[.04,.31],[.14,.64],[.07,.61],[.15,.94],
      [.017,.91],[.017,1],[-.017,1],[-.017,.91],[-.15,.94],[-.07,.61],[-.14,.64],
      [-.04,.31],[-.08,.33]].map(([u, v]) => [x + h*u, base - h + h*v].join(' '));
    art('M' + crown.join(' L') + ' Z', ink);
  }

  line(333);
  line(506);
  return doc.save();
}
