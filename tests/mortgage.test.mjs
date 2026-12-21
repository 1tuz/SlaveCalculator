import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, checkBudget, offerErrors, readOffers, writeOffers, suggestedRate, validRate } from '../src/mortgage.ts';

test('comparison starts with a distinct alternative within the input limits', () => {
  assert.deepEqual(suggestedRate(0), '1');
  assert.deepEqual(suggestedRate(12.15), '11.15');
  assert.deepEqual(suggestedRate(35), '34');
  for (const value of ['0', '0.01', '12.', '34.99', '35.00']) assert.ok(validRate(value));
  for (const value of ['', '.', '-1', '1e1', '12.001', '35.01', 'NaN']) assert.ok(!validRate(value));
});

test('each rate uses the same monthly budget and checks its own minimum payment', () => {
  const plan = {strategy: 'term', monthly: {month: 1, amount: 70000, includesScheduled: true}};
  const atRate = rate => checkBudget(calculate(6000000, rate, 240, 'annuity', plan), plan);
  const lower = atRate(11).result;
  const current = atRate(12).result;
  assert.equal(lower.payment, current.payment);
  assert.equal(lower.rows.length, 169);
  assert.equal(current.rows.length, 196);
  assert.equal(cents(current.interest) - cents(lower.interest), 187217100);
  assert.equal(atRate(13).scheduled, 70294.54);
  assert.equal(atRate(13).result, null);
});

test('the budget check respects earlier recasts, early payoff and extra-only contributions', () => {
  const plan = {strategy: 'payment', once: {month: 1, amount: 55000},
    monthly: {month: 2, amount: 5000, includesScheduled: true}};
  const run = () => checkBudget(calculate(120000, 0, 12, 'differentiated', plan), plan);
  assert.equal(run().scheduled, 5000);
  assert.ok(run().result);
  plan.monthly.amount = 4999;
  assert.equal(run().result, null);
  plan.monthly.includesScheduled = false;
  assert.ok(run().result);
  plan.monthly.includesScheduled = true;
  plan.once.amount = 120000;
  assert.equal(run().result.rows.length, 1);
});

