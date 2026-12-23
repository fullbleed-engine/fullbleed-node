// SPDX-License-Identifier: MIT
// Shared by the browser editor, the standalone HTML theme and the Node PDF command.
export const byteLimit = 128 * 1024;
export const sections = {
  work: 'Experience', projects: 'Projects', volunteer: 'Volunteering',
  education: 'Education', skills: 'Skills', certificates: 'Certificates',
  awards: 'Awards', publications: 'Publications', languages: 'Languages',
  interests: 'Interests', references: 'References',
};
export const themes = { atelier: 'Atelier', signal: 'Signal', classic: 'Classic' };
export class ResumeError extends Error {}

function fail(message) { throw new ResumeError(message); }
export function parse(source) {
  if (typeof source !== 'string' || new TextEncoder().encode(source).length > byteLimit)
    fail('Choose a JSON file up to 128 KiB.');
  try { return JSON.parse(source.replace(/^\uFEFF/, '')); }
  catch { fail('Check your JSON for a missing quote, comma or bracket.'); }
}

const escape = s => s.replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[c]);
const join = (items, separator = '   ·   ') => items.filter(Boolean).join(separator);
function text(value, field) {
  if (value == null) return '';
  if (typeof value !== 'string') fail(field + ' must be text.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)) fail(field + ' contains a control character.');
  return value.trim();
}
function list(value, key) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 160) fail(key + ' must be a list with up to 160 entries.');
  return value;
}
function object(value, key) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(key + ' must be an object.');
  return value;
}
const strings = (items, key) => list(items, key).map(item => text(item, key)).filter(Boolean);
const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function date(value) {
  if (!value) return '';
  const found = /^(\d{4})-(0[1-9]|1[012])(?:-(\d{2}))?$/.exec(value);
  return found ? join([found[3] && String(Number(found[3])), month[Number(found[2])-1], found[1]], ' ') : value;
}
function range(start, end, ongoing) {
  return join([date(start), date(end) || (start && ongoing ? 'Present' : '')], ' – ');
}
function location(value) {
  if (value == null || typeof value === 'string') return text(value, 'Location');
  const loc = object(value, 'Location');
  return join(['address','city','region','postalCode','countryCode'].map(k => text(loc[k], 'Location')), ', ');
}
function skill(item) {
  if (typeof item === 'string') return item.trim();
  const entry = object(item, 'Skill');
  return join([text(entry.name, 'Skill') || text(entry.id, 'Skill ID'), text(entry.level, 'Level'),
    join(strings(entry.keywords, 'Keywords'), ', ')], ' / ');
}

function describe(key, entry) {
  const get = name => text(entry[name], sections[key] + ' / ' + name);
  const many = name => join(strings(entry[name], name), ', ');
  const dates = live => range(get('startDate'), get('endDate'), live);
  const place = () => location(entry.location);
  const extra = () => join(list(entry.skills, 'Skills').map(skill), ', ');
  const details = (...parts) => parts.filter(Boolean);
  switch (key) {
    case 'work': case 'volunteer':
      return {
        heading: get('position'), dates: dates(true),
        byline: join([get(key === 'work' ? 'name' : 'organization'), place(), get('type')]),
        body: details(get('description'), get('summary')), bullets: strings(entry.highlights, 'Highlights'),
        tail: join([extra(), many('keywords'), get('url')]),
      };
    case 'projects':
      return {
        heading: get('name'), dates: dates(false),
        byline: join([get('entity'), many('roles'), get('type')]),
        body: details(get('description'), get('summary')), bullets: strings(entry.highlights, 'Highlights'),
        tail: join([many('keywords'), extra(), get('url')]),
      };
    case 'education':
      return {
        heading: join([get('studyType'), get('area')], ' in '), dates: dates(false),
        byline: join([get('institution'), place(), get('score')]),
        body: details(get('summary'), many('courses')), tail: join([extra(), get('url')]),
      };
    case 'certificates':
      return { heading: get('name'), dates: range(get('date'), get('expiryDate'), false),
        byline: join([get('issuer'), get('credentialId')]), body: details(get('summary')), tail: get('url') };
    case 'awards':
      return { heading: get('title'), dates: date(get('date')), byline: get('awarder'), body: details(get('summary')) };
    case 'publications': {
      const ids = Object.entries(object(entry.identifiers ?? {}, 'Identifiers'))
        .map(([name, value]) => join([name, text(value, 'Identifier')], ' '));
      return { heading: get('name'), dates: date(get('releaseDate')),
        byline: join([many('authors'), get('publisher'), get('type')]),
        body: details(get('summary')), tail: join([get('volume'), get('issue'), get('pages'), ...ids, get('url')]) };
    }
    case 'skills': case 'interests':
      return { label: get('name') || get('id'), value: join([get('level'), many('keywords')], ' / ') };
    case 'languages': {
      const scale = object(entry.scale ?? {}, 'Scale');
      return { label: get('language'), value: join([get('fluency'), text(scale.framework, 'Scale'), text(scale.level, 'Level')]) };
    }
    case 'references':
      return { heading: get('name'), byline: join([get('relationship'), get('organization')]),
        dates: date(get('date')), body: details(get('reference'), entry.availableOnRequest === true && 'Available on request') };
  }
}

