import { assert, test } from 'vitest';
import { findGrade, gradeAt, gradeRank, gradeSteps, gradesOf } from '../src/lib/record.ts';
import { fmtChange, fmtChartValue } from '../src/lib/charts.ts';

test('slash grades sit between their neighbours, only where they are used', () => {
  const r = gradesOf('route');
  assert.deepEqual(r.slice(r.indexOf('5c'), r.indexOf('7b') + 1), [
    '5c', '5c/6a', '6a', '6a/+', '6a+', '6a+/b', '6b', '6b/+', '6b+', '6b+/c', '6c', '6c/+', '6c+', '6c+/7a', '7a', '7a/+', '7a+', '7a+/b', '7b',
  ]);
  assert.ok(r.includes('8b+/c') && !r.includes('8c/+'), 'up to 8b+/c');
  assert.ok(!r.includes('5b/c') && !r.includes('5b/5c'), 'not below 5c');
  const b = gradesOf('boulder');
  assert.deepEqual(b.slice(b.indexOf('V0'), b.indexOf('V2') + 1), ['V0', 'V0+', 'V1', 'V1+', 'V2']);
  assert.ok(b.includes('V8+') && !b.includes('V9+') && !b.includes('VB+'));
  assert.ok(!b.some((g) => g.includes('/')), 'no slashes on the V scale');
});

test('whole grades keep their places; slash grades are halfway', () => {
  assert.equal(gradeRank('route', '6a'), 7, 'unchanged, so saved grades compare as before');
  assert.equal(gradeRank('route', '7a/+'), 13.5);
  assert.equal(gradeRank('route', '6c+/7a'), 12.5);
  assert.equal(gradeRank('boulder', 'V3+'), 4.5);
  assert.equal(gradeRank('boulder', 'V3/4'), 4.5, 'saved the other way, still understood');
  assert.equal(fmtChartValue('boulder', 6.5), 'V5+');
  assert.equal(gradeRank('route', '7a/b'), -1);
  assert.equal(gradeAt('route', 13.5), '7a/+');
  assert.equal(gradeAt('route', 13), '7a');
  assert.equal(fmtChartValue('route', 12.5), '6c+/7a');
});

test('typed either way', () => {
  assert.equal(findGrade('route', '7A/+'), '7a/+');
  assert.equal(findGrade('route', '7a/7a+'), '7a/+');
  assert.equal(findGrade('route', '6b+/6c'), '6b+/c');
  assert.equal(findGrade('route', '6c+/7a'), '6c+/7a');
  assert.equal(findGrade('boulder', 'v5+'), 'V5+');
  assert.equal(findGrade('boulder', 'v3/v4'), 'V3+');
  assert.equal(findGrade('boulder', 'V3/4'), 'V3+');
  assert.equal(findGrade('route', '6a/6c'), undefined, 'not neighbours');
  assert.equal(findGrade('route', '8c/8c+'), undefined, 'outside the range offered');
});

test('half grades in words', () => {
  assert.equal(gradeSteps(0.5), 'half a grade');
  assert.equal(gradeSteps(-1), '1 grade');
  assert.equal(gradeSteps(1.5), '1½ grades');
  assert.equal(fmtChange('route', 13, 13.5), '+half a grade');
  assert.equal(fmtChange('boulder', 3, 4), '+1 grade');
});
