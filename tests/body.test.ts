import { assert, test } from 'vitest';
import { cleanBody, dayPosition, emptyBody, mergeBody, rangeStart, readings } from '../src/lib/body.ts';
import { migrate } from '../src/lib/core.ts';

test('older data gets the default measures', () => {
  const d = migrate({ version: 1, programmes: [], workouts: [] });
  assert.deepEqual(d.body.measures.map((m) => m.id), ['weight', 'fat', 'bmr']);
  assert.deepEqual(d.body.entries, []);
});

test('cleaning drops broken readings and readings of unknown measures', () => {
  const b = cleanBody({
    measures: [{ id: 'weight', name: 'Weight', unit: 'kg' }],
    entries: [
      { id: 'a', measureId: 'weight', date: '2026-01-01', time: '07:30', value: 80 },
      { id: 'b', measureId: 'weight', date: 'nope', value: 80 },
      { id: 'c', measureId: 'waist', date: '2026-01-01', value: 80 },
      { id: 'd', measureId: 'weight', date: '2026-01-02', time: '25:00', value: 79 },
    ],
  });
  assert.deepEqual(b.entries, [{ id: 'a', measureId: 'weight', date: '2026-01-01', time: '07:30', value: 80 }, { id: 'd', measureId: 'weight', date: '2026-01-02', value: 79 }]);
});

test('merging matches measures by name and skips readings already here', () => {
  const here = emptyBody();
  here.entries.push({ id: 'x', measureId: 'weight', date: '2026-01-01', time: '07:00', value: 80 });
  const there = { measures: [{ id: 'w2', name: 'weight', unit: 'kg' }, { id: 'waist', name: 'Waist', unit: 'cm' }], entries: [
    { id: 'y', measureId: 'w2', date: '2026-01-01', time: '07:00', value: 80 },
    { id: 'z', measureId: 'w2', date: '2026-01-02', value: 79.5 },
    { id: 'q', measureId: 'waist', date: '2026-01-02', value: 90 },
  ] };
  assert.deepEqual(mergeBody(here, there), { measuresAdded: 1, entriesAdded: 2, entriesSkipped: 1 });
  assert.deepEqual(readings(here, 'weight').map((e) => e.value), [80, 79.5]);
  assert.deepEqual(mergeBody(here, there), { measuresAdded: 0, entriesAdded: 0, entriesSkipped: 3 }, 'twice changes nothing');
});

test('ranges and positions', () => {
  assert.equal(rangeStart('1m', '2026-03-31'), '2026-03-01');
  assert.equal(rangeStart('all', '2026-03-31'), undefined);
  assert.equal(dayPosition('2026-01-01', { date: '2026-01-03', time: '06:00' }), 2.25);
});
