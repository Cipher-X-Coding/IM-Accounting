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

/* ===== چرخ اعداد: درام اینلاین (به سبک اپل) + اسکراب و تایپ روی عدد ===== */
const WHEEL_ITEM = 40
export function NumberWheel({ value, onChange, min, max, step = 1, decimals = 0, unit = '', compact, variant = 'popover', style }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; decimals?: number; unit?: string; compact?: boolean; variant?: 'popover' | 'inline'; style?: React.CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const [st, setSt] = useState(0)
  const [drumDragging, setDrumDragging] = useState(false)
  const [scrubbing, setScrubbing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [editingCenter, setEditingCenter] = useState(false)
  const [centerText, setCenterText] = useState('')
  const wrapRef = useDismiss(() => setOpen(false))
  const scrollRef = useRef<HTMLDivElement>(null)
  const editRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)
  const trigDragRef = useRef<{ y: number; val: number; moved: boolean } | null>(null)
  const drumDragRef = useRef<{ y: number; top: number; moved: boolean; lastY: number; lastT: number; vel: number } | null>(null)
  const suppressRef = useRef(false)
  const skipCommitRef = useRef(false)
  const cancelCenterRef = useRef(false)
  const clampStep = (v: number) => {
    const snapped = Math.round((v - min) / step) * step + min
    return Math.round(Math.max(min, Math.min(max, snapped)) * 1000) / 1000
  }
  const fmtNum = (v: number) => decimals > 0 ? (Math.round(v / step) * step).toFixed(decimals).replace(/\.?0+$/, '') : String(Math.round(v))
  const fmt = (v: number) => fmtNum(v) + unit
  const values = useMemo(() => {
    const out: number[] = []
    for (let v = min; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000)
    return out
  }, [min, max, step])
  const idxOf = (v: number) => Math.max(0, Math.min(values.length - 1, Math.round((v - min) / step)))
  const curIdx = idxOf(value)
  useEffect(() => {
    if (open) {
      const el = scrollRef.current
      requestAnimationFrame(() => { if (el) { el.scrollTop = idxOf(value) * WHEEL_ITEM; setSt(idxOf(value) * WHEEL_ITEM) } })
    }
  }, [open]) // eslint-disable-line
  useEffect(() => { // درام اینلاین: همگام‌سازی هنگام تغییر مقدار از بیرون (مثل تایپ)
    if (variant === 'inline' && scrollRef.current && !drumDragRef.current) {
      const el = scrollRef.current
      const target = idxOf(value) * WHEEL_ITEM
      if (Math.abs(el.scrollTop - target) > 2) el.scrollTo({ top: target, behavior: 'smooth' })
    }
  }, [value]) // eslint-disable-line
  const onScrollWheel = () => {
    const el = scrollRef.current; if (!el || rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const top = el.scrollTop
      setSt(top)
      const idx = Math.max(0, Math.min(values.length - 1, Math.round(top / WHEEL_ITEM)))
      if (Math.abs(values[idx] - value) > 1e-9) onChange(values[idx])
    })
  }
  const scrollToIdx = (idx: number) => scrollRef.current?.scrollTo({ top: idx * WHEEL_ITEM, behavior: 'smooth' })
  /* ---- کشیدن روی درام (موس و انگشت یکپارچه + مومنتوم) ---- */
  const dDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('input')) return
    drumDragRef.current = { y: e.clientY, top: scrollRef.current?.scrollTop || 0, moved: false, lastY: e.clientY, lastT: performance.now(), vel: 0 }
  }
  const dMove = (e: React.PointerEvent) => {
    const d = drumDragRef.current, el = scrollRef.current
    if (!d || !el) return
    const dy = e.clientY - d.y
    if (!d.moved && Math.abs(dy) > 4) {
      d.moved = true; setDrumDragging(true)
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch {}
    }
    if (d.moved) {
      el.scrollTop = d.top - dy
      const now = performance.now(), dt = Math.max(1, now - d.lastT)
      d.vel = d.vel * 0.65 + ((e.clientY - d.lastY) / dt) * 0.35
      d.lastY = e.clientY; d.lastT = now
    }
  }
  const dUp = () => {
    const d = drumDragRef.current
    drumDragRef.current = null; setDrumDragging(false)
    if (d?.moved) {
      suppressRef.current = true; setTimeout(() => { suppressRef.current = false }, 160)
      const el = scrollRef.current
      if (el) {
        const projected = el.scrollTop - d.vel * 170
        const target = Math.max(0, Math.min(values.length - 1, Math.round(projected / WHEEL_ITEM)))
        el.scrollTo({ top: target * WHEEL_ITEM, behavior: 'smooth' })
      }
    }
  }
  /* ---- تایپ روی عدد وسط درام ---- */
  const commitCenter = () => {
    if (cancelCenterRef.current) { cancelCenterRef.current = false; setEditingCenter(false); return }
    const parsed = parseFloat(centerText.replace(',', '.'))
    setEditingCenter(false)
    if (isFinite(parsed)) {
      const nv = clampStep(parsed)
      onChange(nv)
      requestAnimationFrame(() => scrollToIdx(idxOf(nv)))
    }
  }
  /* ---- اسکراب عمودی روی فیلد جمع‌وجور (تعداد سطرها) ---- */
  const tDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if ((e.target as HTMLElement).closest('.wheel-open')) return
    trigDragRef.current = { y: e.clientY, val: value, moved: false }
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch {}
  }
  const tMove = (e: React.PointerEvent) => {
    if (!trigDragRef.current) return
    const dy = e.clientY - trigDragRef.current.y
    if (!trigDragRef.current.moved && Math.abs(dy) > 5) {
      trigDragRef.current.moved = true
      setScrubbing(true); setOpen(false)
      skipCommitRef.current = true
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    }
    if (trigDragRef.current.moved) {
      const nv = clampStep(trigDragRef.current.val - Math.round(dy / 6) * step)
      if (Math.abs(nv - value) > 1e-9) onChange(nv)
    }
  }
  const tUp = () => {
    const wasDrag = trigDragRef.current?.moved
    trigDragRef.current = null; setScrubbing(false)
    if (!wasDrag) {
      const inp = editRef.current?.querySelector('input')
      if (inp) { inp.focus(); inp.select() }
    }
  }
  const commitText = () => {
    if (skipCommitRef.current) { skipCommitRef.current = false; setEditing(false); return }
    const parsed = parseFloat(text.replace(',', '.'))
    if (isFinite(parsed)) onChange(clampStep(parsed))
    setEditing(false)
  }
  const renderDrum = () => (
    <div className={`wheel-frame ${drumDragging ? 'dragging' : ''}`}
      onPointerDown={dDown} onPointerMove={dMove} onPointerUp={dUp} onPointerCancel={dUp}>
      <div className="wheel-band" />
      <div ref={scrollRef} className="wheel-scroll" tabIndex={0} onScroll={onScrollWheel}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); scrollToIdx(Math.min(values.length - 1, curIdx + 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); scrollToIdx(Math.max(0, curIdx - 1)) }
        }}>
        <div className="wheel-list">
          {values.map((v, i) => {
            const dist = (i * WHEEL_ITEM - st) / WHEEL_ITEM
            const ad = Math.abs(dist)
            return (
              <button type="button" key={v} className="wheel-item"
                style={{ transform: `rotateX(${Math.max(-62, Math.min(62, -dist * 20))}deg) scale(${1 - Math.min(ad * 0.07, 0.28)})`, opacity: i === curIdx ? 0 : Math.max(0.22, 1 - ad * 0.3), fontWeight: ad < 0.5 ? 750 : 550, color: ad < 0.5 ? 'var(--ink)' : 'var(--muted)', pointerEvents: i === curIdx ? 'none' : 'auto' }}
                onClick={() => { if (!suppressRef.current) scrollToIdx(i) }}>
                {fmt(v)}
              </button>
            )
          })}
        </div>
      </div>
      <div className="wheel-fade wheel-fade-top" /><div className="wheel-fade wheel-fade-bottom" />
      {!editingCenter
        ? <button type="button" className="wi-center" title="کلیک کنید و تایپ کنید" onClick={() => { if (suppressRef.current) return; setCenterText(fmtNum(value)); setEditingCenter(true) }}>{fmt(value)}</button>
        : <input className="wi-center-input" dir="ltr" inputMode="decimal" autoFocus value={centerText}
            onFocus={e => e.currentTarget.select()}
            onChange={e => setCenterText(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
            onBlur={commitCenter}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { cancelCenterRef.current = true; (e.target as HTMLInputElement).blur() } }} />}
    </div>
  )
  if (variant === 'inline') {
    return <div className="wheel-inline" style={style}>{renderDrum()}</div>
  }
  return (
    <div className={`wheel ${compact ? 'wheel-compact' : ''}`} ref={wrapRef} style={style}>
      <div ref={editRef} className={`cselect-btn wheel-btn wheel-edit ${scrubbing ? 'dragging' : ''} ${open ? 'open' : ''}`}
        title="بکشید بالا/پایین برای تغییر — کلیک کنید و تایپ کنید"
        onPointerDown={tDown} onPointerMove={tMove} onPointerUp={tUp} onPointerCancel={tUp}>
        <input className="wheel-input" inputMode="decimal" dir="ltr"
          value={editing ? text : fmtNum(value)}
          onFocus={e => { setEditing(true); setText(fmtNum(value)); requestAnimationFrame(() => e.currentTarget.select()) }}
          onChange={e => setText(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
          onBlur={commitText} />
        {unit && <span className="wheel-unit">{unit}</span>}
        <button type="button" className="wheel-open" title="باز کردن چرخ اعداد" onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" width="11" height="11"><path d="m6 15 6-6 6 6" /></svg>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" width="11" height="11"><path d="m6 9 6 6 6-6" /></svg>
        </button>
      </div>
      {scrubbing && <div className="wheel-bubble">{fmt(value)}</div>}
      {open && (
        <div className="wheel-pop">
          <div className="wheel-hint">بکشید بالا/پایین · کلیک روی عدد وسط = تایپ</div>
          {renderDrum()}
        </div>
      )}
    </div>
  )
}
