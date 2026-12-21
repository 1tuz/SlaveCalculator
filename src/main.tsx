import {useState, useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {Moon,Sun,Share2,RotateCcw,CalendarDays,Check,Info,ChartPie,X,ArrowLeftRight} from 'lucide-react'
import '@fontsource-variable/manrope'
import {calculate, checkBudget, maxRate, suggestedRates, readOffers, writeOffers, type PaymentType} from './mortgage'
import RateComparison from './RateComparison'
import {Prepayments, Savings, getPlan, readOptions, writeOptions} from './Prepayments'
import Schedule from './Schedule'
import './style.css'

const fmt = new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2})
const rub = (n:number)=>fmt.format(Math.round(n))+' ₽'
const defaults = ['8000000','2000000','20','12']
const keys = ['price','down','years','rate']
const query = new URLSearchParams(location.search)
const initial = keys.map((k,i)=>{
 const v=query.get(k)
 return v && (i===3?/^\d{1,3}(\.\d{1,2})?$/:/^\d{1,10}$/).test(v)?v:defaults[i]
})
const yearsLabel=(n:number)=>n===1||n===21?'год':n%10>=2&&n%10<=4&&!(n>=12&&n<=14)?'года':'лет'
// Keep native range keyboard and accessibility support. On touch screens,
// hit-test a separate surface: native ranges seek as soon as a finger lands.
function TapTrack({onTap}: {onTap: (fraction: number) => void}) {
 const start = useRef<{id:number; x:number; y:number; time:number} | null>(null)
 function cancel(){ start.current = null }
 function track(e: React.PointerEvent) {
   const s = start.current
   if (s && (s.id !== e.pointerId || Math.hypot(e.clientX-s.x, e.clientY-s.y) > 8)) cancel()
 }
 return <span aria-hidden="true" className="tapTrack"
   onPointerDown={e=>{
     if (!e.isPrimary || e.button !== 0) return cancel()
     e.currentTarget.setPointerCapture(e.pointerId)
     start.current = {id:e.pointerId, x:e.clientX, y:e.clientY, time:e.timeStamp}
   }}
   onPointerMove={track}
   onPointerCancel={cancel}
   onLostPointerCapture={cancel}
   onContextMenu={e=>{e.preventDefault(); cancel()}}
   onPointerUp={e=>{
     track(e)
     const s = start.current
     cancel()
     if (!s || e.timeStamp-s.time > 350) return
     const {left,width} = e.currentTarget.getBoundingClientRect()
     const thumb = 19
     onTap(Math.max(0, Math.min(1, (s.x-left-thumb/2)/(width-thumb))))
   }}/>
}

