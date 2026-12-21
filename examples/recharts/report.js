// SPDX-License-Identifier: MIT
const number = new Intl.NumberFormat('en-US').format;
const change = (a, b) => (a > b ? '+' : '') + number(a - b);
const css = `
  @page { size: A4; margin: 48px 52px; }
  * { box-sizing: border-box; }
  body { margin: 0 auto; max-width: 690px; color: #142545; font: 14px/1.25 Inter, sans-serif; }
  h1, h2, p { margin: 0; }
  h1 { font-size: 48px; line-height: 1.12; }
  h2 { font-size: 19px; }
  table { width: 100%; border-collapse: collapse; font-size: 14px; }
  td, th { padding: 0; text-align: left; }
  .label { font-size: 11px; font-weight: 700; }
  .mast { background: #142e69; color: white; }
  .mast td { vertical-align: middle; }
  .mast .copy { padding: 22px 0 22px 24px; width: 386px; }
  .mast .label { color: #ffd886; margin-bottom: 12px; }
  .mast p:last-child { margin-top: 6px; color: #d8eaff; }
  .mast svg, .plot svg { display: block; }
  .totals { margin: 20px 0 24px; }
  .totals td { width: 33.33%; vertical-align: top; padding-left: 20px; border-left: 1px solid #ccd7ea; }
  .totals td:first-child { padding-left: 0; border: none; }
  .totals b { display: block; font-size: 30px; color: #164abb; }
  .totals .label { color: #445579; }
  .series td { vertical-align: middle; padding-bottom: 8px; }
  .key { text-align: right; font-size: 13px; font-weight: bold; }
  .blue { color: #174fc6; }
  .orange { color: #b73715; }
  .rows { margin-top: 14px; }
  .rows td, .rows th { text-align: right; border-bottom: 1px solid #d8e1ee; padding: 6.5px 12px; }
  .rows th { color: #142e69; background: #e8effb; padding: 8px 12px; }
  .rows :first-child { text-align: left; }
  .rows td:nth-child(3) { font-weight: 700; }
  .rows .total td { border-top: 2px solid #142e69; font-weight: bold; padding-top: 8px; }
  footer { margin-top: 16px; font-size: 12px; color: #455675; }
`;

const bicycle = `<svg xmlns="http://www.w3.org/2000/svg" width="292" height="146" viewBox="0 0 292 146">
  <circle cx="198" cy="73" r="66" fill="#ffbd57"/>
  <path fill="#2559ab" d="M0 117L63 81L92 93L168 56L220 86L292 47V146H0Z"/>
  <path fill="#4a85ee" d="M0 133L74 105L126 118L186 101L220 112L292 79V146H0Z"/>
  <path stroke="#a9ceff" stroke-width="2" d="M8 133H292 M6 66H42 M24 56H64 M232 24H264"/>
  <g fill="none" stroke="#102752" stroke-width="7">
    <circle cx="88" cy="103" r="26"/><circle cx="198" cy="103" r="26"/>
  </g>
  <g fill="none" stroke="#fff9e9" stroke-linecap="round" stroke-linejoin="round">
    <path stroke-width="4" d="M88 103L120 65L142 103H88M142 103L180 66L120 65 M198 103L174 54H191 M112 63H126"/>
    <path stroke-width="8" d="M126 61L107 88L119 109"/>
    <path stroke-width="10" d="M126 61L158 74L143 105"/>
  </g>
  <path stroke="#ff693d" fill="none" stroke-width="19" stroke-linecap="round" d="M127 56L146 31"/>
  <path stroke="#102752" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" fill="none" d="M147 33L163 53H186M112 112H127M139 108H154"/>
  <circle cx="161" cy="22" r="10" fill="#102752"/>
  <path fill="#fff9e9" d="M149 20A12 12 0 0 1 173 20L178 23H149Z"/>
</svg>`;

// name comes from the fixed station list, counts are numbers, and the plot
// comes from our own React tree. Never interpolate untrusted markup here.
export function report(name, data, svg) {
  const current = data.reduce((n, d) => n + d.current, 0);
  const previous = data.reduce((n, d) => n + d.previous, 0);
  const peak = Math.max(...data.map(d => d.current));
  const best = data.filter(d => d.current === peak);
  const peakLabel = best.length === 1 ? best[0].month : best.length + ' tied';
  const row = (label, a, b, style = '') => `<tr class="${style}"><td>${label}</td><td>${number(b)}</td><td>${number(a)}</td><td>${change(a, b)}</td></tr>`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${name} bicycle counts</title><style>${css}</style></head>
<body>
<table class="mast" role="presentation"><tr>
  <td class="copy"><p class="label">CYCLE COUNTS &nbsp; / &nbsp; 2025</p><h1>${name}</h1><p>Annual bicycle traffic report</p></td>
  <td>${bicycle}</td>
</tr></table>
<table class="totals" role="presentation"><tr>
  <td><p class="label">2025 CROSSINGS</p><b>${number(current)}</b></td>
  <td><p class="label">CHANGE FROM 2024</p><b>${change(current, previous)}</b></td>
  <td><p class="label">BUSIEST MONTH</p><b>${peakLabel}</b></td>
</tr></table>
<table class="series" role="presentation"><tr>
  <td><h2>Monthly crossings</h2></td>
  <td class="key"><span class="blue">2025 bars</span> &nbsp; / &nbsp; <span class="orange">2024 line</span></td>
</tr></table>
<div class="plot">${svg}</div>
<table class="rows">
  <thead><tr><th>Month</th><th>2024</th><th>2025</th><th>Change</th></tr></thead>
  <tbody>${data.map(d => row(d.month, d.current, d.previous)).join('')}
    ${row('Total', current, previous, 'total')}</tbody>
</table>
<footer>Illustrative figures. Each crossing counts once, including repeat trips by the same rider.</footer>
</body></html>`;
}
