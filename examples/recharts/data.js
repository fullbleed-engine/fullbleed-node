// SPDX-License-Identifier: MIT
export const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
export const stations = [
  {
    name: 'Bay Trail',
    current: [1250, 1520, 2440, 3080, 3890, 4340, 4620, 4910, 4080, 3380, 2150, 1630],
    previous: [1100, 1300, 1770, 2700, 3090, 3800, 4260, 3790, 3290, 2970, 2380, 1480],
  },
  {
    name: 'Canal Path',
    current: [2390, 2680, 3040, 3750, 3450, 2880, 2100, 2460, 3400, 3010, 2370, 2180],
    previous: [2010, 2210, 3110, 3280, 3680, 3300, 3350, 3190, 3510, 2890, 2770, 2350],
  },
  {
    name: 'Park Loop',
    current: [780, 930, 1080, 2170, 2960, 3460, 3150, 3040, 2300, 1830, 1420, 980],
    previous: [580, 760, 1330, 1800, 2160, 2830, 3020, 2470, 2100, 1280, 1020, 870],
  },
];

export function series(station, values) {
  if (values.length !== 12 || values.some(v => !/^\d{1,4}$/.test(v))) return null;
  return months.map((month, i) => ({ month, current: Number(values[i]), previous: station.previous[i] }));
}
