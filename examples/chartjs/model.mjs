// SPDX-License-Identifier: MIT
export const sample = {
  name: 'Bayline Ferry', title: 'Passenger traffic', start: '2026-06-08',
  series: ['Island', 'City'],
  rows: [[621, 452], [703, 491], [824, 513], [783, 506], [935, 617], [1230, 694], [1048, 631]],
};

const sum = list => list.reduce((total, n) => total + n, 0);
const nf = new Intl.NumberFormat('en-US');
export const format = value => nf.format(value);

function count(text) {
  if (!/^\d{1,4}$/.test(text)) throw Error('Enter whole counts from 0 through 9,999.');
  return Number(text);
}

// Accept only a 7 by 2 block. Do not partially apply invalid clipboard data.
export function parseWeek(clipboard) {
  const lines = clipboard.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
  if (lines.length !== 7) throw Error('Copy seven rows of two counts. Leave out the headers.');
  return lines.map(line => {
    const values = line.split('\t');
    if (values.length !== 2) throw Error('Copy two adjacent spreadsheet columns for the full week.');
    return values.map(value => count(value.trim()));
  });
}

export function period(start) {
  const date = new Date(start + 'T00:00:00Z');
  if (!/^(?:19|20)\d\d-\d\d-\d\d$/.test(start) ||
      !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== start) {
    throw Error('Choose a valid start date from 1900 to 2099.');
  }
  const dates = Array.from({ length: 7 }, (_, i) => new Date(+date + i * 86400000));
  const day = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return { days: dates.map(d => day.format(d)), range: month.format(dates[0]) + ' – ' + month.format(dates[6]) };
}

export function report({ name, title, start, series, rows }) {
  for (const [value, limit, label] of [[name, 24, 'name'], [title, 25, 'title'], ...series.map(n => [n, 8, 'column label'])]) {
    if (!value.trim() || value.trim().length > limit) throw Error('Enter a ' + label + ' of up to ' + limit + ' characters.');
  }
  const labels = series.map(s => s.trim());
  if (new Set([...labels, 'Total'].map(s => s.toLowerCase())).size !== 3) {
    throw Error('Use distinct column names. Total is reserved for the sum.');
  }
  const { days, range } = period(start);
  const columns = labels.map((_, i) => rows.map(row => count(String(row[i]))));
  const totals = days.map((_, i) => columns[0][i] + columns[1][i]);
  const total = sum(totals);
  const busiest = days.filter((_, i) => totals[i] === Math.max(...totals));
  const peak = !total ? 'None' : busiest.length === 1 ? busiest[0] : 'Tie';
  const weekend = sum(totals.filter((_, i) => days[i] === 'Sun' || days[i] === 'Sat'));
  const note = total
    ? labels[0] + ' contributed ' + format(sum(columns[0])) + ' and ' + labels[1] + ' contributed ' + format(sum(columns[1]))
      + '. Saturday and Sunday accounted for ' + format(weekend) + ' of the weekly total (' + Math.round(weekend / total * 100) + '%).'
    : 'All fourteen counts were zero this week.';
  return { name: name.trim(), title: title.trim(), start, labels, days, range, columns, totals, total,
    average: Math.round(total / 7), peak, note };
}