function App(){
 const [values,set]=useState(initial)
 const [type,choose]=useState<PaymentType>(query.get('type')==='differentiated'?'differentiated':'annuity')
 const [dark,theme]=useState(()=>localStorage.theme==='dark')
 const [schedule,open]=useState(false)
 const [comparing,setComparing]=useState(query.get('view')==='compare')
 const baseOffer={price:values[0],down:values[1],rate:values[3]}
 const [offers,setOffers]=useState(()=>readOffers(query,baseOffer))
 const [link,share]=useState('')
 const [copied,copy]=useState(false)
 const dialog=useRef<HTMLDialogElement>(null)
 const [price,down,years,rate]=values.map(Number)
 const limits=[[100000,50000000,50000],[0,Math.max(0,Math.min(price||0,50000000)-1),10000],[1,30,1],[0,maxRate,0.1]]
 const errors=values.map((v,i)=>{
   const [min,max]=limits[i]
   if(!v || !((i===3?/^\d+([.]\d{0,2})?$/:/^\d+$/).test(v))) return 'Введите число'
   if(i===1&&Number(v)>=price)return 'Взнос должен быть меньше стоимости'
   return Number(v)<min||Number(v)>max?'От '+fmt.format(min)+' до '+fmt.format(max):''
 })
 const debt=price-down
 const [options,changeOptions]=useState(()=>readOptions(query))
 const active=options.once.enabled||options.monthly.enabled
 const months=errors[2]?360:years*12
 const plan=getPlan(options,months)
 const base=errors.some(Boolean)?null:calculate(debt,rate,months,type)
 const projected=base&&plan?(active?calculate(debt,rate,months,type,plan):base):null
 const budget=projected&&plan?checkBudget(projected,plan):null
 const result=budget?.result
 function update(i:number,v:string){set(values.map((old,j)=>j===i?v:old))}
 function field(i:number,label:string,unit:string){
   const [min,max,step]=limits[i]
   const n=Number(values[i])
   const val=Math.min(max,Math.max(min,n||0))
   function seek(x:number) {
     const snapped = Math.max(min, Math.min(max, +(Math.round(x/step)*step).toFixed(2)))
     update(i,String(x===max ? max : snapped))
   }
   const percent=100*(val-min)/(max-min||1)
   return <div className="field">
    <div className={'box'+(errors[i]?' invalid':'')}>
     <label htmlFor={keys[i]}>{label}</label>
     <div className="entry"><input id={keys[i]} type="text" inputMode={i===3?'decimal':'numeric'} autoComplete="off"
       aria-invalid={!!errors[i]} aria-describedby={errors[i]?'err'+i:undefined}
       value={values[i].replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ')}
       onChange={e=>{
         const el=e.currentTarget, raw=el.value.replace(/\s/g,'').replace(',','.')
         if(!(i===3?/^\d{0,3}(\.\d{0,2})?$/:/^\d{0,10}$/).test(raw))return
         const rest=el.value.slice(el.selectionStart??0).replace(/\s/g,'').length
         update(i,raw)
         requestAnimationFrame(()=>{let pos=el.value.length,left=rest;while(left&&pos>0){if(!/\s/.test(el.value[--pos]))left--}el.setSelectionRange(pos,pos)})
       }}/>
       {i===1&&!errors[0]&&!errors[1]&&<span className="badge">{fmt.format(down*100/price)}%</span>}
       <span>{unit}</span>
     </div>
     <input className="range" type="range" aria-label={label+' — ползунок'} aria-valuetext={fmt.format(val)+' '+unit} min={min} max={max} step={i===3?0.01:1} value={val}
      style={{backgroundImage:'linear-gradient(to right,var(--accent) '+percent+'%,var(--track) '+percent+'%)'}}
      onKeyDown={e=>{if(['ArrowLeft','ArrowDown','ArrowUp','ArrowRight'].includes(e.key)){e.preventDefault();update(i,String(+Math.max(min,Math.min(max,val+(['ArrowLeft','ArrowDown'].includes(e.key)?-step:step))).toFixed(2)))}}}
      onChange={e=>seek(+e.target.value)}/>
     <TapTrack onTap={fraction=>seek(min+fraction*(max-min))}/>
    </div>
    {errors[i]&&<small role="alert" id={'err'+i}>{errors[i]}</small>}
   </div>
 }
 function getLink(){
  const url=import.meta.env.MODE==='desktop' ? new URL('https://1tuz.github.io/SlaveCalculator/') : new URL(location.pathname,location.origin)
  keys.forEach((key,i)=>url.searchParams.set(key,key==='rate'?String(rate):values[i]))
  if(offers){
    writeOffers(url.searchParams,offers)
    if(url.searchParams.has('compare'))url.searchParams.set('view','compare')
  }
  url.searchParams.set('type',type)
  writeOptions(url.searchParams,options)
  share(url.href);copy(false);dialog.current?.showModal()
 }
 const annuity=type==='annuity'
 return <div className="app" data-dark={dark}>
 <header><h1 className="brand"><img src={import.meta.env.BASE_URL + "logo.svg"} alt="" width="36"/>Ипотечный калькулятор</h1>
 <a className="icon github" href="https://github.com/1tuz/SlaveCalculator" target="_blank" rel="noopener noreferrer" aria-label="Проект на GitHub" title="Открыть проект на GitHub"/>
 <button className="icon" aria-label={dark?'Светлая тема':'Тёмная тема'} onClick={()=>{localStorage.theme=dark?'light':'dark';theme(!dark)}}>{dark?<Sun/>:<Moon/>}</button>
 <button className="share" aria-label="Поделиться" disabled={!result} onClick={getLink}><Share2 size={18}/><span>Поделиться</span></button></header>
 <main>
 <div className="grid">
 <section className="form panel">
 <div className="heading"><h2>Параметры кредита</h2><button className="reset" onClick={()=>{set(defaults);setOffers(null);changeOptions(readOptions());choose('annuity');history.replaceState(null,'',location.pathname)}}><RotateCcw size={17}/>Сбросить</button></div>
 {field(0,'Стоимость недвижимости','₽')}
 {field(1,'Первоначальный взнос','₽')}
 {field(2,'Срок кредита',yearsLabel(years))}
 {field(3,'Процентная ставка','%')}
 <div><h3>Тип платежей</h3>
 <div className="switch" role="group" aria-label="Тип платежей">
 {(['annuity','differentiated'] as const).map((t,i)=><div className="paymentChoice" key={t}>
   <button aria-pressed={t===type} onClick={()=>choose(t)}>{t===type&&<Check size={18}/>}{i?'Дифференцированные':'Аннуитетные'}</button>
   <button className="explain" aria-label={i?'О дифференцированных платежах':'Об аннуитетных платежах'} popoverTarget={t}><Info size={17}/></button>
   <div className="hint" id={t} popover="auto">
     <strong>{i?'Дифференцированные платежи':'Аннуитетные платежи'}</strong>
     <p>{i?'Основной долг погашается равными частями. Проценты начисляются на остаток, поэтому платёж постепенно уменьшается.':'Каждый месяц вы платите одну и ту же сумму. Сначала больше денег уходит на проценты, затем — на погашение долга.'}</p>
     <button popoverTarget={t} popoverTargetAction="hide">Понятно</button>
   </div>
 </div>)}
 </div></div>
 <Prepayments options={options} change={changeOptions} months={months} budget={budget}/>
 </section>
 <div className="results">
 <section className={annuity?'hero':'hero diff'} aria-live="polite">
 <h2>{active?'Платёж за первый месяц':annuity?'Ежемесячный платёж':'Первый платёж'}</h2>
 <strong className={result&&result.payment>=1000000?'huge':result&&result.payment>=100000?'large':''}>{result?rub(result.payment):'—'}</strong>
 {!annuity&&result&&<div>Последний — {rub(result.lastPayment)}</div>}
 </section>
 {active&&result&&base&&plan&&<Savings base={base} result={result} plan={plan}/>}
 <section className="panel details">
 <h2>Структура выплат</h2>
 <div className="breakdown">
 <div className="donut" aria-hidden="true" style={{background:result?'conic-gradient(var(--accent) 0 '+debt*100/result.total+'%, var(--orange) 0)':'var(--track)'}}><div><ChartPie size={28}/></div></div>
 <div className="legend">
 <div><i/>Сумма кредита<b>{result?rub(debt):'—'}</b></div>
 <div><i/>Переплата по процентам<b>{result?rub(result.interest):'—'}</b></div>
 </div></div>
 <div className="total">Всего к выплате<b>{result?rub(result.total):'—'}</b></div>
 <div className="resultActions">
 <button className="primary" disabled={!result} onClick={()=>open(true)}><CalendarDays size={19}/>График платежей</button>
 <button className="compareButton" aria-haspopup="dialog" disabled={!result} onClick={()=>setComparing(true)}><ArrowLeftRight size={19}/>Сравнить ставки</button>
 </div>
 </section></div></div>
 <footer><Info size={16}/>Расчёт предварительный, без учёта страховки и комиссий банка.</footer>
 </main>
 {schedule&&result&&<Schedule rows={result.rows} onClose={()=>open(false)}/>}
 {comparing&&result&&plan&&<RateComparison base={baseOffer} months={months} type={type} plan={plan}
   current={result} offers={offers??suggestedRates(rate).map(rate=>({...baseOffer,rate}))} change={setOffers}
   apply={o=>set([o.price,o.down,values[2],String(+o.rate)])} onClose={()=>setComparing(false)}/>}
 <dialog className="link" ref={dialog} aria-label="Поделиться расчётом"><div className="heading"><h2>Поделиться расчётом</h2><button className="icon" aria-label="Закрыть" onClick={()=>dialog.current?.close()}><X/></button></div>
 <input readOnly aria-label="Ссылка на расчёт" value={link} onFocus={e=>e.target.select()}/>
 <button className="primary" onClick={async()=>{try{await navigator.clipboard.writeText(link);copy(true)}catch{dialog.current?.querySelector('input')?.select()}}}>{copied?'Ссылка скопирована':'Скопировать ссылку'}</button></dialog>
 </div>
}
createRoot(document.getElementById('root')!).render(<App/>)
