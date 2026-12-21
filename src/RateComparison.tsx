import {useEffect, useRef} from 'react'
import {X} from 'lucide-react'
import {calculate, checkBudget, offerErrors, type Offer, type PaymentType, type Prepayment} from './mortgage'
import './comparison.css'

type Result = ReturnType<typeof calculate>
const fmt = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2})
const money = new Intl.NumberFormat('ru-RU', {style: 'currency', currency: 'RUB'}).format

function Metrics({result}: {result: Result}) {
  return <dl className="rateMetrics">
    <div><dt>Первый платёж</dt><dd>{money(result.payment)}</dd></div>
    <div><dt>Проценты</dt><dd>{money(result.interest)}</dd></div>
    <div><dt>Всего к выплате</dt><dd>{money(result.total)}</dd></div>
    <div><dt>До погашения</dt><dd>{result.rows.length} мес.</dd></div>
  </dl>
}

export default function RateComparison({base, months, type, plan, current, offers, change, apply, onClose}: {
  base: Offer; months: number; type: PaymentType; plan: Prepayment
  current: Result; offers: Offer[]; change: (values: Offer[]) => void
  apply: (value: Offer) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
  }, [])

  function variant(offer: Offer, index: number) {
    const errors = offerErrors(offer)
    const error = errors.price || errors.down || errors.rate
    const debt = +offer.price - +offer.down
    const budget = error ? null : checkBudget(calculate(debt, +offer.rate, months, type, plan), plan)
    const result = budget?.result
    const saving = result ? current.interest - result.interest : 0
    const difference = result ? result.payment - current.payment : 0
    const replace = (next: Offer) => change(offers.map((v, i) => i === index ? next : v))
    const same = +offer.price === +base.price && +offer.down === +base.down && +offer.rate === +base.rate
    const id = 'variant-' + index
    function field(key: keyof Offer | 'debt', label: string) {
      const rate = key === 'rate'
      const value = key === 'debt' ? (offer.price && debt >= 0 ? String(debt) : '') : offer[key]
      return <label>{label}
        <span className="rateInput">
          <input inputMode={rate ? 'decimal' : 'numeric'} autoComplete="off"
            aria-label={label + ', вариант ' + (index + 1)}
            value={rate ? value.replace('.', ',') : value.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
            aria-invalid={key === 'debt' ? debt <= 0 : !!errors[key]} aria-describedby={result ? undefined : id + '-error'}
            onFocus={e => e.currentTarget.select()}
            onChange={e => {
              const el = e.currentTarget
              const raw = el.value.replace(/\s/g, '').replace(',', '.')
              if (!rate && !/^\d{0,10}$/.test(raw)) return
              const rest = el.value.slice(el.selectionStart ?? 0).replace(/\s/g, '').length
              replace(key === 'debt'
                ? {...offer, price: raw ? String(+raw + +offer.down) : ''}
                : {...offer, [key]: raw})
              if (!rate) requestAnimationFrame(() => {
                let pos = el.value.length, left = rest
                while (left && pos > 0) if (!/\s/.test(el.value[--pos])) left--
                el.setSelectionRange(pos, pos)
              })
            }}/>
          <span>{rate ? '%' : '₽'}</span>
        </span>
      </label>
    }
    return <section className="rateVariant" key={id} aria-labelledby={id + '-label'}>
      <div className="offerInputs">
        <h3 id={id + '-label'}>Вариант {index + 1}</h3>
        {field('rate', 'Ставка')}
        {field('price', 'Стоимость жилья')}
        {field('down', 'Первый взнос')}
        {field('debt', 'Сумма кредита')}
      </div>
      {result ? <>
        <div className="rateDelta" aria-live="polite" aria-atomic="true">
          <span>{saving > 0 ? 'Экономия на процентах' : saving < 0 ? 'Доплата по процентам' : 'Разница в процентах'}</span>
          <strong className={saving > 0 ? 'saving' : undefined}>{money(Math.abs(saving))}</strong>
          {difference === 0 ? 'Первый платёж не изменится'
            : `Первый платёж на ${money(Math.abs(difference))} ${difference < 0 ? 'меньше' : 'больше'}`}
        </div>
        <Metrics result={result}/>
      </> : <p role="alert" id={id + '-error'}>
        {budget ? `На ${budget.payment?.month}-й месяц нужно минимум ${money(budget.scheduled)}. Увеличьте сумму «Всего в месяц».`
          : error}
      </p>}
      <button className="compareButton" disabled={!result || same} onClick={() => {
        replace(base)
        apply(offer)
        dialog.current?.close()
      }}>{same && result ? 'Текущий вариант' : 'Применить вариант ' + (index + 1)}</button>
    </section>
  }

  return <dialog className="comparison" ref={dialog} onClose={onClose} aria-labelledby="comparison-title">
    <div className="heading">
      <h2 id="comparison-title">Сравнение ставок</h2>
      <button className="icon" aria-label="Закрыть сравнение" onClick={() => dialog.current?.close()}><X/></button>
    </div>
    <p>{months} мес. · {type === 'annuity' ? 'Аннуитетные' : 'Дифференцированные'} платежи
      {plan.once && <> · Разово {fmt.format(plan.once.amount)} ₽ в {plan.once.month}-й месяц</>}
      {plan.monthly && <> · С {plan.monthly.month}-го месяца {fmt.format(plan.monthly.amount)} ₽ {plan.monthly.includesScheduled ? 'всего в месяц' : 'сверх платежа'}</>}
      {(plan.once || plan.monthly) && <> · {plan.strategy === 'term' ? 'Сокращение срока' : 'Снижение платежа'} для всех вариантов</>}
    </p>
    <section className="currentRate">
      <h3>Текущая ставка {fmt.format(+base.rate)} %</h3>
      <p>Жильё {fmt.format(+base.price)} ₽ · Взнос {fmt.format(+base.down)} ₽ · Кредит {fmt.format(+base.price - +base.down)} ₽</p>
      <Metrics result={current}/>
    </section>
    <p className="loanHint">При изменении суммы кредита стоимость жилья пересчитается с учётом взноса.</p>
    <div className="rateVariants">{offers.map(variant)}</div>
  </dialog>
}
