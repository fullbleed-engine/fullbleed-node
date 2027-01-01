import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProgram, initial, slots } from '../src/lib/program.ts';

test('the defaults cover every slot, and selections are copied', () => {
  const form = initial();
  const selection = parseProgram(form);
  assert.ok(selection);
  assert.equal(selection.picks.length, slots.length);
  assert.notEqual(selection.picks, form.picks);
  assert.deepEqual(selection, form);
  assert.deepEqual(parseProgram({ ...form, color: 'red', picks: [1, 0, 1, 0] }),
    { name: 'Maya Chen', color: 'red', picks: [1, 0, 1, 0] });
});

test('keep names as text for Svelte to escape', () => {
  assert.equal(parseProgram({ ...initial(), name: '  Ana & Zoë <3 ' })?.name, 'Ana & Zoë <3');
  assert.equal(parseProgram({ ...initial(), name: 'W'.repeat(28) })?.name.length, 28);
});

test('reject incomplete, out of bounds or unexpected inputs', () => {
  for (const value of [null, undefined, true, [], {}, 'x', ...[
    { name: '' }, { name: '   ' }, { name: '\nA' }, { name: 'A\u202eB' }, { name: 'A\ud800' },
    { name: 'W'.repeat(29) }, { name: 2 }, { color: 'other' }, { html: '<br>' },
    { picks: {} }, { picks: [0, 0] }, { picks: [1, 0, 0, 1, 0] }, { picks: Array(4) },
    ...[-1, 2, 1.2, '1', null, undefined, true].map((item) => ({ picks: [0, item, 0, 0] }))
  ].map((patch) => ({ ...initial(), ...patch }))]) {
    assert.equal(parseProgram(value), null);
  }
});
