// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plan, documentFor, checked } from './certificate.mjs';
import { loadRows, selectRows } from '../markdown/output/site/certificates/recipients.mjs';
import metrics from '../markdown/output/site/certificates/metrics.mjs';

const sample = JSON.parse(await readFile(new URL('./example.json', import.meta.url)));
const make = (recipients, settings = {}) =>
  plan({ settings: { ...sample.settings, ...settings }, recipients }, metrics);

test('names remain plain text, and IDs with leading zeros survive the layout', () => {
  const recipients = selectRows(loadRows('\ufeffName,Key,Private\r\n"Reyes, Zoë",0004,omit-this\nA & <B>,0077,secret', 'table'), 0, 1);
  const layout = make(recipients);
  const { html } = documentFor(layout);
  assert.equal(recipients[0].name, 'Reyes, Zoë');
  assert.match(html, /A &amp; &lt;B&gt;/);
  assert.match(html, />0004</);
  assert.doesNotMatch(html, /omit-this|secret|<B>/);
  assert.doesNotMatch(documentFor(layout, 1).html, /0004|Reyes/);
});

test('paste a name list, headers, headerless TSV, quoted commas or a single data row', () => {
  assert.deepEqual(loadRows('Choi, Ari\r\nZack', 'lines').rows, [['Choi, Ari'], ['Zack']]);
  for (const text of ['Ari\t01\nSam\t02', 'Ari;01\nSam;02', 'Ari,01\nSam,02']) {
    assert.deepEqual(loadRows(text, 'table', false).rows, [['Ari','01'],['Sam','02']]);
  }
  assert.deepEqual(loadRows('"Choi, Ari",01', 'table', false).rows, [['Choi, Ari','01']]);
  assert.deepEqual(loadRows('Sofia', 'table', false).rows, [['Sofia']]);
  assert.throws(() => loadRows('First\tLast', 'lines'), /spreadsheet/i);
  assert.throws(() => loadRows('First,ID\nA,B,C', 'table'), /Record 2/);
  assert.throws(() => selectRows(loadRows('Ari', 'lines'), 0, 0), /different/);
});

test('safe distinct file names, accented characters and exact record order', () => {
  const layout = make([{ name: 'CON' }, { name: '..//Zoë ..' }, { name: 'Zoe\u0308' }]);
  assert.deepEqual(layout.people.map(p => p.filename), ['001-con.pdf','002-zoe.pdf','003-zoe.pdf']);
  assert.equal(layout.people[2].name.text, 'Zoë');
  assert.equal(documentFor(layout).maxPages, 3);
  assert.equal(documentFor(layout, 0).maxPages, 1);
  assert.throws(() => documentFor(layout, 3), /recipient/);
  assert.throws(() => checked({ pages: 2 }, 3), /page count/);
});

test('fail before exporting any record on missing names, hidden controls or missing characters', () => {
  for (const name of ['', '\t', 'Name\nOther', 'Name\u202e', 'A💡', '天']) {
    assert.throws(() => make([{name:'First'}, {name}]), /recipient 2/);
  }
  assert.throws(() => make([{name:'A'}], { paper: 'constructor' }), /Choose/);
  assert.throws(() => make(Array(101).fill({name:'Sam'})), /100/);
  assert.throws(() => loadRows('a'.repeat(262145),'lines'), /256/);
  assert.throws(() => make([{name:'Alice'}], {issuer:' '}), /issuer/);
});

test('resizing honors available width, and unreadable text gets a specific error', () => {
  for (const paper of ['A4','Letter']) {
    const long = make([{name:'Alexandra Madison de los Santos'}],{paper});
    assert.ok(long.people[0].name.size < 44 && long.people[0].name.size >= 17);
    assert.throws(() => make([{name:'W'.repeat(80)}], {paper}), /Shorten recipient 1/);
    assert.throws(() => make([{name:'Sofia'}], {paper,date:'M'.repeat(60)}), /Shorten the date/);
  }
});
