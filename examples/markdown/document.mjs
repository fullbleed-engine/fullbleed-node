// SPDX-License-Identifier: MIT
// Shared by the web worker and exported Node projects. Markdown never enters the page DOM.
export function documentHtml(MarkdownIt, source, pictures, ...plugins) {
  const md = new MarkdownIt({ html: false, linkify: false, typographer: false });
  for (const plugin of plugins) if (plugin) md.use(plugin);
  const files = new Map(pictures.map(({ name, path }) => [name, path]));
  const used = new Set();
  let skipped = 0;

  // In tight lists Markdown hides the paragraph tags. Keep a single text
  // container so nested emphasis and code share the list item's line, while
  // nested lists and loose paragraphs retain their own block spacing.
  for (const [rule, tag] of [['paragraph_open', '<div>'], ['paragraph_close', '</div>\n']]) {
    md.renderer.rules[rule] = (tokens, i, options, _env, renderer) =>
      tokens[i].hidden ? tag : renderer.renderToken(tokens, i, options);
  }

  // Render the printed label. Do not fetch link targets or embed remote images.
  md.renderer.rules.link_open = () => '';
  md.renderer.rules.link_close = () => '';
  md.renderer.rules.image = (tokens, i) => {
    const token = tokens[i];
    const alt = md.utils.escapeHtml(token.content || 'Image');
    let src = token.attrGet('src');
    try { src = decodeURIComponent(src); } catch { src = ''; }
    const path = files.get(src.replace(/^\.\//, ''));
    if (!path || !/^images\/[0-9]+\.(png|jpg)$/.test(path)) {
      skipped++;
      return '<em>[' + alt + ']</em>';
    }
    used.add(path);
    return '<img src="assets/' + path + '" alt="' + alt + '">';
  };

  const fragment = md.render(source);
  return {
    html: '<!doctype html><html><body>' + fragment + '</body></html>',
    skipped,
    used: [...used],
  };
}
