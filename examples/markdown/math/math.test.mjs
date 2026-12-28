// SPDX-License-Identifier: MIT
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import MarkdownIt from 'markdown-it/browser';
import { documentHtml } from '../document.mjs';
import { equations } from './math.mjs';

const print = (source, ...plugins) => documentHtml(MarkdownIt, source, [], ...plugins).html;
const typeset = source => print(source, equations);

test('print TeX as local vector geometry, without hidden duplicate math text', () => {
  const md = readFileSync(new URL('./sample.md', import.meta.url), 'utf8');
  assert.doesNotMatch(print(md), /<svg/);
  const result = typeset(md);
  assert.equal((result.match(/<svg /g) || []).length, 6);
  assert.equal((result.match(/class="equation"/g) || []).length, 2);
  assert.match(result, /<path .*? d="M/);
  assert.match(result, /<rect /);
  assert.doesNotMatch(result, /<text|href=|<use|data-latex|<style|<script|\\frac|<img|<math/);
  assert.equal(typeset(md), result);
});

test('preserve code, escaped dollars, prices and surrounding Markdown', () => {
  const md = 'Cost $5 or $10. Keep `$y$` and \\$7. **Area** $a^2$.\n\n~~~js\n$x$\n~~~\n\n~~~math\n\\frac{1}{2}\n~~~';
  const result = typeset(md);
  assert.match(result, /Cost \$5 or \$10\. Keep <code>\$y\$<\/code> and \$7\. <strong>Area<\/strong> <svg/);
  assert.match(result, /<code class="language-js">\$x\$/);
  assert.equal((result.match(/<svg /g) || []).length, 2);
  assert.match(typeset('$$\nmissing delimiter\n\n## Keep me'), /<h2>Keep me/);
});

test('keep both sides of an inline equation in one SVG', () => {
  const result = typeset('Period $T=2\\,\\mathrm{s}$.');
  assert.equal((result.match(/<svg /g) || []).length, 1);
  assert.equal((result.match(/<path /g) || []).length, 4);
});

test('support fractions, Greek, matrices, roots, sums and integrals', () => {
  for (const expression of [
    '\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}', '\\frac{\\alpha}{\\beta}+\\mathbb{R}',
    '\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}', '\\sum_{k=1}^n k',
    '\\int_0^\\infty e^{-x^2}\\,dx=\\frac{\\sqrt{\\pi}}{2}',
  ]) assert.match(typeset('$$' + expression + '$$'), /<svg .*<path /);
});

test('identify invalid equations, bound print sizes and reject link and loader commands', () => {
  for (const bad of ['\\frac{1}', '\\require{html}', '\\href{https://example.invalid}{x}',
    '\\style{color:red}{x}', '\\includegraphics{x}', '\\unknown{x}']) {
    assert.throws(() => typeset('First $x$.\n\n$$' + bad + '$$'), /Equation 2\. Check/);
  }
  assert.throws(() => typeset('$x$ '.repeat(81)), /Equation 81\./);
  assert.throws(() => typeset('$$' + 'a'.repeat(1025) + '$$'), /1,024/);
  assert.throws(() => typeset('$$' + 'a+'.repeat(40) + 'b$$'), /Split long/);
  assert.match(typeset('Recovered $x$'), /<svg/);
});
