// SPDX-License-Identifier: MIT
// Use the parser's source positions. A '#' inside a fence or a blockquote
// must never terminate a printable section.
export function outline(tokens) {
  const sections = [], open = [];
  const used = new Set(), counts = new Map();
  for (const [index, token] of tokens.entries()) {
    if (token.type !== 'heading_open' || token.level !== 0) continue;
    const depth = Number(token.tag[1]);
    const start = token.map[0];
    // An empty anchor immediately before a heading labels the next section.
    // Exclude it from the previous excerpt while leaving the full file intact.
    const before = tokens[index - 2];
    const end = before?.type === 'inline' && before.map &&
      /^<a (?:id|name)=["'][\w.-]+["']><\/a>$/i.test(before.content)
      ? before.map[0] : start;
    while (open.length && open.at(-1).depth >= depth) open.pop().end = end;
    const title = (tokens[index + 1].children ?? [])
      .filter(child => child.type === 'text' || child.type === 'code_inline')
      .map(child => child.content).join('').replace(/\s+/gu, ' ').trim().slice(0, 120);
    if (!title || sections.length >= 500) continue;
    const stem = title.toLowerCase().replace(/[^\p{Letter}\p{Number}_ -]/gu, '').trim().replace(/ +/g, '-') || 'section';
    let id = stem;
    let n = counts.get(stem) ?? 0;
    while (used.has(id)) id = stem + '-' + (++n);
    counts.set(stem, n);
    used.add(id);
    const section = { id, title, depth, start };
    sections.push(section);
    open.push(section);
  }
  return sections;
}
