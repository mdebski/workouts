import { assert, test } from 'vitest';
import { bodyFrom, parseBodyTable, parseWhen } from '../src/lib/bodyImport.ts';

// Made-up readings, laid out like a smart scale's export.
const CSV = [
  'Date,BMI,Weight,Lean body mass,Body fat (%),Body water (%),BMR',
  '"2025/3/2 07:05",22.0,70.00kg,60.0kg,14.0%,60.0%,1700kcal',
  '"2025/2/28 21:40",22.1,70.50kg,60.1kg,14.5%,59.5%,1705kcal',
  '"not a date",1,2kg,3kg,4%,5%,6kcal',
  '"2025/2/27 07:00",22.2,71.00kg,,0.0%,,1710kcal',
].join('\n');

test('reads dates in the usual shapes', () => {
  assert.deepEqual(parseWhen('2025/3/2 07:05'), { date: '2025-03-02', time: '07:05' });
  assert.deepEqual(parseWhen('2025-03-02T7:05:00'), { date: '2025-03-02', time: '07:05' });
  assert.deepEqual(parseWhen('02.03.2025'), { date: '2025-03-02' });
  assert.equal(parseWhen('2025-02-30'), undefined);
});

test('a scale export: every column found, with units, the usual three ticked', () => {
  const p = parseBodyTable(CSV);
  assert.equal(p.skippedRows, 1);
  assert.deepEqual(p.columns.map((c) => [c.heading, c.measureId, c.name, c.unit, c.count, c.wanted]), [
    ['BMI', 'm-bmi', 'BMI', '', 3, false],
    ['Weight', 'weight', 'Weight', 'kg', 3, true],
    ['Lean body mass', 'm-lean-body-mass', 'Lean body mass', 'kg', 2, false],
    ['Body fat (%)', 'fat', 'Body fat', '%', 2, true],
    ['Body water (%)', 'm-body-water', 'Body water', '%', 2, false],
    ['BMR', 'bmr', 'BMR', 'kcal', 3, true],
  ]);
  const b = bodyFrom(p, (c) => c.wanted);
  assert.deepEqual(b.measures.map((m) => m.id), ['weight', 'fat', 'bmr']);
  const fat = b.entries.filter((e) => e.measureId === 'fat');
  assert.deepEqual(fat.map((e) => [e.date, e.time, e.value]), [['2025-03-02', '07:05', 14], ['2025-02-28', '21:40', 14.5]], 'a zero is no reading');
});

test('columns for measures kept here are ticked and go into them', () => {
  const p = parseBodyTable(CSV, [{ id: 'abc', name: 'Body water', unit: '%' }]);
  const water = p.columns.find((c) => c.heading === 'Body water (%)')!;
  assert.equal(water.measureId, 'abc');
  assert.equal(water.wanted, true);
});

test('files that are not tables of readings say why', () => {
  assert.throws(() => parseBodyTable('Date,Weight'), /no rows/);
  assert.throws(() => parseBodyTable('Name,Weight\nx,70'), /No date column/);
});
