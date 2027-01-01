export const slots = [
  { time: '10:00', choices: [
    { title: 'Two-color risograph', room: 'Ink Lab', host: 'Celeste Mora' },
    { title: 'Paper marbling', room: 'Studio B', host: 'Naomi Reyes' }
  ] },
  { time: '11:30', choices: [
    { title: 'Letterpress basics', room: 'Press Hall', host: 'Jules Park' },
    { title: 'A zine in eight folds', room: 'Bindery', host: 'Marie Ho' }
  ] },
  { time: '14:00', choices: [
    { title: 'Posters in motion', room: 'Studio B', host: 'Robin Bell' },
    { title: 'Carve a linocut', room: 'Ink Lab', host: 'Avery Reed' }
  ] },
  { time: '16:00', choices: [
    { title: 'Hand-bound books', room: 'Bindery', host: 'Leo Chan' },
    { title: 'Screen print a tote', room: 'Press Hall', host: 'Rosa Marin' }
  ] }
] as const;

export type Program = { name: string; color: 'blue' | 'red'; picks: number[] };

export function initial(): Program {
  return { name: 'Maya Chen', color: 'blue', picks: [0, 1, 0, 1] };
}

// Only accept bounded fields. Session text and assets belong to the app.
export function parseProgram(input: unknown): Program | null {
  if (!input || typeof input !== 'object' || Object.keys(input).length !== 3) return null;
  const { name, color, picks } = input as Record<string, unknown>;
  if (typeof name !== 'string' || name.length > 28 || !name.trim()
    || /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(name)
    || (color !== 'blue' && color !== 'red')
    || !Array.isArray(picks) || picks.length !== slots.length
    || !slots.every((slot, i) => Number.isInteger(picks[i]) && picks[i] >= 0 && picks[i] < slot.choices.length)
  ) return null;
  return { name: name.trim(), color, picks: [...picks] };
}
