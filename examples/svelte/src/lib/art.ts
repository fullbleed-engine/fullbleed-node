import type { Program } from './program';

// The two palettes use the same printing plates. All SVG markup is local.
export function poster(color: Program['color']) {
  const [ink, paper, spot] = color === 'blue'
    ? ['#2424bb', '#efeeff', '#dbfa61']
    : ['#bf3217', '#ffe9d8', '#ffb7cd'];
  const cutouts = Array.from({ length: 11 }, (_, i) =>
    `<circle cx="119" cy="112" r="${110 - i * 10}" fill="${i % 2 ? ink : spot}"/>`
  ).join('');
  const petals = Array.from({ length: 16 }, (_, i) =>
    `<ellipse cx="350" cy="62" rx="14" ry="60" transform="rotate(${i * 22.5} 350 112)" fill="${paper}"/>`
  ).join('');
  const bars = Array.from({ length: 7 }, (_, i) =>
    `<path d="M${456 + i * 24} 224 l96 -224 h12 l-96 224z" fill="${ink}"/>`
  ).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="224" viewBox="0 0 600 224">
    <rect width="600" height="224" fill="${ink}"/>
    ${cutouts}${petals}
    <circle cx="350" cy="112" r="37" fill="${spot}"/>
    <circle cx="350" cy="112" r="14" fill="${ink}"/>
    <path d="M432 224 528 0H600V224z" fill="${spot}"/>
    ${bars}
  </svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
}
