import {useEffect, useRef} from 'react'
import {X} from 'lucide-react'
import {calculate, checkBudget, maxRate, validRate, type PaymentType, type Prepayment} from './mortgage'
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

export default function RateComparison({debt, months, type, plan, rate, current, rates, change, apply, onClose}: {
  debt: number; months: number; type: PaymentType; plan: Prepayment
  rate: number; current: Result; rates: string[]; change: (values: string[]) => void
  apply: (value: string) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current
    if (node && !node.open) node.showModal()
  }, [])

  function variant(value: string, index: number) {
    const valid = validRate(value)
    const budget = valid ? checkBudget(calculate(debt, +value, months, type, plan), plan) : null
    const result = budget?.result
    const saving = result ? current.interest - result.interest : 0
    const difference = result ? result.payment - current.payment : 0
    const replace = (next: string) => change(rates.map((v, i) => i === index ? next : v))
    const id = 'variant-' + index
    return <section className="rateVariant" key={id} aria-labelledby={id + '-label'}>
      <div className="heading">
        <label id={id + '-label'} htmlFor={id}>Ставка {index + 1}</label>
        <div className="rateInput">
          <input id={id} inputMode="decimal" autoComplete="off" value={value.replace('.', ',')}
            aria-invalid={!valid} aria-describedby={result ? undefined : id + '-error'}
            onFocus={e => e.currentTarget.select()}
            onChange={e => replace(e.target.value.trim().replace(',', '.'))}/>
          <span>%</span>
        </div>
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
          : `Введите ставку от 0 до ${maxRate} % с точностью до двух знаков после запятой.`}
      </p>}
      <button className="compareButton" disabled={!result || +value === rate} onClick={() => {
        replace(String(rate))
        apply(String(+value))
        dialog.current?.close()
      }}>{!valid ? 'Применить ставку' : +value === rate ? 'Текущая ставка' : `Применить ${fmt.format(+value)}\u00a0%`}</button>
    </section>
  }

  return <dialog className="comparison" ref={dialog} onClose={onClose} aria-labelledby="comparison-title">
    <div className="heading">
      <h2 id="comparison-title">Сравнение ставок</h2>
      <button className="icon" aria-label="Закрыть сравнение" onClick={() => dialog.current?.close()}><X/></button>
    </div>
    <p>Кредит {fmt.format(debt)} ₽ · {type === 'annuity' ? 'Аннуитетные' : 'Дифференцированные'} платежи
      {(plan.once || plan.monthly) && ' · С досрочным погашением'}</p>
    <section className="currentRate">
      <h3>Текущая ставка {fmt.format(rate)} %</h3>
      <Metrics result={current}/>
    </section>
    <div className="rateVariants">{rates.map(variant)}</div>
  </dialog>
}
