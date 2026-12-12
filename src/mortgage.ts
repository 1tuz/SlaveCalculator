export type PaymentType = 'annuity' | 'differentiated';
export type PaymentRow = { month: number; payment: number; principal: number; interest: number; balance: number };

/** Monthly interest is calculated on the opening balance, rounded to kopecks.
 * The last payment settles the remaining balance and rounding differences. */
export function calculate(principal: number, rate: number, months: number, type: PaymentType): {
  payment: number; lastPayment: number; total: number; interest: number; rows: PaymentRow[];
} {
  if (!Number.isFinite(principal) || principal <= 0 || !Number.isSafeInteger(Math.round(principal * 100)) || Math.round(principal * 100) < 1) throw new RangeError('Invalid principal');
  if (!Number.isFinite(rate) || rate < 0) throw new RangeError('Invalid rate');
  if (!Number.isSafeInteger(months) || months < 1) throw new RangeError('Invalid term');
  if (type !== 'annuity' && type !== 'differentiated') throw new TypeError('Invalid payment type');

  const principalCents = Math.round(principal * 100);
  const monthlyRate = rate / 1200;
  const annuity = monthlyRate === 0
    ? principalCents / months
    : principalCents * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate));
  const fixedPayment = Math.round(annuity);
  const fixedPrincipal = Math.round(principalCents / months);
  let balance = principalCents;
  let total = 0;
  let interestTotal = 0;
  const rows: PaymentRow[] = [];
  for (let month = 1; month <= months; month++) {
    const interest = Math.round(balance * monthlyRate);
    const amount = month === months ? balance : type === 'annuity'
      ? Math.min(balance, Math.max(0, fixedPayment - interest))
      : Math.min(balance, fixedPrincipal);
    const payment = amount + interest;
    total += payment;
    interestTotal += interest;
    if (![interest, amount, payment, total, interestTotal].every(Number.isSafeInteger)) throw new RangeError('Calculated amount exceeds safe precision');
    balance -= amount;
    rows.push({ month, payment: payment / 100, principal: amount / 100, interest: interest / 100, balance: balance / 100 });
  }
  return { payment: rows[0].payment, lastPayment: rows[rows.length - 1].payment, total: total / 100, interest: interestTotal / 100, rows };
}
