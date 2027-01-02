// SPDX-License-Identifier: MIT
// A small, fictional three-page print job shared by Node and the browser.
export const css = `
@page { size: 8in 5.5in; margin: 0 }
body { margin: 0; color: #173835; font: 11pt Inter; }
section { padding: 26pt 34pt 0; }
.new { page-break-before: always; }
table { width: 100%; border-collapse: collapse; }
td, th { padding: 0; text-align: left; vertical-align: middle; }
.brand { font: 20pt 'DM Serif Display'; }
.tag, th { color: #3c635f; font: bold 8pt Inter; letter-spacing: 1.1pt; }
.end { text-align: right; }
.rule { margin-top: 13pt; border-top: 1.5pt solid #173835; padding-top: 15pt; }
h1 { margin: 2pt 0 4pt; font: 31pt 'DM Serif Display'; }
p { margin: 0 0 15pt; }
.lines th { padding: 7pt 0; border-bottom: 1pt solid #64827e; }
.lines td { padding: 10pt 0; border-bottom: .6pt solid #b5c9c3; }
.band { background: #e4f2db; margin-top: 13pt; }
.band td { padding: 10pt 13pt; }
.amount { font: 21pt 'DM Serif Display'; }
.small { margin: 13pt 0 0; font: 9pt Inter; color: #42605d; }
`.trim();

function sheet(number, title, content) {
  return `<section class="${number === 1 ? 'first' : 'new'}">
  <table><tr><td class="brand">Harbor Press</td>
    <td class="end tag">ESTIMATE &nbsp; / &nbsp; Q-1048 &nbsp; &nbsp; 0${number} / 03</td></tr></table>
  <div class="rule"><span class="tag">STUDIO OAK &nbsp; / &nbsp; PRINT PRODUCTION</span></div>
  <h1>${title}</h1>
  ${content}
</section>`;
}

function proof() {
  return `<section class="new">
  <table><tr><td class="brand">Harbor Press</td>
    <td class="end tag">INSERT &nbsp; / &nbsp; Q-1048</td></tr></table>
  <div class="rule"><span class="tag">STUDIO OAK &nbsp; / &nbsp; COVER STOCK</span></div>
  <h1>Color proof</h1>
  <p>Two inks on uncoated paper &nbsp; / &nbsp; Autumn edition</p>
  <table style="table-layout:fixed">
    <tr>
      <td style="background:#163c34;height:112pt"></td>
      <td style="background:#e16842"></td>
      <td style="background:#ebdfc5"></td>
    </tr>
    <tr><th style="padding-top:9pt">01 &nbsp; FIR</th>
      <th style="padding-top:9pt">02 &nbsp; CLAY</th>
      <th style="padding-top:9pt">03 &nbsp; PAPER</th></tr>
  </table>
  <p class="small">Check the physical press proof before approving the print run.</p>
</section>`;
}

export function estimate(revised, insert = false) {
  const copies = revised ? 180 : 120;
  const date = revised ? '18 September' : '12 September';
  const price = n => '$' + n.toLocaleString('en-US') + '.00';
  const total = 12 * copies;
  return [
    sheet(1, 'Field journal', `<p>Autumn edition &nbsp; / &nbsp; Two-color print on recycled stock</p>
  <table class="lines" style="table-layout:fixed">
    <tr><th style="width:34%">DESCRIPTION</th><th style="width:23%">QUANTITY</th><th style="width:19%">RATE</th><th class="end">AMOUNT</th></tr>
    <tr><td>Stitched journal</td><td>${copies} copies</td><td>$12.00</td><td class="end">${price(total)}</td></tr>
    <tr><td>Press setup</td><td>1 session</td><td>$80.00</td><td class="end">$80.00</td></tr>
  </table>
  <table class="band"><tr><td class="tag">ESTIMATED TOTAL &nbsp; / &nbsp; USD</td>
    <td class="end amount">${price(total + 80)}</td></tr></table>
  <p class="small">Valid for 30 days. Delivery to the studio is included.</p>`),
    ...(insert ? [proof()] : []),
    sheet(2, 'Print specifications', `<p>Press notes &nbsp; / &nbsp; Approved materials and finishes</p>
  <table class="lines">
    <tr><th>COMPONENT</th><th>SPECIFICATION</th></tr>
    <tr><td>Trim size</td><td>130 × 190 mm</td></tr>
    <tr><td>Cover</td><td>300 gsm recycled board</td></tr>
    <tr><td>Interior</td><td>48 pages, natural white</td></tr>
    <tr><td>Binding</td><td>Exposed green thread</td></tr>
  </table>
  <p class="small">Please check trim marks and grain direction before binding.</p>`),
    sheet(3, 'Studio delivery', `<p>Dock appointment &nbsp; / &nbsp; Studio Oak receiving team</p>
  <table class="lines">
    <tr><th>HANDOFF</th><th>DETAILS</th></tr>
    <tr><td>Address</td><td>14 Clover Lane, Portland</td></tr>
    <tr><td>Window</td><td>9 am to noon</td></tr>
  </table>
  <table class="band"><tr><td class="tag">DELIVERY DATE</td>
    <td class="end amount">${date}</td></tr></table>
  <p class="small">Label every box with the estimate number Q-1048.</p>`),
  ].join('\n\n');
}