const cents = n => Math.round(n * 100);
function check(result, principal, months) {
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

test('one-off prepayment after month one saves interest on the remaining balance', () => {
  const once = { month: 1, amount: 60000 };
  const shorter = calculate(120000, 12, 12, 'differentiated', {strategy:'term', once});
  const lower = calculate(120000, 12, 12, 'differentiated', {strategy:'payment', once});
  assert.equal(shorter.rows.length, 6);
  assert.equal(shorter.interest, 2700);
  assert.equal(shorter.rows[0].payment, 71200);
  assert.equal(shorter.rows[1].payment, 10500);
  assert.equal(lower.rows.length, 12);
  assert.equal(lower.rows[1].payment, 5045.45);
  assert.equal(lower.rows[1].interest, 500);
});

test('both contributions can coincide, stop at payoff and never overcharge', () => {
  for (const type of ['annuity','differentiated']) {
    const result = calculate(120000, 0, 12, type, {
      strategy:'term', once:{month:2,amount:25000}, monthly:{month:2,amount:30000}
    });
    assert.deepEqual(result.rows.map(row=>row.extra), [0,55000,30000,0]);
    assert.equal(result.total, 120000);
    assert.equal(result.lastPayment, 5000);
    const full = calculate(120000, 12, 12, type, {strategy:'payment', monthly:{month:1,amount:999999}});
    assert.equal(full.rows.length, 1);
    assert.equal(full.total, 121200);
  }
});

test('monthly payments reduce the next annuity or shorten the term', () => {
  const monthly = {month:12, amount:10000};
  const base = calculate(6000000,12,240,'annuity');
  for (const strategy of ['term','payment']) {
    const r = calculate(6000000,12,240,'annuity',{strategy,monthly});
    assert.deepEqual(r.rows.slice(0,11),base.rows.slice(0,11));
    assert.ok(r.interest < base.interest);
    assert.ok(r.rows.length < 240);
    assert.equal(r.rows.at(-1).balance,0);
    assert.equal(cents(r.total)-cents(r.interest),600000000);
    if(strategy==='term') assert.equal(cents(r.rows[12].payment),cents(base.payment)+1000000);
    else assert.ok(r.rows[12].payment < base.payment+10000);
  }
});

test('one-off annuity recast keeps the term and lowers the next payment', () => {
  const base = calculate(6000000,12,240,'annuity');
  const once = {month:12,amount:500000};
  const r = calculate(6000000,12,240,'annuity',{strategy:'payment',once});
  check(r,6000000,240);
  assert.equal(cents(r.rows[11].payment),cents(base.payment)+50000000);
  assert.ok(r.rows[12].payment < base.payment);
  assert.equal(r.rows[12].payment,r.rows[13].payment);
  assert.ok(r.interest < base.interest);
  assert.throws(()=>calculate(6000000,12,240,'annuity',{strategy:'term',once:{month:241,amount:1}}));
});

test('150,000 monthly total includes the annuity and settles in month 41', () => {
  const monthly = {month:1,amount:150000,includesScheduled:true};
  for (const strategy of ['term','payment']) {
    const result = calculate(5000000,12.3,180,'annuity',{strategy,monthly});
    check(result,5000000,41);
    assert.equal(result.rows[0].extra,89023.20);
    assert.equal(result.rows[0].balance,4901250);
    assert.equal(result.interest,1149020.40);
    assert.equal(result.lastPayment,149020.40);
    assert.ok(result.rows.slice(0,-1).every(row=>row.payment===150000));
  }
});

test('a budget follows changing scheduled payments and a one-off is additional', () => {
  const monthly = {month:2,amount:20000,includesScheduled:true};
  const once = {month:2,amount:5000};
  const r = calculate(120000,12,12,'differentiated',{strategy:'term',monthly,once});
  assert.equal(r.rows[0].payment,11200);
  assert.equal(r.rows[1].payment,25000);
  assert.equal(r.rows[2].payment,20000);
  assert.equal(r.rows.at(-1).balance,0);
});

test('half kopecks round up even when the binary rate is slightly low', () => {
  assert.equal(calculate(5000020,14.7,180,'annuity').rows[0].interest,61250.25);
});

test('same total monthly budget from month one gives identical interest across terms', () => {
  const monthly = {month:1,amount:150000,includesScheduled:true};
  for (const years of [5,10,15,20,30]) {
    const r = calculate(5000000,12.3,years*12,'annuity',{strategy:'term',monthly});
    assert.equal(r.rows.length,41);
    assert.equal(r.interest,1149020.40);
  }
});

test('shared offers retain independent prices and down payments at the same rate', () => {
  const base = {price: '8000000', down: '2000000', rate: '12'};
  const offers = [base, {price: '7000000', down: '1500000', rate: '12'}];
  const single = new URLSearchParams();
  writeOffers(single, [offers[1]]);
  assert.deepEqual(readOffers(single, base), [offers[1]]);
  const query = new URLSearchParams();
  writeOffers(query, offers);
  assert.deepEqual(readOffers(query, base), offers);
  assert.deepEqual(readOffers(new URLSearchParams('compare=0&compare=11.25'), base),
    [{...base, rate: '0'}, {...base, rate: '11.25'}]);
  query.set('down1', '7000000');
  assert.equal(readOffers(query, base), null);
});

test('comparison requires positive debt and respects the calculator price limits', () => {
  const base = {price: '100000', down: '0', rate: '0'};
  assert.ok(!Object.values(offerErrors(base)).some(Boolean));
  for (const price of ['99999', '50000001', '', '1e6']) assert.ok(offerErrors({...base, price}).price);
  for (const down of ['-1', '100000', '100001', '']) assert.ok(offerErrors({...base, down}).down);
});
