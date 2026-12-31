import { useEffect, useMemo, useRef, useState } from 'react'
import { IconCheck } from './ui'
import { JALALI_MONTHS, formatJalali, gregorianToJalali, jalaliMonthDays, jalaliMonthOffset, jalaliToISO, parseISODate, todayISO, faNum } from './utils'

export interface SelOption { value: string; label: string; sub?: string }

const Chevron = ({ open }: { open: boolean }) => (
  <svg className={`cselect-chev ${open ? 'open' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" width="16" height="16"><path d="m6 9 6 6 6-6" /></svg>
)
const CalIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" width="17" height="17"><rect x="3" y="5" width="18" height="16" rx="2.5" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
)
function useDismiss(close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('mousedown', onDoc); document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey) }
  }, [close])
  return ref
}

/* ===== دراپ‌داون سفارشی ===== */
export function Select({ value, onChange, options, placeholder, searchable, small, style, className }: {
  value: string; onChange: (v: string) => void; options: SelOption[]; placeholder?: string; searchable?: boolean; small?: boolean; style?: React.CSSProperties; className?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useDismiss(() => { setOpen(false); setQ('') })
  const sel = options.find(o => o.value === value)
  const filtered = useMemo(() => {
    if (!searchable || !q.trim()) return options
    return options.filter(o => (o.label + ' ' + (o.sub || '')).includes(q.trim()))
  }, [options, q, searchable])
  const autoSearch = searchable ?? options.length > 7
  return (
    <div className={`cselect ${small ? 'cselect-sm' : ''} ${className || ''}`} ref={ref} style={style}>
      <button type="button" className={`cselect-btn ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        <span className="cselect-val">
          {sel ? <><span className="cselect-label">{sel.label}</span>{sel.sub && <span className="cselect-sub">{sel.sub}</span>}</> : <span className="cselect-ph">{placeholder || 'انتخاب کنید'}</span>}
        </span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="cselect-pop">
          {autoSearch && <div className="cselect-search"><input autoFocus placeholder="جستجو…" value={q} onChange={e => setQ(e.target.value)} /></div>}
          <div className="cselect-list">
            {filtered.length === 0 && <div className="cselect-empty">موردی پیدا نشد</div>}
            {filtered.map(o => (
              <button type="button" key={o.value + o.label} className={`cselect-opt ${o.value === value ? 'sel' : ''}`} onClick={() => { onChange(o.value); setOpen(false); setQ('') }}>
                <span className="cselect-opt-main">
                  <span className="cselect-opt-label">{o.label}</span>
                  {o.sub && <span className="cselect-opt-sub">{o.sub}</span>}
                </span>
                {o.value === value && <IconCheck width={16} height={16} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ===== انتخاب‌گر تاریخ شمسی ===== */
const WEEKDAYS = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج']
const WEEKDAY_FULL = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه']
export function JalaliDatePicker({ value, onChange, style }: { value: string; onChange: (iso: string) => void; style?: React.CSSProperties }) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(() => setOpen(false))
  const selJ = useMemo(() => { try { return value ? gregorianToJalali(parseISODate(value)) : gregorianToJalali(new Date()) } catch { return gregorianToJalali(new Date()) } }, [value])
  const todayJ = useMemo(() => gregorianToJalali(new Date()), [])
  const [vy, setVy] = useState(selJ.jy)
  const [vm, setVm] = useState(selJ.jm)
  useEffect(() => { if (open) { setVy(selJ.jy); setVm(selJ.jm) } }, [open]) // eslint-disable-line
  const days = jalaliMonthDays(vy, vm)
  const offset = jalaliMonthOffset(vy, vm)
  const moveMonth = (d: number) => {
    let m = vm + d, y = vy
    if (m > 12) { m = 1; y++ } if (m < 1) { m = 12; y-- }
    setVm(m); setVy(y)
  }
  const pick = (day: number) => { onChange(jalaliToISO(vy, vm, day)); setOpen(false) }
  const yearOptions = useMemo(() => Array.from({ length: 11 }, (_, i) => { const y = todayJ.jy - 5 + i; return { value: String(y), label: faNum(y) } }), [todayJ.jy])
  return (
    <div className="cselect jdp" ref={ref} style={style}>
      <button type="button" className={`cselect-btn ${open ? 'open' : ''}`} onClick={() => setOpen(!open)}>
        <span className="cselect-val"><span className="jdp-trigger"><CalIcon />{value ? formatJalali(value) : 'انتخاب تاریخ'}</span></span>
        <Chevron open={open} />
      </button>
      {open && (
        <div className="jdp-pop">
          <div className="jdp-head">
            <button type="button" className="jdp-nav" title="ماه قبل" onClick={() => moveMonth(-1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" width="16" height="16"><path d="m9 5 7 7-7 7" /></svg></button>
            <div className="jdp-head-sel">
              <Select small value={String(vm)} onChange={v => setVm(Number(v))} options={JALALI_MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
              <Select small value={String(vy)} onChange={v => setVy(Number(v))} options={yearOptions} />
            </div>
            <button type="button" className="jdp-nav" title="ماه بعد" onClick={() => moveMonth(1)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" width="16" height="16"><path d="m15 5-7 7 7 7" /></svg></button>
          </div>
          <div className="jdp-week">{WEEKDAYS.map((w, i) => <span key={i} title={WEEKDAY_FULL[i]}>{w}</span>)}</div>
          <div className="jdp-grid">
            {Array.from({ length: offset }).map((_, i) => <span key={'e' + i} />)}
            {Array.from({ length: days }, (_, i) => i + 1).map(d => {
              const isSel = d === selJ.jd && vm === selJ.jm && vy === selJ.jy
              const isToday = d === todayJ.jd && vm === todayJ.jm && vy === todayJ.jy
              return <button type="button" key={d} className={`jdp-day ${isSel ? 'sel' : ''} ${isToday ? 'today' : ''}`} onClick={() => pick(d)}>{d}</button>
            })}
          </div>
          <div className="jdp-foot">
            <span className="jdp-selected">{value ? formatJalali(value) : ''}</span>
            <button type="button" className="jdp-today" onClick={() => { onChange(todayISO()); setOpen(false) }}>امروز</button>
          </div>
        </div>
      )}
    </div>
  )
}

/* ===== چک‌باکس سفارشی ===== */
export function Tick({ checked, onChange, label, desc }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string }) {
  return (
    <label className="tick-row">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="tick-box"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg></span>
      <span className="tick-text">{label}{desc && <small>{desc}</small>}</span>
    </label>
  )
}

/* ===== ورودی عددی معمولی: تایپ مستقیم با کنترل بازه و گام ===== */
function normalizeDigits(s: string) {
  return s
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.').replace(/,/g, '.')
}
export function NumField({ value, onChange, min, max, step = 1, decimals = 0, unit = '', style }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; decimals?: number; unit?: string; style?: React.CSSProperties
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const cancelRef = useRef(false)
  const clampStep = (v: number) => {
    const snapped = Math.round((v - min) / step) * step + min
    return Math.round(Math.max(min, Math.min(max, snapped)) * 1000) / 1000
  }
  const fmtNum = (v: number) => {
    const r = Math.round(v / step) * step
    return decimals > 0 ? String(parseFloat(r.toFixed(decimals))) : String(Math.round(r))
  }
  const commit = () => {
    setEditing(false)
    if (cancelRef.current) { cancelRef.current = false; return }
    const parsed = parseFloat(normalizeDigits(text))
    if (isFinite(parsed)) onChange(clampStep(parsed))
  }
  return (
    <span className="num-inp" style={style}>
      <input className="input" dir="ltr" inputMode="decimal"
        value={editing ? text : fmtNum(value)}
        onFocus={e => { setEditing(true); setText(fmtNum(value)); requestAnimationFrame(() => e.currentTarget.select()) }}
        onChange={e => setText(normalizeDigits(e.target.value).replace(/[^\d.\-]/g, '').replace(/(\..*)\./g, '$1'))}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { cancelRef.current = true; (e.target as HTMLInputElement).blur() } }} />
      {unit && <span className="num-unit">{unit}</span>}
    </span>
  )
}
