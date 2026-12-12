import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate } from '../src/mortgage.ts';

function check(result, principal, months) {
  const cents = n => Math.round(n * 100);
  assert.equal(result.rows.length, months);
  assert.equal(result.rows.at(-1).balance, 0);
  assert.equal(result.payment, result.rows[0].payment);
  assert.equal(result.lastPayment, result.rows.at(-1).payment);
  assert.equal(result.rows.reduce((s, row) => s + cents(row.principal), 0), cents(principal));
  assert.equal(result.rows.reduce((s, row) => s + cents(row.payment), 0), cents(result.total));
  assert.equal(result.rows.reduce((s, row) => s + cents(row.interest), 0), cents(result.interest));
  for (const row of result.rows) assert.equal(cents(row.payment), cents(row.principal) + cents(row.interest));
}

test('annuity follows the standard formula and settles the balance', () => {
  const result = calculate(1000000, 12, 12, 'annuity');
  assert.equal(result.payment, 88848.79);
  assert.equal(result.rows[0].interest, 10000);
  check(result, 1000000, 12);
});

test('differentiated payments reduce as the balance falls', () => {
  const result = calculate(120000, 12, 12, 'differentiated');
  assert.equal(result.payment, 11200);
  assert.equal(result.lastPayment, 10100);
  assert.equal(result.interest, 7800);
  check(result, 120000, 12);
});

test('zero rate and fractional principal settle rounding differences', () => {
  for (const type of ['annuity', 'differentiated']) {
    const result = calculate(100.01, 0, 3, type);
    assert.deepEqual(result.rows.map(row => row.payment), [33.34, 33.34, 33.33]);
    assert.equal(result.interest, 0);
    check(result, 100.01, 3);
  }
});

test('invalid inputs are rejected', () => {
  for (const args of [[0, 1, 1, 'annuity'], [100, -1, 1, 'annuity'], [100, NaN, 1, 'annuity'], [100, 1, 1.5, 'annuity'], [100, 1, 1, 'other']]) {
    assert.throws(() => calculate(...args));
  }
});
