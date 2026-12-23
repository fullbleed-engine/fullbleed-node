// SPDX-License-Identifier: MIT
import { sections } from './theme.mjs';

// Only bind known fields. Imported properties outside this form stay in the
// source object. Arrays use one value per line so commas remain ordinary text.
const fields = {
  basics: ['name|Full name', 'label|Professional title', 'email|Email', 'phone|Phone',
    'url|Website', 'location.city|City', 'location.region|State or region', 'summary|Summary'],
  profiles: ['network|Network', 'username|Username', 'url|Profile URL'],
  work: ['position|Job title','name|Organization','location|Location','startDate|Start','endDate|End','summary|Summary','highlights|Highlights'],
  projects: ['name|Project','entity|Organization','url|Project URL','startDate|Start','endDate|End','description|Description','highlights|Highlights'],
  volunteer: ['position|Role','organization|Organization','startDate|Start','endDate|End','summary|Summary','highlights|Highlights'],
  education: ['institution|Institution','studyType|Qualification','area|Field of study','startDate|Start','endDate|End','score|Score','courses|Courses'],
  skills: ['name|Skill group','level|Level','keywords|Skills'],
  certificates: ['name|Certificate','issuer|Issuer','date|Date','url|URL'],
  awards: ['title|Award','awarder|Awarded by','date|Date','summary|Summary'],
  publications: ['name|Title','publisher|Publisher','releaseDate|Published','url|URL','summary|Summary'],
  languages: ['language|Language','fluency|Fluency'],
  interests: ['name|Interest','keywords|Topics'],
  references: ['name|Name','relationship|Relationship','organization|Organization','reference|Reference'],
};
const multiline = new Set(['summary', 'description', 'reference']);
const repeated = new Set(['keywords', 'highlights', 'courses']);
const wide = new Set(['name','label','url','institution','position','organization','title']);
const el = (name, label, style) => {
  const node = document.createElement(name);
  if (label) node.textContent = label;
  if (style) node.className = style;
  return node;
};
function action(title, run, style) {
  const button = el('button', title, style);
  button.type = 'button';
  button.onclick = run;
  return button;
}

function group(section, record, onEdit) {
  const box = el('div', '', 'group');
  for (const field of fields[section]) {
    const [path, title] = field.split('|');
    const [key, sub] = path.split('.');
    if (sub && record[key] && typeof record[key] !== 'object') continue;
    if (!sub && record[key] != null && typeof record[key] === 'object' && !repeated.has(key)) continue;
    const value = sub ? record[key]?.[sub] : record[key];
    const many = repeated.has(key);
    const long = multiline.has(key) || many || String(value || '').includes('\n');
    const caption = el('label', title + (many ? ' · one per line' : ''));
    const input = el(long ? 'textarea' : 'input');
    input.autocomplete = 'off';
    if (long) input.rows = many ? 5 : 4;
    if (long || wide.has(key)) caption.className = 'wide';
    if (/date$/i.test(key)) input.placeholder = 'YYYY-MM';
    if (key === 'endDate' && ['work','volunteer'].includes(section)) input.placeholder = 'Blank if current';
    input.value = many ? (value ?? []).join('\n') : value ?? '';
    input.oninput = () => {
      const target = sub ? (record[key] ??= {}) : record;
      if (input.value) target[sub || key] = many ? input.value.split('\n').filter(line => line.trim()) : input.value;
      else delete target[sub || key];
      onEdit();
    };
    caption.append(input);
    box.append(caption);
  }
  return box;
}

export function populate(root, data, onEdit) {
  const items = [];
  for (const [key, title] of Object.entries({ basics:'Basics', profiles:'Profiles', ...sections })) {
    const section = el('details');
    const summary = el('summary', title);
    const inside = el('div');
    section.append(summary, inside);
    if (key === 'basics') {
      section.open = true;
      inside.append(group(key, data.basics, onEdit));
    } else {
      const parent = key === 'profiles' ? data.basics : data;
      const badge = el('span', '', 'badge');
      summary.append(badge);
      const redraw = (focusIndex) => {
        const rows = parent[key] || [];
        badge.textContent = String(rows.length);
        const blocks = rows.map((row, i) => {
          const block = el('div', '', 'record');
          const tools = el('div', '', 'row-actions');
          tools.append(el('strong', 'Entry ' + (i + 1)));
          for (const [text, delta] of [['Up', -1], ['Down', 1]]) {
            const j = i + delta;
            const move = action(text, () => {
              [rows[i], rows[j]] = [rows[j], rows[i]];
              redraw(j);
              onEdit();
            });
            move.setAttribute('aria-label', 'Move ' + title + ' entry ' + (i + 1) + ' ' + text.toLowerCase());
            move.disabled = j < 0 || j >= rows.length;
            tools.append(move);
          }
          tools.append(action('Remove', () => {
            if (Object.keys(row).length && !confirm('Remove this entry, including its JSON-only fields?')) return;
            rows.splice(i, 1);
            redraw(Math.min(i, rows.length-1));
            onEdit();
          }, 'remove'));
          block.append(tools, group(key, row, onEdit));
          return block;
        });
        const add = action('+ Add entry', () => {
          (parent[key] ??= []).push({});
          redraw(parent[key].length-1);
          onEdit();
        }, 'new');
        add.disabled = rows.length >= 160;
        inside.replaceChildren(...blocks, add);
        if (focusIndex !== undefined) (blocks[focusIndex]?.querySelector('input,textarea') || add).focus();
      };
      redraw();
    }
    items.push(section);
  }
  root.replaceChildren(...items);
}
