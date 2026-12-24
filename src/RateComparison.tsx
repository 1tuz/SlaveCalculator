import {useEffect, useRef, useState} from 'react'
import {X} from 'lucide-react'
import {calculate, checkBudget, offerErrors, type Offer, type PaymentType, type Prepayment} from './mortgage'
import './comparison.css'

type Result = ReturnType<typeof calculate>
const fmt = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2})
const money = new Intl.NumberFormat('ru-RU', {style: 'currency', currency: 'RUB'}).format

function Metrics({result, type}: {result: Result; type: PaymentType}) {
  const first = result.rows[0]
  return <dl className="rateMetrics">
    <div><dt>{type === 'annuity' ? 'Обязательный ежемесячный платёж' : 'Обязательный платёж за 1-й месяц'}</dt>
      <dd>{money(first.payment - first.extra)}</dd></div>
    <div><dt>Первый платёж{first.extra > 0 && ' с досрочным погашением'}</dt><dd>{money(result.payment)}</dd></div>
    <div><dt>Проценты</dt><dd>{money(result.interest)}</dd></div>
    <div><dt>Всего к выплате</dt><dd>{money(result.total)}</dd></div>
    <div><dt>До погашения</dt><dd>{result.rows.length} мес.</dd></div>
  </dl>
}

export default function RateComparison({base, months, type, plan, offers, change, apply, onClose}: {
  base: Offer; months: number; type: PaymentType; plan: Prepayment
  offers: Offer[]; change: (values: Offer[]) => void
  apply: (value: Offer) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
  }, [])

  const [draft, setDraft] = useState(base)
  const [index, select] = useState(0)
  const alternative = offers[index]
  function evaluate(offer: Offer) {
    const errors = offerErrors(offer)
    const error = errors.price || errors.down || errors.rate
    const debt = +offer.price - +offer.down
    const budget = error ? null : checkBudget(calculate(debt, +offer.rate, months, type, plan), plan)
    return {offer, errors, error, debt, budget, result: budget?.result}
  }
  const current = evaluate(draft)
  const other = evaluate(alternative)
  const replace = (next: Offer) => change(offers.map((v, i) => i === index ? next : v))
  const same = +alternative.price === +draft.price && +alternative.down === +draft.down && +alternative.rate === +draft.rate
  const saving = current.result && other.result ? current.result.interest - other.result.interest : 0
  const difference = current.result && other.result ? other.result.payment - current.result.payment : 0

  function column({offer, errors, error, debt, budget, result}: ReturnType<typeof evaluate>,
                  title: string, update: (next: Offer) => void) {
    const id = title === 'Альтернатива' ? 'alternative' : 'current'
    function field(key: keyof Offer | 'debt', label: string) {
      const rate = key === 'rate'
      const value = key === 'debt' ? (offer.price && debt >= 0 ? String(debt) : '') : offer[key]
      return <label>{label}
        <span className="rateInput">
          <input inputMode={rate ? 'decimal' : 'numeric'} autoComplete="off"
            aria-label={label + ', ' + title}
            value={rate ? value.replace('.', ',') : value.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}
            aria-invalid={key === 'debt' ? debt <= 0 : !!errors[key]} aria-describedby={result ? undefined : id + '-error'}
            onFocus={e => e.currentTarget.select()}
            onChange={e => {
              const el = e.currentTarget
              const raw = el.value.replace(/\s/g, '').replace(',', '.')
              if (!rate && !/^\d{0,10}$/.test(raw)) return
              const rest = el.value.slice(el.selectionStart ?? 0).replace(/\s/g, '').length
              update(key === 'debt'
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
        <h3 id={id + '-label'}>{title}</h3>
        {field('rate', 'Ставка')}
        {field('price', 'Стоимость жилья')}
        {field('down', 'Первый взнос')}
        {field('debt', 'Сумма кредита')}
      </div>
      {result ? <Metrics result={result} type={type}/> : <p role="alert" id={id + '-error'}>
        {budget ? `На ${budget.payment?.month}-й месяц нужно минимум ${money(budget.scheduled)}. Увеличьте сумму «Всего в месяц».`
          : error}
      </p>}
    </section>
  }

  return <dialog className="comparison" ref={dialog} onClose={onClose} aria-labelledby="comparison-title">
    <div className="heading">
      <h2 id="comparison-title">Сравнение условий ипотеки</h2>
      <button className="icon" aria-label="Закрыть сравнение" onClick={() => dialog.current?.close()}><X/></button>
    </div>
    <p>{months} мес. · {type === 'annuity' ? 'Аннуитетные' : 'Дифференцированные'} платежи
      {plan.once && <> · Разово {fmt.format(plan.once.amount)} ₽ в {plan.once.month}-й месяц</>}
      {plan.monthly && <> · С {plan.monthly.month}-го месяца {fmt.format(plan.monthly.amount)} ₽ {plan.monthly.includesScheduled ? 'всего в месяц' : 'сверх платежа'}</>}
      {(plan.once || plan.monthly) && <> · {plan.strategy === 'term' ? 'Сокращение срока' : 'Снижение платежа'} для обоих расчётов</>}
    </p>
    {offers.length > 1 && <label className="savedOffers">Альтернатива из ссылки
      <select value={index} onChange={e => select(+e.target.value)}>
        {offers.map((o, i) => <option key={i} value={i}>
          {fmt.format(+o.rate)} % · Жильё {fmt.format(+o.price)} ₽ · Взнос {fmt.format(+o.down)} ₽
        </option>)}
      </select>
    </label>}
    <div className="rateVariants">
      {column(current, 'Текущие условия', setDraft)}
      {column(other, 'Альтернатива', replace)}
    </div>
    {current.result && other.result &&
        <div className="rateDelta" aria-live="polite" aria-atomic="true">
          <span>{saving > 0 ? 'Экономия на процентах при выборе альтернативы' : saving < 0 ? 'Доплата по процентам при выборе альтернативы' : 'Разница в процентах'}</span>
          <strong className={saving > 0 ? 'saving' : undefined}>{money(Math.abs(saving))}</strong>
          {difference === 0 ? 'Первый платёж не изменится'
            : `Первый платёж на ${money(Math.abs(difference))} ${difference < 0 ? 'меньше' : 'больше'}`}
        </div>
    }
    <div className="resultActions">
      <button className="compareButton" disabled={!current.result} onClick={() => {
        change(offers)
        apply(draft)
        dialog.current?.close()
      }}>Сохранить текущие условия</button>
      <button className="primary" disabled={!other.result || same} onClick={() => {
        replace(current.result ? draft : base)
        apply(alternative)
        dialog.current?.close()
      }}>Применить альтернативу</button>
    </div>
  </dialog>
}
