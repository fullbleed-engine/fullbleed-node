// SPDX-License-Identifier: MIT
import type { GridColDef } from '@mui/x-data-grid';

// Fictional field log. The raw inputs and the observer code stay off the report.
const birds = [
  'Black oystercatcher', 'Sanderling', 'Long-billed curlew', 'Snowy plover',
  'Whimbrel', 'Western sandpiper', 'Ruddy turnstone', 'Marbled godwit',
  'Short-billed dowitcher', 'Dunlin', 'Spotted sandpiper', 'Willet',
];
const sites = ['North Jetty', 'Salt Marsh', 'East Beach', 'Outer Spit'];
export const observations = Array.from({ length: 48 }, (_, index) => ({
  id: 'WB-' + String(index + 1).padStart(3, '0'),
  species: birds[index % birds.length],
  station: sites[(index + Math.floor(index / birds.length)) % sites.length],
  adults: 2 + (index * 17 + 7) % 47,
  juveniles: index % 6,
  observer: ['Jo', 'Mia', 'Kai', 'Bo'][index % 4],
}));

type Observation = typeof observations[number];
export const columns: GridColDef<Observation>[] = [
  { field: 'id', headerName: 'Log', width: 91, hideable: false },
  { field: 'species', headerName: 'Species', minWidth: 190, flex: 1 },
  { field: 'station', headerName: 'Station', minWidth: 114, flex: 0.6 },
  { field: 'count', headerName: 'Count', type: 'number', width: 102,
    valueGetter: (_, row) => row.adults + row.juveniles,
    valueFormatter: (n: number) => n + ' birds' },
  { field: 'observer', headerName: 'Observer', width: 105, disableExport: true },
];
