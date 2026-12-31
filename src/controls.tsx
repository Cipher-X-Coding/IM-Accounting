import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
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

/* ===== چرخ اعداد: سیلندر سه‌بعدی واقعی به سبک ساعت اپل ===== */
const WHEEL_ITEM = 40          // ارتفاع هر ردیف (px)
const WHEEL_ROWS = 5           // تعداد ردیف قابل مشاهده
const WHEEL_STEP = 22          // زاویه هر عدد دور سیلندر (درجه)
const WHEEL_RADIUS = Math.round(WHEEL_ITEM / (2 * Math.sin((WHEEL_STEP * Math.PI) / 360)))  // شعاع سیلندر ≈ 105px
const WHEEL_WIN = 6            // عددهای رندرشده در هر سمت مرکز

function normalizeDigits(s: string) {
  return s
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.').replace(/,/g, '.')
}

/* درام استوانه‌ای سه‌بعدی: اعداد روی سطح سیلندر مجازی چیده شده‌اند و کل سیلندر می‌چرخد */
function CylinderDrum({ values, step, fmt, fmtRaw, value, onChange, clampStep }: {
  values: number[]; step: number; fmt: (v: number) => string; fmtRaw: (v: number) => string
  value: number; onChange: (v: number) => void; clampStep: (v: number) => number
}) {
  const count = values.length
  const maxIdx = count - 1
  const idxOf = (v: number) => Math.max(0, Math.min(maxIdx, Math.round((v - values[0]) / (step || 1))))
  const [winC, setWinC] = useState(() => idxOf(value))
  const [dragging, setDragging] = useState(false)
  const [editing, setEditing] = useState(false)
  const [centerText, setCenterText] = useState('')
  const stripRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const offsetRef = useRef(idxOf(value))
  const animRef = useRef(0)
  const animatingRef = useRef(false)
  const dragRef = useRef<null | { y0: number; off0: number; moved: boolean; id: number; samples: { t: number; off: number }[] }>(null)
  const lastEmitRef = useRef(idxOf(value))
  const cancelEditRef = useRef(false)
  const wheelAccRef = useRef(0)
  const wheelIdleRef = useRef<number | undefined>(undefined)
  const winCRef = useRef(winC)
  const editingRef = useRef(false)
  const onChangeRef = useRef(onChange); onChangeRef.current = onChange
  const clampStepRef = useRef(clampStep); clampStepRef.current = clampStep

  const applyOffset = (off: number) => {
    offsetRef.current = off
    const strip = stripRef.current
    if (strip) strip.style.transform = `translateZ(${-WHEEL_RADIUS}px) rotateX(${off * WHEEL_STEP}deg)`
    const r = Math.round(off)
    if (r < winCRef.current - 3 || r > winCRef.current + 3) { winCRef.current = r; setWinC(r) }
  }
  const emit = (off: number) => {
    const r = Math.max(0, Math.min(maxIdx, Math.round(off)))
    if (r !== lastEmitRef.current) { lastEmitRef.current = r; onChangeRef.current(values[r]) }
  }
  const stopAnim = () => {
    if (animRef.current) { cancelAnimationFrame(animRef.current); animRef.current = 0 }
    animatingRef.current = false
  }
  const animateTo = (target: number, dur?: number) => {
    stopAnim()
    const dest = Math.max(0, Math.min(maxIdx, target))
    const from = offsetRef.current
    const dist = Math.abs(dest - from)
    if (dist < 0.001) { applyOffset(dest); emit(dest); return }
    const d = dur ?? Math.max(190, Math.min(560, 190 + dist * 42))
    const t0 = performance.now()
    animatingRef.current = true
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / d)
      const e = 1 - Math.pow(1 - t, 4)
      const off = from + (dest - from) * e
      applyOffset(off); emit(off)
      if (t < 1) animRef.current = requestAnimationFrame(tick)
      else { animRef.current = 0; animatingRef.current = false; applyOffset(dest); emit(dest) }
    }
    animRef.current = requestAnimationFrame(tick)
  }

  useLayoutEffect(() => { applyOffset(offsetRef.current) }, []) // eslint-disable-line
  useEffect(() => () => { stopAnim(); window.clearTimeout(wheelIdleRef.current) }, []) // eslint-disable-line
  useEffect(() => { // همگام‌سازی با مقدار بیرونی (مثل تایپ یا تغییر از جای دیگر)
    if (animatingRef.current || dragRef.current || editingRef.current) return
    const target = idxOf(value)
    if (Math.abs(offsetRef.current - target) > 0.001) animateTo(target)
  }, [value]) // eslint-disable-line

  useEffect(() => { // چرخ موس = چرخاندن سیلندر
    const el = frameRef.current; if (!el) return
    const h = (e: WheelEvent) => {
      if (editingRef.current) return
      e.preventDefault()
      wheelAccRef.current += e.deltaY * (e.deltaMode === 1 ? 16 : 1)
      window.clearTimeout(wheelIdleRef.current)
      wheelIdleRef.current = window.setTimeout(() => {
        const steps = Math.sign(wheelAccRef.current) * Math.max(1, Math.round(Math.abs(wheelAccRef.current) / 55))
        wheelAccRef.current = 0
        animateTo(Math.round(offsetRef.current) + steps, 190)
      }, 110)
    }
    el.addEventListener('wheel', h, { passive: false })
    return () => el.removeEventListener('wheel', h)
  }, []) // eslint-disable-line

  const onDown = (e: React.PointerEvent) => {
    if (editingRef.current) return
    if ((e.target as HTMLElement).closest('input')) return
    stopAnim()
    wheelAccRef.current = 0; window.clearTimeout(wheelIdleRef.current)
    dragRef.current = { y0: e.clientY, off0: offsetRef.current, moved: false, id: e.pointerId, samples: [{ t: performance.now(), off: offsetRef.current }] }
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId) } catch {}
  }
  const onMove = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d || e.pointerId !== d.id) return
    const dy = e.clientY - d.y0
    if (!d.moved && Math.abs(dy) > 5) { d.moved = true; setDragging(true) }
    if (!d.moved) return
    let off = d.off0 - dy / WHEEL_ITEM
    if (off < 0) off *= 0.32
    else if (off > maxIdx) off = maxIdx + (off - maxIdx) * 0.32
    applyOffset(off); emit(off)
    const now = performance.now()
    d.samples.push({ t: now, off })
    if (d.samples.length > 24) d.samples = d.samples.slice(-24)
  }
  const onUp = (e: React.PointerEvent) => {
    const d = dragRef.current; if (!d || e.pointerId !== d.id) return
    dragRef.current = null; setDragging(false)
    if (!d.moved) { // کلیک بدون کشیدن = تایپ مستقیم روی عدد وسط
      const cur = Math.max(0, Math.min(maxIdx, Math.round(offsetRef.current)))
      setCenterText(fmtRaw(values[cur]))
      setEditing(true); editingRef.current = true
      return
    }
    const now = performance.now()
    const s0 = d.samples.find(s => now - s.t <= 140) || d.samples[0] || { t: now, off: offsetRef.current }
    const dt = Math.max(16, now - s0.t) / 1000
    const vel = (offsetRef.current - s0.off) / dt
    animateTo(Math.round(offsetRef.current + vel * 0.22))
  }
  const commitEdit = () => {
    setEditing(false); editingRef.current = false
    if (cancelEditRef.current) { cancelEditRef.current = false; return }
    const parsed = parseFloat(normalizeDigits(centerText))
    if (isFinite(parsed)) onChangeRef.current(clampStepRef.current(parsed))
  }
  const onKeys = (e: React.KeyboardEvent) => {
    if (editing) return
    const cur = Math.round(offsetRef.current)
    if (e.key === 'ArrowUp') { e.preventDefault(); animateTo(cur + 1, 200) }
    else if (e.key === 'ArrowDown') { e.preventDefault(); animateTo(cur - 1, 200) }
    else if (e.key === 'PageUp') { e.preventDefault(); animateTo(cur + 5, 260) }
    else if (e.key === 'PageDown') { e.preventDefault(); animateTo(cur - 5, 260) }
    else if (e.key === 'Home') { e.preventDefault(); animateTo(0) }
    else if (e.key === 'End') { e.preventDefault(); animateTo(maxIdx) }
  }

  const rounded = Math.max(0, Math.min(maxIdx, Math.round(offsetRef.current)))
  const lo = Math.max(0, winC - WHEEL_WIN), hi = Math.min(maxIdx, winC + WHEEL_WIN)
  const items: React.ReactNode[] = []
  for (let i = lo; i <= hi; i++) {
    const dist = Math.abs(i - rounded)
    items.push(
      <div key={i} className={`wheel-item3d${i === rounded ? ' is-center' : ''}`}
        style={{ height: WHEEL_ITEM, marginTop: -WHEEL_ITEM / 2, opacity: dist === 0 ? 1 : dist === 1 ? 0.88 : dist === 2 ? 0.62 : 0.4, transform: `rotateX(${-i * WHEEL_STEP}deg) translateZ(${WHEEL_RADIUS}px)` }}>
        {fmt(values[i])}
      </div>
    )
  }
  return (
    <div ref={frameRef} className={`wheel-frame ${dragging ? 'dragging' : ''}`} tabIndex={0} role="spinbutton"
      aria-valuemin={values[0]} aria-valuemax={values[maxIdx]} aria-valuenow={values[rounded]}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onKeyDown={onKeys}>
      <div className="wheel-scene" style={{ height: WHEEL_ITEM * WHEEL_ROWS }}>
        <div ref={stripRef} className="wheel-strip">{items}</div>
      </div>
      <div className="wheel-band" />
      <div className="wheel-fade wheel-fade-top" />
      <div className="wheel-fade wheel-fade-bottom" />
      {editing && (
        <input className="wi-center-input" dir="ltr" inputMode="decimal" autoFocus value={centerText}
          onFocus={el => el.currentTarget.select()}
          onChange={el => setCenterText(el.target.value.replace(/[^\d.,٫۰-۹٠-٩-]/g, ''))}
          onBlur={commitEdit}
          onKeyDown={el => { if (el.key === 'Enter') (el.target as HTMLInputElement).blur(); if (el.key === 'Escape') { cancelEditRef.current = true; (el.target as HTMLInputElement).blur() } }} />
      )}
    </div>
  )
}

