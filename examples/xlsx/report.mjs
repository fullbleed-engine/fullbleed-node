// SPDX-License-Identifier: MIT
export function report(prepareTable, data, settings) {
  const { columns, title, sheet, paper, orientation, theme } = settings;
  const { rows, numeric } = data;
  const label = title.trim() === sheet ? '' : `${sheet}   /   `;
  const subtitle = `${label}${rows.length} ${rows.length === 1 ? 'record' : 'records'}`;
  const accents = { field: '#b94a23', studio: '#5544ac', ink: '#222222' };
  return prepareTable(rows, {
    title, subtitle, theme, paper, orientation,
    columns: columns.map(({ letter, header }, i) => ({
      header: header || `Column ${letter}`, align: i && numeric[i] ? 'right' : 'left',
    })),
    css: `.fb-heading { border-top: 4pt solid ${accents[theme]}; padding: 14pt 0 20pt }
          .fb-title { font-size: 29pt; line-height: 35pt }
          .fb-subtitle { font-size: 9pt; font-weight: 600 }
          th { font-size: 9pt; padding: 8pt 6pt }
          td { font-size: 9pt; padding: 7pt 6pt }
          td.fb-col-1 { font-variant-numeric: tabular-nums }`,
  });
}
