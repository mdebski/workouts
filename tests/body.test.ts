import { assert, test } from 'vitest';
import { cleanBody, dayPosition, emptyBody, mergeBody, rangeStart, readings, smooth, smoothingDays, fmtReading, fmtBodyChange, trendWindow, bodyPoints } from '../src/lib/body.ts';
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

test('smoothing: a weighted average around each step, ending on the last reading', () => {
  const e = (date: string, value: number) => ({ id: date + value, measureId: 'weight', date, value });
  const s = smooth([e('2026-01-01', 80), e('2026-01-02', 82), e('2026-01-02', 84), e('2026-01-03', 80), e('2026-02-20', 70)], 14);
  assert.equal(s[0].date, '2026-01-01');
  assert.equal(s.at(-1)!.date, '2026-02-20');
  assert.equal(s.at(-1)!.value, 70, 'nothing else near the last reading');
  assert.ok(s[0].value > 80 && s[0].value < 84, 'the start leans on its neighbours');
  assert.ok(!s.some((p) => p.date > '2026-01-12' && p.date < '2026-02-10'), 'no points across the long gap');
  assert.equal(smoothingDays(183), 14);
  assert.equal(smoothingDays(366), 28);
  assert.equal(smoothingDays(1100), 84);
});

test('averages are rounded coarser than readings', () => {
  assert.equal(fmtReading(78.754, 'kg'), '78.75 kg');
  assert.equal(fmtReading(78.754, 'kg', true), '78.8 kg');
  assert.equal(fmtReading(1903.6, 'kcal', true), '1904 kcal');
  assert.equal(fmtBodyChange(80, 80.02, 'kg', true), '');
  assert.equal(fmtBodyChange(80, 79.36, '%', true), '−0.6%');
});

test('averaging depends on how long the readings span, not on the range chosen', () => {
  const day = (d: string) => ({ date: d });
  const twoWeeks = [day('2026-11-17'), day('2026-12-01')];
  assert.equal(trendWindow('6m', twoWeeks), 0, 'six months chosen, two weeks of readings: as they are');
  assert.equal(trendWindow('all', [day('2026-08-01'), day('2026-10-31')]), 0, 'three months of readings: as they are');
  assert.equal(trendWindow('all', [day('2026-06-01'), day('2026-12-01')]), 14);
  assert.equal(trendWindow('1y', [day('2025-12-01'), day('2026-12-01')]), 28);
  assert.equal(trendWindow('3m', [day('2026-09-01'), day('2026-12-01')]), 0, '3M is never averaged');
});

test('chart points are placed by date, gaps and all', () => {
  const e = (date: string, value: number, time?: string) => ({ id: date, measureId: 'weight', date, value, ...(time ? { time } : {}) });
  const pts = bodyPoints([e('2026-01-01', 80, '06:00'), e('2026-01-02', 81, '18:00'), e('2026-01-31', 79)], 0);
  assert.deepEqual(pts.map((p) => p.x), [0.25, 1.75, 30.5]);
});