const p = (content, cls = '') => content ? '<p class="' + cls + '">' + escape(content).replace(/\r?\n/g, '<br>') + '</p>' : '';
const block = (cls, content) => '<div class="' + cls + '">' + content + '</div>';

// Keep a short entry on one sheet. A long position can break between its
// paragraphs and highlights. Leave its section heading with the first lines.
function entryHtml(entry, heading) {
  if (entry.label || entry.value) {
    const line = (entry.label ? '<strong>' + escape(entry.label) + '</strong>' : '') +
      (entry.label && entry.value ? ' &nbsp; / &nbsp; ' : '') + escape(entry.value || '');
    return block('pair keep', heading + '<p>' + line + '</p>');
  }
  let { heading: title, byline, dates, body = [], bullets = [], tail } = entry;
  if (!title && byline) { title = byline; byline = ''; }
  const lines = [...body.map(s => [s,'description']), ...bullets.map(s => ['•  ' + s,'point'])];
  if (tail) lines.push([tail, 'detail']);
  if (!(title || byline || dates || lines.length)) return '';
  const short = (title || '').length < 52 && (dates || '').length < 25;
  const label = title ? '<h3>' + escape(title) + '</h3>' : '';
  let top = heading + (title && dates && short
    ? '<table role="presentation"><tr><td class="job">' + label + '</td><td class="dates">' + escape(dates) + '</td></tr></table>'
    : label + p(dates, 'stamp'));
  top += p(byline, 'byline');
  const parts = lines.map(([s, cls]) => p(s, cls));
  const length = lines.reduce((n, [s]) => n + s.length + 50 * (s.split('\n').length), 0);
  if (length < 680 && lines.length < 6 && top.length < 580)
    return block('entry keep', top + parts.join(''));
  if (lines.length && lines[0][0].length < 290) top += parts.shift();
  return block('entry', block('keep', top) + parts.join(''));
}

