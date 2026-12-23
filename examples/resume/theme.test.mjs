// SPDX-License-Identifier: MIT
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { parse, render, renderOptions, ResumeError, sections, themes } from './theme.mjs';

const sample = parse(readFileSync(new URL('./example.json', import.meta.url), 'utf8'));
test('all designs and page sizes share text and leave the input unchanged', () => {
  const original = structuredClone(sample);
  const html = new Set();
  const styles = new Set();
  for (const theme of Object.keys(themes)) {
    for (const paper of ['A4','Letter']) {
      const job = renderOptions(sample, { theme, paper });
      assert.ok(job.css.includes('size: ' + paper + ';'));
      assert.match(job.html, /Apr 2022 – Present/);
      assert.match(job.html, /Jun 2018 – Mar 2022/);
      assert.match(job.html, /Pine &amp; Field Studio/);
      assert.equal(job.defaultStyles, false);
      html.add(job.html.replace(/<svg .*?<\/svg>/g, ''));
      styles.add(job.css);
    }
  }
  assert.equal(styles.size, 6);
  assert.deepEqual(sample, original);
  assert.ok([...html].every(h => h.includes('Shoreline') && h.includes('InDesign')));
});

test('all section headings, extended location forms, dates, nested skills and profiles', () => {
  const full = structuredClone(sample);
  full.basics.profiles = [{ network:'Portfolio', username:'mara' }];
  full.objective = 'Seeking exhibit work';
  full.work[0].location = { address:'1 Coast Way', city:'Demo City' };
  full.work[0].skills = ['Painting', { name:'Drawing', keywords:['Pastels'] }];
  full.volunteer = [{ organization:'Book Fair', position:'Greeter', summary:'Welcomed visitors' }];
  full.awards = [{ title:'Design prize', date:'2023-02-06' }];
  full.certificates = [{ name:'Drafting', issuer:'Plan Club', credentialId:'DR100' }];
  full.publications = [{ name:'Guidebook', authors:['Taylor'], identifiers:{ isbn:'TEST01' } }];
  full.languages = [{ language:'Spanish', scale:{ framework:'CEFR', level:'B1' } }];
  full.interests = [{ name:'Hiking', keywords:['Redwoods'] }];
  full.references = [{ name:'Robin', availableOnRequest:true }];
  const output = render(full);
  for (const label of [...Object.values(sections).map(t => t.toUpperCase()), 'Portfolio mara',
    'Seeking exhibit work', '1 Coast Way, Demo City', 'Pastels', 'Book Fair', '6 Feb 2023',
    'DR100', 'isbn TEST01', 'CEFR', 'Redwoods', 'Available on request']) assert.ok(output.includes(label), label);
});

test('all user values are text, including URL fields and extensions', () => {
  const data = parse('{"basics":{"name":"<svg onload=bad()>","url":"</p><img src=bad>","image":"https://invalid.example/image"},"custom":{"secret":"HIDDEN"},"__proto__":{"bad":true}}');
  data.work = [{ highlights:['</p><script>test()</script>'] }];
  const html = render(data);
  assert.match(html, /&lt;svg onload=bad\(\)&gt;/);
  assert.doesNotMatch(html, /<img|<script|invalid\.example|HIDDEN|<svg onload/);
  assert.equal({}.bad, undefined);
  assert.throws(() => render(data, { theme:'constructor' }), ResumeError);
  assert.throws(() => render(data, { paper:'A4; color: red' }), ResumeError);
});

test('limits and data errors never echo the user input', () => {
  const marker = 'PRIVATE_5273';
  const reject = f => assert.throws(f, err => err instanceof ResumeError && !err.message.includes(marker));
  for (const bad of [null, {}, [], { basics:{ name:' ' } }, { ...sample, work:[marker] },
    { ...sample, work:Array(161).fill({}) }, { ...sample, skills:[{ keywords:[{ marker }] }] }]) reject(() => render(bad));
  reject(() => parse('{"name":"'+marker+'"'));
  reject(() => parse('é'.repeat(66000)));
  assert.deepEqual(parse('\ufeff{}'), {});
});
