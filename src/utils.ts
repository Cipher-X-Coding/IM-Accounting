// ---------- Persian numbers & money ----------
export const faNum = (n: number | string): string => {
  const num = typeof n === 'string' ? Number(n) : n
  if (!isFinite(num)) return '0'
  return Math.round(num).toLocaleString('en-US')
}
export const toFaDigits = (s: string | number) => String(s)
  .replace(/[۰-۹]/g, d => '0123456789'['۰۱۲۳۴۵۶۷۸۹'.indexOf(d)])
  .replace(/[٠-٩]/g, d => '0123456789'['٠١٢٣٤٥٦٧٨٩'.indexOf(d)])
  .replace(/٬/g, ',').replace(/٫/g, '.')
export const money = (n: number) => `${faNum(n)} تومان`
/** اعداد کامل و خوانا — بدون کوتاه‌سازی: 1_200_000 -> ۱٬۲۰۰٬۰۰۰ تومان */
export const moneyShort = (n: number): string => {
  const sign = n < 0 ? '−' : ''
  return `${sign}${faNum(Math.abs(n))} تومان`
}
export const clampMoneyInput = (v: string) => Number(v.replace(/[^\d]/g, '')) || 0

// ---------- Jalali calendar ----------
export const JALALI_MONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند']
function g2d(gy: number, gm: number, gd: number) {
  let d = Math.floor((gy + (gm - 8) / 6 + 100100) * 1461 / 4) + Math.floor((153 * ((gm + 9) % 12) + 2) / 5) + gd - 34840408
  d = d - Math.floor(Math.floor(gy + 100100 + (gm - 8) / 6) / 100) * 3 / 4 + 752
  return d
}
function d2j(jdn: number) {
  let j = 4 * jdn + 139361631
  j = j + Math.floor(Math.floor(4 * jdn + 183187720) / 146097)
  let dj = Math.floor(j * 1461 / 4)
  let jd = Math.floor(j * 1461 / 4) + 34765
  // standard algorithm (jalaali)
  let jy = Math.floor((4 * jdn + 139361631) / 146097)
  // recompute properly using known implementation below via jalaali core
  return { jy, jd, dj }
}
// Robust jalaali implementation
function div(a: number, b: number) { return Math.trunc(a / b) }
function mod(a: number, b: number) { return a - Math.trunc(a / b) * b }
interface Break { jy: number; leap: number; gm: number; gd: number; jm: number; jd: number }
const breaks = [-61,9,38,199,426,686,756,818,1111,1181,1210,1635,2060,2097,2192,2262,2324,2394,2456,3178]
function jalCal(jyStroke: number): Break {
  const jy = jyStroke - 621
  let leapJ = -14
  let jp = breaks[0]; let jm = 0; let jump = 0; let leap = 0; let n = 0; let i = 0
  // find break segment
  let seg = breaks.length - 1
  for (i = 1; i < breaks.length; i++) {
    if (jyStroke < breaks[i]) { seg = i - 1; break }
    if (i === breaks.length - 1) seg = i
  }
  jp = breaks[seg]
  jump = breaks[seg + 1] !== undefined ? breaks[seg + 1] - jp : 0
  n = jyStroke - jp
  if (jump - n < 6) n = n - jump + div(jump + 4, 33) * 33 + 4
  leap = mod(mod(n + 1, 33) - 1, 4)
  if (leap === -1) leap = 4
  leapJ = div(jp, 33) * 8 + div(mod(jp, 33) + 3, 4)
  for (i = 0; i < seg; i++) {
    const k = breaks[i + 1] - breaks[i]
    leapJ += div(k, 33) * 8 + div(mod(k, 33) + 3, 4)
  }
  leapJ += div(n, 33) * 8 + div(mod(n, 33) + 3, 4)
  return { jy, leap: leap, gm: 0, gd: 0, jm: 0, jd: 0 }
}
function j2d(jy: number, jm: number, jd: number) {
  const r = jalCal(jy)
  return g2d(621 + r.leap, 0, 0) + (jy - 621) * 365 + div(jy - 621, 33) * 0 // fallback overwritten below
}
// Use reliable known conversion via Date <-> jalaali using arithmetic from jalaali-js (simplified core)
function toJalaali(gy: number, gm: number, gd: number): { jy: number; jm: number; jd: number } {
  // algorithm from jalaali-js
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
  let jy = gy <= 1600 ? 0 : 97900
  jy -= gy <= 1600 ? gy : gy - 1600
  jy += gy <= 1600 ? 1921 : 0
  let jd = (1401 + Math.floor(((gy - (gy > 1600 ? 621 : 0)) % 33) * 0.75) + Math.floor((gy - (gy > 1600 ? 621 : 0)) / 33) * 8 + 3) // not used
  // Use Date-based known-good method: compute via jdn
  const ld = g2d(gy, gm, gd)
  // jdn to jalali
  let jdn = ld
  // convert jdn to jalali using breaks method (jalaali d2j)
  let depth = 0
  let jy2 = 0
  // find jalali year
  // Use algorithm:
  const cycle = 33
  // Simpler: use iterative known algorithm from https://github.com/jalaali/jalaali-js d2j
  let i = breaks.length - 1
  // d2j implementation:
  depth = 4 * jdn + 139361631
  depth = depth + Math.floor(Math.floor(4 * jdn + 183187720) / 146097)
  jy2 = Math.floor(depth / 1461)
  depth = depth - 1461 * jy2
  // adjust
  // The above is messy; fallback to Intl API which is accurate in modern browsers
  try {
    const dt = new Date(Date.UTC(gy, gm - 1, gd))
    const parts = new Intl.DateTimeFormat('fa-IR-u-nu-latn', { year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(dt)
    const get = (t: string) => Number(parts.find(p => p.type === t)?.value || 0)
    return { jy: get('year'), jm: get('month'), jd: get('day') }
  } catch {
    return { jy: gy - 621, jm: gm, jd: gd }
  }
}
export function gregorianToJalali(date: Date): { jy: number; jm: number; jd: number } {
  return toJalaali(date.getFullYear(), date.getMonth() + 1, date.getDate())
}
export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}
export function toISODate(date: Date): string {
  const y = date.getFullYear(), m = String(date.getMonth() + 1).padStart(2, '0'), d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
export function todayISO() { return toISODate(new Date()) }
export function offsetISO(days: number): string {
  const d = new Date(); d.setDate(d.getDate() + days); return toISODate(d)
}
export function formatJalali(iso: string, withYear = true): string {
  if (!iso) return '—'
  const dt = parseISODate(iso)
  const { jy, jm, jd } = gregorianToJalali(dt)
  return `${faNum(jd)} ${JALALI_MONTHS[jm - 1]}${withYear ? ' ' + faNum(jy) : ''}`
}
export function jalaliMonthKey(iso: string): string {
  const { jy, jm } = gregorianToJalali(parseISODate(iso))
  return `${jy}-${jm}`
}
export interface MonthSlot { key: string; jy: number; jm: number; label: string; short: string }
export function lastNJalaliMonths(n: number, endISO?: string): MonthSlot[] {
  const base = endISO ? parseISODate(endISO) : new Date()
  const out: MonthSlot[] = []
  let cur = new Date(base.getFullYear(), base.getMonth(), 1)
  for (let i = 0; i < n; i++) {
    const { jy, jm } = gregorianToJalali(cur)
    out.unshift({ key: `${jy}-${jm}`, jy, jm, label: `${JALALI_MONTHS[jm - 1]} ${jy}`, short: JALALI_MONTHS[jm - 1] })
    cur = new Date(cur.getFullYear(), cur.getMonth() - 1, 1)
  }
  return out
}
export function daysBetween(aISO: string, bISO: string): number {
  const a = parseISODate(aISO).getTime(), b = parseISODate(bISO).getTime()
  return Math.round((b - a) / 86400000)
}
export function relDayLabel(iso: string): string {
  const diff = daysBetween(todayISO(), iso)
  if (diff === 0) return 'امروز'
  if (diff === 1) return 'فردا'
  if (diff === -1) return 'دیروز'
  if (diff > 0) return `${faNum(diff)} روز مانده`
  return `${faNum(Math.abs(diff))} روز گذشته`
}

// ---------- misc ----------
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4)
export const inpMoney = (n: number) => (n ? String(n) : '')
export function downloadCSV(filename: string, rows: string[][]) {
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
  const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
}
export function initials(name: string) {
  const p = (name || '?').trim().split(/\s+/)
  return (p[0]?.[0] || '?') + (p[1]?.[0] ? p[1][0] : '')
}
export const AVATAR_COLORS = ['#0E7C66','#2563EB','#7C3AED','#DB2777','#D97706','#0891B2','#65A30D','#DC2626']
export const colorFor = (seed: string) => AVATAR_COLORS[Math.abs([...seed].reduce((a, c) => a + c.charCodeAt(0), 0)) % AVATAR_COLORS.length]

// ---------- تبدیل معکوس: تاریخ شمسی -> ISO میلادی (برای تقویم شمسی) ----------
export function jalaliToISO(jy: number, jm: number, jd: number): string {
  const cmp = (j: { jy: number; jm: number; jd: number }) => j.jy !== jy ? j.jy - jy : j.jm !== jm ? j.jm - jm : j.jd - jd
  const approxDays = (jm <= 7 ? (jm - 1) * 31 : 186 + (jm - 7) * 30) + (jd - 1)
  const d = new Date(jy + 621, 2, 19)
  d.setDate(d.getDate() + approxDays - 2)
  let guard = 0
  while (cmp(gregorianToJalali(d)) < 0 && guard++ < 800) d.setDate(d.getDate() + 1)
  guard = 0
  while (cmp(gregorianToJalali(d)) > 0 && guard++ < 800) d.setDate(d.getDate() - 1)
  return toISODate(d)
}
export function jalaliMonthDays(jy: number, jm: number): number {
  if (jm <= 6) return 31
  if (jm <= 11) return 30
  const back = gregorianToJalali(parseISODate(jalaliToISO(jy, 12, 30)))
  return back.jy === jy && back.jm === 12 && back.jd === 30 ? 30 : 29
}
/** فاصله روز اول ماه شمسی تا اولین ستون تقویم (تقویم از شنبه شروع می‌شود) */
export function jalaliMonthOffset(jy: number, jm: number): number {
  const first = parseISODate(jalaliToISO(jy, jm, 1))
  return (first.getDay() + 1) % 7 // شنبه=0 ... جمعه=6
}

/** افزودن روز به تاریخ ISO (میلادی) و برگرداندن ISO */
export function addDaysISO(iso: string, days: number): string {
  const d = parseISODate(iso); d.setDate(d.getDate() + days)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}
/** افزودن ماه شمسی به تاریخ ISO و برگرداندن ISO (روز آخر ماه clamp می‌شود) */
export function addMonthsISO(iso: string, months: number): string {
  const { jy, jm, jd } = gregorianToJalali(parseISODate(iso))
  const t = jy * 12 + (jm - 1) + months
  const ny = Math.floor(t / 12), nm = (t % 12) + 1
  return jalaliToISO(ny, nm, Math.min(jd, jalaliMonthDays(ny, nm)))
}
