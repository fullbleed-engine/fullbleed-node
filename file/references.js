// SPDX-License-Identifier: MIT
import { parse } from 'parse5';
import { tokenizer, TokenType as T } from '@csstools/css-tokenizer';

// Offsets let us keep the author's original HTML and CSS, including comments,
// whitespace, escapes and strings. No DOM, page scripts or resource fetching.
export function htmlReferences(source) {
  const stack = [parse(source, { sourceCodeLocationInfo: true })];
  const refs = new Map();
  function add(location, kind, value) {
    if (!location) return;
    const { startOffset: start, endOffset: end } = location;
    refs.set(start, { start, end, kind, value });
    if (refs.size > 4096) throw new Error('Too many asset references in the document.');
  }
  while (stack.length) {
    const node = stack.pop();
    if (node.childNodes) for (const child of node.childNodes) stack.push(child);
    const loc = node.sourceCodeLocation;
    if (!loc || !node.attrs || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') continue;
    const attr = key => node.attrs.find(a => a.name === key)?.value;
    const tag = node.tagName;
    if (tag === 'base' && attr('href') !== undefined) {
      throw new Error('Remove <base href> and use paths relative to the HTML file.');
    }
    if (tag === 'style' || (tag === 'link' && attr('rel')?.toLowerCase().split(/\s+/).includes('stylesheet'))) {
      const media = attr('media')?.trim().toLowerCase();
      const skip = attr('disabled') !== undefined || attr('rel')?.toLowerCase().split(/\s+/).includes('alternate')
        || (attr('type') && attr('type').trim().toLowerCase() !== 'text/css');
      if (skip || media === 'screen') add(loc, 'skip');
      else if (media && !['print', 'all'].includes(media)) {
        throw new Error('Use media="print", "all", or "screen" on stylesheets.');
      } else if (tag === 'style') {
        if (!loc.endTag) throw new Error('Close the <style> element.');
        add(loc, 'style', source.slice(loc.startTag.endOffset, loc.endTag.startOffset));
      } else add(loc, 'link', attr('href'));
      continue;
    }
    if (tag === 'img') {
      const src = attr('src');
      if (!src && attr('srcset')) throw new Error('Add a local src to the image for print.');
      if (src !== undefined) add(loc.attrs?.src, 'image', src);
    }
    if (attr('style') !== undefined) add(loc.attrs?.style, 'inline', attr('style'));
  }
  return [...refs.values()].sort((a, b) => a.start - b.start);
}

export function* cssReferences(css) {
  const stream = tokenizer({ css }, { onParseError() { throw new Error('Invalid CSS in local template.'); } });
  function next() {
    let token;
    do { token = stream.nextToken(); } while (token[0] === T.Comment || token[0] === T.Whitespace);
    return token;
  }
  while (!stream.endOfFile()) {
    let token = next();
    const start = token[2];
    const include = token[0] === T.AtKeyword && token[4].value.toLowerCase() === 'import';
    if (include) token = next();
    let value;
    if (token[0] === T.URL || (include && token[0] === T.String)) {
      value = token[4].value;
    } else if (token[0] === T.Function && token[4].value.toLowerCase() === 'url') {
      const argument = next();
      token = next();
      if (argument[0] !== T.String || token[0] !== T.CloseParen) throw new Error('Expected a URL in CSS.');
      value = argument[4].value;
    } else if (include) throw new Error('Expected a stylesheet path after @import.');
    else continue;

    // Do not alter in-document SVG references or inline data URLs.
    if (!include && /^(?:data:|#)/i.test(value.trim())) continue;
    if (include) {
      token = next();
      let media = 'all';
      if (token[0] === T.Ident) {
        media = token[4].value.toLowerCase();
        token = next();
      }
      if (![T.Semicolon, T.EOF].includes(token[0]) || !['print', 'all', 'screen'].includes(media)) {
        throw new Error('Use a simple @import with optional print, all or screen media.');
      }
      yield { start, end: token[0] === T.EOF ? css.length : token[3] + 1, kind: media === 'screen' ? 'skip' : 'link', value };
    } else yield { start, end: token[3] + 1, kind: 'url', value };
  }
}
