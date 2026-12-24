// SPDX-License-Identifier: MIT
// Used without modification by the browser editor and the exported Node project.
import { illustration, palettes } from './illustration.mjs';

export const limit = 100;
export const paper = { A4: [841.89, 595.28], Letter: [792, 612] };
export const kinds = {
  Completion: 'For successfully completing',
  Participation: 'For participating in',
  Achievement: 'In recognition of achievement in',
  Appreciation: 'With appreciation for contributions to',
};
const encoder = new TextEncoder();

function field(value, label, optional = false) {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}\p{Cs}\u2028\u2029\ufffd]/u.test(value)) {
    throw new Error(`Check ${label} for line breaks or hidden characters.`);
  }
  const text = value.trim().normalize('NFC').replace(/\s+/gu, ' ');
  if (!optional && !text) throw new Error(`Enter ${label}.`);
  if (text.length > 140) throw new Error(`Shorten ${label} to 140 characters or fewer.`);
  return text;
}

function line(text, label, font, metrics, width, maximum, minimum) {
  let widthAtOnePoint = 0;
  for (const char of text) {
    const code = char.codePointAt(0);
    const advance = metrics[font][code];
    if (advance == null) {
      const hex = code.toString(16).padStart(4, '0').toUpperCase();
      throw new Error(`Check ${label}. The bundled font lacks “${char}” (U+${hex}).`);
    }
    widthAtOnePoint += advance / 10000;
  }
  // Leave room for shaping differences. Refuse text that won't fit at the minimum size.
  const size = Math.min(maximum, Math.floor(width * 0.95 / (widthAtOnePoint || 1) * 10) / 10);
  if (size < minimum) throw new Error(`Shorten ${label} to fit one line or choose wider paper.`);
  return { text, font, size };
}

export function plan(data, metrics) {
  const { settings: s, recipients } = data;
  if (!s || !Object.hasOwn(kinds, s.award) || !Object.hasOwn(paper, s.paper) ||
      !Object.hasOwn(palettes, s.palette) || !['Summit', 'Orbit'].includes(s.art)) {
    throw new Error('Choose a paper size, award and design from the available options.');
  }
  if (!Array.isArray(recipients) || recipients.length < 1 || recipients.length > limit) {
    throw new Error(`Enter between 1 and ${limit} recipients.`);
  }
  const [width, height] = paper[s.paper];
  const room = width - 326;
  const column = (room - 30) / 2;
  const fit = (text, label, space, max, min, font = 'sans') =>
    line(text, label, font, metrics, space, max, min);
  const issuer = fit(field(s.issuer, 'the issuer'), 'the issuer', room - 42, 14, 10);
  const subject = fit(field(s.subject, 'the course or event'), 'the course or event', room, 27, 14, 'serif');
  const date = fit(field(s.date, 'the date'), 'the date', column, 14, 10);
  const signer = fit(field(s.signer, 'the signer', true), 'the signer', column, 14, 10);
  const role = fit(field(s.role, 'the signing role', true), 'the signing role', column, 10, 8);
  const people = recipients.map((row, index) => {
    const label = `recipient ${index + 1}`;
    const name = fit(field(row?.name, `a name for ${label}`), label, room, 44, 17, 'serif');
    const id = fit(field(row.id ?? '', `the reference for ${label}`, true), `the reference for ${label}`, room, 10, 8);
    const slug = name.text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/^-|-$/g, '');
    const filename = String(index + 1).padStart(3, '0') + '-' + (slug || 'certificate') + '.pdf';
    return { name, id, filename };
  });
  return { people, width, height, room, column, issuer, subject, date, signer, role,
    award: s.award, art: s.art, palette: s.palette };
}

const escape = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const pt = n => Number(n.toFixed(2)) + 'pt';

export function documentFor(layout, index) {
  const { width, height, room, column, issuer, subject, date, signer, role, award } = layout;
  const people = index === undefined ? layout.people : [layout.people[index]];
  if (!people[0]) throw new Error('Choose a recipient in the list.');
  const colors = palettes[layout.palette];
  const { ink, accent, edge } = colors;
  const css = `@page { size: ${pt(width)} ${pt(height)}; margin: 0; }
    body { margin: 0; color: ${ink}; font-family: Inter; }
    .page { position: relative; width: ${pt(width - 1)}; height: ${pt(height - 1)}; }
    .page + .page { break-before: page; }
    .page > div, .page > img { position: absolute; }
    .frame { border: 0.75pt solid ${edge}; box-sizing: border-box; }
    .rule { height: 0.7pt; background: ${edge}; }
    .text { white-space: pre; line-height: 1.1; }
    .serif { font-family: "DM Serif Display"; }
    .label { font-weight: 600; color: ${accent}; letter-spacing: 2.2pt; }
    .muted { color: #51575c; }
    .name { color: ${ink}; }`;
  function box(x, y, w, h) {
    return `left:${pt(x)};top:${pt(y)};width:${pt(w)};${h ? 'height:' + pt(h) : ''}`;
  }
  const x = 55, right = x + column + 30;
  function text(obj, y, cls = '', left = x, w = room) {
    const { text: value, size, font = 'sans' } = obj;
    if (!value) return '';
    return `<div class="text ${font} ${cls}" style="${box(left,y,w)}font-size:${pt(size)}">${escape(value)}</div>`;
  }
  const rule = (left, y, w) => `<div class="rule" style="${box(left,y,w)}"></div>`;
  const footer = height - 101;
  const html = people.map(({name, id}) => `<div class="page">
    <div class="frame" style="${box(18,18,width-36,height-36)}"></div>
    <img src="assets/scene.svg" style="${box(width-229,29,200,height-58)}" />
    <img src="assets/mark.svg" style="${box(x,48,28,28)}" />
    ${text(issuer,62-issuer.size*0.55,'',x+39,room-39)}
    ${rule(x,95,room)}
    ${text({text:'Certificate',size:54,font:'serif'},113)}
    ${text({text:'OF '+award.toUpperCase(),size:11},181,'label')}
    ${text({text:'Presented to',size:12},232,'muted')}
    ${text(name,309-name.size*1.1,'name')}
    ${rule(x,321,room)}
    ${text({text:kinds[award],size:12},349,'muted')}
    ${text(subject,373)}
    ${text(signer,footer-27,'',x,column)}
    ${text(date,footer-27,'',right,column)}
    ${rule(x,footer,column)}
    ${rule(right,footer,column)}
    ${text(role.text ? role : {text:'Authorized by',size:10},footer+9,'muted',x,column)}
    ${text({text:'Date issued',size:10},footer+9,'muted',right,column)}
    ${text(id,footer+41,'muted')}
  </div>`).join('');
  const { scene, mark } = illustration(layout.art, colors, height - 58);
  return { html, css, maxPages: people.length, timeoutMs: 120000,
    assets: { 'scene.svg': encoder.encode(scene), 'mark.svg': encoder.encode(mark) } };
}

export function checked(result, expected) {
  if (result.pages !== expected) throw new Error('Unexpected page count. Check the template before printing.');
  return result;
}
