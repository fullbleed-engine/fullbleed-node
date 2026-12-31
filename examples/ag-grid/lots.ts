// SPDX-License-Identifier: MIT
// Fictional wholesale orders. Money is stored in cents.
const fruit = [
  ['Mandarin', '#fb8c24', 2400], ['Lime', '#8eb431', 1850], ['Grapefruit', '#e95659', 2700],
  ['Lemon', '#f4c438', 2150], ['Pomelo', '#8ea56a', 2925], ['Blood orange', '#b8492d', 3250],
] as const;
const stores = [
  ['Dockside', 'Harbor'], ['Fig & Fern', 'Old Town'], ['Birch Café', 'Parkside'],
  ['The Wharf', 'Harbor'], ['Market Hall', 'Old Town'], ['Linden', 'Parkside'],
  ['Pier Nine', 'Harbor'], ['Vega Foods', 'Old Town'], ['Greenway', 'Parkside'],
] as const;
export const lots = Array.from({ length: 60 }, (_, i) => {
  const [variety, color, price] = fruit[(i * 5 + Math.floor(i / 9)) % fruit.length];
  const [store, route] = stores[(i * 7) % stores.length];
  const crates = 4 + ((i * 13 + 11) % 31);
  return { lot: 'L-' + (101 + i), variety, color, price, store, route, crates, bay: 'B-' + (10 + i % 7) };
});
export type Lot = (typeof lots)[number];
