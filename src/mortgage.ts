export type PaymentType = 'annuity' | 'differentiated';
export type Prepayment = {
  strategy: 'term' | 'payment';
  once?: { month: number; amount: number };
  monthly?: { month: number; amount: number; includesScheduled?: boolean };
};
export type PaymentRow = { extra: number; month: number; payment: number; principal: number; interest: number; balance: number };

/** Monthly interest is calculated on the opening balance, rounded to kopecks.
 * The last payment settles the remaining balance and rounding differences. */
export function calculate(principal: number, rate: number, months: number, type: PaymentType, plan?: Prepayment): {
  payment: number; lastPayment: number; total: number; interest: number; rows: PaymentRow[];
} {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isSafeInteger(Math.round(principal * 100)) || Math.round(principal * 100) < 1) throw new RangeError('Invalid principal');
  if (!Number.isFinite(rate) || rate < 0) throw new RangeError('Invalid rate');
  if (!Number.isSafeInteger(months) || months < 1) throw new RangeError('Invalid term');
  if (type !== 'annuity' && type !== 'differentiated') throw new TypeError('Invalid payment type');

  const principalCents = Math.round(principal * 100);
  const monthlyRate = rate / 1200;
  // Rates entered in the UI have at most two decimal places. Keep half-kopeck
  // ties exact by applying basis points before dividing by 12 * 10,000.
  const basisPoints = Math.round(rate * 100);
  const exactRate = basisPoints / 100 === rate && Number.isSafeInteger(basisPoints);
  for (const item of [plan?.once, plan?.monthly]) {
    if (item && (!Number.isInteger(item.month) || item.month < 1 || item.month > months ||
        item.amount <= 0 || !Number.isSafeInteger(Math.round(item.amount * 100)))) {
      throw new RangeError('Invalid prepayment');
    }
  }
  function installment(cents: number, remaining: number) {
    return Math.round(type === 'differentiated' || monthlyRate === 0
      ? cents / remaining
      : cents * monthlyRate / -Math.expm1(-remaining * Math.log1p(monthlyRate)));
  }
  let regular = installment(principalCents, months);
  let balance = principalCents;
  let total = 0;
  let interestTotal = 0;
  const rows: PaymentRow[] = [];
  for (let month = 1; month <= months && balance > 0; month++) {
    const interest = exactRate
      ? Number((BigInt(balance) * BigInt(basisPoints) + 60000n) / 120000n)
      : Math.round(balance * monthlyRate);
    const scheduled = month === months ? balance : type === 'annuity'
      ? Math.min(balance, Math.max(0, regular - interest))
      : Math.min(balance, regular);
    // Extra contributions are applied after the scheduled payment on its due date.
    const once = plan?.once?.month === month ? Math.round(plan.once.amount * 100) : 0;
    // A total budget includes the current contractual instalment. A one-off
    // contribution is independent, on top of that budget.
    const recurring = plan?.monthly;
    const monthly = recurring && month >= recurring.month
      ? Math.max(0, Math.round(recurring.amount * 100) - (recurring.includesScheduled ? scheduled + interest : 0))
      : 0;
    const extra = Math.min(balance - scheduled, once + monthly);
    const amount = scheduled + extra;
    const payment = amount + interest;
    total += payment;
    interestTotal += interest;
    if (![interest, amount, payment, total, interestTotal].every(Number.isSafeInteger)) throw new RangeError('Calculated amount exceeds safe precision');
    balance -= amount;
    if (extra && balance && plan?.strategy === 'payment') {
      regular = installment(balance, months - month);
    }
    rows.push({ month, extra: extra / 100, payment: payment / 100, principal: amount / 100, interest: interest / 100, balance: balance / 100 });
  }
  return { payment: rows[0].payment, lastPayment: rows[rows.length - 1].payment, total: total / 100, interest: interestTotal / 100, rows };
}

// Check the first budgeted month after any earlier one-off payment and recast.
export function checkBudget(projection: ReturnType<typeof calculate>, plan: Prepayment) {
  const payment = plan.monthly && projection.rows[plan.monthly.month - 1];
  const scheduled = payment ? Math.round((payment.payment - payment.extra) * 100) / 100 : 0;
  const insufficient = !!plan.monthly?.includesScheduled && plan.monthly.amount < scheduled;
  return { payment, scheduled, result: insufficient ? null : projection };
}

export const maxRate = 35;

export function validRate(value: string) {
  return /^\d{1,3}(\.\d{0,2})?$/.test(value) && Number(value) <= maxRate;
}

export function suggestedRates(rate: number) {
  const offsets = rate < 1 ? [1, 2] : rate > maxRate - 1 ? [-2, -1] : [-1, 1];
  return offsets.map(delta => String(Math.round((rate + delta) * 100) / 100));
}

export type Offer = {price: string; down: string; rate: string};

export function offerErrors({price, down, rate}: Offer) {
  return {
    price: !/^\d{1,10}$/.test(price) || +price < 100000 || +price > 50000000
      ? 'Стоимость жилья должна быть от 100 000 до 50 000 000 ₽.' : '',
    down: !/^\d{1,10}$/.test(down) || +down >= +price
      ? 'Взнос должен быть от 0 ₽ и меньше стоимости жилья.' : '',
    rate: validRate(rate) ? '' : `Введите ставку от 0 до ${maxRate} % с точностью до двух знаков после запятой.`
  };
}

export function readOffers(query: URLSearchParams, base: Offer) {
  const rates = query.getAll('compare');
  if (rates.length !== 2) return null;
  const offers = rates.map((rate, i) => ({
    rate, price: query.get('price' + i) ?? base.price, down: query.get('down' + i) ?? base.down
  }));
  return offers.some(o => Object.values(offerErrors(o)).some(Boolean)) ? null : offers;
}

export function writeOffers(query: URLSearchParams, offers: Offer[]) {
  if (offers.some(o => Object.values(offerErrors(o)).some(Boolean))) return;
  offers.forEach(({price, down, rate}, i) => {
    query.append('compare', String(+rate));
    query.set('price' + i, price);
    query.set('down' + i, down);
  });
}