function printCss(theme, paper) {
  const gallery = theme === 'atelier', bold = theme === 'signal';
  const ink = gallery ? '#153d37' : bold ? '#17274b' : '#191919';
  const accent = gallery ? '#a63c22' : bold ? '#2349c6' : '#222222';
  const rule = gallery ? '#b6c7be' : bold ? '#bbc9eb' : '#8a8a8a';
  return `
@page { size: ${paper}; margin: 15mm 17mm; }
* { box-sizing: border-box; }
body { font-family: Inter, sans-serif; font-size: 10.5pt; line-height: 1.42; margin: 0; color: #293337; overflow-wrap: anywhere; }
p, h1, h2, h3 { padding: 0; margin: 0; }
h1,h2,h3 { color: ${ink}; line-height: 1.13; }
.keep, .point { break-inside: avoid; }
.head { ${bold ? 'border-left: 5pt solid '+accent+'; padding-left: 13pt;' : ''} }
h1 { font-family: ${gallery ? '"DM Serif Display", serif' : 'Inter, sans-serif'}; font-size: ${gallery ? 36 : bold ? 30 : 25}pt; font-weight: ${gallery ? 400 : 700}; }
.label { font-size: 13pt; margin-top: 1pt; color: ${accent}; font-weight: 600; }
.contact { margin-top: 5pt; font-size: 9.4pt; color: ${ink}; }
.summary { font-size: 11pt; margin-top: 12pt; color: ${ink}; line-height: 1.38; }
h2 { border-top: ${bold ? 1.6 : 0.8}pt solid ${rule}; padding-top: 6pt; margin: 15pt 0 7pt; font-size: 9pt; font-weight: 700; letter-spacing: 1.3pt; color: ${accent}; }
h3 { font-size: 11.5pt; font-weight: 700; }
.entry { margin-top: 10pt; }
.dates, .stamp { font-size: 9.1pt; color: ${ink}; font-weight: 600; }
.dates { width: 32%; text-align: right; padding-top: 1pt; }
table { border-collapse: collapse; width: 100%; table-layout: fixed; }
td { vertical-align: top; padding: 0; }
.job { width: 68%; }
.identity { width: 82%; }
.symbol { text-align: right; width: 18%; }
.byline { color: ${ink}; font-size: 9.8pt; margin-top: 1.5pt; }
.point, .description { margin-top: 4pt; orphans: 2; widows: 2; }
.point { padding-left: 11pt; text-indent: -11pt; }
.detail { margin-top: 3pt; color: ${ink}; font-size: 9pt; }
.pair { margin-top: 4pt; }
strong { font-weight: 700; color: ${ink}; }
@media screen { body { max-width: 176mm; margin: 2em auto; padding: 0 1em; } }
`.trim();
}

export function documentFor(data, { theme = 'atelier', paper = 'A4' } = {}) {
  if (!Object.hasOwn(themes, theme) || !['A4', 'Letter'].includes(paper)) fail('Choose a listed design and paper size.');
  object(data, 'The résumé');
  const b = object(data.basics, 'Basics');
  const name = text(b.name, 'Full name');
  if (!name) fail('Add your full name under Basics.');
  const contact = join([location(b.location), text(b.email, 'Email'), text(b.phone, 'Phone'), text(b.url, 'Website')]);
  const profiles = list(b.profiles, 'Profiles').map(item => {
    object(item, 'Profile');
    return join([text(item.network, 'Network'), text(item.username, 'Username'), text(item.url, 'Profile URL')], ' ');
  });
  const identity = '<h1>' + escape(name) + '</h1>' + p(text(b.label, 'Title'), 'label');
  const mark = '<svg xmlns="http://www.w3.org/2000/svg" width="86" height="62" viewBox="0 0 86 62" aria-hidden="true">' +
    '<circle cx="61" cy="18" r="15" fill="#e76c44"/><path d="M4 61V33a27 27 0 0 1 54 0v28H4" fill="#153d37"/>' +
    '<path d="M20 61V36a11 11 0 0 1 22 0v25" fill="#fff"/><path d="M45 61V44a19 19 0 0 1 38 0v17" fill="#91b7a8"/></svg>';
  const masthead = (theme === 'atelier' ?
    '<table role="presentation"><tr><td class="identity">' + identity + '</td><td class="symbol">' + mark + '</td></tr></table>' : identity) +
    p(contact, 'contact') + p(join(profiles), 'contact');
  let html = block('head', masthead) + p(text(b.summary, 'Summary'), 'summary') +
    p(text(data.objective, 'Objective'), 'summary');
  for (const [key, title] of Object.entries(sections)) {
    let heading = '<h2>' + title.toUpperCase() + '</h2>';
    for (const row of list(data[key], title)) {
      const part = entryHtml(describe(key, object(row, title + ' entry')), heading);
      if (part) { html += part; heading = ''; }
    }
  }
  return { html, css: printCss(theme, paper) };
}

export function render(data, options) {
  const { html, css } = documentFor(data, options);
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escape(data.basics.name) + '</title><style>' + css + '</style></head><body>' + html + '</body></html>';
}

export function renderOptions(data, options) {
  return { ...documentFor(data, options), defaultStyles: false, timeoutMs: 90000, maxPages: 12 };
}
