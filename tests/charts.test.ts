import { assert, test } from 'vitest';
import { chartSeries, fmtChange, fmtChartValue, niceTicks, trends } from '../src/lib/charts.ts';
import type { Exercise, Workout } from '../src/lib/types.ts';

const squat: Exercise = { id: 'sq', name: 'Squat', type: 'reps', sets: 3, reps: 5, record: ['weight', 'weight', 'note'] };
const climb: Exercise = { id: 'cl', name: 'Climb', type: 'activity', record: ['route'] };
const w = (date: string, results: Workout['results'], items = [squat, climb]): Workout =>
  ({ id: date, name: 'W', emoji: '', date, items, results });

test('one series per plottable value, skipping notes and blanks', () => {
  const done = [
    w('2026-01-01', { sq: { setsDone: 3, values: [60, 20, 'ok'] }, cl: { setsDone: 1, values: ['6a'] } }),
    w('2026-01-08', { sq: { setsDone: 3, values: [65, null, null] }, cl: { setsDone: 1, values: ['nope'] } }),
    w('2026-01-15', { cl: { setsDone: 1, values: ['6b+'] } }),
  ];
  const s = chartSeries([squat, climb], done);
  assert.deepEqual(s.map((x) => [x.key, x.label, x.points.map((p) => p.value)]), [
    ['sq:weight:0', 'Weight 1', [60, 65]],
    ['sq:weight:1', 'Weight 2', [20]],
    ['cl:route:0', 'Route grade', [7, 10]],
  ]);
});

test('each workout is one step along the axis, and missed ones leave a gap', () => {
  const done = [
    w('2026-01-01', { sq: { setsDone: 3, values: [60] } }),
    w('2026-01-02', {}),
    w('2026-03-01', { sq: { setsDone: 3, values: [65] } }),
    w('2026-03-02', { sq: { setsDone: 3, values: [70] } }),
  ];
  const [s] = chartSeries([squat], done);
  assert.deepEqual(s.points.map((p) => [p.date, p.slot]), [['2026-01-01', 0], ['2026-03-01', 2], ['2026-03-02', 3]]);
});

test('nothing recorded, no series', () => {
  assert.deepEqual(chartSeries([squat], [w('2026-01-01', { sq: { setsDone: 3 } })]), []);
});

test('formatting values and changes', () => {
  assert.equal(fmtChartValue('weight', 42.5), '42.5 kg');
  assert.equal(fmtChartValue('time', 90), '1min 30s');
  assert.equal(fmtChartValue('route', 7), '6a');
  assert.equal(fmtChange('weight', 60, 67.5), '+7.5 kg');
  assert.equal(fmtChange('time', 90, 60), '−30s');
  assert.equal(fmtChange('boulder', 3, 4), '+1 grade');
  assert.equal(fmtChange('count', 5, 5), '');
});

test('nice ticks cover the range', () => {
  assert.deepEqual(niceTicks('weight', 61, 78).ticks, [60, 65, 70, 75, 80]);
  assert.deepEqual(niceTicks('time', 50, 170).ticks, [30, 60, 90, 120, 150, 180]);
  const flat = niceTicks('weight', 40, 40);
  assert.ok(flat.lo < 40 && flat.hi > 40);
});

test('trends: up or down since the last recorded value, nothing when unchanged or mixed', () => {
  const two: Exercise = { id: 'tw', name: 'Two', type: 'reps', sets: 3, reps: 5, record: ['weight', 'weight'] };
  const t = (date: string, a: number | null, b: number | null) => w(date, { tw: { setsDone: 3, values: [a, b] } }, [two]);
  const done = [t('2026-01-01', 10, 20), t('2026-01-02', 12, 20), t('2026-01-03', 12, 20), t('2026-01-04', 11, null), t('2026-01-05', 12, 18), t('2026-01-06', null, 16)];
  assert.deepEqual([...trends(chartSeries([two], done))], [['tw:2026-01-02', 'up'], ['tw:2026-01-04', 'down'], ['tw:2026-01-06', 'down']]);
});
