// SPDX-License-Identifier: MIT
export const certificate = { person: 'Marin Ellis', course: 'Type & Identity', palette: 'Cypress' };
export const paper = '@page { size: 10in 6.75in; margin: 0 }';
export const palettes = {
  Cypress: { band: 'bg-[#113f35]', label: 'text-[#113f35]', ink: '#113f35', paper: '#e5edaf' },
  Cobalt: { band: 'bg-[#233d98]', label: 'text-[#233d98]', ink: '#233d98', paper: '#ffbd95' },
};

// Build a seal from SVG paths so the ornament stays sharp on paper.
function Seal({ ink, paper }) {
  return <svg width="256" height="256" viewBox="0 0 256 256" aria-hidden="true">
    {Array.from({ length: 36 }, (_, i) =>
      <ellipse key={i} cx="128" cy="128" rx="119" ry="59" fill="none" stroke={paper}
        strokeWidth="1" transform={`rotate(${i * 5} 128 128)`} />)}
    <circle cx="128" cy="128" r="50" fill={paper} />
    <path fill={ink} d="M100 102h56v12h-40v10h30v12h-30v20h-16Z" />
  </svg>;
}

function size(person) {
  const width = [...person].reduce((n, c) => n + (/[MW]/.test(c) ? 1.1 : /[a-z ]/.test(c) ? 0.62 : 0.8), 0);
  if (width > 20) return 'text-[19px]';
  if (width > 16) return 'text-[26px]';
  if (width > 12) return 'text-[32px]';
  if (width > 8) return 'text-[44px]';
  return 'text-[68px]';
}

export function Certificate({ person, course, palette, printRef }) {
  const colors = palettes[palette];
  const small = 'text-[12px] tracking-[2px] font-bold';
  return <article ref={printRef} className={`relative h-[648px] bg-[#faf6ed] font-sans ${colors.label}`}>
    <div className="absolute top-0 right-0 print:hidden">Screen proof</div>
    <div className={`absolute right-0 top-0 w-[304px] h-[648px] text-white ${colors.band}`}>
      <div className={`absolute left-10 top-12 ${small}`}>CLASS OF 2027</div>
      <div className="absolute left-6 top-[188px]"><Seal {...colors} /></div>
      <div className="absolute bottom-12 left-10">
        <div className={small}>SERIES &nbsp; / &nbsp; 04</div>
        <div className="font-serif text-3xl mt-2">Design studies</div>
      </div>
    </div>
    <div className="absolute left-14 top-10">
      <div className="font-serif text-[38px]">Forma</div>
      <div className={small}>SCHOOL OF DESIGN</div>
    </div>
    <div className={`absolute left-14 top-[185px] ${small}`}>CERTIFICATE OF COMPLETION</div>
    <div className={`absolute left-14 top-[228px] font-serif ${size(person)}`}>{person}</div>
    <div className={`absolute left-14 top-[330px] h-[2px] w-[544px] ${colors.band}`} />
    <div className="absolute left-14 top-[366px]">
      <div className="text-lg">Completed the studio course in</div>
      <div className="font-serif text-[35px] mt-2">{course}</div>
    </div>
    <div className="absolute left-14 top-[540px]">
      <div className={small}>ISSUED</div>
      <div className="text-lg mt-2">14 June 2027</div>
    </div>
    <div className="absolute left-[356px] top-[540px]">
      <div className={small}>STUDIO DIRECTOR</div>
      <div className="font-serif italic text-2xl mt-1">Jules Arlen</div>
    </div>
  </article>;
}
