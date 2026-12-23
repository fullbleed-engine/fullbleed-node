// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, suggest, merge, geometry, documentFor, plan } from '../markdown/output/site/labels/labels.mjs';

const table = parse(readFileSync(new URL('./example.csv', import.meta.url), 'utf8'));
const data = { stock:'letter', style:'editorial', copies:1, start:1, x:0, y:0, addresses:merge(table,suggest(table.fields)) };

test('common headings, quoted fields, NFC, blank lines and leading zeros', () => {
  const csv = '\ufeffFirst Name;Last Name;Address 1;Address 2;City;State;Postal Code;Notes\r\n' +
    'Rene\u0301;Bird;"12; Elm St";;"Depot, West";NY;00450;omit me\r\n' +
    'Ada;Reed;"9 Road\nUnit 4";;Dublin;;;omit too';
  const tab = parse(csv);
  assert.deepEqual(merge(tab,suggest(tab.fields)),[
    ['René Bird','12; Elm St','Depot, West, NY 00450'],['Ada Reed','9 Road','Unit 4','Dublin']]);
  assert.deepEqual(merge(parse('ID\tStore\n007\tNorth'),'Shop {{Store}} • {{ID}}'),[['Shop North • 007']]);
  assert.equal(suggest(['Notes','Internal ID']), '');
});
test('rejects ambiguous or absent headings and blank addresses', () => {
  for (const source of ['A,A \nx,y',' ,B\nx,y','{A}\nx','A,B\nx','A\n"no']) assert.throws(() => parse(source));
  for (const pattern of ['{{Nope}}','{{Name}','Name','{{{Name}}}']) assert.throws(() => merge(table,pattern));
  assert.throws(() => merge(parse('Name,Private\n,Hi'),'To the attention of\n{{Name}}'),/Row 1/);
  assert.throws(() => parse('Name\n'+'x\n'.repeat(401)),/400/);
});
test('no recursive template expansion or HTML interpretation', () => {
  const table = parse('Name,Private\n"{{Private}} <x> & ""Co""",secret');
  const addresses = merge(table,'{{Name}}');
  assert.equal(addresses[0][0],'{{Private}} <x> & "Co"');
  const {html} = documentFor(plan({...data,addresses}));
  assert.match(html,/\{\{Private\}\} &lt;x&gt; &amp;/);
  assert.doesNotMatch(html,/secret|<x>/);
});
test('sheet geometry, skipped positions and copies across sheets', () => {
  const letter = plan(data);
  assert.deepEqual(letter.pages.map(p => p.length),[30,3]);
  assert.deepEqual([letter.sheet.left,letter.sheet.top],[13.5,36]);
  assert.equal(letter.pages[1][0].lines[0].text,'Max Green');
  const a4 = plan({...data,stock:'a4',start:21,copies:2,x:1,y:-1});
  assert.deepEqual(a4.pages.map(p => p.length),[1,21,21,21,2]);
  assert.equal(a4.pages[0][0].slot,20);
  assert.equal(a4.pages[1][0].slot,0);
  assert.equal(a4.pages[1][0].lines[0].text,'Maya Torres');
  assert.ok(Math.abs(a4.sheet.left*25.4/72-8.25)<1e-6);
  assert.ok(Math.abs(a4.sheet.top*25.4/72-14.15)<1e-6);
  assert.equal((documentFor(a4,true).html.match(/class="outline"/g)||[]).length,21);
  assert.doesNotMatch(documentFor(a4).html,/class="outline"/);
});
test('every first position works for both stocks, including one remaining label', () => {
  for (const [stock,total] of [['letter',30],['a4',21]]) {
    for (let start=1; start<=total; start++) {
      for (const copies of [1,total-1,total]) {
        const job = plan({...data,stock,start,copies,addresses:[['First'],['Second']]});
        const ids = job.pages.flatMap((sheet,n) => sheet.map(d => n*total+d.slot+1));
        assert.deepEqual(ids,Array.from({length:copies*2},(_,i)=>start+i));
      }
    }
  }
});
test('a partial sheet plus 400 labels can require 20 pages', () => {
  const job = plan({...data,stock:'a4',start:21,addresses:Array(400).fill(['Name'])});
  assert.equal(job.pages.length,20);
  assert.equal(job.pages.at(-1).length,21);
  assert.throws(() => plan({...data,copies:13}),/400/);
  for (const bad of [{style:'wrong'},{stock:'wrong'},{x:2.1},{y:NaN},{copies:1.1},{start:31},{start:0},{stock:'a4',copies:22}]) {
    assert.throws(() => geometry({...data,...bad}));
  }
});
test('protects the smallest label, refuses unsupported glyphs and never clips a long line', () => {
  const p = plan({...data,addresses:[['i'.repeat(69),'Line 2','Line 3','Line 4','Line 5']]});
  for (const row of p.pages[0][0].lines) assert.ok(row.size>=8);
  assert.equal(p.pages[0][0].lines[0].size,8);
  assert.throws(() => plan({...data,addresses:[['i'.repeat(70)]]}),/too wide/);
  assert.throws(() => plan({...data,addresses:[['Good'],['Name','W'.repeat(30)]]}),/Row 2, line 2/);
  assert.throws(() => plan({...data,addresses:[['Name','x\u200by']]}),/unsupported/);
  assert.throws(() => plan({...data,addresses:[Array(6).fill('Row')]}),/1–5/);
  assert.throws(() => plan({...data,stock:'a4',addresses:[Array(8).fill('Row')]}),/1–7/);
});
