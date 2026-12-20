// SPDX-License-Identifier: MIT
import { test } from 'node:test';
import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it/browser';
import { documentHtml } from '../document.mjs';
import { mermaidFences, printSvg } from './diagrams.mjs';

const render = source => documentHtml(MarkdownIt, source, [], mermaidFences).html;
const fence = content => '~~~mermaid\n' + content + '\n~~~\n';
const flow = fence('flowchart LR\n    A[Start] --> B[Finish]');

test('plain Markdown and non-Mermaid code stay literal', () => {
  const source = '~~~js\n<div>Hi</div>\n~~~\n' + flow;
  const plain = documentHtml(MarkdownIt, source, []).html;
  assert.match(plain, /language-mermaid/);
  assert.doesNotMatch(plain, /<svg/);
  assert.match(render(source), /language-js">&lt;div&gt;Hi&lt;\/div&gt;/);
  assert.doesNotMatch(render(source), /language-mermaid|<div>Hi/);
  assert.equal(render('~~~mermaidx\nA\n~~~'), documentHtml(MarkdownIt, '~~~mermaidx\nA\n~~~', []).html);
});

for (const [label, definition] of [
  ['Start', 'graph LR\nA[Start] --> B'],
  ['Store', 'sequenceDiagram\nStore->>Carrier: Book pickup\nCarrier-->>Store: Tracking ID'],
  ['Delivered', 'stateDiagram-v2\n[*] --> Ready\nReady --> Delivered\nDelivered --> [*]'],
  ['Reader', 'classDiagram\nclass Reader\nReader --> Document'],
  ['INVOICE', 'erDiagram\nUSER ||--o{ INVOICE : orders'],
]) {
  test('static SVG for ' + definition.split('\n')[0], () => {
    const html = render(fence(definition));
    assert.equal(render(fence(definition)), html);
    assert.match(html, /<svg .*font-family="Inter"/);
    assert.ok(html.includes(label));
    assert.doesNotMatch(html, /@import|<style|var\(|<script|href=|color-mix/i);
  });
}

test('scope labels and marker references independently for each diagram', () => {
  const html = render(flow + '\n' + flow);
  for (const id of [1, 2]) {
    assert.ok(html.includes('id="diagram-' + id + '-arrowhead"'));
    assert.ok(html.includes('url(#diagram-' + id + '-arrowhead)'));
  }
});

test('limit diagram complexity, report the source line and offer recovery', () => {
  for (const body of ['pie\n  "Hi" : 3', 'graph LR\nclick B "http://example.org"',
    'flowchart LR\nclassDef red fill:#f00', '%%{init: {}}%%\ngraph LR\n A --> B',
    'flowchart LR\n' + 'x'.repeat(8193), 'flowchart LR\n' + 'A\n'.repeat(81)]) {
    assert.throws(() => render('# Handout\n\n' + fence(body)), /Mermaid at line 3: .*Turn off diagrams/);
  }
  assert.throws(() => render(flow.repeat(7)), /at most six/);
});

test('discard styles, event handlers and URLs, escape text and reject unprintable SVG', () => {
  const svg = body => '<svg viewBox="0 0 10 10">' + body + '</svg>';
  const html = printSvg(svg('<style>@import "bad";</style><text onload="bad()" href="bad">&lt;bad-tag&gt; &amp; OK</text>'), 3);
  assert.match(html, /&lt;bad-tag&gt; &amp; OK/);
  assert.doesNotMatch(html, /onload|href|@import|<bad-tag>/);
  for (const name of ['image', 'script', 'foreignObject', 'a', 'use']) {
    assert.throws(() => printSvg(svg('<' + name + '>x</' + name + '>'), 1));
  }
  assert.throws(() => printSvg(svg('<text fill="url(https://example.org)">x</text>'), 1));
  assert.throws(() => printSvg('<!DOCTYPE svg>' + svg('<text>x</text>'), 1));
  assert.throws(() => printSvg('<svg viewBox="0 0 3000 2000"><text>x</text></svg>', 1), /Split/);
});