export function NumberWheel({ value, onChange, min, max, step = 1, decimals = 0, unit = '', compact, variant = 'popover', style }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; decimals?: number; unit?: string; compact?: boolean; variant?: 'popover' | 'inline'; style?: React.CSSProperties
}) {
  const [open, setOpen] = useState(false)
  const [scrubbing, setScrubbing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const wrapRef = useDismiss(() => setOpen(false))
  const editRef = useRef<HTMLDivElement>(null)
  const trigDragRef = useRef<{ y: number; val: number; moved: boolean } | null>(null)
  const skipCommitRef = useRef(false)
  const clampStep = (v: number) => {
    const snapped = Math.round((v - min) / step) * step + min
    return Math.round(Math.max(min, Math.min(max, snapped)) * 1000) / 1000
  }
  const fmtNum = (v: number) => {
    const r = Math.round(v / step) * step
    return decimals > 0 ? String(parseFloat(r.toFixed(decimals))) : String(Math.round(r))
  }
  const fmt = (v: number) => fmtNum(v) + unit
  const values = useMemo(() => {
    const n = Math.max(1, Math.round((max - min) / step) + 1)
    return Array.from({ length: n }, (_, i) => Math.round((min + i * step) * 1000) / 1000)
  }, [min, max, step])

  if (variant === 'inline') {
    return (
      <div className="wheel-inline" style={style}>
        <CylinderDrum values={values} step={step} fmt={fmt} fmtRaw={fmtNum} value={value} onChange={onChange} clampStep={clampStep} />
      </div>
    )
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
    const parsed = parseFloat(normalizeDigits(text))
    if (isFinite(parsed)) onChange(clampStep(parsed))
    setEditing(false)
  }
  return (
    <div className={`wheel ${compact ? 'wheel-compact' : ''}`} ref={wrapRef} style={style}>
      <div ref={editRef} className={`cselect-btn wheel-btn wheel-edit ${scrubbing ? 'dragging' : ''} ${open ? 'open' : ''}`}
        title="بکشید بالا/پایین برای تغییر — کلیک کنید و تایپ کنید"
        onPointerDown={tDown} onPointerMove={tMove} onPointerUp={tUp} onPointerCancel={tUp}>
        <input className="wheel-input" inputMode="decimal" dir="ltr"
          value={editing ? text : fmtNum(value)}
          onFocus={e => { setEditing(true); setText(fmtNum(value)); requestAnimationFrame(() => e.currentTarget.select()) }}
          onChange={e => setText(e.target.value.replace(/[^\d.,٫۰-۹٠-٩-]/g, ''))}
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
          <CylinderDrum values={values} step={step} fmt={fmt} fmtRaw={fmtNum} value={value} onChange={onChange} clampStep={clampStep} />
        </div>
      )}
    </div>
  )
}
