// SPDX-License-Identifier: MIT
// Original scenery. No remote images, font-dependent outlines or recipient data in SVG.
export const palettes = {
  Pine: { ink: '#103f3d', accent: '#a44221', edge: '#94aba0', sky: '#e0eadd',
    sun: '#ed713e', light: '#fff7dc', far: '#94b8a3', mid: '#487f73', near: '#1c5d54', gold: '#efd195' },
  Ink: { ink: '#182f58', accent: '#91441d', edge: '#92a3bd', sky: '#e4ecf6',
    sun: '#f1a74f', light: '#fff8ec', far: '#a4b8dc', mid: '#617fc2', near: '#3c5893', gold: '#f0cd87' },
  Clay: { ink: '#502331', accent: '#984729', edge: '#ba9f91', sky: '#f8e8d4',
    sun: '#ce492b', light: '#ffedcc', far: '#d9a688', mid: '#b57757', near: '#814148', gold: '#ffd68f' },
};
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const num = n => Math.round(n * 100) / 100;
const circle = (x, y, r, fill) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const ring = (x, y, r, stroke, weight = 0.65) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${stroke}" stroke-width="${weight}"/>`;
const shape = (path, color) => `<path fill="${color}" d="${path}"/>`;
const line = (path, color, weight = 0.7) =>
  `<path d="${path}" stroke="${color}" stroke-width="${weight}" fill="none"/>`;

function star(x, y, r, count, ratio, color) {
  const path = repeat(count * 2, i => {
    const a = Math.PI * i / count;
    const d = i % 2 ? r * ratio : r;
    return `${i ? 'L' : 'M'}${num(x + Math.sin(a) * d)} ${num(y - Math.cos(a) * d)}`;
  });
  return shape(path + 'Z', color);
}

function seal(x, y, c) {
  return circle(x,y,60,c.ink) + ring(x,y,56,c.gold) + ring(x,y,53,c.gold,0.45) +
    repeat(60, i => {
      const a = i * Math.PI / 30, r = i % 5 ? 46 : 42;
      const p = n => `${num(x + n*Math.cos(a))} ${num(y + n*Math.sin(a))}`;
      return line('M'+p(r)+'L'+p(50),c.gold,i % 5 ? 0.65 : 1.35);
    }) +
    ring(x,y,38,c.gold,0.5) + star(x,y,30,8,0.31,c.gold) +
    star(x,y,36,4,0.24,c.light) + circle(x,y,6,c.ink) + circle(x,y,3,c.gold);
}

function summit(c, h) {
  const tree = (x, y, d, color) =>
    shape(`M${x} ${y}l-4 16h2l-4 11h3l-5 15h5v${d-42}h6v-${d-42}h5l-5-15h3l-4-11h2Z`, color);
  return `<rect width="200" height="${h}" fill="${c.sky}"/>` +
    repeat(5, i => line(`M0 ${20+10*i}Q75 ${68+13*i} 200 ${19+4*i}`,c.far,0.54)) +
    circle(126,132,47,c.sun) +
    shape('M0 143L19 137L59 164L88 135L96 142L117 120L143 149L154 145L200 181V335H0Z',c.far) +
    shape('M76 147L88 135L96 142L117 120L143 149L123 137L120 146L107 137L99 151L89 142Z',c.light) +
    shape('M0 159L55 109L111 185L154 195L200 165V310H0Z',c.mid) +
    shape('M12 149L55 109L111 185L73 159L63 135L48 152L55 125L36 144L32 137Z',c.light) +
    shape('M0 225L20 207L73 178L108 201L155 180L200 136V299H0Z',c.near) +
    shape('M0 184Q80 207 106 239L158 248H0Z',c.ink) +
    repeat(24,i=>tree(i*4,170+i*2-((i*7)%15),68,c.ink)) +
    shape('M200 198Q133 221 122 245L200 256Z',c.mid) +
    `<rect y="242" width="200" height="131" fill="${c.far}"/>` +
    repeat(17, i => {
      const x = 133 + (i*17)%13, radius = i*1.6 + (i*11)%13;
      return line(`M${num(x-radius)} ${245+i*4}h${num(radius*2+2)}`,c.light,1.4);
    }) +
    shape('M0 255Q86 271 112 319H0Z',c.mid) +
    shape('M200 268Q120 298 91 334H200Z',c.near) +
    repeat(24,i=>tree(i*5,272+i*2-((i*17)%29),74,c.ink)) +
    repeat(26,i=>tree(100+i*4,326-i-((i*13)%28),67,c.ink)) +
    shape(`M0 310L200 337V${h}H0Z`,c.ink) +
    repeat(6, i => line(`M0 ${h-52+i*6}C56 ${h-68+i*6} 138 ${h+5+i*5} 200 ${h-62+i*8}`,c.mid)) +
    seal(100,h-123,c);
}

function orbit(c,h) {
  return `<rect width="200" height="${h}" fill="${c.ink}"/>` +
    repeat(12,i=>ring(0,0,53+i*8,c.mid,0.8)) +
    repeat(21,i=>ring(190,258,61+i*7,c.far,0.65)) +
    repeat(11,i=>ring(0,h,26+i*9,c.mid,0.8)) +
    circle(180,257,43,c.sun) +
    star(125,80,16,4,0.17,c.gold) + star(54,289,21,4,0.2,c.light) +
    star(159,124,7,4,0.18,c.light) + circle(30,203,8,c.light) +
    seal(100,h-123,c);
}

export function illustration(art, colors, height) {
  const h = num(height);
  const svg = (w,h,inside) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${inside}</svg>`;
  return {
    scene: svg(200,h,art === 'Summit' ? summit(colors,h) : orbit(colors,h)),
    mark: svg(40,40,star(20,20,20,12,0.65,colors.ink)+star(20,20,11,4,0.32,colors.light)),
  };
}
