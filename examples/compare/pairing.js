// SPDX-License-Identifier: MIT
// Use small previews only for choosing pairs. Every pair, including an
// apparent exact match, still goes through the full-resolution pixel test.
export const edge = 128;

// Compare ink rather than the background. A wide white margin must not
// make two unrelated paragraphs look alike.
function distance(a, b) {
  let difference = 0, ink = 0;
  for (let i = 0; i < a.length; i += 4) {
    for (let j = i; j < i + 3; j++) {
      difference += Math.abs(a[j] - b[j]);
      ink += 255 - Math.min(a[j], b[j]);
    }
  }
  // Treat less than 20% shared ink as unrelated. Tiny accidental overlaps
  // should not decide which page an entirely new document replaces.
  return ink ? Math.min(1000, Math.round(1250 * difference / ink)) : 0;
}

// Minimum cost, order-preserving alignment of the remaining page sequences.
// A replacement (at most 1000) is cheaper than two gaps (1440). Evidence
// from surrounding pages can still justify a deletion and an insertion.
// Prefer fewer gaps, then earlier pairs, when repeated pages give equal costs.
export function align(originals, revisions) {
  const n = originals.length, m = revisions.length;
  const best = Array.from({ length: n + 1 }, () => Array(m + 1));
  best[n][m] = { cost: 0, gaps: 0 };
  for (let i = n; i >= 0; i--) {
    for (let j = m; j >= 0; j--) {
      function consider(di, dj, penalty) {
        const tail = best[i + di][j + dj];
        const cost = penalty + tail.cost;
        const gaps = tail.gaps + Number(di !== dj);
        const plan = best[i][j];
        if (!plan || cost < plan.cost || (cost === plan.cost && gaps < plan.gaps)) {
          best[i][j] = { cost, gaps, di, dj };
        }
      }
      if (i < n && j < m) consider(1, 1, distance(originals[i], revisions[j]));
      if (i < n) consider(1, 0, 720);
      if (j < m) consider(0, 1, 720);
    }
  }
  const pairs = [];
  for (let i = 0, j = 0; i < n || j < m;) {
    const { di, dj } = best[i][j];
    pairs.push({ number: pairs.length + 1, originalPage: di ? i + 1 : null, revisionPage: dj ? j + 1 : null });
    i += di;
    j += dj;
  }
  return pairs;
}

export function byNumber(a, b) {
  return Array.from({ length: Math.max(a, b) }, (_, i) => ({
    number: i + 1, originalPage: i < a ? i + 1 : null, revisionPage: i < b ? i + 1 : null,
  }));
}

export function pageLabel({ originalPage: a, revisionPage: b }) {
  if (a === b) return `Page ${a}`;
  if (a === null) return `B · Page ${b}`;
  if (b === null) return `A · Page ${a}`;
  return `A${a} → B${b}`;
}
