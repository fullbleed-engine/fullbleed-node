// SPDX-License-Identifier: MIT
// Shared authored fixtures; expected geometry lives independently in JSON.
export function pageStyleDocument(fixture, ui, explicitPageRule = false) {
  const { Document, Paragraph, Box } = ui;
  const marker = () => Box({ className: 'margin-marker', 'aria-hidden': true });
  const children = [marker()];
  if (fixture.flowRows) {
    for (let i = 1; i <= fixture.flowRows; i++) children.push(
      Paragraph({ className: 'flow-row' }, `ROW ${String(i).padStart(2, '0')}`));
  } else children.push(Paragraph(`PAGE 1 / ${fixture.name}`));
  if (fixture.forceSecondPage) children.push(Box({ style: { breakBefore: 'page' } },
    marker(), Paragraph(`PAGE 2 / ${fixture.name}`)));
  const styles = [explicitPageRule && { '@page': fixture.pageStyle }, {
    body: { margin: 0, fontFamily: 'Inter', fontSize: '10pt', lineHeight: 1.2 },
    p: { margin: 0 },
    '.margin-marker': { height: '2pt', width: '100%', background: '#d9312a' },
    '.flow-row': { height: '12pt', lineHeight: '12pt', fontSize: '9pt' },
  }, fixture.styles];
  return Document({ title: `Page styles / ${fixture.name}`, styles,
    ...(explicitPageRule ? {} : { pageStyle: fixture.pageStyle }),
    ...(fixture.includeComponentStyles === undefined ? {} : { includeComponentStyles: fixture.includeComponentStyles }),
  }, children);
}
