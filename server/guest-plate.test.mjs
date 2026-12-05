import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeGuestPlate } from './guest-plate.mjs';

test('Persian and Latin digits with extra spaces produce the same duplicate key', () => {
  const persian = normalizeGuestPlate('۱۲ ب ۳۴۵ — ایران ۱۱');
  const latin = normalizeGuestPlate('  12   ب   345 ایران 11 ');

  assert.equal(persian.key, '12ب34511');
  assert.equal(latin.key, persian.key);
  assert.equal(persian.valid, true);
  assert.equal(persian.text, '12 ب 345 — ایران 11');
});

test('a Latin letter is mapped to its Persian plate letter', () => {
  assert.equal(normalizeGuestPlate('12 b 345 11').letter, 'ب');
});

test('a plate without its region code is rejected', () => {
  assert.equal(normalizeGuestPlate('12 ب 345').valid, false);
});

test('a plate without a letter is rejected', () => {
  assert.equal(normalizeGuestPlate('12 345 11').valid, false);
});

test('empty input is rejected', () => {
  assert.equal(normalizeGuestPlate('').valid, false);
});

test('extra digits or letters make the plate invalid instead of being silently ignored', () => {
  for (const plate of [
    '123 ب 345 11',
    '12 ب 345 111',
    '12 ب 345 110',
    '12 بج 345 11',
    '12 bb 345 11',
    '12 ب 345 11x',
  ]) {
    assert.equal(normalizeGuestPlate(plate).valid, false, `accepted malformed plate: ${plate}`);
  }
});
