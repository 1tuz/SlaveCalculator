import {Check, Plus} from 'lucide-react'
import type {Prepayment, PaymentRow} from './mortgage'

const kinds = ['once', 'monthly'] as const
const labels = {once: 'Разово', monthly: 'Ежемесячно'}
type Kind = typeof kinds[number]
type Entry = {enabled: boolean; amount: string; month: string}
type Options = Record<Kind, Entry> & {strategy: Prepayment['strategy']}

export function readOptions(params = new URLSearchParams()): Options {
  function entry(key: Kind) {
    const amount = params.get(key) || ''
    const month = params.get(key + 'Month') || '1'
    const enabled = /^\d{1,9}$/.test(amount) && /^\d{1,3}$/.test(month)
    return {enabled, amount: enabled ? amount : key === 'once' ? '100000' : '10000', month: enabled ? month : '1'}
  }
  return {
    strategy: params.get('reduce') === 'payment' ? 'payment' : 'term',
    once: entry('once'), monthly: entry('monthly')
  }
}

export function writeOptions(params: URLSearchParams, options: Options) {
  for (const key of kinds) {
    const entry = options[key]
    if (!entry.enabled) continue
    params.set('reduce', options.strategy)
    params.set(key, entry.amount)
    params.set(key + 'Month', entry.month)
  }
}

function issue(entry: Entry, months: number) {
  if (!Number(entry.amount)) return 'Введите сумму от 1 ₽'
  if (+entry.month < 1 || +entry.month > months) return 'Укажите месяц от 1 до ' + months
  return ''
}

export function getPlan(options: Options, months: number) {
  const plan: Prepayment = {strategy: options.strategy}
  for (const key of kinds) {
    const item = options[key]
    if (!item.enabled) continue
    if (issue(item, months)) return null
    plan[key] = {amount: +item.amount, month: +item.month}
  }
  return plan
}

export function Prepayments({options, change, months}: {
  options: Options; change: (value: Options) => void; months: number
}) {
  function update(key: Kind, patch: Partial<Entry>) {
    change({...options, [key]: {...options[key], ...patch}})
  }
  const enabled = kinds.filter(k => options[k].enabled)
  return <section className="early">
    <h3>Досрочное погашение</h3>
    <div className="choices" role="group" aria-label="Досрочное погашение">
      {kinds.map(key => <button key={key} aria-pressed={options[key].enabled}
        onClick={() => update(key, {enabled: !options[key].enabled})}>
        {options[key].enabled ? <Check size={17}/> : <Plus size={17}/>}{labels[key]}
      </button>)}
    </div>
    {enabled.map(key => {
      const item = options[key]
      const error = issue(item, months)
      return <div key={key}>
        <div className="extraFields">
          <label>{key === 'once' ? 'Разовый взнос, ₽' : 'В месяц, ₽'}
            <input inputMode="numeric" value={item.amount} placeholder="Сумма"
              onChange={e => {
                const amount = e.target.value.replace(/\s/g, '')
                if (/^\d{0,9}$/.test(amount)) update(key, {amount})
              }}/>
          </label>
          <label>{key === 'once' ? 'Месяц взноса' : 'С месяца'}
            <input inputMode="numeric" value={item.month} placeholder="1"
              onChange={e => {
                if (/^\d{0,3}$/.test(e.target.value)) update(key, {month:e.target.value})
              }}/>
          </label>
        </div>
        {error && <small role="alert">{error}</small>}
      </div>
    })}
    {enabled.length > 0 && <>
      <h3>Что уменьшать</h3>
      <div className="switch" role="group" aria-label="Что уменьшать">
        {(['term','payment'] as const).map(strategy =>
          <button key={strategy} aria-pressed={options.strategy === strategy}
            onClick={() => change({...options, strategy})}>
            {options.strategy === strategy && <Check size={17}/>}
            {strategy === 'term' ? 'Срок' : 'Платёж'}
          </button>)}
      </div>
      <p>Разовый и ежемесячный взносы можно сочетать. Обе доплаты учитываются после планового платежа.</p>
    </>}
  </section>
}

const money = (n: number) => n.toLocaleString('ru-RU', {maximumFractionDigits:2}) + ' ₽'
type Summary = {rows: PaymentRow[]; interest: number}

export function Savings({base, result, plan}: {base: Summary; result: Summary; plan: Prepayment}) {
  const first = result.rows.find(row => row.extra > 0)
  const next = first && result.rows[first.month]
  const end = result.rows.length
  const saved = base.rows.length - end
  return <section className="panel savings" aria-live="polite">
    <h2>Экономия на процентах</h2>
    <strong>{money(base.interest - result.interest)}</strong>
    <div>Проценты без доплат <b>{money(base.interest)}</b></div>
    <div>Проценты с доплатами <b>{money(result.interest)}</b></div>
    <div>Срок кредита <b>{saved ? base.rows.length + ' → ' : ''}{end} мес.</b></div>
    {first && <div>Внесено досрочно <b>{money(result.rows.reduce((sum,row) => sum + row.extra, 0))}</b></div>}
    {next && <div>Плановый платёж за {next.month}-й мес. <b>{money(next.payment - next.extra)}</b></div>}
    {!first && <p>К моменту доплаты основной долг уже погашен.</p>}
    {first && plan.once && plan.once.month > end && <p>Разовый взнос не потребуется. Кредит закроется раньше.</p>}
  </section>
}
