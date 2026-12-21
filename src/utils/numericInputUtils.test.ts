import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clampDecimalFromInput,
  clampIntFromInput,
  sanitizeDecimalInput,
  sanitizeDigitsInput,
} from './numericInputUtils';

test('sanitizeDigitsInput allows empty string and strips non-digits cleanly', () => {
  assert.equal(sanitizeDigitsInput('', 2), '');
  assert.equal(sanitizeDigitsInput('3', 2), '3');
  assert.equal(sanitizeDigitsInput('1a0b', 2), '10');
  assert.equal(sanitizeDigitsInput('123', 2), '12');
  assert.equal(sanitizeDigitsInput('abc', 2), '');
});

test('clampIntFromInput validates and clamps strictly on blur/submit', () => {
  // Empty field falls back to 1 (generator rule)
  assert.equal(clampIntFromInput('', 1, 10, 1), 1);
  assert.equal(clampIntFromInput('0', 1, 10, 1), 1);
  assert.equal(clampIntFromInput('1', 1, 10, 1), 1);
  assert.equal(clampIntFromInput('7', 1, 10, 1), 7);
  assert.equal(clampIntFromInput('10', 1, 10, 1), 10);
  assert.equal(clampIntFromInput('15', 1, 10, 1), 10);
  assert.equal(clampIntFromInput('99', 1, 10, 1), 10);
});

test('sanitizeDecimalInput and clampDecimalFromInput handle pt-BR comma and bounds', () => {
  assert.equal(sanitizeDecimalInput(''), '');
  assert.equal(sanitizeDecimalInput('8,5'), '8.5');
  assert.equal(sanitizeDecimalInput('1.2.3'), '1.23');
  assert.equal(clampDecimalFromInput('', 0, 100, 0), 0);
  assert.equal(clampDecimalFromInput('0,75', 0, 1, 0.6), 0.75);
  assert.equal(clampDecimalFromInput('1,5', 0, 1, 0.6), 1);
});
