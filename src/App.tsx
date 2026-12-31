import { useEffect, useMemo, useRef, useState } from 'react'
import type { DB, Invoice, Expense, Client, Project, Account, OtherIncome, Service, Staff } from './types'
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, SERVICE_UNITS } from './types'
import { seedDB } from './seed'
import { accountBalance, buildLedger, currentMonthKey, effectiveStatus, invoicePaid, invoiceRemaining, invoiceSubtotal, invoiceTaxAmt, invoiceDiscountAmt, invoiceTotal, monthlySeries, prevMonthKey } from './calc'
import { faNum, money, moneyShort, formatJalali, todayISO, offsetISO, uid, toFaDigits, initials, colorFor, relDayLabel, daysBetween, gregorianToJalali, parseISODate, jalaliToISO, jalaliMonthDays, jalaliMonthKey, lastNJalaliMonths, JALALI_MONTHS, addDaysISO, addMonthsISO } from './utils'
import { Select, JalaliDatePicker, Tick, NumField } from './controls'
import { Avatar, Badge, Confirm, Empty, Field, IconArrowDown, IconArrowUp, IconCard, IconCash, IconChart, IconCheck, IconClock, IconDownload, IconEdit, IconExpense, IconEye, IconGrid, IconInvoice, IconPlus, IconPrint, IconProject, IconSearch, IconSettings, IconSwap, IconTrash, IconTrend, IconStaff, IconUsers, IconWallet, IconX, LogoMark, Modal } from './ui'

const LS_KEY = 'taraz-db-v1'
const THEME_KEY = 'taraz-theme'
function applyTheme(t: 'light' | 'dark') {
  document.documentElement.dataset.theme = t
  try { localStorage.setItem(THEME_KEY, t) } catch {}
  const m = document.querySelector('meta[name="theme-color"]')
  if (m) m.setAttribute('content', t === 'dark' ? '#0D1310' : '#0C1210')
}
const STATUS_META: Record<Invoice['status'], { label: string; tone: 'gray' | 'green' | 'amber' | 'red' | 'blue' | 'violet' }> = {
  draft: { label: 'پیش‌نویس', tone: 'gray' },
  sent: { label: 'ارسال‌شده', tone: 'blue' },
  partial: { label: 'پرداخت جزئی', tone: 'amber' },
  paid: { label: 'پرداخت‌شده', tone: 'green' },
  overdue: { label: 'سررسید گذشته', tone: 'red' },
  cancelled: { label: 'ابطال‌شده', tone: 'gray' },
}
const TYPE_META: Record<Account['type'], { label: string; bg: string; color: string }> = {
  bank: { label: 'حساب بانکی', bg: 'var(--blue-bg)', color: 'var(--blue)' },
  card: { label: 'کارت / کارتخوان', bg: 'var(--violet-bg)', color: 'var(--violet)' },
  cash: { label: 'صندوق نقد', bg: 'var(--green-bg)', color: 'var(--green)' },
  wallet: { label: 'کیف پول', bg: 'var(--amber-bg)', color: 'var(--amber)' },
}
const CAT_COLORS = ['#0E7C66', '#2E90FA', '#7A5AF8', '#F79009', '#F04438', '#12B76A', '#06AED4', '#EE46BC', '#98A2B3', '#B54708', '#175CD3']
const catColor = (c: string) => CAT_COLORS[Math.abs([...c].reduce((a, x) => a + x.charCodeAt(0), 0)) % CAT_COLORS.length]
type View = 'dashboard' | 'invoices' | 'expenses' | 'clients' | 'staff' | 'projects' | 'accounts' | 'reports' | 'forecast' | 'settings'


/** شمارنده متحرک اعداد KPI — از مقدار قبلی تا جدید با easing نرم */
function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const [disp, setDisp] = useState(0)
  const prevRef = useRef(0)
  useEffect(() => {
    const from = prevRef.current, to = value
    if (from === to) { setDisp(to); return }
    let raf = 0; const start = performance.now(), dur = 780
    const tick = (t: number) => {
      const pr = Math.min(1, (t - start) / dur)
      const e = 1 - Math.pow(1 - pr, 3)
      setDisp(from + (to - from) * e)
      if (pr < 1) raf = requestAnimationFrame(tick); else prevRef.current = to
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value])
  return <>{format(Math.round(disp))}</>
}
/** اسپارک‌لاین روند سود 6 ماه اخیر برای سایدبار */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const min = Math.min(...values), max = Math.max(...values), range = max - min || 1
  const pts = values.map((v, i) => `${(i * 120) / (values.length - 1)},${25 - ((v - min) / range) * 21}`).join(' ')
  return (
    <svg className="sparkline" viewBox="0 0 120 28" preserveAspectRatio="none" aria-hidden>
      <polygon points={`0,28 ${pts} 120,28`} fill="rgba(46,230,168,.12)" stroke="none" />
      <polyline points={pts} fill="none" stroke="#2EE6A8" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function loadDB(): DB {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) { const p = JSON.parse(raw); if (p && p.accounts && p.invoices) { if (!Array.isArray(p.services)) p.services = seedDB().services; if (!Array.isArray(p.staff)) p.staff = []; return p } }
  } catch {}
  return seedDB()
}
function nextInvoiceNumber(db: DB) {
  const jy = gregorianToJalali(new Date()).jy
  const n = db.invoices.length + 1
  return `INV-${toFaDigits(jy)}-${toFaDigits(String(n).padStart(3, '0'))}`
}

function generateDueRecurring(invoices: Invoice[]): { invoices: Invoice[]; count: number } {
  const list = invoices.map(i => ({ ...i }))
  const today = todayISO()
  let count = 0
  list.forEach(inv => {
    if (!inv.recurring || !inv.recurNextDate || inv.status === 'draft' || inv.status === 'cancelled') return
    while (inv.recurNextDate && inv.recurNextDate <= today) {
      const issue = inv.recurNextDate
      const diff = Math.max(0, daysBetween(inv.issueDate, inv.dueDate))
      const copy: Invoice = { ...inv, id: uid(), number: nextInvoiceNumber({ invoices: list } as DB), issueDate: issue, dueDate: addDaysISO(issue, diff), status: 'sent', payments: [], createdAt: today, recurring: false, recurNextDate: undefined }
      list.push(copy); count++
      inv.recurNextDate = addMonthsISO(issue, 1)
    }
  })
  return { invoices: list, count }
}
function pctChange(cur: number, prev: number): number | null {
  if (!prev) return cur > 0 ? 100 : null
  return Math.round(((cur - prev) / prev) * 100)
}

type PageHeadMeta = { title: string; sub: string; color: string; icon: any }
const PAGE_HEAD: Record<View, PageHeadMeta> = {
  dashboard: { title: 'داشبورد', sub: 'نمای کلی کسب‌وکارت در یک نگاه', color: '#0B6B4F', icon: <IconGrid /> },
  invoices: { title: 'فاکتورها', sub: 'صدور، پیگیری و دریافت‌ها', color: '#175CD3', icon: <IconInvoice /> },
  expenses: { title: 'هزینه‌ها و درآمدها', sub: 'ثبت و گردش مالی روزانه', color: '#B54708', icon: <IconExpense /> },
  clients: { title: 'مشتریان', sub: 'همه مشتری‌ها و سابقه همکاری', color: '#6941C6', icon: <IconUsers /> },
  staff: { title: 'نیروهای مجموعه', sub: 'تیم داخلی و پرداخت حقوق', color: '#93370D', icon: <IconStaff /> },
  projects: { title: 'پروژه‌ها', sub: 'کارهای در جریان و وضعیت پیشرفت', color: '#027A48', icon: <IconProject /> },
  accounts: { title: 'حساب‌ها', sub: 'موجودی و گردش حساب‌ها', color: '#0E7C66', icon: <IconWallet /> },
  reports: { title: 'گزارش‌ها', sub: 'تصویر مالی کسب‌وکار', color: '#363F72', icon: <IconChart /> },
  forecast: { title: 'پیش‌بینی مالی', sub: 'موجودی آینده بر اساس سررسیدها و تکرارها', color: '#0E7490', icon: <IconTrend /> },
  settings: { title: 'تنظیمات', sub: 'اطلاعات کسب‌وکار و مالیاتی', color: '#344054', icon: <IconSettings /> },
}

function PageHead({ head }: { head: PageHeadMeta }) {
  return (
    <header className="page-head" style={{ '--ph': head.color } as any}>
      <span className="ph-ic">{head.icon}</span>
      <div className="ph-txt">
        <h1 className="ph-title">{head.title.split(' ').map((w: string, i: number) => (
          <span className="ph-mask" key={i}><span className="ph-word" style={{ '--d': `${i * 80}ms` } as any}>{w}</span></span>
        ))}</h1>
        <div className="ph-meta"><span className="ph-bar" /><p className="ph-sub">{head.sub}</p></div>
      </div>
    </header>
  )
}

export default function App() {
  const [db, setDb] = useState<DB>(loadDB)
  const [view, setView] = useState<View>('dashboard')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => { try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' } })
  useEffect(() => { applyTheme(theme) }, [theme])
  const [toasts, setToasts] = useState<{ id: string; msg: string; kind: 'ok' | 'err' }[]>([])
  // modals
  const [invModal, setInvModal] = useState<{ mode: 'new' | 'edit'; inv?: Invoice } | null>(null)
  const [viewInvId, setViewInvId] = useState<string | null>(null)
  const [navCompact, setNavCompact] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [deferredInstall, setDeferredInstall] = useState<any>(null)
  useEffect(() => {
    const h = (e: any) => { e.preventDefault(); setDeferredInstall(e) }
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  const installApp = deferredInstall ? async () => { deferredInstall.prompt(); const { outcome } = await deferredInstall.userChoice; if (outcome === 'accepted') setDeferredInstall(null) } : undefined
  const navExpandUntilRef = useRef(0)
  const expandNav = (ms = 800) => { navExpandUntilRef.current = Date.now() + ms; setNavCompact(false) }
  useEffect(() => {
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const moved = Math.abs(y - lastY) > 2
      lastY = y
      if (moved && Date.now() > navExpandUntilRef.current) setNavCompact(true)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => { window.scrollTo(0, 0); expandNav(1500); setMoreOpen(false) }, [view])
  const recurRanRef = useRef(false)
  useEffect(() => {
    if (recurRanRef.current) return
    recurRanRef.current = true
    const { invoices: next, count } = generateDueRecurring(db.invoices)
    if (count > 0) { setDb(d => ({ ...d, invoices: next })); toast(`${faNum(count)} فاکتور تکراری ماهانه به‌صورت خودکار صادر شد`) }
  }, [])
  const [fabMenu, setFabMenu] = useState(false)
  const fabActions = [
    { label: 'فاکتور جدید', icon: <IconInvoice width={17} height={17} />, bg: 'var(--green-bg)', fg: 'var(--accent2)', fn: () => setInvModal({ mode: 'new' }) },
    { label: 'هزینه جدید', icon: <IconExpense width={17} height={17} />, bg: 'var(--red-bg)', fg: 'var(--red)', fn: () => setExpModal({ mode: 'new' }) },
    { label: 'درآمد جدید', icon: <IconCash width={17} height={17} />, bg: 'var(--green-bg)', fg: 'var(--green)', fn: () => setIncModal({ mode: 'new' }) },
    { label: 'مشتری جدید', icon: <IconUsers width={17} height={17} />, bg: 'var(--violet-bg)', fg: 'var(--violet)', fn: () => setClientModal({ mode: 'new' }) },
    { label: 'انتقال وجه', icon: <IconSwap width={17} height={17} />, bg: 'var(--blue-bg)', fg: 'var(--blue)', fn: () => setTransferOpen(true) },
  ]
  const [payInvId, setPayInvId] = useState<string | null>(null)
  const [expModal, setExpModal] = useState<{ mode: 'new' | 'edit'; exp?: Expense } | null>(null)
  const [incModal, setIncModal] = useState<{ mode: 'new' | 'edit'; inc?: OtherIncome } | null>(null)
  const [clientModal, setClientModal] = useState<{ mode: 'new' | 'edit'; client?: Client } | null>(null)
  const [projModal, setProjModal] = useState<{ mode: 'new' | 'edit'; proj?: Project } | null>(null)
  const [staffModal, setStaffModal] = useState<{ mode: 'new' | 'edit'; staff?: Staff } | null>(null)
  const [acctModal, setAcctModal] = useState<{ mode: 'new' | 'edit'; acct?: Account } | null>(null)
  const [transferOpen, setTransferOpen] = useState(false)
  const [clientDetailId, setClientDetailId] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<{ title: string; desc: string; action: () => void } | null>(null)

  useEffect(() => { try { localStorage.setItem(LS_KEY, JSON.stringify(db)) } catch {} }, [db])
  const toast = (msg: string, kind: 'ok' | 'err' = 'ok') => {
    const id = uid(); setToasts(t => [...t, { id, msg, kind }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 3400)
  }
  const askConfirm = (title: string, desc: string, action: () => void) => setConfirm({ title, desc, action })

  const clientById = useMemo(() => Object.fromEntries(db.clients.map(c => [c.id, c])), [db.clients])
  const projById = useMemo(() => Object.fromEntries(db.projects.map(p => [p.id, p])), [db.projects])
  const acctById = useMemo(() => Object.fromEntries(db.accounts.map(a => [a.id, a])), [db.accounts])
  const ledger = useMemo(() => buildLedger(db), [db])
  const monthKey = currentMonthKey(); const prevKey = prevMonthKey()

  const incomeIn = (key: string) => {
    let s = db.incomes.filter(i => formatJalaliKey(i.date) === key).reduce((a, i) => a + i.amount, 0)
    db.invoices.forEach(inv => { if (inv.status !== 'cancelled' && inv.kind !== 'expense') inv.payments.forEach(p => { if (formatJalaliKey(p.date) === key) s += p.amount }) })
    return s
  }
  const expenseIn = (key: string) => { let s = db.expenses.filter(e => formatJalaliKey(e.date) === key).reduce((a, e) => a + e.amount, 0); db.invoices.forEach(inv => { if (inv.kind === 'expense' && inv.status !== 'cancelled') inv.payments.forEach(p => { if (formatJalaliKey(p.date) === key) s += p.amount }) }); return s }
  const curIncome = incomeIn(monthKey), prevIncome = incomeIn(prevKey)
  const curExpense = expenseIn(monthKey), prevExpense = expenseIn(prevKey)
  const outstanding = db.invoices.filter(i => i.kind !== 'expense' && ['sent', 'partial', 'overdue'].includes(effectiveStatus(i))).reduce((s, i) => s + invoiceRemaining(i), 0)
  const overdueAmt = db.invoices.filter(i => i.kind !== 'expense' && effectiveStatus(i) === 'overdue').reduce((s, i) => s + invoiceRemaining(i), 0)
  const overdueCount = db.invoices.filter(i => i.kind !== 'expense' && effectiveStatus(i) === 'overdue').length
  const totalCash = db.accounts.reduce((s, a) => s + accountBalance(db, a.id), 0)
  const series = useMemo(() => monthlySeries(db, 6), [db])

  function formatJalaliKey(iso: string) { const { jy, jm } = gregorianToJalali(parseISODate(iso)); return `${jy}-${jm}` }

  // global search results
  const runSearch = (raw: string) => {
    const q = raw.trim(); if (q.length < 2) return [] as { kind: string; title: string; sub: string; go: () => void }[]
    const out: { kind: string; title: string; sub: string; go: () => void }[] = []
    db.clients.filter(c => (c.name + c.phone).includes(q)).slice(0, 3).forEach(c => out.push({ kind: 'مشتری', title: c.name, sub: c.phone, go: () => { setClientDetailId(c.id); setView('clients') } }))
    db.staff.filter(s => (s.name + (s.role || '') + s.phone).includes(q)).slice(0, 2).forEach(s => out.push({ kind: 'نیروی مجموعه', title: s.name, sub: ((s.role || '') + ' · ' + s.phone), go: () => setView('staff') }))
    db.invoices.filter(i => (i.number + i.title).includes(q)).slice(0, 3).forEach(i => out.push({ kind: 'فاکتور', title: i.number, sub: i.title, go: () => setViewInvId(i.id) }))
    db.projects.filter(p => p.name.includes(q)).slice(0, 3).forEach(p => out.push({ kind: 'پروژه', title: p.name, sub: clientById[p.clientId]?.name || '', go: () => setView('projects') }))
    db.expenses.filter(e => e.title.includes(q)).slice(0, 3).forEach(e => out.push({ kind: 'هزینه', title: e.title, sub: e.category + ' · ' + moneyShort(e.amount), go: () => setExpModal({ mode: 'edit', exp: e }) }))
    db.incomes.filter(i => i.title.includes(q)).slice(0, 3).forEach(i => out.push({ kind: 'درآمد', title: i.title, sub: i.category + ' · ' + moneyShort(i.amount), go: () => setIncModal({ mode: 'edit', inc: i }) }))
    return out
  }
  const [searchOpen, setSearchOpen] = useState(false)
  const [overlayQ, setOverlayQ] = useState('')
  const [overlayIdx, setOverlayIdx] = useState(0)
  const overlayResults = useMemo(() => runSearch(overlayQ), [overlayQ, db, clientById]) // eslint-disable-line
  const pickSearch = (r: any) => { r.go(); setSearchOpen(false); setOverlayQ('') }

  const navItems: { id: View; label: string; icon: any; badge?: number }[] = [
    { id: 'dashboard', label: 'داشبورد', icon: <IconGrid /> },
    { id: 'invoices', label: 'فاکتورها', icon: <IconInvoice />, badge: overdueCount || undefined },
    { id: 'expenses', label: 'هزینه‌ها و درآمدها', icon: <IconExpense /> },
    { id: 'clients', label: 'مشتریان', icon: <IconUsers /> },
    { id: 'staff', label: 'نیروهای مجموعه', icon: <IconStaff /> },
    { id: 'projects', label: 'پروژه‌ها', icon: <IconProject /> },
    { id: 'accounts', label: 'حساب‌ها', icon: <IconWallet /> },
    { id: 'reports', label: 'گزارش‌ها', icon: <IconChart /> },
    { id: 'forecast', label: 'پیش‌بینی', icon: <IconTrend /> },
    { id: 'settings', label: 'تنظیمات', icon: <IconSettings /> },
  ]

  return (
    <div className={`app${navCompact ? ' nav-compact' : ''}`}>
      <aside className="sidebar">
        <div className="brand"><LogoMark /><div><h1>تراز</h1><p>{db.settings.businessName} · Taraz Books</p></div></div>
        <nav className="nav">
          <div className="nav-label">منوی اصلی</div>
          {navItems.slice(0, 7).map(n => <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}>{n.icon}{n.label}{n.badge ? <span className="count">{faNum(n.badge)}</span> : null}</button>)}
          <div className="nav-label">تحلیل و سیستم</div>
          {navItems.slice(7).map(n => <button key={n.id} className={`nav-item ${view === n.id ? 'active' : ''}`} onClick={() => setView(n.id)}>{n.icon}{n.label}{n.badge ? <span className="count">{faNum(n.badge)}</span> : null}</button>)}
        </nav>
        <div className="side-foot">
          <div className="cash-pill"><small>موجودی کل حساب‌ها</small><strong>{moneyShort(totalCash)}</strong>{curIncome - curExpense !== 0 && <div className="trend">{curIncome - curExpense >= 0 ? '▲' : '▼'} سود این ماه: {moneyShort(Math.abs(curIncome - curExpense))}</div>}<Sparkline values={series.map((s: any) => s.profit)} /></div>
          <div style={{ fontSize: 11.5, color: '#7E8F85', padding: '0 6px' }}>داده نمونه · ذخیره خودکار روی همین مرورگر</div>
        </div>
      </aside>

      <main className="main">
        <PageHead key={view} head={PAGE_HEAD[view]} />

        {view === 'dashboard' && <Dashboard db={db} series={series} curIncome={curIncome} prevIncome={prevIncome} curExpense={curExpense} prevExpense={prevExpense} outstanding={outstanding} overdueAmt={overdueAmt} overdueCount={overdueCount} ledger={ledger} clientById={clientById}
          onNewInvoice={() => setInvModal({ mode: 'new' })} onNewExpense={() => setExpModal({ mode: 'new' })} onNewClient={() => setClientModal({ mode: 'new' })} onTransfer={() => setTransferOpen(true)}
          onViewInvoice={setViewInvId} onPayInvoice={setPayInvId} onGo={setView} onViewClient={setClientDetailId} />}

        {view === 'invoices' && <InvoicesPage db={db} clientById={clientById} projById={projById} onNew={() => setInvModal({ mode: 'new' })} onEdit={inv => setInvModal({ mode: 'edit', inv })} onView={setViewInvId} onPay={setPayInvId} onGroupPay={(items: any[]) => { setDb((d: DB) => ({ ...d, invoices: d.invoices.map(iv => { const f = items.find((x: any) => x.invoiceId === iv.id); return f ? { ...iv, payments: [...iv.payments, f.payment] } : iv }) })); toast(`پرداخت گروهی ${faNum(items.length)} فاکتور ثبت شد`) }}
          onDelete={inv => askConfirm('حذف فاکتور', `فاکتور ${inv.number} حذف شود؟ سوابق پرداخت آن نیز پاک می‌شود.`, () => { setDb(d => ({ ...d, invoices: d.invoices.filter(x => x.id !== inv.id) })); toast('فاکتور حذف شد') })}
          onStatus={(inv, st) => { setDb(d => ({ ...d, invoices: d.invoices.map(x => x.id === inv.id ? { ...x, status: st } : x) })); toast('وضعیت فاکتور به‌روز شد') }} toast={toast} />}

        {view === 'expenses' && <ExpensesPage db={db} clientById={clientById} projById={projById} ledger={ledger} acctById={acctById}
          onNewExp={() => setExpModal({ mode: 'new' })} onEditExp={e => setExpModal({ mode: 'edit', exp: e })} onNewInc={() => setIncModal({ mode: 'new' })} onEditInc={i => setIncModal({ mode: 'edit', inc: i })}
          onDeleteExp={e => askConfirm('حذف هزینه', `«${e.title}» به مبلغ ${money(e.amount)} حذف شود؟`, () => { setDb(d => ({ ...d, expenses: d.expenses.filter(x => x.id !== e.id) })); toast('هزینه حذف شد') })}
          onDeleteInc={i => askConfirm('حذف درآمد', `«${i.title}» حذف شود؟`, () => { setDb(d => ({ ...d, incomes: d.incomes.filter(x => x.id !== i.id) })); toast('درآمد حذف شد') })} />}

        {view === 'clients' && <ClientsPage db={db} onNew={() => setClientModal({ mode: 'new' })} onEdit={c => setClientModal({ mode: 'edit', client: c })} onDetail={setClientDetailId}
          onNewInvoice={c => setInvModal({ mode: 'new' })} toast={toast} />}

        {view === 'staff' && <StaffPage db={db} onNew={() => setStaffModal({ mode: 'new' })} onEdit={s => setStaffModal({ mode: 'edit', staff: s })} onDelete={s => askConfirm('حذف نیروی مجموعه', `«${s.name}» حذف شود؟`, () => { setDb(d => ({ ...d, staff: d.staff.filter(x => x.id !== s.id) })); toast('نیرو حذف شد') })} onPaySalary={s => setExpModal({ mode: 'new', exp: { title: `حقوق ${s.name}`, amount: s.monthlySalary || 0, staffId: s.id } as any })} />}
        {view === 'projects' && <ProjectsPage db={db} clientById={clientById} onNew={() => setProjModal({ mode: 'new' })} onEdit={p => setProjModal({ mode: 'edit', proj: p })}
          onDelete={p => askConfirm('حذف پروژه', `پروژه «${p.name}» حذف شود؟ فاکتورهای مرتبط بدون پروژه می‌مانند.`, () => { setDb(d => ({ ...d, projects: d.projects.filter(x => x.id !== p.id), invoices: d.invoices.map(i => i.projectId === p.id ? { ...i, projectId: undefined } : i) })); toast('پروژه حذف شد') })} />}

        {view === 'accounts' && <AccountsPage db={db} ledger={ledger} onNew={() => setAcctModal({ mode: 'new' })} onEdit={a => setAcctModal({ mode: 'edit', acct: a })} onTransfer={() => setTransferOpen(true)}
          onDelete={a => { if (db.invoices.some(i => i.payments.some(p => p.accountId === a.id)) || db.expenses.some(e => e.accountId === a.id)) { toast('این حساب تراکنش دارد؛ اول تراکنش‌ها را حذف کنید', 'err'); return } askConfirm('حذف حساب', `حساب «${a.name}» حذف شود؟`, () => { setDb(d => ({ ...d, accounts: d.accounts.filter(x => x.id !== a.id) })); toast('حساب حذف شد') }) }} />}

        {view === 'reports' && <ReportsPage db={db} clientById={clientById} series={series} toast={toast} />}
        {view === 'forecast' && <ForecastPage db={db} clientById={clientById} />}
        {view === 'settings' && <SettingsPage db={db} setDb={setDb} toast={toast} askConfirm={askConfirm} installApp={installApp} theme={theme} onTheme={setTheme} />}

        <p style={{ color: 'var(--faint)', fontSize: 12, marginTop: 28, textAlign: 'center' }}>تراز — حسابداری مینیمال برای آژانس‌ها و کسب‌وکارهای خدماتی · همه داده‌ها فقط روی مرورگر شما ذخیره می‌شود</p>
      </main>

      <div className="bottom-fade" aria-hidden="true" />
      {moreOpen && <div className="more-backdrop" onClick={() => setMoreOpen(false)} />}
      <nav className={`mobile-nav${navCompact ? ' compact' : ''}`} onClick={() => expandNav()}>
        {navItems.filter(n => ['dashboard', 'invoices', 'expenses', 'clients', 'reports'].includes(n.id)).map(n => <button key={n.id} className={view === n.id ? 'active' : ''} onClick={() => setView(n.id)}>{n.icon}<span className="mnav-label">{n.label.replace(' و درآمدها', '')}</span></button>)}
        <button className={['projects', 'accounts', 'settings'].includes(view) ? 'active' : ''} onClick={() => { setMoreOpen(o => !o); setFabMenu(false) }} aria-label="بیشتر">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9" /><circle cx="12" cy="12" r="1.9" /><circle cx="19" cy="12" r="1.9" /></svg><span className="mnav-label">بیشتر</span>
        </button>
      </nav>
      {moreOpen && <div className="more-sheet" role="menu">
        {navItems.filter(n => ['staff', 'projects', 'accounts', 'forecast', 'settings'].includes(n.id)).map(n => (
          <button key={n.id} className={`more-item ${view === n.id ? 'active' : ''}`} onClick={() => { setView(n.id); setMoreOpen(false) }}>
            <span className="more-ic">{n.icon}</span>
            <span className="more-lb">{n.label}</span>
            <span className="more-ch"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg></span>
          </button>
        ))}
      </div>}
      <button type="button" className={`fab fab-search-btn${navCompact ? ' compact' : ''}${moreOpen ? ' fab-hidden' : ''}`} aria-label="جستجوی سراسری" onClick={() => setSearchOpen(true)}><IconSearch width={22} height={22} /></button>
      <div className={`fab-create-wrap${navCompact ? ' compact' : ''}${moreOpen ? ' fab-hidden' : ''}`}>
        {fabMenu && <>
          <div className="fab-backdrop" onClick={() => setFabMenu(false)} />
          <div className="fab-menu">
            {fabActions.map((a, i) => <button type="button" key={a.label} style={{ animationDelay: (i * 40) + 'ms' }} onClick={() => { a.fn(); setFabMenu(false) }}><span className="fab-mi" style={{ background: a.bg, color: a.fg }}>{a.icon}</span>{a.label}</button>)}
          </div>
        </>}
        <button type="button" className={`fab fab-create-btn${fabMenu ? ' open' : ''}`} aria-label="ثبت سریع" onClick={() => setFabMenu(!fabMenu)}><IconPlus width={24} height={24} /></button>
      </div>
      {searchOpen && <div className="gsearch-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setSearchOpen(false) }}>
        <div className="gsearch-panel">
          <div className="gsearch-input"><IconSearch width={20} height={20} /><input autoFocus value={overlayQ} onChange={e => { setOverlayQ(e.target.value); setOverlayIdx(0) }} placeholder="جستجو در کل سیستم: مشتری، فاکتور، پروژه، هزینه، درآمد…" onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setOverlayIdx(i => Math.min(i + 1, overlayResults.length - 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setOverlayIdx(i => Math.max(i - 1, 0)) } else if (e.key === 'Enter' && overlayResults[overlayIdx]) { pickSearch(overlayResults[overlayIdx]) } else if (e.key === 'Escape') setSearchOpen(false) }} />{overlayQ && <button type="button" onClick={() => setOverlayQ('')}><IconX width={15} height={15} /></button>}</div>
          <div className="gsearch-results">
            {overlayQ.trim().length < 2 ? <div className="gsearch-hint">حداقل دو حرف بنویسید تا نتایج نمایش داده شود</div>
              : overlayResults.length === 0 ? <div className="gsearch-hint">نتیجه‌ای پیدا نشد</div>
              : overlayResults.map((r, i) => <button type="button" key={i} className={i === overlayIdx ? 'active' : ''} onMouseEnter={() => setOverlayIdx(i)} onClick={() => pickSearch(r)}><Badge tone="gray">{r.kind}</Badge><span className="gs-main"><span className="row-main">{r.title}</span><small>{r.sub}</small></span></button>)}
          </div>
          <div className="gsearch-foot"><span>↑ ↓ جابه‌جایی</span><span>Enter انتخاب</span><span>Esc بستن</span></div>
        </div>
      </div>}

      {/* ---------- Modals ---------- */}
      {invModal && <InvoiceFormModal key={invModal.mode + (invModal.inv?.id || 'new')} db={db} inv={invModal.inv} onClose={() => setInvModal(null)}
        onSave={vals => {
          setDb(d => invModal.mode === 'new' ? { ...d, invoices: [vals, ...d.invoices] } : { ...d, invoices: d.invoices.map(x => x.id === (vals as Invoice).id ? vals as Invoice : x) })
          setInvModal(null); toast(invModal.mode === 'new' ? `فاکتور ${vals.number} صادر شد` : 'فاکتور ذخیره شد'); if (invModal.mode === 'new') setViewInvId(vals.id)
        }} toast={toast} onNewClient={() => setClientModal({ mode: 'new' })} />}

      {viewInvId && (() => { const inv = db.invoices.find(i => i.id === viewInvId); return inv ? <InvoiceView db={db} inv={inv} client={clientById[inv.clientId]} project={inv.projectId ? projById[inv.projectId] : undefined} onClose={() => setViewInvId(null)} onPay={() => setPayInvId(inv.id)} onEdit={() => { setViewInvId(null); setInvModal({ mode: 'edit', inv }) }} onDelete={() => { askConfirm('حذف فاکتور', `فاکتور ${inv.number} حذف شود؟`, () => { setDb(d => ({ ...d, invoices: d.invoices.filter(x => x.id !== inv.id) })); setViewInvId(null); toast('فاکتور حذف شد') }) }} /> : null })()}

      {payInvId && (() => { const inv = db.invoices.find(i => i.id === payInvId); return inv ? <PaymentModal db={db} inv={inv} onClose={() => setPayInvId(null)} onSave={p => { setDb(d => ({ ...d, invoices: d.invoices.map(x => x.id === inv.id ? { ...x, payments: [...x.payments, p], status: invoiceRemaining({ ...x, payments: [...x.payments, p] }) <= 0 ? 'paid' : 'partial' as Invoice['status'] } : x) })); setPayInvId(null); toast('پرداخت ثبت شد') }} /> : null })()}

      {staffModal && <StaffFormModal key={staffModal.staff?.id || 'new'} staff={staffModal.staff} onClose={() => setStaffModal(null)} onSave={s => { setDb(d => staffModal.mode === 'new' ? { ...d, staff: [s, ...d.staff] } : { ...d, staff: d.staff.map(x => x.id === s.id ? s : x) }); setStaffModal(null); toast('نیرو ذخیره شد') }} />}
      {expModal && <ExpenseFormModal key={expModal.exp?.id || 'new'} db={db} exp={expModal.exp} onClose={() => setExpModal(null)} onCreateInvoice={inv => setDb(d => ({ ...d, invoices: [inv, ...d.invoices] }))} onSave={e => { setDb(d => expModal.mode === 'new' ? { ...d, expenses: [e, ...d.expenses] } : { ...d, expenses: d.expenses.map(x => x.id === e.id ? e : x) }); setExpModal(null); toast('هزینه ذخیره شد') }} onDelete={() => askConfirm('حذف هزینه', `«${expModal.exp?.title}» به مبلغ ${money(expModal.exp?.amount || 0)} حذف شود؟`, () => { setDb(d => ({ ...d, expenses: d.expenses.filter(x => x.id !== expModal.exp?.id) })); setExpModal(null); toast('هزینه حذف شد') })} />}
      {incModal && <IncomeFormModal key={incModal.inc?.id || 'new'} db={db} inc={incModal.inc} onClose={() => setIncModal(null)} onCreateInvoice={inv => setDb(d => ({ ...d, invoices: [inv, ...d.invoices] }))} onSave={i => { setDb(d => incModal.mode === 'new' ? { ...d, incomes: [i, ...d.incomes] } : { ...d, incomes: d.incomes.map(x => x.id === i.id ? i : x) }); setIncModal(null); toast('درآمد ذخیره شد') }} onDelete={() => askConfirm('حذف درآمد', `«${incModal.inc?.title}» حذف شود؟`, () => { setDb(d => ({ ...d, incomes: d.incomes.filter(x => x.id !== incModal.inc?.id) })); setIncModal(null); toast('درآمد حذف شد') })} />}
      {clientModal && <ClientFormModal key={clientModal.client?.id || 'new'} client={clientModal.client} onClose={() => setClientModal(null)} onSave={c => { setDb(d => clientModal.mode === 'new' ? { ...d, clients: [c, ...d.clients] } : { ...d, clients: d.clients.map(x => x.id === c.id ? c : x) }); setClientModal(null); toast('مشتری ذخیره شد') }} />}
      {projModal && <ProjectFormModal key={projModal.proj?.id || 'new'} db={db} proj={projModal.proj} onClose={() => setProjModal(null)} onSave={p => {
        if (projModal.mode === 'new') {
          const newInv: Invoice | null = p.budget > 0 ? { id: uid(), number: nextInvoiceNumber(db), clientId: p.clientId, projectId: p.id, title: `فاکتور پروژه ${p.name}`, kind: 'income', items: [{ id: uid(), desc: `مبلغ قرارداد پروژه ${p.name}`, qty: 1, rate: p.budget }], discountPct: 0, taxRate: 0, status: 'sent', issueDate: todayISO(), dueDate: p.deadline, notes: '', payments: [], createdAt: todayISO() } : null
          setDb(d => ({ ...d, projects: [p, ...d.projects], invoices: newInv ? [newInv, ...d.invoices] : d.invoices }))
          setProjModal(null); toast(newInv ? `پروژه ساخته شد و فاکتور درآمد ${newInv.number} به مبلغ ${moneyShort(p.budget)} صادر شد` : 'پروژه ذخیره شد')
        } else { setDb(d => ({ ...d, projects: d.projects.map(x => x.id === p.id ? p : x) })); setProjModal(null); toast('پروژه ذخیره شد') }
      }} />}
      {acctModal && <AccountFormModal key={acctModal.acct?.id || 'new'} acct={acctModal.acct} onClose={() => setAcctModal(null)} onSave={a => { setDb(d => acctModal.mode === 'new' ? { ...d, accounts: [...d.accounts, a] } : { ...d, accounts: d.accounts.map(x => x.id === a.id ? a : x) }); setAcctModal(null); toast('حساب ذخیره شد') }} />}
      {transferOpen && <TransferModal db={db} onClose={() => setTransferOpen(false)} onSave={t => { setDb(d => ({ ...d, transfers: [t, ...d.transfers] })); setTransferOpen(false); toast('انتقال وجه انجام شد') }} />}
      {clientDetailId && (() => { const c = clientById[clientDetailId]; return c ? <ClientDetail db={db} client={c} onClose={() => setClientDetailId(null)} onEdit={() => { setClientDetailId(null); setClientModal({ mode: 'edit', client: c }) }} onViewInvoice={id => { setClientDetailId(null); setViewInvId(id) }} onNewInvoice={() => { setClientDetailId(null); setInvModal({ mode: 'new' }) }} /> : null })()}

      {confirm && <Confirm open title={confirm.title} desc={confirm.desc} onCancel={() => setConfirm(null)} onOk={() => { confirm.action(); setConfirm(null) }} />}
      <div className="toasts">{toasts.map(t => <div key={t.id} className="toast" style={t.kind === 'err' ? { background: '#B42318' } : undefined}><span className="t-ico" style={t.kind === 'err' ? { background: 'rgba(255,255,255,.25)' } : undefined}>{t.kind === 'err' ? <IconX width={13} height={13} /> : <IconCheck width={14} height={14} />}</span>{t.msg}</div>)}</div>
    </div>
  )
}

/* ================= Dashboard ================= */
function Delta({ cur, prev, invert }: { cur: number; prev: number; invert?: boolean }) {
  const v = pctChange(cur, prev)
  if (v === null) return <span className="delta" style={{ color: 'var(--muted)' }}>—</span>
  const good = invert ? v < 0 : v >= 0
  return <span className={`delta ${good ? 'up' : 'down'}`}>{v >= 0 ? '▲' : '▼'} {faNum(Math.abs(v))}%</span>
}
function Dashboard(props: any) {
  const { db, series, curIncome, prevIncome, curExpense, prevExpense, outstanding, overdueAmt, overdueCount, ledger, clientById, onNewInvoice, onNewExpense, onNewClient, onTransfer, onViewInvoice, onPayInvoice, onGo, onViewClient } = props
  const [cfMode, setCfMode] = useState<'flow' | 'profit'>('flow')
  const [cfRange, setCfRange] = useState(6)
  const cfSeries = useMemo(() => monthlySeries(db, cfRange), [db, cfRange])
  const [dashPeriod, setDashPeriod] = useState<'month' | 'last' | 'q3' | 'year' | 'all'>('month')
  const { jy: nowJy, jm: nowJm } = gregorianToJalali(new Date())
  const mRange = (back: number) => { const idx = nowJy * 12 + (nowJm - 1) - back; const y = Math.floor(idx / 12), m = (idx % 12) + 1; return { from: jalaliToISO(y, m, 1), to: jalaliToISO(y, m, jalaliMonthDays(y, m)), y, m } }
  const dp = (() => {
    switch (dashPeriod) {
      case 'last': { const c = mRange(1), p = mRange(2); return { from: c.from, to: c.to, pfrom: p.from, pto: p.to, name: `${JALALI_MONTHS[c.m - 1]} ${faNum(c.y)}`, short: 'ماه گذشته', months: 1 } }
      case 'q3': { const x1 = mRange(2), x2 = mRange(0), x3 = mRange(5), x4 = mRange(3); return { from: x1.from, to: x2.to, pfrom: x3.from, pto: x4.to, name: '۳ ماه اخیر', short: '۳ ماه اخیر', months: 3 } }
      case 'year': return { from: jalaliToISO(nowJy, 1, 1), to: jalaliToISO(nowJy, 12, jalaliMonthDays(nowJy, 12)), pfrom: jalaliToISO(nowJy - 1, 1, 1), pto: jalaliToISO(nowJy - 1, 12, jalaliMonthDays(nowJy - 1, 12)), name: `سال ${faNum(nowJy)}`, short: 'امسال', months: 12 }
      case 'all': return { from: '0001-01-01', to: '9999-12-31', pfrom: '', pto: '', name: 'کل دوره', short: 'کل دوره', months: 12 }
      default: { const c = mRange(0), p = mRange(1); return { from: c.from, to: c.to, pfrom: p.from, pto: p.to, name: `${JALALI_MONTHS[c.m - 1]} ${faNum(c.y)}`, short: 'این ماه', months: 1 } }
    }
  })()
  const inRange = (d: string, f: string = dp.from, t: string = dp.to) => d >= f && d <= t
  const sumCash = (f: string, t: string) => db.invoices.filter((i: Invoice) => i.status !== 'cancelled' && i.kind !== 'expense').reduce((s: number, i: Invoice) => s + i.payments.filter((pp: any) => pp.date >= f && pp.date <= t).reduce((a: number, pp: any) => a + pp.amount, 0), 0)
  const fCashIn = sumCash(dp.from, dp.to)
  const fOtherInc = db.incomes.filter((i: OtherIncome) => inRange(i.date)).reduce((s: number, i: OtherIncome) => s + i.amount, 0)
  const fIncome = fCashIn + fOtherInc
  const fExpense = db.expenses.filter((e: Expense) => inRange(e.date)).reduce((s: number, e: Expense) => s + e.amount, 0) + db.invoices.filter((i: Invoice) => i.kind === 'expense' && i.status !== 'cancelled').reduce((s: number, i: Invoice) => s + i.payments.filter((pp: any) => inRange(pp.date)).reduce((a: number, pp: any) => a + pp.amount, 0), 0)
  const fPrevIncome = dp.pfrom ? sumCash(dp.pfrom, dp.pto) + db.incomes.filter((i: OtherIncome) => i.date >= dp.pfrom && i.date <= dp.pto).reduce((s: number, i: OtherIncome) => s + i.amount, 0) : null
  const fPrevExpense = dp.pfrom ? db.expenses.filter((e: Expense) => e.date >= dp.pfrom && e.date <= dp.pto).reduce((s: number, e: Expense) => s + e.amount, 0) : null
  const fExpCats = (() => { const m = new Map<string, number>(); db.expenses.filter((e: Expense) => inRange(e.date)).forEach((e: Expense) => m.set(e.category, (m.get(e.category) || 0) + e.amount)); return [...m.entries()].sort((x, y) => y[1] - x[1]) })()
  const fExpCount = db.expenses.filter((e: Expense) => inRange(e.date)).length
  const fRecurring = db.expenses.filter((e: Expense) => e.recurring && inRange(e.date)).reduce((s: number, e: Expense) => s + e.amount, 0)
  const maxV = Math.max(1, ...cfSeries.map((s: any) => Math.max(s.income, s.expense)))
  const cats = useMemo(() => {
    const m = new Map<string, number>(); db.expenses.filter((e: Expense) => inRange(e.date)).forEach((e: Expense) => m.set(e.category, (m.get(e.category) || 0) + e.amount))
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
  }, [db.expenses, dashPeriod])
  const catTotal = cats.reduce((s: number, c: any) => s + c[1], 0) || 1
  const overdue = db.invoices.filter((i: Invoice) => i.kind !== 'expense' && effectiveStatus(i) === 'overdue').sort((a: Invoice, b: Invoice) => a.dueDate.localeCompare(b.dueDate))
  const activeProjects = db.projects.filter((p: Project) => p.status === 'active')
  // --- تمرکز روی درآمد/هزینه/سود این ماه (برای پنل اصلی) ---
  const monthKeyOf = (iso: string) => { const { jy, jm } = gregorianToJalali(parseISODate(iso)); return `${jy}-${jm}` }
  const mk = currentMonthKey()
  const cashInMonth = db.invoices.filter((i: Invoice) => i.status !== 'cancelled').reduce((s: number, i: Invoice) => s + i.payments.filter((pp: any) => monthKeyOf(pp.date) === mk).reduce((a: number, pp: any) => a + pp.amount, 0), 0)
  const otherIncMonth = db.incomes.filter((i: OtherIncome) => monthKeyOf(i.date) === mk).reduce((s: number, i: OtherIncome) => s + i.amount, 0)
  const expMonthCats = (() => { const m = new Map<string, number>(); db.expenses.filter((e: Expense) => monthKeyOf(e.date) === mk).forEach((e: Expense) => m.set(e.category, (m.get(e.category) || 0) + e.amount)); return [...m.entries()].sort((a, b) => b[1] - a[1]) })()
  const profit = fIncome - fExpense
  const goal = db.settings.monthlyGoal || 0
  const goalPct = goal > 0 ? Math.round((fIncome / goal) * 100) : 0
  const margin = fIncome ? Math.round((profit / fIncome) * 100) : 0
  const expShare = fIncome ? Math.round((fExpense / fIncome) * 100) : 0
  const maxIE = Math.max(fIncome, fExpense, 1)
  const maxProfitAbs = Math.max(1, ...cfSeries.map((s: any) => Math.abs(s.profit)))
  const curMonthObj = gregorianToJalali(new Date())
  const curMonthName = `${JALALI_MONTHS[curMonthObj.jm - 1]} ${faNum(curMonthObj.jy)}`
  const ringR = 34, ringC = 2 * Math.PI * ringR
  const ringOffset = ringC * (1 - Math.max(0, Math.min(100, margin)) / 100)
  const allExpTotal = db.expenses.reduce((s: number, e: Expense) => s + e.amount, 0)
  const recurringMonth = db.expenses.filter((e: Expense) => e.recurring && monthKeyOf(e.date) === mk).reduce((s: number, e: Expense) => s + e.amount, 0)
  const cashShare = fIncome ? Math.round((fCashIn / fIncome) * 100) : 0
  const topExpShare = fExpCats[0] && fExpense ? Math.round((fExpCats[0][1] / fExpense) * 100) : 0
  const bestMonth = series.reduce((b: any, s: any) => (!b || s.profit > b.profit) ? s : b, null)
  const worstMonth = series.reduce((b: any, s: any) => (!b || s.profit < b.profit) ? s : b, null)
  // donut segments
  let acc = 0; const R = 52, C = 2 * Math.PI * R
  const segs = cats.map(([name, amt]: any) => { const frac = amt / catTotal; const o = acc; acc += frac; return { name, amt, frac, offset: o } })
  return <>
    <div className="quick-bar">
      <button className="qbtn" onClick={onNewInvoice}><span className="q-ico" style={{ background: 'var(--green-bg)', color: 'var(--green)' }}><IconInvoice width={14} height={14} /></span> صدور فاکتور</button>
      <button className="qbtn" onClick={onNewExpense}><span className="q-ico" style={{ background: 'var(--red-bg)', color: 'var(--red)' }}><IconExpense width={14} height={14} /></span> ثبت هزینه</button>
      <button className="qbtn" onClick={onNewClient}><span className="q-ico" style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}><IconUsers width={14} height={14} /></span> افزودن مشتری</button>
      <button className="qbtn" onClick={onTransfer}><span className="q-ico" style={{ background: 'var(--amber-bg)', color: 'var(--amber)' }}><IconSwap width={14} height={14} /></span> انتقال وجه</button>
    </div>

    <div className="dash-frow">
      <div className="cf-tabs dash-period">
        {([['month', 'این ماه'], ['last', 'ماه گذشته'], ['q3', '۳ ماه اخیر'], ['year', 'امسال'], ['all', 'همه']] as const).map(([v, l]) => <button key={v} className={dashPeriod === v ? 'active' : ''} onClick={() => setDashPeriod(v)}>{l}</button>)}
      </div>
      <span className="dash-per-name">بازه: {dp.name}</span>
    </div>

    <div className="kpis kpis-dash">
      <div className="card kpi"><div className="label"><span className="ico" style={{ background: 'var(--green-bg)', color: 'var(--green)' }}><IconArrowDown /></span> درآمد {dp.short}</div><div className="val"><CountUp value={fIncome} format={moneyShort} /></div><div className="foot">{fPrevIncome !== null ? <><Delta cur={fIncome} prev={fPrevIncome} /> نسبت به دوره قبل</> : 'کل دوره ثبت‌شده'}</div></div>
      <div className="card kpi"><div className="label"><span className="ico" style={{ background: 'var(--red-bg)', color: 'var(--red)' }}><IconArrowUp /></span> هزینه {dp.short}</div><div className="val"><CountUp value={fExpense} format={moneyShort} /></div><div className="foot">{fPrevExpense !== null ? <><Delta cur={fExpense} prev={fPrevExpense} invert /> نسبت به دوره قبل</> : 'کل دوره ثبت‌شده'}</div></div>
      <div className="card kpi"><div className="label"><span className="ico" style={{ background: 'var(--accent-light)', color: 'var(--accent2)' }}><IconChart /></span> سود خالص {dp.short}</div><div className="val" style={{ color: profit >= 0 ? 'var(--green)' : 'var(--red)' }}><CountUp value={profit} format={moneyShort} /></div><div className="foot">حاشیه سود <b>{fIncome ? faNum(margin) + '%' : '—'}</b>{fPrevIncome !== null && fPrevExpense !== null && <> · <Delta cur={profit} prev={fPrevIncome - fPrevExpense} /> دوره قبل</>}</div></div>
      <div className="card kpi"><div className="label"><span className="ico" style={{ background: 'var(--amber-bg)', color: 'var(--amber)' }}><IconClock /></span> قابل دریافت</div><div className="val"><CountUp value={outstanding} format={moneyShort} /></div><div className="foot">{overdueCount > 0 ? <><Badge tone="red">{faNum(overdueCount)} فاکتور سررسید گذشته</Badge></> : 'بدون بدهی سررسید گذشته ✓'}</div></div>
    </div>

    <section className="card hero-fin">
      <div className="hero-head">
        <div><h3>عملکرد مالی {dp.name}</h3><p>درآمد و هزینه {dp.short}، و سود خالص واقعی بعد از همه هزینه‌ها</p></div>
        <button className="btn btn-ghost btn-sm" onClick={() => onGo('reports')}><IconChart width={15} height={15} /> گزارش سود و زیان</button>
      </div>
      <div className="perf-cols">
        <div className="perf-col perf-income">
          <div className="h-label"><span className="dot" style={{ background: '#0E7C66' }} /> درآمد {dp.short} {fPrevIncome !== null && <Delta cur={fIncome} prev={fPrevIncome} />}</div>
          <div className="h-val" style={{ color: 'var(--green)' }}><CountUp value={fIncome} format={moneyShort} /></div>
          <div className="h-sub">دریافت از مشتریان: {money(fCashIn)}<br />سایر درآمدها: {money(fOtherInc)}</div>
        </div>
        <div className="perf-col perf-expense">
          <div className="h-label"><span className="dot" style={{ background: '#F04438' }} /> هزینه {dp.short} {fPrevExpense !== null && <Delta cur={fExpense} prev={fPrevExpense} invert />}</div>
          <div className="h-val" style={{ color: 'var(--red)' }}><CountUp value={fExpense} format={moneyShort} /></div>
          <div className="h-sub">بیشترین خرج: {fExpCats[0] ? `${fExpCats[0][0]} · ${moneyShort(fExpCats[0][1])}` : '—'}<br />{faNum(fExpCount)} قلم هزینه در {dp.short}</div>
        </div>
      </div>
      <div className={`profit-card${profit < 0 ? ' profit-neg' : ''}`}>
        <div className="profit-main">
          <div className="profit-amount">
            <div className="profit-label"><span className="dot" style={{ background: '#2EE6A8' }} /> سود خالص {dp.short} {fPrevIncome !== null && fPrevExpense !== null && <span className="profit-delta"><Delta cur={profit} prev={fPrevIncome - fPrevExpense} /></span>}</div>
            <div className="profit-val"><CountUp value={profit} format={moneyShort} /></div>
            <div className="profit-sub">مانده واقعی بعد از کسر همه هزینه‌های {dp.name}</div>
          </div>
          <div className="profit-margin">
            <div className="pm-val">{curIncome ? faNum(margin) + '%' : '—'}</div>
            <div className="pm-label">حاشیه سود از درآمد</div>
          </div>
          <div className="profit-split-mini">
            <small>از هر 100 تومان درآمد</small>
            <div className="ps-row"><i style={{ background: '#F97066' }} /> هزینه <b>{curIncome ? faNum(expShare) + ' تومان' : '—'}</b></div>
            <div className="ps-row"><i style={{ background: '#2EE6A8' }} /> سود <b>{curIncome ? faNum(Math.max(0, 100 - expShare)) + ' تومان' : '—'}</b></div>
          </div>
        </div>
        {curIncome > 0 && <div className="profit-track">
          <div className="seg-profit-l" style={{ width: Math.max(0, 100 - expShare) + '%' }}>{(100 - expShare) >= 14 && <span className="seg-label">سود {faNum(Math.max(0, 100 - expShare))}%</span>}</div>
          <div className="seg-exp-l" style={{ width: Math.min(100, expShare) + '%' }}>{expShare >= 14 && <span className="seg-label">هزینه {faNum(expShare)}%</span>}</div>
        </div>}
        {goal > 0 && dashPeriod === 'month' && <div className="goal-strip">
          <div className="goal-top"><span>هدف درآمد {curMonthName}</span><b className="num">{faNum(goalPct)}٪</b></div>
          <div className="goal-bar"><div className="goal-fill" style={{ '--gw': Math.min(100, goalPct) + '%' } as any} /></div>
          <div className="goal-sub">{moneyShort(fIncome)} از {moneyShort(goal)} تومان{goalPct < 100 ? ` · ${moneyShort(Math.max(0, goal - fIncome))} مانده تا هدف` : ' · هدف محقق شد؛ آفرین!'}</div>
        </div>}
      </div>
    </section>

    <div className="dash-grid">
      <div className="card card-pad">
        <div className="card-head">
          <div><h3>جریان نقدی — {faNum(cfRange)} ماه اخیر</h3><p>دریافت‌ها در برابر پرداخت‌ها (تومان) · ماه جاری پررنگ‌تر است</p></div>
          <div className="cf-tabs cf-range">
            {[3, 6, 12].map(n => <button key={n} className={cfRange === n ? 'active' : ''} onClick={() => setCfRange(n)}>{faNum(n)} ماه</button>)}
          </div>
          <div className="cf-tabs" style={{ marginInlineStart: 'auto' }}>
            <button className={cfMode === 'flow' ? 'active' : ''} onClick={() => setCfMode('flow')}>دریافت و پرداخت</button>
            <button className={cfMode === 'profit' ? 'active' : ''} onClick={() => setCfMode('profit')}>سود خالص ماه</button>
          </div>
        </div>
        <div className="cf-chart" key={cfMode}>
          <div className="cf-grid"><i style={{ top: '0%' }} /><i style={{ top: '50%' }} /></div>
          {cfMode === 'flow' ? (
            <div className="cf-bars">
              {cfSeries.map((s: any) => <div className="cf-col" key={s.key} title={`${s.label}\nدریافت: ${money(s.income)}\nپرداخت: ${money(s.expense)}\nسود ماه: ${money(s.profit)}`}>
                <div className="cf-bar" style={{ height: `${Math.max(3, (s.income / maxV) * 100)}%`, width: 17, background: 'linear-gradient(180deg,#12B76A,#0E7C66)', opacity: s.key === mk ? 1 : .78 }} />
                <div className="cf-bar" style={{ height: `${Math.max(3, (s.expense / maxV) * 100)}%`, width: 17, background: 'linear-gradient(180deg,#F97066,#F04438)', opacity: s.key === mk ? 1 : .72 }} />
              </div>)}
            </div>
          ) : (
            <div className="cf-bars">
              {cfSeries.map((s: any) => <div className="cf-col" key={s.key} title={`${s.label}\nسود خالص: ${money(s.profit)}\nدریافت: ${money(s.income)} · پرداخت: ${money(s.expense)}`}>
                <div className="cf-bar" style={{ height: `${Math.max(4, (Math.abs(s.profit) / maxProfitAbs) * 100)}%`, width: 26, background: s.profit >= 0 ? 'linear-gradient(180deg,#12B76A,#0E7C66)' : 'linear-gradient(180deg,#F97066,#F04438)', opacity: s.key === mk ? 1 : .65 }} />
              </div>)}
            </div>
          )}
          <div className="cf-labels">{cfSeries.map((s: any) => <span key={s.key} className={s.key === mk ? 'cur' : ''}>{s.short}</span>)}</div>
        </div>
        <div className="stat-mini cf-summary">
          <div><small><span className="dot" style={{ background: '#0E7C66' }} /> مجموع دریافت {faNum(cfRange)} ماه</small><b>{moneyShort(cfSeries.reduce((a: number, s: any) => a + s.income, 0))}</b></div>
          <div><small><span className="dot" style={{ background: '#F04438' }} /> مجموع پرداخت {faNum(cfRange)} ماه</small><b>{moneyShort(cfSeries.reduce((a: number, s: any) => a + s.expense, 0))}</b></div>
          <div><small><span className="dot" style={{ background: 'var(--ink)' }} /> سود تجمعی {faNum(cfRange)} ماه</small><b style={{ color: cfSeries.reduce((a: number, s: any) => a + s.profit, 0) >= 0 ? 'var(--green)' : 'var(--red)' }}>{moneyShort(cfSeries.reduce((a: number, s: any) => a + s.profit, 0))}</b></div>
        </div>
        <div className="cf-insight">
          <span>بهترین دریافت: <b>{cfSeries.reduce((b: any, s: any) => (!b || s.income > b.income) ? s : b, null)?.label}</b>{cfSeries.reduce((b: any, s: any) => (!b || s.income > b.income) ? s : b, null) ? ` · ${moneyShort(cfSeries.reduce((b: any, s: any) => (!b || s.income > b.income) ? s : b, null).income)}` : ''}</span>
          <span>بیشترین پرداخت: <b>{cfSeries.reduce((b: any, s: any) => (!b || s.expense > b.expense) ? s : b, null)?.label}</b></span>
          <button className="btn btn-ghost btn-sm" style={{ marginInlineStart: 'auto' }} onClick={() => onGo('reports')}><IconChart width={14} height={14} /> گزارش کامل</button>
        </div>
      </div>
      <div className="card card-pad">
        <div className="card-head"><div><h3>هزینه‌ها بر اساس دسته</h3><p>{dp.name}</p></div></div>
        <div className="donut-wrap">
          <svg width="132" height="132" viewBox="0 0 132 132" style={{ transform: 'rotate(-90deg)', flex: '0 0 auto' }}>
            <circle cx="66" cy="66" r={R} fill="none" stroke="#EEF0EE" strokeWidth="17" style={{ stroke: 'var(--track)' }} />
            {segs.map((sg: any, i: number) => <circle key={i} cx="66" cy="66" r={R} fill="none" stroke={catColor(sg.name)} strokeWidth="17" strokeDasharray={`${Math.max(0, sg.frac * C - 2)} ${C}`} strokeDashoffset={-sg.offset * C} />)}
          </svg>
          <div className="donut-legend">{segs.map((sg: any) => <div className="li" key={sg.name}><span className="dot" style={{ background: catColor(sg.name) }} />{sg.name}<b>{moneyShort(sg.amt)}</b></div>)}</div>
        </div>
        <div className="donut-insight">
          <div><small>بیشترین هزینه {dp.short}</small><b>{cats[0] ? `${cats[0][0]} · ${moneyShort(cats[0][1])}` : '—'}</b></div>
          <div><small>هزینه تکرارشونده {dp.short}</small><b>{moneyShort(fRecurring)}</b></div>
          <div><small>میانگین هزینه ماهانه</small><b>{moneyShort(Math.round(fExpense / Math.max(1, dashPeriod === 'all' ? new Set(db.expenses.map((e: Expense) => monthKeyOf(e.date))).size : dp.months)))}</b></div>
        </div>
      </div>
    </div>

  </>
}

/* ================= Invoices ================= */
function InvoicesPage({ db, clientById, projById, onNew, onEdit, onView, onPay, onDelete, onStatus, onGroupPay, toast }: any) {
  const [tab, setTab] = useState<string>('all'); const [q, setQ] = useState(''); const [sort, setSort] = useState('new')
  const [period, setPeriod] = useState('all'); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState('')
  const [kindF, setKindF] = useState('all')
  const [selMode, setSelMode] = useState(false)
  const [swipe, setSwipe] = useState<{ id: string; x: number } | null>(null)
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const swipedRef = useRef(false)
  const swipeHandlers = (inv: any, canPay: boolean, canDel: boolean) => ({
    onTouchStart: (e: any) => { if (selMode || (!canPay && !canDel)) return; swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; swipedRef.current = false },
    onTouchMove: (e: any) => {
      if (!swipeStart.current) return
      const dx = e.touches[0].clientX - swipeStart.current.x
      const dy = e.touches[0].clientY - swipeStart.current.y
      if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        setSwipe({ id: inv.id, x: Math.max(-92, Math.min(92, dx)) })
        if (Math.abs(dx) > 40) swipedRef.current = true
      }
    },
    onTouchEnd: () => {
      if (swipedRef.current && swipe && swipe.id === inv.id) {
        if (swipe.x < -44 && canPay) onPay(inv.id)
        else if (swipe.x > 44 && canDel) onDelete(inv)
      }
      swipeStart.current = null
      setSwipe(null)
    },
  })
  const [selIds, setSelIds] = useState<string[]>([])
  const [groupPayOpen, setGroupPayOpen] = useState(false)
  const isSelectable = (inv: Invoice) => invoiceRemaining(inv) > 0 && inv.kind !== 'expense' && !['draft', 'cancelled'].includes(effectiveStatus(inv))
  const togglePick = (inv: Invoice) => { if (!isSelectable(inv)) return; setSelIds(prev => prev.includes(inv.id) ? prev.filter(x => x !== inv.id) : [...prev, inv.id]) }
  const selInvoices = db.invoices.filter(i => selIds.includes(i.id))
  const selRemTotal = selInvoices.reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0)

  const counts: Record<string, number> = { all: db.invoices.length }
  db.invoices.forEach((inv: Invoice) => { const s = effectiveStatus(inv); counts[s] = (counts[s] || 0) + 1 })
  const todayStr = todayISO()
  const { jy, jm } = gregorianToJalali(parseISODate(todayStr))
  const monthStart = (k: number) => { const t = jy * 12 + (jm - 1) - k; return jalaliToISO(Math.floor(t / 12), (t % 12) + 1, 1) }
  const customLo = fromDate && toDate ? [fromDate, toDate].sort()[0] : fromDate
  const customHi = fromDate && toDate ? [fromDate, toDate].sort()[1] : toDate
  const matchPeriod = (inv: Invoice, per: string) => {
    const d = inv.issueDate
    switch (per) {
      case 'today': return d === todayStr
      case 'week': return d >= offsetISO(-6)
      case 'month': return d >= monthStart(0)
      case 'prev': return d >= monthStart(1) && d < monthStart(0)
      case 'q3': return d >= monthStart(2)
      case 'half': return d >= monthStart(5)
      case 'year': return d >= jalaliToISO(jy, 1, 1)
      case 'custom': return (!customLo || d >= customLo) && (!customHi || d <= customHi)
      default: return true
    }
  }
  const periodSet = db.invoices.filter((i: Invoice) => matchPeriod(i, period) && (kindF === 'all' || (i.kind === 'expense' ? 'expense' : 'income') === kindF))
  const issued = periodSet.filter((i: Invoice) => !['draft', 'cancelled'].includes(effectiveStatus(i)))
  const sumIssued = issued.reduce((s: number, i: Invoice) => s + invoiceTotal(i), 0)
  const sumPaidAll = issued.reduce((s: number, i: Invoice) => s + invoicePaid(i), 0)
  const sumRem = issued.reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0)
  const ovCount = periodSet.filter((i: Invoice) => effectiveStatus(i) === 'overdue').length
  const sumOv = periodSet.filter((i: Invoice) => effectiveStatus(i) === 'overdue').reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0)
  const filtered = db.invoices.filter((inv: Invoice) => {
    if (!matchPeriod(inv, period)) return false
    const st = effectiveStatus(inv)
    if (tab !== 'all' && st !== tab) return false
    if (kindF !== 'all' && (inv.kind === 'expense' ? 'expense' : 'income') !== kindF) return false
    if (q && !(inv.number + inv.title + (clientById[inv.clientId]?.name || '')).includes(q)) return false
    return true
  })
  const list = filtered.slice().sort((a: Invoice, b: Invoice) => {
    if (sort === 'amount') return invoiceTotal(b) - invoiceTotal(a)
    if (sort === 'due') return a.dueDate.localeCompare(b.dueDate) || b.issueDate.localeCompare(a.issueDate)
    return b.issueDate.localeCompare(a.issueDate)
  })
  const footIssued = list.filter((i: Invoice) => !['draft', 'cancelled'].includes(effectiveStatus(i)))
  const footTotal = footIssued.reduce((s: number, i: Invoice) => s + invoiceTotal(i), 0)
  const footPaid = footIssued.reduce((s: number, i: Invoice) => s + invoicePaid(i), 0)
  const footRem = footIssued.reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0)
  const periods = [{ id: 'all', label: 'همه زمان‌ها' }, { id: 'today', label: 'امروز' }, { id: 'week', label: '۷ روز اخیر' }, { id: 'month', label: 'این ماه' }, { id: 'prev', label: 'ماه قبل' }, { id: 'q3', label: '۳ ماه اخیر' }, { id: 'half', label: '۶ ماه اخیر' }, { id: 'year', label: 'امسال' }, { id: 'custom', label: 'بازه سفارشی' }]
  const periodCount = (per: string) => db.invoices.filter((i: Invoice) => matchPeriod(i, per)).length
  const tabs = [{ id: 'all', label: 'همه' }, { id: 'draft', label: 'پیش‌نویس' }, { id: 'sent', label: 'ارسال‌شده' }, { id: 'partial', label: 'پرداخت جزئی' }, { id: 'paid', label: 'پرداخت‌شده' }, { id: 'overdue', label: 'سررسید گذشته' }]
  const statusOpts = tabs.map(t => ({ value: t.id, label: t.id === 'all' ? 'همه وضعیت‌ها' : t.label, sub: faNum(counts[t.id] || 0) + ' فاکتور' }))
  const periodOpts = periods.map(per => ({ value: per.id, label: per.label, sub: per.id === 'custom' ? (fromDate || toDate ? faNum(periodCount('custom')) + ' فاکتور' : 'انتخاب بازه از و تا') : faNum(periodCount(per.id)) + ' فاکتور' }))
  return <div className="inv-page">
    <div className="inv-filterrow">
      <div className="inv-fsel"><Select small value={tab} onChange={setTab} options={statusOpts} /></div>
      <div className="inv-fsel"><Select small value={period} onChange={setPeriod} options={periodOpts} /></div>
      {period === 'custom' && <span className="itb-range"><span>از</span><div className="itb-pick"><JalaliDatePicker value={fromDate} onChange={setFromDate} /></div><span>تا</span><div className="itb-pick"><JalaliDatePicker value={toDate} onChange={setToDate} /></div></span>}
      <div className="inv-fsel"><Select small value={kindF} onChange={setKindF} options={[{ value: 'all', label: 'همه فاکتورها' }, { value: 'income', label: 'فقط درآمدی', sub: faNum(db.invoices.filter(i => i.kind !== 'expense').length) + ' فاکتور' }, { value: 'expense', label: 'فقط هزینه‌ای', sub: faNum(db.invoices.filter(i => i.kind === 'expense').length) + ' فاکتور' }]} /></div>
      <div className="inv-sort" style={{ width: 176, flex: '0 0 auto' }}><Select small value={sort} onChange={setSort} options={[{ value: 'new', label: 'جدیدترین صدور' }, { value: 'amount', label: 'بیشترین مبلغ' }, { value: 'due', label: 'نزدیک‌ترین سررسید' }]} /></div>
      <button type="button" className={`btn btn-sm ${selMode ? 'btn-accent' : 'btn-ghost'}`} style={{ flex: '0 0 auto' }} onClick={() => { setSelMode(m => !m); setSelIds([]) }}><IconCheck width={15} height={15} /> {selMode ? 'خروج از حالت انتخاب' : 'انتخاب چند فاکتور'}</button>
    </div>
    {selMode && <div className="grp-bar">
      <span><b className="num">{faNum(selIds.length)}</b> فاکتور انتخاب‌شده · مجموع مانده قابل پرداخت: <b className="num">{moneyShort(selRemTotal)}</b></span>
      <span style={{ flex: 1 }} />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setSelMode(false); setSelIds([]) }}>لغو انتخاب</button>
      <button type="button" className="btn btn-accent btn-sm" disabled={!selIds.length} onClick={() => setGroupPayOpen(true)}><IconCheck width={15} height={15} /> ثبت پرداخت گروهی</button>
    </div>}

    <div className="card inv-sum">
      <div className="stat"><small>مجموع فاکتورهای صادرشده</small><b className="num">{moneyShort(sumIssued)}</b></div>
      <div className="stat"><small>وصول‌شده{sumIssued > 0 ? ` · ${faNum(Math.round(sumPaidAll / sumIssued * 100))}٪` : ''}</small><b className="num">{moneyShort(sumPaidAll)}</b></div>
      <div className="stat"><small>مانده قابل دریافت</small><b className="num">{moneyShort(sumRem)}</b></div>
      <div className={`stat ${ovCount ? 'danger' : ''}`}><small>سررسید گذشته · {ovCount ? `${faNum(ovCount)} فاکتور` : 'ندارد'}</small><b className="num">{ovCount ? moneyShort(sumOv) : '—'}</b></div>
    </div>
    <div className="card">
      {list.length === 0 ? <Empty title="فاکتوری پیدا نشد" desc="با فیلتر دیگری امتحان کنید یا اولین فاکتور را صادر کنید." action={<button className="btn btn-accent" onClick={onNew}><IconPlus /> صدور فاکتور</button>} /> : <>
        <div className="inv-list">
          {list.map((inv: Invoice, idx: number) => {
            const st = effectiveStatus(inv); const c = clientById[inv.clientId]
            const total = invoiceTotal(inv), rem = invoiceRemaining(inv)
            const dueDiff = daysBetween(todayISO(), inv.dueDate)
            let hint = '', hintCls = ''
            if (st === 'overdue') { hint = relDayLabel(inv.dueDate); hintCls = 'hint-late' }
            else if (dueDiff >= 0 && dueDiff <= 3 && !['draft', 'cancelled', 'paid'].includes(st)) { hint = relDayLabel(inv.dueDate); hintCls = 'hint-soon' }
            else if (st === 'partial') { hint = 'مانده ' + moneyShort(rem); hintCls = 'hint-rem' }
            const swipeX = swipe && swipe.id === inv.id ? swipe.x : 0
            const canPay = st === 'sent' || st === 'partial' || st === 'overdue'
            const canDel = st !== 'paid' && st !== 'cancelled'
            return <div className="swipe-wrap" key={inv.id} style={{ animationDelay: Math.min(idx * 25, 200) + 'ms' }}>
              {canPay && <span className="sw-act sw-pay">پرداخت</span>}
              {canDel && <span className="sw-act sw-del">حذف</span>}
              <button type="button" className={`inv-row${st === 'overdue' ? ' is-overdue' : ''}${st === 'cancelled' ? ' is-cancelled' : ''}${selMode && selIds.includes(inv.id) ? ' is-picked' : ''}`} style={swipeX ? { transform: `translateX(${swipeX}px)`, transition: 'none' } : undefined} onClick={() => { if (swipedRef.current) { swipedRef.current = false; return } selMode ? togglePick(inv) : onView(inv.id) }} {...swipeHandlers(inv, canPay, canDel)}>
              {selMode && <span className="ir-tick" style={isSelectable(inv) ? undefined : { opacity: .35, pointerEvents: 'none' }} onClick={e => e.stopPropagation()}><Tick checked={selIds.includes(inv.id)} onChange={() => togglePick(inv)} label="" /></span>}<Avatar name={c?.name || (db.staff || []).find((s: Staff) => s.id === inv.staffId)?.name || '?'} size={36} />
              <span className="ir-main">
                <span className="ir-title">{c?.name || (db.staff || []).find((s: Staff) => s.id === inv.staffId)?.name || '—'}<span className="ir-num num">{inv.number}</span></span>
                <span className="ir-sub">{inv.title}{inv.projectId && projById[inv.projectId] ? ' · ' + projById[inv.projectId].name : ''}{inv.recurring && <span className="ir-recur">تکرار ماهانه</span>}{inv.kind === 'expense' && <span className="tag" style={{ background: 'var(--red-bg)', color: 'var(--red)', marginInlineStart: 6 }}>هزینه‌ای</span>}{(inv.sourceProjectId || inv.projectId) && inv.kind === 'expense' && projById[inv.sourceProjectId || inv.projectId || ''] ? ' · از پروژه ' + projById[inv.sourceProjectId || inv.projectId || ''].name : ''}</span>
              </span>
              <span className="ir-amt">
                <span className={`ir-amount num${inv.kind === 'expense' ? ' amt-out' : ''}`}>{inv.kind === 'expense' ? '− ' : ''}{moneyShort(total)}</span>
                {hint && <span className={`ir-hint ${hintCls}`}>{hint}</span>}
              </span>
              <Badge tone={STATUS_META[st].tone}>{STATUS_META[st].label}</Badge>
              <svg className="ir-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m14 6-6 6 6 6" /></svg>
              </button>
            </div>
          })}
        </div>
      </>}
    </div>
    {list.length > 0 && <div className="inv-footbar">
      <span>نمایش <b className="num">{faNum(list.length)}</b> فاکتور</span>
      <span className="spacer" />
      <span>جمع صادرشده: <b className="num">{moneyShort(footTotal)}</b></span>
      <span className="fb-sec">وصول‌شده: <b className="num" style={{ color: 'var(--green)' }}>{moneyShort(footPaid)}</b></span>
      <span className="fb-sec">مانده: <b className="num" style={{ color: footRem > 0 ? 'var(--red)' : 'var(--ink)' }}>{moneyShort(footRem)}</b></span>
    </div>}
    {groupPayOpen && <GroupPayModal db={db} invoices={selInvoices} onClose={() => setGroupPayOpen(false)} onConfirm={(items: any[]) => { onGroupPay(items); setGroupPayOpen(false); setSelIds([]); setSelMode(false) }} />}
  </div>
}

/* ================= Expenses / Incomes / Ledger ================= */
function ExpensesPage({ db, clientById, projById, ledger, acctById, onNewExp, onEditExp, onNewInc, onEditInc, onDeleteExp, onDeleteInc }: any) {
  const [tab, setTab] = useState<'exp' | 'inc' | 'ledger'>('exp')
  const [cat, setCat] = useState('all')
  const [sort, setSort] = useState('new')
  const [period, setPeriod] = useState('all'); const [fromDate, setFromDate] = useState(''); const [toDate, setToDate] = useState('')
  const todayStr = todayISO()
  const { jy, jm } = gregorianToJalali(parseISODate(todayStr))
  const monthStart = (k: number) => { const t = jy * 12 + (jm - 1) - k; return jalaliToISO(Math.floor(t / 12), (t % 12) + 1, 1) }
  const customLo = fromDate && toDate ? [fromDate, toDate].sort()[0] : fromDate
  const customHi = fromDate && toDate ? [fromDate, toDate].sort()[1] : toDate
  const matchDate = (d: string, per: string) => {
    switch (per) {
      case 'today': return d === todayStr
      case 'week': return d >= offsetISO(-6)
      case 'month': return d >= monthStart(0)
      case 'prev': return d >= monthStart(1) && d < monthStart(0)
      case 'q3': return d >= monthStart(2)
      case 'half': return d >= monthStart(5)
      case 'year': return d >= jalaliToISO(jy, 1, 1)
      case 'custom': return (!customLo || d >= customLo) && (!customHi || d <= customHi)
      default: return true
    }
  }
  const sortList = <T,>(arr: T[], getDate: (x: T) => string, getAmt: (x: T) => number) => arr.slice().sort((a, b) =>
    sort === 'old' ? getDate(a).localeCompare(getDate(b)) : sort === 'amtD' ? getAmt(b) - getAmt(a) : sort === 'amtA' ? getAmt(a) - getAmt(b) : getDate(b).localeCompare(getDate(a)))
  const exps = sortList(db.expenses.filter((e: Expense) => matchDate(e.date, period) && (cat === 'all' || e.category === cat)), (e: Expense) => e.date, (e: Expense) => e.amount)
  const incs = sortList(db.incomes.filter((i: OtherIncome) => matchDate(i.date, period) && (cat === 'all' || i.category === cat)), (i: OtherIncome) => i.date, (i: OtherIncome) => i.amount)
  const ledgerSorted = sortList(ledger.filter((r: any) => matchDate(r.date, period)), (r: any) => r.date, (r: any) => Math.abs(r.amount))
  const pExp = db.expenses.filter((e: Expense) => matchDate(e.date, period))
  const pInc = db.incomes.filter((i: OtherIncome) => matchDate(i.date, period))
  const sumExpP = pExp.reduce((s: number, e: Expense) => s + e.amount, 0)
  const sumIncP = pInc.reduce((s: number, i: OtherIncome) => s + i.amount, 0)
  const catSums: Record<string, number> = {}
  pExp.forEach((e: Expense) => { catSums[e.category] = (catSums[e.category] || 0) + e.amount })
  const topCatEntry = Object.entries(catSums).sort((a, b) => b[1] - a[1])[0]
  const cats = tab === 'inc' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES
  const catBase = tab === 'inc' ? db.incomes : db.expenses
  const catOpts = [{ value: 'all', label: 'همه دسته‌ها', sub: faNum(catBase.length) + ' قلم' }, ...cats.map(c => ({ value: c, label: c, sub: faNum(catBase.filter((x: any) => x.category === c).length) + ' قلم' }))]
  const periods = [{ id: 'all', label: 'همه زمان‌ها' }, { id: 'today', label: 'امروز' }, { id: 'week', label: '۷ روز اخیر' }, { id: 'month', label: 'این ماه' }, { id: 'prev', label: 'ماه قبل' }, { id: 'q3', label: '۳ ماه اخیر' }, { id: 'half', label: '۶ ماه اخیر' }, { id: 'year', label: 'امسال' }, { id: 'custom', label: 'بازه سفارشی' }]
  const tabDates: string[] = tab === 'exp' ? db.expenses.map((e: Expense) => e.date) : tab === 'inc' ? db.incomes.map((i: OtherIncome) => i.date) : ledger.map((r: any) => r.date)
  const periodOpts = periods.map(per => ({ value: per.id, label: per.label, sub: per.id === 'custom' ? (fromDate || toDate ? faNum(tabDates.filter(d => matchDate(d, 'custom')).length) + ' قلم' : 'انتخاب بازه از و تا') : faNum(tabDates.filter(d => matchDate(d, per.id)).length) + ' قلم' }))
  const sortOpts = [{ value: 'new', label: 'جدیدترین تاریخ' }, { value: 'old', label: 'قدیمی‌ترین تاریخ' }, { value: 'amtD', label: 'بیشترین مبلغ' }, { value: 'amtA', label: 'کمترین مبلغ' }]
  const switchTab = (v: string) => { setTab(v as any); setCat('all') }
  const curList = tab === 'exp' ? exps : tab === 'inc' ? incs : ledgerSorted
  const sumTab = tab === 'exp' ? exps.reduce((s: number, e: Expense) => s + e.amount, 0) : incs.reduce((s: number, i: OtherIncome) => s + i.amount, 0)
  const ledIn = ledgerSorted.reduce((s: number, r: any) => s + (r.kind === 'income' ? r.amount : 0), 0)
  const ledOut = ledgerSorted.reduce((s: number, r: any) => s + (r.kind === 'expense' ? r.amount : 0), 0)
  return <div className="exp-page">
    <div className="seg-tabs">
      <button className={tab === 'exp' ? 'active' : ''} onClick={() => switchTab('exp')}>هزینه‌ها</button>
      <button className={tab === 'inc' ? 'active' : ''} onClick={() => switchTab('inc')}>سایر درآمدها</button>
      <button className={tab === 'ledger' ? 'active' : ''} onClick={() => switchTab('ledger')}>گردش کامل حساب</button>
    </div>
    <div className="exp-filterrow">
      {tab !== 'ledger' && <div className="exp-fsel"><Select small value={cat} onChange={setCat} options={catOpts} /></div>}
      <div className="exp-fsel"><Select small value={period} onChange={setPeriod} options={periodOpts} /></div>
      {period === 'custom' && <span className="itb-range"><span>از</span><div className="itb-pick"><JalaliDatePicker value={fromDate} onChange={setFromDate} /></div><span>تا</span><div className="itb-pick"><JalaliDatePicker value={toDate} onChange={setToDate} /></div></span>}
      <div className="inv-sort" style={{ width: 176, flex: '0 0 auto' }}><Select small value={sort} onChange={setSort} options={sortOpts} /></div>
    </div>
    <div className="card inv-sum">
      <div className="stat"><small>جمع هزینه‌های بازه</small><b className="num">{moneyShort(sumExpP)}</b></div>
      <div className="stat"><small>سایر درآمدهای بازه</small><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(sumIncP)}</b></div>
      <div className="stat"><small>خالص هزینه و درآمد جانبی</small><b className="num" style={{ color: sumIncP >= sumExpP ? 'var(--green)' : 'var(--red)' }}>{sumIncP < sumExpP ? '− ' : ''}{moneyShort(Math.abs(sumIncP - sumExpP))}</b></div>
      <div className="stat"><small>پرهزینه‌ترین دسته{topCatEntry ? ` · ${topCatEntry[0]}` : ''}</small><b className="num">{topCatEntry ? moneyShort(topCatEntry[1]) : '—'}</b></div>
    </div>
    <div className="card">
      {curList.length === 0
        ? (tab === 'exp'
          ? <Empty title="هزینه‌ای پیدا نشد" desc="با فیلتر دیگری امتحان کنید یا اولین هزینه را ثبت کنید." action={<button className="btn btn-accent" onClick={onNewExp}><IconPlus /> ثبت هزینه</button>} />
          : tab === 'inc'
            ? <Empty title="درآمدی پیدا نشد" desc="با فیلتر دیگری امتحان کنید یا اولین درآمد جانبی را ثبت کنید." action={<button className="btn btn-accent" onClick={onNewInc}><IconPlus /> ثبت درآمد</button>} />
            : <Empty title="تراکنشی در این بازه نیست" desc="بازه زمانی دیگری را انتخاب کنید." />)
        : <div className="inv-list">
          {tab === 'exp' && exps.map((e: Expense, idx: number) => (
            <button type="button" key={e.id} className="inv-row" style={{ animationDelay: Math.min(idx * 25, 200) + 'ms' }} onClick={() => onEditExp(e)}>
              <span className="ex-ic" style={{ background: catColor(e.category) + '1F', color: catColor(e.category) }}>{e.category.trim().charAt(0)}</span>
              <span className="ir-main">
                <span className="ir-title">{e.title}{e.recurring && <span className="tag" style={{ marginInlineStart: 8 }}>تکرارشونده</span>}</span>
                <span className="ir-sub">{e.category} · {acctById[e.accountId]?.name || '—'}{e.projectId && projById[e.projectId] ? ' · ' + projById[e.projectId].name : ''}{e.invoiceId ? ' · فاکتور ' + (db.invoices.find(i => i.id === e.invoiceId)?.number || '') : ''}{e.staffId ? ' · ' + ((db.staff || []).find((s: Staff) => s.id === e.staffId)?.name || '') : ''}</span>
              </span>
              <span className="ir-amt">
                <span className="ir-amount num amt-out">− {moneyShort(e.amount)}</span>
                <span className="ir-hint hint-rem">{formatJalali(e.date, false)}</span>
              </span>
            </button>
          ))}
          {tab === 'inc' && incs.map((i: OtherIncome, idx: number) => (
            <button type="button" key={i.id} className="inv-row" style={{ animationDelay: Math.min(idx * 25, 200) + 'ms' }} onClick={() => onEditInc(i)}>
              <span className="ex-ic ic-in">{i.category.trim().charAt(0)}</span>
              <span className="ir-main">
                <span className="ir-title">{i.title}</span>
                <span className="ir-sub">{i.category} · {acctById[i.accountId]?.name || '—'}{i.invoiceId ? ' · فاکتور ' + (db.invoices.find(x => x.id === i.invoiceId)?.number || '') : ''}</span>
              </span>
              <span className="ir-amt">
                <span className="ir-amount num amt-in">+ {moneyShort(i.amount)}</span>
                <span className="ir-hint hint-rem">{formatJalali(i.date, false)}</span>
              </span>
            </button>
          ))}
          {tab === 'ledger' && ledgerSorted.map((r: any, idx: number) => (
            <div key={r.id} className="inv-row is-static" style={{ animationDelay: Math.min(idx * 25, 200) + 'ms' }}>
              <span className={`ex-ic ${r.kind === 'income' ? 'ic-in' : 'ic-out'}`}>{r.amount === 0 ? <IconSwap width={17} height={17} /> : r.kind === 'income' ? '+' : '−'}</span>
              <span className="ir-main">
                <span className="ir-title">{r.title}</span>
                <span className="ir-sub">{r.sub} · {acctById[r.accountId]?.name || '—'}</span>
              </span>
              <span className="ir-amt">
                <span className={`ir-amount num ${r.amount === 0 ? 'amt-zero' : r.kind === 'income' ? 'amt-in' : 'amt-out'}`}>{r.amount === 0 ? 'انتقال داخلی' : (r.kind === 'income' ? '+ ' : '− ') + moneyShort(r.amount)}</span>
                <span className="ir-hint hint-rem">{formatJalali(r.date, false)}</span>
              </span>
            </div>
          ))}
        </div>}
    </div>
    {curList.length > 0 && <div className="inv-footbar">
      <span>نمایش <b className="num">{faNum(curList.length)}</b> {tab === 'ledger' ? 'تراکنش' : tab === 'exp' ? 'هزینه' : 'درآمد'}</span>
      <span className="spacer" />
      {tab === 'ledger' ? <>
        <span className="fb-sec">ورودی: <b className="num" style={{ color: 'var(--green)' }}>{moneyShort(ledIn)}</b></span>
        <span className="fb-sec">خروجی: <b className="num" style={{ color: 'var(--red)' }}>{moneyShort(ledOut)}</b></span>
        <span>خالص: <b className="num">{ledIn < ledOut ? '− ' : ''}{moneyShort(Math.abs(ledIn - ledOut))}</b></span>
      </> : <span>جمع کل: <b className="num" style={{ color: tab === 'exp' ? 'var(--red)' : 'var(--green)' }}>{moneyShort(sumTab)}</b></span>}
    </div>}
  </div>
}

/* ================= Clients ================= */
function ClientsPage({ db, onNew, onEdit, onDetail, onNewInvoice, toast }: any) {
  const [q, setQ] = useState('')
  const list = db.clients.filter((c: Client) => !q || (c.name + c.phone).includes(q))
  const stats = (cid: string) => {
    const invs = db.invoices.filter((i: Invoice) => i.clientId === cid && i.status !== 'cancelled')
    return { invoiced: invs.reduce((s: number, i: Invoice) => s + invoiceTotal(i), 0), paid: invs.reduce((s: number, i: Invoice) => s + invoicePaid(i), 0), owed: invs.reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0), projects: db.projects.filter((p: Project) => p.clientId === cid).length }
  }
  return <>
    <div className="toolbar"><div className="searchbox"><IconSearch /><input placeholder="جستجوی نام یا موبایل…" value={q} onChange={e => setQ(e.target.value)} /></div><div className="spacer" /><span style={{ color: 'var(--muted)', fontSize: 13 }}>{faNum(list.length)} مشتری</span><button className="btn btn-accent" onClick={onNew}><IconPlus /> مشتری جدید</button></div>
    {list.length === 0 ? <div className="card"><Empty title="مشتری‌ای پیدا نشد" desc="اولین مشتری آژانس را اضافه کنید." action={<button className="btn btn-accent" onClick={onNew}><IconPlus /> افزودن مشتری</button>} /></div> :
      <div className="cards-grid">{list.map((c: Client) => { const st = stats(c.id); return <article className="card client-card" key={c.id}>
        <div className="top"><Avatar name={c.name} size={46} /><div style={{ flex: 1, minWidth: 0 }}><h4>{c.name}</h4><div className="co">{c.phone}</div>{c.email && <div className="co" style={{ fontSize: 12 }} dir="ltr">{c.email}</div>}</div></div>
        <div className="stat-mini"><div><small>کل صورتحساب</small><b className="num">{moneyShort(st.invoiced)}</b></div><div><small>دریافتی</small><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(st.paid)}</b></div><div><small>بدهی</small><b className="num" style={{ color: st.owed ? 'var(--red)' : 'var(--muted)' }}>{st.owed ? moneyShort(st.owed) : 'تسویه'}</b></div></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 12.5, color: 'var(--muted)' }}><span>{faNum(st.projects)} پروژه · از {formatJalali(c.createdAt, false)}</span></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 13 }}><button className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={() => onDetail(c.id)}><IconEye width={15} height={15} /> پرونده مشتری</button><button className="btn btn-accent btn-sm" style={{ flex: 1 }} onClick={() => onNewInvoice(c)}><IconPlus width={15} height={15} /> فاکتور</button><button className="icon-btn" onClick={() => onEdit(c)}><IconEdit width={15} height={15} /></button></div>
      </article> })}</div>}
  </>
}


/* ================= Staff ================= */
function StaffPage({ db, onNew, onEdit, onDelete, onPaySalary }: any) {
  const [q, setQ] = useState('')
  const staffList: Staff[] = db.staff || []
  const list = staffList.filter((s: Staff) => !q || (s.name + (s.role || '') + s.phone).includes(q))
  const mk = currentMonthKey()
  const stats = (sid: string) => ({
    month: db.expenses.filter((e: Expense) => e.staffId === sid && jalaliMonthKey(e.date) === mk).reduce((a: number, e: Expense) => a + e.amount, 0),
    total: db.expenses.filter((e: Expense) => e.staffId === sid).reduce((a: number, e: Expense) => a + e.amount, 0),
  })
  return <>
    <div className="toolbar"><div className="searchbox"><IconSearch /><input placeholder="جستجوی نام، سمت یا موبایل…" value={q} onChange={e => setQ(e.target.value)} /></div><div className="spacer" /><span style={{ color: 'var(--muted)', fontSize: 13 }}>{faNum(list.length)} نیرو</span><button className="btn btn-accent" onClick={onNew}><IconPlus /> نیروی جدید</button></div>
    {list.length === 0 ? <div className="card"><Empty title="نیرویی ثبت نشده است" desc="اعضای تیم داخلی مجموعه را اضافه کنید تا پرداخت حقوق و هزینه‌هایشان را راحت ثبت کنید." action={<button className="btn btn-accent" onClick={onNew}><IconPlus /> افزودن نیرو</button>} /></div> :
      <div className="cards-grid">{list.map((s: Staff) => { const st = stats(s.id); return <article className="card client-card" key={s.id}>
        <div className="top"><Avatar name={s.name} size={46} /><div style={{ flex: 1, minWidth: 0 }}><h4>{s.name}</h4><div className="co">{s.role || '—'} · {s.phone}</div>{s.email && <div className="co" style={{ fontSize: 12 }} dir="ltr">{s.email}</div>}</div></div>
        <div className="stat-mini"><div><small>حقوق ماهانه</small><b className="num">{s.monthlySalary ? moneyShort(s.monthlySalary) : '—'}</b></div><div><small>پرداخت این ماه</small><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(st.month)}</b></div><div><small>جمع پرداختی‌ها</small><b className="num">{moneyShort(st.total)}</b></div></div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, fontSize: 12.5, color: 'var(--muted)' }}><span>از {formatJalali(s.createdAt, false)}</span></div>
        <div style={{ display: 'flex', gap: 8, marginTop: 13 }}><button className="btn btn-accent btn-sm" style={{ flex: 1 }} onClick={() => onPaySalary(s)}><IconCash width={15} height={15} /> ثبت پرداخت حقوق</button><button className="icon-btn" onClick={() => onEdit(s)}><IconEdit width={15} height={15} /></button><button className="icon-btn" onClick={() => onDelete(s)}><IconTrash width={15} height={15} /></button></div>
      </article> })}</div>}
  </>
}

function StaffFormModal({ staff, onClose, onSave }: any) {
  const [name, setName] = useState(staff?.name || ''); const [role, setRole] = useState(staff?.role || ''); const [phone, setPhone] = useState(staff?.phone || ''); const [email, setEmail] = useState(staff?.email || ''); const [monthlySalary, setMonthlySalary] = useState(staff?.monthlySalary || 0); const [notes, setNotes] = useState(staff?.notes || '')
  return <Modal open onClose={onClose} title={staff ? 'ویرایش نیروی مجموعه' : 'افزودن نیروی جدید'} subtitle="اعضای تیم داخلی — پرداخت حقوقشان از بخش هزینه‌ها با اتصال به فاکتور ثبت می‌شود">
    <div className="form-grid">
      <Field label="نام و نام خانوادگی" req><input className="input big-inp" value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً علی کریمی" autoFocus /></Field>
      <Field label="سمت / نقش"><input className="input" value={role} onChange={e => setRole(e.target.value)} placeholder="مثلاً طراح، پشتیبانی، مدیر محتوا…" /></Field>
      <Field label="شماره موبایل"><input className="input" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0912 …" dir="ltr" style={{ textAlign: 'right' }} /></Field>
      <Field label="ایمیل"><input className="input" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@company.ir" dir="ltr" style={{ textAlign: 'right' }} /></Field>
      <Field label="حقوق ماهانه (تومان)" hint="برای ثبت سریع پرداخت حقوق استفاده می‌شود"><NumInput value={monthlySalary} onChange={setMonthlySalary} placeholder="0" /></Field>
      <Field label="یادداشت"><input className="input" value={notes} onChange={e => setNotes(e.target.value)} placeholder="هر نکته‌ای…" /></Field>
    </div>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onClose}>انصراف</button><button className="btn btn-accent" disabled={!name.trim()} onClick={() => onSave({ id: staff?.id || uid(), name: name.trim(), role: role.trim() || undefined, phone: phone.trim(), email: email.trim() || undefined, monthlySalary: monthlySalary || undefined, notes: notes.trim() || undefined, createdAt: staff?.createdAt || todayISO() } as Staff)}><IconCheck width={16} height={16} /> {staff ? 'ذخیره تغییرات' : 'افزودن نیرو'}</button></div>
  </Modal>
}

/* ================= Projects ================= */
function ProjectsPage({ db, clientById, onNew, onEdit, onDelete }: any) {
  const [filter, setFilter] = useState('all')
  const list = db.projects.filter((p: Project) => filter === 'all' || p.status === filter)
  const meta: Record<Project['status'], { label: string; tone: any }> = { active: { label: 'در حال انجام', tone: 'green' }, paused: { label: 'متوقف', tone: 'amber' }, completed: { label: 'تکمیل‌شده', tone: 'blue' } }
  return <>
    <div className="toolbar"><div className="tabs">{[['all', 'همه'], ['active', 'در حال انجام'], ['paused', 'متوقف'], ['completed', 'تکمیل‌شده']].map(([id, l]) => <button key={id} className={`tab ${filter === id ? 'active' : ''}`} onClick={() => setFilter(id)}>{l}</button>)}</div><div className="spacer" /><button className="btn btn-accent" onClick={onNew}><IconPlus /> پروژه جدید</button></div>
    {list.length === 0 ? <div className="card"><Empty title="پروژه‌ای نیست" desc="پروژه خدماتی جدید را با بودجه و مهلت تحویل تعریف کنید." action={<button className="btn btn-accent" onClick={onNew}><IconPlus /> پروژه جدید</button>} /></div> :
      <div className="cards-grid">{list.map((p: Project) => {
        const invs = db.invoices.filter((i: Invoice) => i.projectId === p.id && i.status !== 'cancelled')
        const incInvs = invs.filter((i: Invoice) => i.kind !== 'expense')
        const invoiced = incInvs.reduce((s: number, i: Invoice) => s + invoiceTotal(i), 0); const paid = incInvs.reduce((s: number, i: Invoice) => s + invoicePaid(i), 0)
        const directExp = db.expenses.filter((e: Expense) => e.projectId === p.id || (e.invoiceId && invs.some((i: Invoice) => i.id === e.invoiceId))).reduce((s: number, e: Expense) => s + e.amount, 0)
        const projProfit = paid - directExp
        const projMargin = paid > 0 ? Math.round((projProfit / paid) * 100) : null
        const marginTarget = db.settings.targetMargin || 0
        const belowTarget = marginTarget > 0 && projMargin !== null && projMargin < marginTarget
        const c = clientById[p.clientId]; const left = Math.max(0, p.budget - invoiced)
        return <article className="card proj-card" key={p.id}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}><span className="tag">{p.service}</span><Badge tone={meta[p.status].tone}>{meta[p.status].label}</Badge></div>
          <h4>{p.name}</h4>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--muted)' }}><Avatar name={c?.name || '?'} size={26} />{c?.name} · از {formatJalali(p.startDate || p.createdAt, false)} تا {formatJalali(p.deadline, false)} <span className="tag">{relDayLabel(p.deadline)}</span></div>
          <div><div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--muted)', marginBottom: 6 }}><span>پیشرفت کار</span><b style={{ color: 'var(--ink)' }}>{faNum(p.progress)}%</b></div><div className="progress"><div style={{ width: p.progress + '%' }} /></div></div>
          <div className="stat-mini" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}><div><small>بودجه پروژه</small><b className="num">{moneyShort(p.budget)}</b></div><div><small>فاکتور شده</small><b className="num">{moneyShort(invoiced)}</b></div><div><small>دریافت‌شده</small><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(paid)}</b></div><div><small>سود پروژه{projMargin !== null ? ` · حاشیه ${faNum(projMargin)}٪` : ''}</small><b className="num" style={{ color: projProfit < 0 || belowTarget ? 'var(--red)' : 'var(--green)' }}>{moneyShort(projProfit)}</b></div></div>
          {p.description && <p className="proj-desc">{p.description}</p>}
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{faNum(incInvs.length)} فاکتور درآمد صادر شده · {p.budget && invoiced >= p.budget ? 'بودجه کامل صورتحساب شده است' : `مانده قابل صورتحساب از بودجه: ${moneyShort(left)}`}{belowTarget && <> · <Badge tone="red">حاشیه سود زیر هدف {faNum(marginTarget)}٪</Badge></>}</div>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-ghost btn-sm" style={{ flex: 1 }} onClick={() => onEdit(p)}><IconEdit width={14} height={14} /> ویرایش / پیشرفت</button><button className="icon-btn" onClick={() => onDelete(p)}><IconTrash width={15} height={15} /></button></div>
        </article> })}</div>}
  </>
}

/* ================= Accounts ================= */
const ACCT_GRADS: [string, string][] = [
  ['#0B6B4F', '#149A6B'],
  ['#123B7A', '#1D64D8'],
  ['#452A7A', '#6D43C4'],
  ['#6E3B02', '#B54708'],
  ['#0A3550', '#0E7C86'],
  ['#31135E', '#5B3A8E'],
]

function AccountsPage({ db, ledger, onNew, onEdit, onTransfer, onDelete }: any) {
  const [sel, setSel] = useState<string>('all')
  const total = db.accounts.reduce((s: number, a: Account) => s + accountBalance(db, a.id), 0)
  const rows = sel === 'all' ? ledger : ledger.filter((r: any) => r.accountId === sel)
  const railRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<any>({ down: false, startX: 0, startL: 0, moved: false })
  const settleRef = useRef<any>(null)
  const animRef = useRef<any>(null)
  const snapRef = useRef<any>(null)
  const [dotIdx, setDotIdx] = useState(0)
  const onRailScroll = () => {
    const el = railRef.current; if (!el) return
    const c = el.getBoundingClientRect(); let best = 0, bd = Infinity
    Array.from(el.children).forEach((ch: any, idx: number) => { const r = ch.getBoundingClientRect(); const d = Math.abs((r.left + r.right) / 2 - (c.left + c.right) / 2); if (d < bd) { bd = d; best = idx } })
    setDotIdx(best)
    if (settleRef.current) clearTimeout(settleRef.current)
    settleRef.current = setTimeout(() => { const id = best === 0 ? 'all' : db.accounts[best - 1]?.id; if (id) setSel(id) }, 140)
    if (snapRef.current) clearTimeout(snapRef.current)
    snapRef.current = setTimeout(() => { if (!dragRef.current.down) settleToNearest() }, 130)
  }
  const onPointerDown = (e: any) => {
    if (e.pointerType !== 'mouse') return
    const el = railRef.current; if (!el) return
    if (animRef.current) cancelAnimationFrame(animRef.current)
    const d = dragRef.current
    d.down = true; d.startX = e.clientX; d.startL = el.scrollLeft; d.moved = false
    el.classList.add('dragging')
    const move = (ev: any) => {
      const dx = ev.clientX - d.startX
      if (Math.abs(dx) > 6) d.moved = true
      el.scrollLeft = d.startL - dx
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      d.down = false
      el.classList.remove('dragging')
      settleToNearest()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const animateToCard = (idx: number) => {
    const el = railRef.current; if (!el) return
    const child = el.children[idx] as HTMLElement | undefined; if (!child) return
    if (animRef.current) cancelAnimationFrame(animRef.current)
    const rc = el.getBoundingClientRect(); const r = child.getBoundingClientRect()
    const delta = (r.left + r.width / 2) - (rc.left + rc.width / 2)
    if (Math.abs(delta) < 1) return
    const start = el.scrollLeft; const t0 = performance.now(); const dur = 480
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur)
      const e = 1 - Math.pow(1 - p, 3)
      el.scrollLeft = start + delta * e
      if (p < 1) animRef.current = requestAnimationFrame(step); else animRef.current = null
    }
    animRef.current = requestAnimationFrame(step)
  }
  const nearestCard = () => {
    const el = railRef.current; if (!el) return 0
    const c = el.getBoundingClientRect(); let best = 0, bd = Infinity
    Array.from(el.children).forEach((ch: any, idx: number) => { const r = ch.getBoundingClientRect(); const d = Math.abs((r.left + r.right) / 2 - (c.left + c.right) / 2); if (d < bd) { bd = d; best = idx } })
    return best
  }
  const settleToNearest = () => animateToCard(nearestCard())
  const selectByIndex = (idx: number) => { const id = idx === 0 ? 'all' : db.accounts[idx - 1]?.id; if (id) setSel(id) }


  const iconFor = (t: Account['type']) => typeIcon(t)
  function typeIcon(t: string) { if (t === 'cash') return <IconCash />; if (t === 'card') return <IconCard />; return <IconWallet /> }
    const waves = <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M7 9.8a3.4 3.4 0 0 1 0 4.4" /><path d="M10 7.2a7 7 0 0 1 0 9.6" /><path d="M13 4.6a10.6 10.6 0 0 1 0 14.8" /></svg>
return <>
    <div className="toolbar"><span className="acct-hint">کارت‌ها را بکشید یا روی هر کارت بزنید؛ گردش همان حساب زیرش می‌آید</span><div className="spacer" /><button className="btn btn-ghost" onClick={onTransfer}><IconSwap /> انتقال وجه</button><button className="btn btn-accent" onClick={onNew}><IconPlus /> حساب جدید</button></div>
    <div className="acct-rail" ref={railRef} onScroll={onRailScroll} onPointerDown={onPointerDown} onTouchStart={() => { if (animRef.current) cancelAnimationFrame(animRef.current) }} onClickCapture={(e: any) => { if (dragRef.current.moved) { e.preventDefault(); e.stopPropagation(); dragRef.current.moved = false } }}>
      <button type="button" className={`acct-bank-card dark ${sel === 'all' ? 'sel' : ''}`} onClick={() => { setSel('all'); animateToCard(0) }}>
        <span className="acct-wm"><IconWallet /></span>
        <span className="ab-top"><span className="ab-ico"><IconWallet /></span><span className="ab-type">مجموع موجودی</span></span>
        <span className="ab-name">همه حساب‌ها</span>
        <span className="ab-mid"><span className="bank-chip mint" aria-hidden /><span className="ab-num ab-num-txt">{faNum(ledger.length)} تراکنش ثبت‌شده</span><span className="ab-waves">{waves}</span></span>
        <span className="ab-bal num">{moneyShort(total)}</span>
        <span className="ab-foot"><span>{faNum(ledger.length)} تراکنش در همه حساب‌ها</span></span>
      </button>
      {db.accounts.map((a: Account, i: number) => { const bal = accountBalance(db, a.id); const meta = TYPE_META[a.type]; const g = ACCT_GRADS[i % ACCT_GRADS.length]; return (
        <div key={a.id} className={`acct-bank-card ${sel === a.id ? 'sel' : ''}`} style={{ background: `linear-gradient(135deg,${g[0]},${g[1]})` }} onClick={() => { setSel(a.id); animateToCard(i + 1) }}>
          <span className="acct-wm">{iconFor(a.type)}</span>
          <span className="ab-top"><span className="ab-ico">{iconFor(a.type)}</span><span className="ab-type">{meta.label}</span>
            <span className="ab-acts" onClick={e => e.stopPropagation()}><button className="ab-act" aria-label="ویرایش حساب" onClick={() => onEdit(a)}><IconEdit width={15} height={15} /></button><button className="ab-act" aria-label="حذف حساب" onClick={() => onDelete(a)}><IconTrash width={15} height={15} /></button></span></span>
          <span className="ab-name">{a.name}</span>
          <span className="ab-mid">{a.type !== 'cash' && <span className="bank-chip" aria-hidden />}<span className="ab-num num">•••• •••• •••• {a.last4 || '••••'}</span><span className="ab-waves">{waves}</span></span>
          <span className="ab-bal num" style={bal < 0 ? { color: '#FFD9D3' } : undefined}>{moneyShort(bal)}</span>
          <span className="ab-foot"><span>موجودی اولیه: {moneyShort(a.openingBalance)}</span><span>{faNum(ledger.filter((r: any) => r.accountId === a.id).length)} تراکنش</span></span>
        </div>) })}
    </div>
    <div className="acct-dots">{Array.from({ length: db.accounts.length + 1 }).map((_, i: number) => <span key={i} className={`acct-dot ${dotIdx === i ? 'on' : ''}`} />)}</div>
    <div className="card card-pad"><div className="card-head"><div><h3>{sel === 'all' ? 'گردش همه حساب‌ها' : db.accounts.find((a: Account) => a.id === sel)?.name}</h3><p>برای فیلتر گردش، روی کارت یک حساب بزنید</p></div></div>
      {rows.length === 0 ? <Empty title="تراکنشی نیست" desc="در این حساب هنوز دریافت یا پرداختی ثبت نشده است." /> : rows.slice(0, 25).map((r: any) => <div className="list-row" key={r.id}><span className="dot" style={{ background: r.kind === 'income' && r.amount ? 'var(--green)' : r.amount ? 'var(--red)' : '#98A2B3' }} /><div className="grow"><div className="t">{r.title}</div><div className="s">{r.sub}</div></div><span className="num" style={{ color: 'var(--muted)', fontSize: 13 }}>{formatJalali(r.date, false)}</span><b className="num">{r.amount === 0 ? 'انتقال داخلی' : (r.kind === 'income' ? '+ ' : '− ') + moneyShort(r.amount)}</b></div>)}
    </div>
  </>
}

/* ================= Reports ================= */

/* ================= Forecast ================= */
function ForecastPage({ db, clientById }: any) {
  const today = todayISO()
  const endOfMonthIn = (add: number) => { const { jy, jm } = gregorianToJalali(new Date()); const idx = jy * 12 + (jm - 1) + add; const y = Math.floor(idx / 12), m = (idx % 12) + 1; return jalaliToISO(y, m, jalaliMonthDays(y, m)) }
  const [target, setTarget] = useState(() => endOfMonthIn(2))
  const totalNow = db.accounts.reduce((s: number, ac: Account) => s + accountBalance(db, ac.id), 0)
  const daysAhead = Math.max(0, daysBetween(today, target))
  const pastTarget = target < today
  const openInvs = db.invoices.filter((i: Invoice) => i.status !== 'cancelled' && i.status !== 'draft' && i.kind !== 'expense').map((i: Invoice) => ({ inv: i, rem: invoiceRemaining(i) })).filter(x => x.rem > 0)
  const overdueIn = openInvs.filter(x => x.inv.dueDate < today)
  const dueByTarget = openInvs.filter(x => x.inv.dueDate >= today && x.inv.dueDate <= target)
  const dueAfter = openInvs.filter(x => x.inv.dueDate > target)
  const recurExpected: { date: string; amount: number; number: string }[] = []
  db.invoices.filter((i: Invoice) => i.recurring && i.status !== 'cancelled' && i.kind !== 'expense').forEach((i: Invoice) => {
    let d = i.recurNextDate || i.dueDate; let guard = 0
    while (d <= target && guard++ < 36) { if (d > today) recurExpected.push({ date: d, amount: invoiceTotal(i), number: i.number }); d = addMonthsISO(d, 1) }
  })
  const recurExpExpected: { date: string; amount: number; title: string }[] = []
  db.expenses.filter((e: Expense) => e.recurring).forEach((e: Expense) => {
    let d = e.date; let guard = 0
    while (d <= target && guard++ < 36) { if (d > today) recurExpExpected.push({ date: d, amount: e.amount, title: e.title }); d = addMonthsISO(d, 1) }
  })
  const openExpInvs = db.invoices.filter((i: Invoice) => i.kind === 'expense' && i.status !== 'cancelled' && i.status !== 'draft').map((i: Invoice) => ({ inv: i, rem: invoiceRemaining(i) })).filter(x => x.rem > 0)
  const recurExpInvExpected: { date: string; amount: number; number: string }[] = []
  db.invoices.filter((i: Invoice) => i.kind === 'expense' && i.recurring && i.status !== 'cancelled').forEach((i: Invoice) => {
    let d = i.recurNextDate || i.dueDate; let guard = 0
    while (d <= target && guard++ < 36) { if (d > today) recurExpInvExpected.push({ date: d, amount: invoiceTotal(i), number: i.number }); d = addMonthsISO(d, 1) }
  })
  const keys3 = new Set(lastNJalaliMonths(3).map((s: any) => s.key))
  const avgMonthlyOut = Math.round(db.expenses.filter((e: Expense) => !e.recurring && keys3.has(jalaliMonthKey(e.date))).reduce((s: number, e: Expense) => s + e.amount, 0) / 3)
  const events: { date: string; delta: number; label: string }[] = []
  overdueIn.forEach(x => events.push({ date: today, delta: x.rem, label: `وصول فاکتور معوق ${x.inv.number}` }))
  dueByTarget.forEach(x => events.push({ date: x.inv.dueDate, delta: x.rem, label: `سررسید فاکتور ${x.inv.number}` }))
  recurExpected.forEach(r => events.push({ date: r.date, delta: r.amount, label: `فاکتور تکراری ${r.number}` }))
  recurExpExpected.forEach(r => events.push({ date: r.date, delta: -r.amount, label: `هزینه تکراری ${r.title}` }))
  openExpInvs.filter(x => x.inv.dueDate <= target).forEach(x => events.push({ date: x.inv.dueDate < today ? today : x.inv.dueDate, delta: -x.rem, label: `پرداخت فاکتور هزینه ${x.inv.number}` }))
  recurExpInvExpected.forEach(r => events.push({ date: r.date, delta: -r.amount, label: `فاکتور هزینه تکراری ${r.number}` }))
  let estRegularOut = 0
  { const cj = gregorianToJalali(parseISODate(today)); let idx = cj.jy * 12 + (cj.jm - 1); for (let k = 0; k < 36; k++) { const y = Math.floor(idx / 12), m = (idx % 12) + 1; const end = jalaliToISO(y, m, jalaliMonthDays(y, m)); if (end > target) break; if (end > today && avgMonthlyOut > 0) { events.push({ date: end, delta: -avgMonthlyOut, label: `هزینه‌های جاری ${JALALI_MONTHS[m - 1]}` }); estRegularOut += avgMonthlyOut } idx++ } }
  events.sort((x, y) => x.date.localeCompare(y.date))
  let bal = totalNow, minBal = totalNow, minDate = today
  const timeline = events.map(ev => { bal += ev.delta; if (bal < minBal) { minBal = bal; minDate = ev.date } return { ...ev, bal } })
  const finalBal = bal
  const sumIn = events.filter(e => e.delta > 0).reduce((s, e) => s + e.delta, 0)
  const sumOut = -events.filter(e => e.delta < 0).reduce((s, e) => s + e.delta, 0)
  const sumOverdue = overdueIn.reduce((s, x) => s + x.rem, 0)
  const sumDue = dueByTarget.reduce((s, x) => s + x.rem, 0)
  const sumRecurIn = recurExpected.reduce((s, r) => s + r.amount, 0)
  const sumRecurOut = recurExpExpected.reduce((s, r) => s + r.amount, 0)
  const sumAfter = dueAfter.reduce((s, x) => s + x.rem, 0)
  const enough = finalBal >= 0 && minBal >= 0
  const verdict = pastTarget
    ? 'تاریخ انتخابی گذشته است؛ یک تاریخ آینده انتخاب کنید.'
    : finalBal < 0
      ? `تا ${formatJalali(target, false)} حدود ${moneyShort(-finalBal)} کمتر از پرداخت‌های پیش‌رو خواهید داشت؛ یا وصول مطالبات را جلو بیندازید یا هزینه‌ها را مدیریت کنید.`
      : minBal < 0
        ? `در نهایت موجودی مثبت می‌شود، اما حوالی ${formatJalali(minDate, false)} موجودی به ${moneyShort(minBal)} می‌رسد؛ برای این بازه نقدینگی کافی ندارید و باید دریافت‌ها را جلوتر بیاورید.`
        : 'با فرض وصول به‌موقع مطالبات، موجودی شما تا آن تاریخ کافی است و در هیچ نقطه‌ای از مسیر حساب خالی نمی‌شود.'
  const endOfYear = () => { const { jy } = gregorianToJalali(new Date()); return jalaliToISO(jy, 12, jalaliMonthDays(jy, 12)) }
  const quick: [string, string][] = [['پایان همین ماه', endOfMonthIn(0)], ['یک ماه بعد', endOfMonthIn(1)], ['سه ماه بعد', endOfMonthIn(3)], ['پایان سال', endOfYear()]]
  return <>
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Field label="پیش‌بینی تا چه تاریخی؟" hint={pastTarget ? 'تاریخ گذشته انتخاب شده' : `${faNum(daysAhead)} روز آینده · ${relDayLabel(target)}`}><JalaliDatePicker value={target} onChange={setTarget} /></Field>
        <div className="fc-chips">{quick.map(([l, d]) => <button type="button" key={l} className={`chip-opt ${target === d ? 'sel' : ''}`} onClick={() => setTarget(d)}>{l}</button>)}</div>
      </div>
    </div>
    <section className="fc-verdict">
      <div className="fv-top"><span className={`fv-badge ${pastTarget ? 'fv-gray' : enough ? 'fv-ok' : 'fv-bad'}`}>{pastTarget ? 'نامشخص' : enough ? 'موجودی کافی است ✓' : 'کمبود نقدینگی ⚠'}</span><span className="fv-date">تا {formatJalali(target, false)}</span></div>
      <div className="fv-amt" style={{ color: finalBal >= 0 ? '#2EE6A8' : '#F97066' }}>{moneyShort(finalBal)}</div>
      <p className="fv-text">{verdict}</p>
    </section>
    <div className="fc-tiles">
      <div className="card fc-tile"><div className="t-label">موجودی فعلی (همه حساب‌ها)</div><div className="t-val num">{moneyShort(totalNow)}</div></div>
      <div className="card fc-tile"><div className="t-label">دریافت مورد انتظار تا تاریخ</div><div className="t-val num" style={{ color: 'var(--green)' }}>{moneyShort(sumIn)}</div></div>
      <div className="card fc-tile"><div className="t-label">پرداخت مورد انتظار تا تاریخ</div><div className="t-val num" style={{ color: 'var(--red)' }}>{moneyShort(sumOut)}</div></div>
      <div className="card fc-tile"><div className="t-label">کمینه موجودی در مسیر · {formatJalali(minDate, false)}</div><div className="t-val num" style={{ color: minBal < 0 ? 'var(--red)' : 'var(--ink)' }}>{moneyShort(minBal)}</div></div>
    </div>
    <div className="report-grid" style={{ marginBottom: 16 }}>
      <div className="card card-pad"><div className="card-head"><div><h3>ریز تحلیل تا {formatJalali(target, false)}</h3><p>همه ارقام از روی سررسیدها و تکرارهای ثبت‌شده محاسبه شده‌اند</p></div></div>
        <div className="fc-row"><span>موجودی فعلی همه حساب‌ها</span><b className="num">{moneyShort(totalNow)}</b></div>
        <div className="fc-row"><span>＋ مطالبات معوق (همین حالا عقب‌افتاده) · {faNum(overdueIn.length)} فاکتور</span><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(sumOverdue)}</b></div>
        <div className="fc-row"><span>＋ سررسید فاکتورها تا تاریخ انتخابی · {faNum(dueByTarget.length)} فاکتور</span><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(sumDue)}</b></div>
        <div className="fc-row"><span>＋ فاکتورهای تکراری ماهانه مورد انتظار · {faNum(recurExpected.length)} نوبت</span><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(sumRecurIn)}</b></div>
        <div className="fc-row"><span>− هزینه‌های تکراری مورد انتظار · {faNum(recurExpExpected.length)} نوبت</span><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(sumRecurOut)}</b></div>
        <div className="fc-row"><span>− فاکتورهای هزینه سررسیدشده تا تاریخ · {faNum(openExpInvs.filter(x => x.inv.dueDate <= target).length)} فاکتور و {faNum(recurExpInvExpected.length)} نوبت تکراری</span><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(openExpInvs.filter(x => x.inv.dueDate <= target).reduce((s, x) => s + x.rem, 0) + recurExpInvExpected.reduce((s, r) => s + r.amount, 0))}</b></div>
        <div className="fc-row"><span>− برآورد هزینه‌های جاری (میانگین ماهانه {moneyShort(avgMonthlyOut)} × ماه‌های پیش رو)</span><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(estRegularOut)}</b></div>
        <div className="fc-row total"><span>موجودی پیش‌بینی‌شده در {formatJalali(target, false)}</span><b className="num" style={{ color: finalBal >= 0 ? 'var(--green)' : 'var(--red)' }}>{moneyShort(finalBal)}</b></div>
        {sumAfter > 0 && <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '10px 0 0' }}>علاوه بر این، {moneyShort(sumAfter)} سررسید بعد از این تاریخ دارید ({faNum(dueAfter.length)} فاکتور) که در این محاسبه نیامده‌اند.</p>}
      </div>
      <div className="card card-pad"><div className="card-head"><div><h3>مطالبات تا آن تاریخ</h3><p>به ترتیب سررسید؛ قرمز یعنی گذشته و معوق است</p></div></div>
        {[...overdueIn, ...dueByTarget].sort((x, y) => x.inv.dueDate.localeCompare(y.inv.dueDate)).length === 0
          ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>تا این تاریخ سررسید بازی نیست.</p>
          : [...overdueIn, ...dueByTarget].sort((x, y) => x.inv.dueDate.localeCompare(y.inv.dueDate)).map(x => (
            <div className="fc-row" key={x.inv.id}><span><b className="num">{x.inv.number}</b> · {clientById[x.inv.clientId]?.name || '—'}<small style={{ display: 'block', color: x.inv.dueDate < today ? 'var(--red)' : 'var(--muted)', fontSize: 12 }}>سررسید {formatJalali(x.inv.dueDate, false)}{x.inv.dueDate < today ? ' · معوق' : ''}</small></span><b className="num">{moneyShort(x.rem)}</b></div>
          ))}
        {recurExpected.length > 0 && <><h4 style={{ margin: '14px 0 6px', fontSize: 13.5 }}>فاکتورهای تکراری در این بازه</h4>{recurExpected.map((r, i) => <div className="fc-row" key={i}><span>تکرار <b className="num">{r.number}</b><small style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{formatJalali(r.date, false)}</small></span><b className="num">{moneyShort(r.amount)}</b></div>)}</>}
      </div>
    </div>
    <div className="card card-pad"><div className="card-head"><div><h3>جریان پیش‌بینی‌شده روزبه‌روز</h3><p>موجودی بعد از هر رویداد؛ کمینه مسیر در {formatJalali(minDate, false)} رخ می‌دهد</p></div></div>
      {timeline.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>در این بازه رویداد مالی پیش‌بینی‌شده‌ای نیست؛ موجودی فعلی بدون تغییر می‌ماند.</p> :
        <div className="fc-list">{timeline.map((ev, i) => (
          <div className="fc-row" key={i}><span>{ev.label}<small style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{formatJalali(ev.date, false)}</small></span><span style={{ textAlign: 'left' }}><b className="num" style={{ color: ev.delta >= 0 ? 'var(--green)' : 'var(--red)' }}>{ev.delta >= 0 ? '+' : '−'} {moneyShort(Math.abs(ev.delta))}</b><small style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>موجودی: <span className="num" style={{ color: ev.bal < 0 ? 'var(--red)' : 'var(--ink2)', fontWeight: 700 }}>{moneyShort(ev.bal)}</span></small></span></div>
        ))}</div>}
      <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '12px 0 0' }}>فرض‌ها: همه مطالبات در سررسیدشان وصول می‌شوند، فاکتورها و هزینه‌های تکرارشونده ماهانه ادامه پیدا می‌کنند و هزینه‌های جاری غیرتکراری با میانگین سه ماه اخیر پیش می‌روند.</p>
    </div>
  </>
}

function ReportsPage({ db, clientById, series, toast }: any) {
  const [period, setPeriod] = useState<'month' | 'year' | '6m' | 'all'>('6m')
  const { jy } = gregorianToJalali(new Date())
  const inPeriod = (iso: string) => {
    const { jy: y, jm } = gregorianToJalali(parseISODate(iso))
    if (period === 'month') return y === jy && jm === gregorianToJalali(new Date()).jm
    if (period === 'year') return y === jy
    if (period === '6m') return series.some((s: any) => s.key === `${y}-${jm}`)
    return true
  }
  const nowJ = gregorianToJalali(new Date()); const nowIdx = nowJ.jy * 12 + (nowJ.jm - 1)
  const inPrevPeriod = (iso: string) => {
    const { jy: y, jm: m } = gregorianToJalali(parseISODate(iso)); const idx = y * 12 + (m - 1)
    if (period === 'month') return idx === nowIdx - 1
    if (period === 'year') return y === jy - 1
    if (period === '6m') return idx >= nowIdx - 11 && idx <= nowIdx - 6
    return false
  }
  const metricsFor = (pred: (iso: string) => boolean) => ({
    rev: db.invoices.filter((i: Invoice) => i.status !== 'cancelled' && i.status !== 'draft' && i.kind !== 'expense' && pred(i.issueDate)).reduce((s2: number, i: Invoice) => s2 + invoiceTotal(i), 0),
    cashIn: db.invoices.filter((i: Invoice) => i.status !== 'cancelled' && i.kind !== 'expense').reduce((s2: number, i: Invoice) => s2 + i.payments.filter(p => pred(p.date)).reduce((a: number, p: any) => a + p.amount, 0), 0),
    otherInc: db.incomes.filter((i: OtherIncome) => pred(i.date)).reduce((s2: number, i: OtherIncome) => s2 + i.amount, 0),
    exp: db.expenses.filter((x: Expense) => pred(x.date)).reduce((s2: number, x: Expense) => s2 + x.amount, 0) + db.invoices.filter((i: Invoice) => i.kind === 'expense' && i.status !== 'cancelled').reduce((s2: number, i: Invoice) => s2 + i.payments.filter(p => pred(p.date)).reduce((a: number, p: any) => a + p.amount, 0), 0),
  })
  const curM = metricsFor(inPeriod)
  const prevM = metricsFor(inPrevPeriod)
  const invRevenue = curM.rev
  const cashIn = curM.cashIn
  const otherInc = curM.otherInc

  const expByCat = useMemo(() => { const m = new Map<string, number>(); db.expenses.filter((e: Expense) => inPeriod(e.date)).forEach((e: Expense) => m.set(e.category, (m.get(e.category) || 0) + e.amount)); return [...m.entries()].sort((a, b) => b[1] - a[1]) }, [db.expenses, period])
  const totalExp = expByCat.reduce((s, c) => s + c[1], 0)
  const profitCash = cashIn + otherInc - totalExp
  const maxCat = Math.max(1, ...expByCat.map(c => c[1]))
  const byProject = useMemo(() => db.projects.map((pr: Project) => {
    const revenue = db.invoices.filter((i: Invoice) => i.projectId === pr.id && i.status !== 'cancelled' && i.status !== 'draft' && i.kind !== 'expense' && inPeriod(i.issueDate)).reduce((s2: number, i: Invoice) => s2 + invoiceTotal(i), 0)
    const exp = db.expenses.filter((x: Expense) => (x.projectId === pr.id || (x.invoiceId && db.invoices.some((i: Invoice) => i.id === x.invoiceId && i.projectId === pr.id))) && inPeriod(x.date)).reduce((s2: number, x: Expense) => s2 + x.amount, 0)
    return { id: pr.id, name: pr.name, client: clientById[pr.clientId]?.name || '', revenue, exp, profit: revenue - exp, margin: revenue > 0 ? Math.round(((revenue - exp) / revenue) * 100) : null }
  }).filter(x => x.revenue > 0 || x.exp > 0).sort((a, b) => b.revenue - a.revenue), [db, period])
  const byClient = useMemo(() => db.clients.map((c: Client) => {
    const invsAll = db.invoices.filter((i: Invoice) => i.clientId === c.id && i.status !== 'cancelled' && i.status !== 'draft' && i.kind !== 'expense')
    const invoiced = invsAll.filter(i => inPeriod(i.issueDate)).reduce((s2: number, i: Invoice) => s2 + invoiceTotal(i), 0)
    const received = invsAll.reduce((s2: number, i: Invoice) => s2 + i.payments.filter(p => inPeriod(p.date)).reduce((a: number, p: any) => a + p.amount, 0), 0)
    const remaining = invsAll.reduce((s2: number, i: Invoice) => s2 + invoiceRemaining(i), 0)
    return { id: c.id, name: c.name, invoiced, received, remaining }
  }).filter(x => x.invoiced > 0).sort((a, b) => b.invoiced - a.invoiced), [db, period])
  const marginTarget = db.settings.targetMargin || 0
  const maxProjRev = Math.max(1, ...byProject.map(x => x.revenue))
  const maxClientInv = Math.max(1, ...byClient.map(x => x.invoiced))
  const aging = useMemo(() => {
    const buckets = [
      { id: 'w1', label: 'تا ۷ روز', hint: 'کمتر از یک هفته دیرکرد', min: 0, max: 7, color: 'var(--amber)', bg: 'var(--amber-bg)' },
      { id: 'm30', label: '۸ تا ۳۰ روز', hint: 'بین یک هفته تا یک ماه', min: 8, max: 30, color: 'var(--amber)', bg: 'var(--amber-bg)' },
      { id: 'm90', label: '۳۱ تا ۹۰ روز', hint: 'بین یک تا سه ماه', min: 31, max: 90, color: 'var(--red)', bg: 'var(--red-bg)' },
      { id: 'over', label: 'بیش از ۹۰ روز', hint: 'دیرکرد طولانی', min: 91, max: Infinity, color: 'var(--red)', bg: 'var(--red-bg)' },
    ]
    const t = todayISO()
    return buckets.map(b => {
      const list = db.invoices.filter((i: Invoice) => {
        if (i.status === 'cancelled' || i.status === 'draft' || i.kind === 'expense') return false
        if (invoiceRemaining(i) <= 0) return false
        const od = daysBetween(i.dueDate, t); return od >= b.min && od <= b.max
      })
      return { ...b, count: list.length, amount: list.reduce((s2: number, i: Invoice) => s2 + invoiceRemaining(i), 0) }
    })
  }, [db])

  const acctNameOf = (id: string) => db.accounts.find((a: Account) => a.id === id)?.name || ''
  const cfDetails = useMemo(() => {
    const m = new Map<string, any[]>()
    const push = (date: string, item: any) => { const k = jalaliMonthKey(date); const arr = m.get(k); if (arr) arr.push(item); else m.set(k, [item]) }
    db.invoices.filter((i: Invoice) => i.status !== 'cancelled').forEach((inv: Invoice) => {
      const c = clientById[inv.clientId]
      inv.payments.forEach((p: any) => push(p.date, { kind: 'in', title: (c?.name || 'مشتری'), sub: `تسویه فاکتور ${inv.number}`, date: p.date, amount: p.amount }))
    })
    db.incomes.forEach((i: OtherIncome) => push(i.date, { kind: 'in', title: i.title, sub: i.category + (acctNameOf(i.accountId) ? ' · ' + acctNameOf(i.accountId) : ''), date: i.date, amount: i.amount }))
    db.expenses.forEach((e: Expense) => push(e.date, { kind: 'out', title: e.title, sub: e.category + (acctNameOf(e.accountId) ? ' · ' + acctNameOf(e.accountId) : ''), date: e.date, amount: e.amount }))
    m.forEach(v => v.sort((a, b) => b.date.localeCompare(a.date) || b.amount - a.amount))
    return m
  }, [db, clientById])
  const cfCum = useMemo(() => { const m = new Map<string, number>(); let c = 0; series.forEach((s: any) => { c += s.profit; m.set(s.key, c) }); return m }, [series])
  const [cfMonthKey, setCfMonthKey] = useState<string | null>(null)

  return <>
    <div className="toolbar report-toolbar"><div className="tabs">{(['month', 'year', '6m', 'all'] as any[]).map((id: any) => <button key={id} className={`tab ${period === id ? 'active' : ''}`} onClick={() => setPeriod(id)}>{{ month: 'این ماه', year: 'سال جاری شمسی', '6m': '6 ماه اخیر', all: 'کل دوره' }[id]}</button>)}</div><div className="spacer" /><button className="btn btn-ghost report-print" aria-label="چاپ گزارش" onClick={() => window.print()}><IconPrint /> چاپ گزارش</button></div>
    <div className="kpis reports-kpis">
      <div className="card kpi"><div className="label">درآمد فاکتورها</div><div className="val"><CountUp value={invRevenue} format={moneyShort} /></div><div className="foot">بر مبنای صدور فاکتور</div></div>
      <div className="card kpi"><div className="label">دریافت نقدی واقعی</div><div className="val" style={{ color: 'var(--green)' }}><CountUp value={cashIn + otherInc} format={moneyShort} /></div><div className="foot">واریز به حساب‌ها + سایر درآمد</div></div>
      <div className="card kpi"><div className="label">کل هزینه‌ها</div><div className="val" style={{ color: 'var(--red)' }}><CountUp value={totalExp} format={moneyShort} /></div></div>
      <div className="card kpi"><div className="label">سود خالص نقدی</div><div className="val" style={{ color: profitCash >= 0 ? 'var(--green)' : 'var(--red)' }}><CountUp value={profitCash} format={moneyShort} /></div><div className="foot">{cashIn + otherInc ? faNum(Math.round((profitCash / (cashIn + otherInc)) * 100)) + '% از دریافتی' : ''}</div></div>
    </div>
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div className="card-head"><div><h3>مقایسه با دوره قبل</h3><p>عملکرد بازه جاری در کنار بازه معادل قبلی آن</p></div></div>
      {period === 'all' ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>برای مقایسه دوره‌ای، یکی از بازه‌های زمانی بالا را انتخاب کنید.</p> :
      <div className="table-wrap"><table>
        <thead><tr><th>شاخص</th><th>دوره جاری</th><th>دوره قبل</th><th>تغییر</th></tr></thead>
        <tbody>
          {([
            { label: 'درآمد فاکتورها (صدوری)', cur: curM.rev, prev: prevM.rev, goodUp: true },
            { label: 'دریافت نقدی', cur: curM.cashIn + curM.otherInc, prev: prevM.cashIn + prevM.otherInc, goodUp: true },
            { label: 'هزینه‌ها', cur: curM.exp, prev: prevM.exp, goodUp: false },
            { label: 'سود خالص نقدی', cur: curM.cashIn + curM.otherInc - curM.exp, prev: prevM.cashIn + prevM.otherInc - prevM.exp, goodUp: true },
          ] as any[]).map((r: any) => {
            const d = r.cur - r.prev
            const pct = r.prev !== 0 ? Math.round((d / Math.abs(r.prev)) * 100) : null
            const good = r.goodUp ? d >= 0 : d <= 0
            return <tr key={r.label}><td className="row-main">{r.label}</td><td className="num">{money(r.cur)}</td><td className="num" style={{ color: 'var(--muted)' }}>{money(r.prev)}</td><td className="num" style={{ color: d === 0 ? 'var(--muted)' : good ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>{d === 0 ? 'بدون تغییر' : <>{d > 0 ? '▲' : '▼'} {pct !== null ? faNum(Math.abs(pct)) + '٪' : moneyShort(Math.abs(d))}</>}</td></tr>
          })}
        </tbody>
      </table></div>}
    </div>
    <div className="card card-pad" style={{ marginBottom: 16 }}>
      <div className="card-head"><div><h3>بدهی‌های سررسیدگذشته</h3><p>مانده پرداخت‌نشده فاکتورها بر اساس مدت دیرکرد از سررسید</p></div></div>
      <div className="age-grid">
        {aging.map(b => <div className="age-tile" key={b.id} style={{ background: b.bg }}>
          <div className="age-lab" style={{ color: b.color }}>{b.label}</div>
          <div className="age-amt num" style={{ color: b.color }}>{moneyShort(b.amount)}</div>
          <div className="age-sub">{b.hint} · {faNum(b.count)} فاکتور</div>
        </div>)}
      </div>
    </div>
    <div className="report-grid">
      <div className="card card-pad"><div className="card-head"><div><h3>صورت سود و زیان</h3><p>خلاصه عملکرد دوره انتخاب‌شده</p></div></div>
        <div className="pl-row"><span>درآمد فروش خدمات (فاکتورها)</span><b className="num">{money(invRevenue)}</b></div>
        <div className="pl-row"><span>سایر درآمدها</span><b className="num">{money(otherInc)}</b></div>
        <div className="pl-row" style={{ fontWeight: 700 }}><span>جمع درآمدها</span><b className="num">{money(invRevenue + otherInc)}</b></div>
        {expByCat.map(([c, v]) => <div className="pl-row" key={c}><span style={{ color: 'var(--muted)' }}>− {c}</span><span className="num" style={{ color: 'var(--red)' }}>{money(v)}</span></div>)}
        <div className="pl-row total"><span>سود خالص (نقدی)</span><span className="num" style={{ color: profitCash >= 0 ? 'var(--green)' : 'var(--red)' }}>{money(profitCash)}</span></div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '10px 0 0' }}>نکته: سود نقدی بر اساس دریافت و پرداخت واقعی محاسبه می‌شود و با درآمد تعهدی (فاکتورها) ممکن است متفاوت باشد.</p>
      </div>
      <div className="card card-pad"><div className="card-head"><div><h3>هزینه‌ها بر اساس دسته</h3><p>بزرگ‌ترین مخارج دوره</p></div></div>
        {expByCat.length === 0 ? <Empty title="هزینه‌ای در این دوره نیست" /> : expByCat.map(([c, v]) => <div className="hbar" key={c}><span>{c}</span><div className="tr"><div style={{ width: (v / maxCat) * 100 + '%', background: catColor(c) }} /></div><b className="num" style={{ textAlign: 'left' }}>{moneyShort(v)}</b></div>)}
      </div>
    </div>
        <div className="report-grid">
      <div className="card card-pad"><div className="card-head"><div><h3>درآمد و سود به تفکیک پروژه</h3><p>درآمد صدوری منهای هزینه مستقیم پروژه در دوره جاری</p></div></div>
        {byProject.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>در این دوره پروژه‌ای با فاکتور یا هزینه ثبت نشده است.</p> : byProject.map(x => (
          <div className="bd-row" key={x.id}>
            <div className="bd-top"><span className="bd-name">{x.name}</span><span className="bd-sub">{x.client}</span><b className="num" style={{ marginInlineStart: 'auto' }}>{moneyShort(x.revenue)}</b></div>
            <div className="bd-bar"><div style={{ width: Math.max(2, Math.round(x.revenue / maxProjRev * 100)) + '%', background: 'linear-gradient(90deg,var(--accent2),#17BE84)' }} /></div>
            <div className="bd-nums">هزینه مستقیم: <span className="num">{moneyShort(x.exp)}</span> · سود دوره: <b className="num" style={{ color: x.profit < 0 || (marginTarget > 0 && x.margin !== null && x.margin < marginTarget) ? 'var(--red)' : 'var(--green)' }}>{moneyShort(x.profit)}</b>{x.margin !== null && <> · حاشیه سود: <b className="num" style={{ color: marginTarget > 0 && x.margin < marginTarget ? 'var(--red)' : 'var(--ink2)' }}>{faNum(x.margin)}٪</b>{marginTarget > 0 && x.margin < marginTarget && <span className="bd-low"> · زیر هدف {faNum(marginTarget)}٪</span>}</>}</div>
          </div>
        ))}
      </div>
      <div className="card card-pad"><div className="card-head"><div><h3>عملکرد به تفکیک مشتری</h3><p>صدور دوره جاری، دریافتی همان دوره و مانده بدهی فعلی</p></div></div>
        {byClient.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>در این دوره فاکتوری صادر نشده است.</p> : byClient.map(x => (
          <div className="bd-row" key={x.id}>
            <div className="bd-top"><span className="bd-name">{x.name}</span><b className="num" style={{ marginInlineStart: 'auto' }}>{moneyShort(x.invoiced)}</b></div>
            <div className="bd-bar"><div style={{ width: Math.max(2, Math.round(x.invoiced / maxClientInv * 100)) + '%', background: 'linear-gradient(90deg,var(--blue),#4E8FE0)' }} /></div>
            <div className="bd-nums">دریافتی دوره: <span className="num">{moneyShort(x.received)}</span> · مانده فعلی: <b className="num" style={{ color: x.remaining > 0 ? 'var(--red)' : 'var(--green)' }}>{x.remaining > 0 ? moneyShort(x.remaining) : 'تسویه'}</b></div>
          </div>
        ))}
      </div>
    </div>
<div className="card card-pad"><div className="card-head"><div><h3>جریان نقدی ماهانه</h3><p>روی هر ماه بزنید تا ریز تراکنش‌هایش را ببینید</p></div></div>
      <div className="cf-list">
        {series.map((s: any) => {
          const items = cfDetails.get(s.key) || []
          return <div className="cf-month" key={s.key}>
            <button type="button" className="cf-row" onClick={() => setCfMonthKey(s.key)} aria-haspopup="dialog">
              <span className="cf-m">{s.label}<small>{faNum(items.length)} تراکنش</small></span>
              <span className="cf-stats">
                <span className="cf-s"><label>دریافتی</label><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(s.income)}</b></span>
                <span className="cf-s"><label>پرداختی</label><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(s.expense)}</b></span>
                <span className="cf-s"><label>خالص ماه</label><b className="num" style={{ color: s.profit >= 0 ? 'var(--green)' : 'var(--red)' }}>{s.profit >= 0 ? '+ ' : '− '}{moneyShort(Math.abs(s.profit))}</b></span>
              </span>
              <span className="cf-ch"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg></span>
            </button>
          </div>
        })}
      </div>
    </div>
    {(() => {
      const slot = series.find((x: any) => x.key === cfMonthKey)
      if (!slot) return null
      const items = cfDetails.get(slot.key) || []
      const cum = cfCum.get(slot.key) || 0
      return <Modal open onClose={() => setCfMonthKey(null)} title={`جریان نقدی ${slot.label}`} subtitle="ریز تراکنش‌های این ماه، از جدیدترین به قدیمی‌ترین">
        <div className="cfm-sum">
          <div className="cfm-stat"><label>دریافتی</label><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(slot.income)}</b></div>
          <div className="cfm-stat"><label>پرداختی</label><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(slot.expense)}</b></div>
          <div className="cfm-stat"><label>خالص ماه</label><b className="num" style={{ color: slot.profit >= 0 ? 'var(--green)' : 'var(--red)' }}>{slot.profit >= 0 ? '+ ' : '− '}{moneyShort(Math.abs(slot.profit))}</b></div>
        </div>
        {items.length === 0 ? <p className="cf-empty">تراکنشی در این ماه ثبت نشده است.</p> : items.map((it: any, idx: number) => (
          <div className="cf-item" key={idx}>
            <span className={`cf-ic ${it.kind === 'in' ? 'in' : 'out'}`}>{it.kind === 'in' ? <IconArrowUp /> : <IconArrowDown />}</span>
            <div className="cf-it"><div className="t">{it.title}</div><div className="s">{it.sub} · {formatJalali(it.date, false)}</div></div>
            <b className="num" style={{ color: it.kind === 'in' ? 'var(--green)' : 'var(--red)' }}>{it.kind === 'in' ? '+ ' : '− '}{moneyShort(it.amount)}</b>
          </div>
        ))}
        <div className="cf-foot">تجمعی تا پایان {slot.label}: <b className="num" style={{ color: cum >= 0 ? 'var(--green)' : 'var(--red)' }}>{cum >= 0 ? '+ ' : '− '}{moneyShort(Math.abs(cum))}</b></div>
      </Modal>
    })()}
  </>
}

/* ================= Settings ================= */

function ThemeCard({ theme, onTheme }: any) {
  return <div className="card card-pad"><div className="card-head"><div><h3>ظاهر برنامه</h3><p>تم روشن یا تیره — تیره‌ی ما سبز عمیق برند است، نه سیاه خالص؛ انتخابتان ذخیره می‌شود</p></div></div>
    <div className="kind-pick" style={{ marginBottom: 0 }}>
      <button type="button" className={`kind-opt ${theme === 'light' ? 'sel' : ''}`} onClick={() => onTheme('light')}><span className="kind-dot" style={{ background: '#FDB022' }} /><span><b>روشن</b><small>حالت پیش‌فرض فعلی برنامه</small></span></button>
      <button type="button" className={`kind-opt ${theme === 'dark' ? 'sel' : ''}`} onClick={() => onTheme('dark')}><span className="kind-dot" style={{ background: '#0C1210', border: '1px solid #2EE6A8' }} /><span><b>تیره</b><small>سبز تیره آرام، مناسب نور کم و کار طولانی</small></span></button>
    </div>
  </div>
}

function DesktopUpdateCard() {
  const td = typeof window !== 'undefined' ? (window as any).tarazDesktop : undefined
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [ver, setVer] = useState('')
  useEffect(() => {
    if (!td) return
    td.getVersion?.().then((v: string) => setVer(v || '')).catch(() => {})
    td.onUpdateStatus?.((s: string) => setStatus(s))
  }, [])
  const run = async () => {
    if (!td?.updateApp || busy) return
    setBusy(true); setStatus('در حال بررسی آخرین نسخه در گیت‌هاب…')
    try {
      const r = await td.updateApp()
      if (r?.upToDate) setStatus(`شما روی آخرین نسخه هستید (${r.tag})`)
      else if (r && !r.ok) setStatus('خطا در به‌روزرسانی: ' + (r.error || 'نامشخص'))
    } catch (e: any) { setStatus('خطا در به‌روزرسانی: ' + (e?.message || 'نامشخص')) }
    setBusy(false)
  }
  return <div className="card card-pad"><div className="card-head"><div><h3>نسخه دسکتاپ ویندوز</h3><p>اجرا روی سیستم حسابداری و به‌روزرسانی خودکار از گیت‌هاب</p></div></div>
    {td ? <>
      <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 2, margin: '0 0 12px' }}>شما در حال اجرای نسخه دسکتاپ هستید{ver ? ` · نسخه وب فعلی: ${ver}` : ''}. با دکمه زیر، آخرین نسخه از گیت‌هاب دانلود و نصب می‌شود و برنامه خودکار راه‌اندازی مجدد می‌کند؛ اطلاعات شما که روی همین سیستم ذخیره شده پاک نمی‌شود.</p>
      <button className="btn btn-accent" disabled={busy} onClick={run}><IconDownload width={16} height={16} /> {busy ? 'در حال به‌روزرسانی…' : 'به‌روزرسانی از گیت‌هاب'}</button>
      {status && <p style={{ fontSize: 12.5, color: 'var(--ink2)', marginTop: 10, fontWeight: 650 }}>{status}</p>}
    </> : <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 2, margin: 0 }}>به‌روزرسانی خودکار فقط در نسخه دسکتاپ ویندوز فعال است. برای سیستم حسابداری، آخرین فایل اجرایی را از بخش انتشارهای (Releases) گیت‌هاب دانلود و نصب کنید؛ به‌روزرسانی‌های بعدی از همین تنظیمات با یک دکمه انجام می‌شود. این نسخه مرورگر برای استفاده آنلاین است.</p>}
  </div>
}

function SettingsPage({ db, setDb, toast, askConfirm, installApp, theme, onTheme }: any) {
  const [s, setS] = useState(db.settings)
  const fileRef = useRef<HTMLInputElement>(null)
  const save = () => { setDb((d: DB) => ({ ...d, settings: s })); toast('تنظیمات ذخیره شد — در فاکتورها اعمال می‌شود') }
  const exportJSON = () => { const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'taraz-backup.json'; a.click(); URL.revokeObjectURL(url); toast('پشتیبان دانلود شد') }
  const importJSON = (f: File) => { f.text().then(txt => { try { const p = JSON.parse(txt); if (!p.accounts || !p.invoices) throw 0; if (!Array.isArray(p.services)) p.services = []; setDb(p); toast('پشتیبان بازیابی شد') } catch { toast('فایل پشتیبان معتبر نیست', 'err') } }) }
  const set = (k: string, v: any) => setS({ ...s, [k]: v })
  const [svcTitle, setSvcTitle] = useState('')
  const [svcPrice, setSvcPrice] = useState(0)
  const [svcUnit, setSvcUnit] = useState('پروژه')
  const [editSvcId, setEditSvcId] = useState<string | null>(null)
  const [eTitle, setETitle] = useState('')
  const [ePrice, setEPrice] = useState(0)
  const [eUnit, setEUnit] = useState('پروژه')
  const saveServices = (list: Service[]) => setDb((d: DB) => ({ ...d, services: list }))
  const addSvc = () => {
    if (!svcTitle.trim()) { toast('نام خدمت را وارد کنید', 'err'); return }
    saveServices([...(db.services || []), { id: uid(), title: svcTitle.trim(), price: svcPrice || 0, unit: svcUnit }])
    setSvcTitle(''); setSvcPrice(0); setSvcUnit('پروژه'); toast('خدمت اضافه شد')
  }
  const startEditSvc = (sv: Service) => { setEditSvcId(sv.id); setETitle(sv.title); setEPrice(sv.price); setEUnit(sv.unit) }
  const saveEditSvc = () => {
    if (!eTitle.trim()) { toast('نام خدمت را وارد کنید', 'err'); return }
    saveServices((db.services || []).map((x: Service) => x.id === editSvcId ? { ...x, title: eTitle.trim(), price: ePrice || 0, unit: eUnit } : x))
    setEditSvcId(null); toast('خدمت به‌روز شد')
  }
  return <div className="settings-grid">
    <div className="card card-pad"><div className="card-head"><div><h3>مشخصات کسب‌وکار</h3><p>این اطلاعات روی سربرگ فاکتور چاپ می‌شود</p></div></div>
      <div className="form-grid">
        <Field label="نام کسب‌وکار / آژانس"><input className="input" value={s.businessName} onChange={e => set('businessName', e.target.value)} /></Field>
        <Field label="مدیر / مسئول مالی"><input className="input" value={s.ownerName} onChange={e => set('ownerName', e.target.value)} /></Field>
        <Field label="عنوان زیر نام"><input className="input" value={s.businessSub} onChange={e => set('businessSub', e.target.value)} /></Field>
        <Field label="تلفن"><input className="input" value={s.phone} onChange={e => set('phone', e.target.value)} /></Field>
        <Field label="ایمیل"><input className="input" value={s.email} onChange={e => set('email', e.target.value)} /></Field>
        <Field label="آدرس"><input className="input" value={s.address} onChange={e => set('address', e.target.value)} /></Field>
        <Field label="شماره شبا (برای پرداخت فاکتور)"><input className="input" value={s.sheba} onChange={e => set('sheba', e.target.value)} /></Field>
        <Field label="شماره کارت"><input className="input" value={s.cardNumber} onChange={e => set('cardNumber', e.target.value)} /></Field>
      </div>
      <div className="modal-actions"><button className="btn btn-accent" onClick={save}><IconCheck width={16} height={16} /> ذخیره تنظیمات</button></div>
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="card card-pad"><div className="card-head"><div><h3>مالیات و فاکتور</h3><p>نرخ پیش‌فرض روی فاکتورهای جدید اعمال می‌شود</p></div></div>
        <div className="form-grid">
          <Field label="عنوان مالیات"><input className="input" value={s.taxTitle} onChange={e => set('taxTitle', e.target.value)} /></Field>
          <Field label="نرخ مالیات (%)" hint="روی فاکتورهای جدید"><NumField value={s.defaultTax} min={0} max={50} onChange={v => set('defaultTax', v)} /></Field>
          <Field label="هدف درآمد ماهانه (تومان)" hint="نوار پیشرفت آن در داشبورد نمایش داده می‌شود"><NumInput value={s.monthlyGoal || 0} onChange={v => set('monthlyGoal', v)} placeholder="0" /></Field>
          <Field label="حاشیه سود هدف پروژه‌ها (%)" hint="پروژه‌ای که حاشیه سودش کمتر از این درصد باشد قرمز نمایش داده می‌شود"><NumField value={s.targetMargin ?? 30} min={0} max={100} onChange={v => set('targetMargin', v)} /></Field>
        </div>
        <div className="calc-box" style={{ marginTop: 14 }}><div className="r"><span>مثال روی 10 میلیون تومان</span><b>{moneyShort(10_000_000 * (s.defaultTax || 0) / 100)}</b></div><div className="r"><span>جمع با مالیات</span><b>{moneyShort(10_000_000 + 10_000_000 * (s.defaultTax || 0) / 100)}</b></div></div>
        <div className="modal-actions"><button className="btn btn-accent" onClick={save}><IconCheck width={16} height={16} /> ذخیره مالیات</button></div>
      </div>
            <ThemeCard theme={theme} onTheme={onTheme} />
            <DesktopUpdateCard />
            <div className="card card-pad"><div className="card-head"><div><h3>خدمات و تعرفه‌ها</h3><p>خدماتی که ارائه می‌دهید؛ هنگام صدور فاکتور با یک انتخاب به سطرهای فاکتور اضافه می‌شوند</p></div></div>
        {(db.services || []).length === 0 && <p style={{ color: 'var(--muted)', fontSize: 13, margin: '4px 0 0' }}>هنوز خدمتی تعریف نشده است. اولین خدمت را از فرم پایین اضافه کنید.</p>}
        {(db.services || []).map((sv: Service) => editSvcId === sv.id ? (
          <div className="svc-row" key={sv.id}>
            <div className="svc-edit">
              <div style={{ flex: '1 1 150px' }}><Field label="نام خدمت"><input className="input" value={eTitle} onChange={e => setETitle(e.target.value)} /></Field></div>
              <div style={{ flex: '1 1 130px' }}><Field label="قیمت واحد (تومان)"><NumInput value={ePrice} onChange={setEPrice} placeholder="0" /></Field></div>
              <div style={{ flex: '0 1 130px' }}><Field label="واحد"><Select value={eUnit} onChange={setEUnit} options={SERVICE_UNITS.map(u => ({ value: u, label: u }))} /></Field></div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button className="btn btn-accent btn-sm" onClick={saveEditSvc}><IconCheck width={15} height={15} /> ذخیره</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditSvcId(null)}>انصراف</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="svc-row" key={sv.id}>
            <div className="grow">
              <span className="svc-tt">{sv.title}</span> <span className="svc-unit">هر {sv.unit}</span>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>مبلغ واحد: <b className="num" style={{ color: 'var(--ink)' }}>{moneyShort(sv.price)}</b></div>
            </div>
            <button type="button" className="icon-btn plain" aria-label="ویرایش خدمت" onClick={() => startEditSvc(sv)}><IconEdit width={16} height={16} /></button>
            <button type="button" className="icon-btn plain" aria-label="حذف خدمت" onClick={() => askConfirm('حذف خدمت', `«${sv.title}» حذف شود؟`, () => { saveServices((db.services || []).filter((x: Service) => x.id !== sv.id)); toast('خدمت حذف شد') })}><IconTrash width={16} height={16} /></button>
          </div>
        ))}
        <div className="svc-add">
          <div style={{ flex: '1 1 150px' }}><Field label="نام خدمت"><input className="input" placeholder="مثلاً طراحی لوگو" value={svcTitle} onChange={e => setSvcTitle(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') addSvc() }} /></Field></div>
          <div style={{ flex: '1 1 130px' }}><Field label="قیمت واحد (تومان)"><NumInput value={svcPrice} onChange={setSvcPrice} placeholder="0" /></Field></div>
          <div style={{ flex: '0 1 130px' }}><Field label="واحد"><Select value={svcUnit} onChange={setSvcUnit} options={SERVICE_UNITS.map(u => ({ value: u, label: u }))} /></Field></div>
          <button className="btn btn-accent" onClick={addSvc}><IconPlus width={16} height={16} /> افزودن خدمت</button>
        </div>
      </div>
<div className="card card-pad"><div className="card-head"><div><h3>پشتیبان‌گیری داده‌ها</h3><p>همه اطلاعات فعلاً فقط روی همین مرورگر ذخیره می‌شود</p></div></div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-ghost" onClick={exportJSON}><IconDownload /> دانلود پشتیبان (JSON)</button>
          <button className="btn btn-ghost" onClick={() => fileRef.current?.click()}><IconUpload /> بازیابی پشتیبان</button>
          {installApp && <button className="btn btn-ghost" onClick={installApp}><IconDownload /> نصب اپ روی دستگاه</button>}
          <input ref={fileRef} type="file" accept=".json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importJSON(f); e.target.value = '' }} />
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--muted)' }}>پیشنهاد: هفته‌ای یک بار پشتیبان بگیرید و در جای امن نگه دارید.</p>
      </div>
      <div className="card card-pad danger-zone"><div className="card-head"><div><h3 style={{ color: 'var(--red)' }}>بازنشانی داده نمونه</h3><p>همه تغییرات پاک و داده نمایشی اولیه برگردانده می‌شود</p></div></div>
        <button className="btn btn-danger" onClick={() => askConfirm('بازنشانی کامل', 'همه داده‌های فعلی حذف و سیستم به حالت نمونه برمی‌گردد. ادامه بدهیم؟', () => { setDb(seedDB()); setS(seedDB().settings); toast('داده نمونه بازیابی شد') })}>بازنشانی سیستم</button>
        <button className="btn btn-danger" style={{ marginTop: 10 }} onClick={() => askConfirm('پاک‌کردن کامل اطلاعات', 'همه اطلاعات برنامه به‌طور کامل پاک می‌شود — مشتریان، فاکتورها، هزینه‌ها، پروژه‌ها، حساب‌ها و تنظیمات — و برنامه کاملاً خالی شروع به کار می‌کند. این عمل قابل بازگشت نیست؛ اگر لازم دارید، اول از بخش پشتیبان فایل پشتیبان بگیرید.', () => { const empty: DB = { accounts: [], clients: [], projects: [], staff: [], invoices: [], expenses: [], incomes: [], transfers: [], services: [], settings: { businessName: '', businessSub: '', phone: '', email: '', address: '', sheba: '', cardNumber: '', defaultTax: 10, taxTitle: 'مالیات بر ارزش افزوده', monthlyGoal: 0, targetMargin: 30, ownerName: '' } }; setDb(empty); setS(empty.settings); toast('همه اطلاعات پاک شد؛ برنامه کاملاً خالی است') })}>پاک‌کردن کامل همه اطلاعات</button>
      </div>
    </div>
  </div>
}
const IconUpload = () => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" width="17" height="17"><path d="M12 16V4m0 0L8 8m4-4 4 4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>

/* ================= Forms & Modals ================= */
function NumInput({ value, onChange, placeholder }: { value: number; onChange: (n: number) => void; placeholder?: string }) {
  return <><input className="input" inputMode="numeric" placeholder={placeholder || '0'} value={value ? String(value) : ''} onChange={e => onChange(Number(e.target.value.replace(/[^\d]/g, '')) || 0)} />
    {value > 0 && <small style={{ color: 'var(--faint)', fontSize: 11.5 }}>{moneyShort(value)}</small>}</>
}
function moneyField(v: number, on: (n: number) => void, ph = 'مبلغ به تومان') { return <NumInput value={v} onChange={on} placeholder={ph} /> }

/* ---------- ویزارد فرم‌ها: نوار مراحل + چیپ خلاصه مراحل قبل ---------- */
function WizardSteps({ labels, current, onGo }: { labels: string[]; current: number; onGo: (i: number) => void }) {
  return <div className="wizard-steps">
    {labels.map((l, i) => (
      <button type="button" key={l} disabled={i > current} className={`wstep ${i < current ? 'done' : i === current ? 'active' : ''}`} onClick={() => i < current && onGo(i)}>
        <span className="wbar"><span /></span>
        <span className="wlabel">{i < current ? '✓ ' : ''}{l}</span>
      </button>
    ))}
  </div>
}
function SumChips({ items, onGo }: { items: { label: string; value: string; step: number }[]; onGo: (i: number) => void }) {
  if (!items.length) return null
  return <div className="step-summary">
    {items.map((it, i) => (
      <button type="button" key={i} className="sum-chip" onClick={() => onGo(it.step)} title="بازگشت و ویرایش این مرحله">
        <span>{it.label}:</span><b>{it.value}</b><span className="sum-edit">ویرایش</span>
      </button>
    ))}
  </div>
}

function InvoiceFormModal({ db, inv, onClose, onSave, toast, onNewClient }: any) {
  const isNew = !inv
  const [step, setStep] = useState(0)
  const [svcPick, setSvcPick] = useState('')
  const steps = ['مشتری', 'خدمات و مبلغ', 'سررسید و صدور']
  const [number, setNumber] = useState(inv?.number || nextInvoiceNumber(db))
  const [clientId, setClientId] = useState(inv?.clientId || db.clients[0]?.id || '')
  const [projectId, setProjectId] = useState(inv?.sourceProjectId || inv?.projectId || '')
  const [title, setTitle] = useState(inv?.title || '')
  const [issueDate, setIssueDate] = useState(inv?.issueDate || todayISO())
  const [dueDate, setDueDate] = useState(inv?.dueDate || offsetISO(14))
  const [discountPct, setDiscountPct] = useState(inv?.discountPct || 0)
  const [taxRate, setTaxRate] = useState(inv?.taxRate ?? db.settings.defaultTax)
  const [notes, setNotes] = useState(inv?.notes || '')
  const [status, setStatus] = useState<Invoice['status']>(inv?.status || 'sent')
  const [kind, setKind] = useState<'income' | 'expense'>(inv?.kind === 'expense' ? 'expense' : 'income')
  const [recurring, setRecurring] = useState(!!inv?.recurring)
  const [items, setItems] = useState(inv?.items?.length ? inv.items : [{ id: uid(), desc: '', qty: 1, rate: 0 }])
  const addFromService = () => { const sv = (db.services || []).find((x: any) => x.id === svcPick); if (!sv) return; setItems([...items, { id: uid(), desc: sv.title, qty: 1, rate: sv.price }]); setSvcPick('') }
  const sub = items.reduce((s: number, i: any) => s + i.qty * i.rate, 0)
  const disc = Math.round(sub * discountPct / 100); const tax = Math.round((sub - disc) * taxRate / 100); const total = sub - disc + tax
  const validItems = items.filter((i: any) => i.desc.trim() && i.rate > 0)
  const clientProjects = db.projects.filter((pr: Project) => pr.clientId === clientId)
  const clientObj = db.clients.find((c: Client) => c.id === clientId)
  const clientName = clientObj?.name || '—'
  const save = () => {
    if (!clientId) return toast('ابتدا مشتری را انتخاب کنید', 'err')
    if (!validItems.length) return toast('حداقل یک ردیف خدمت با مبلغ وارد کنید', 'err')
    onSave({ id: inv?.id || uid(), number: number || nextInvoiceNumber(db), clientId, projectId: kind === 'expense' ? undefined : (projectId || undefined), sourceProjectId: kind === 'expense' ? (projectId || undefined) : undefined, title: title || validItems[0].desc, items: validItems, discountPct, taxRate, status, issueDate, dueDate, kind, notes, payments: inv?.payments || [], recurring: recurring || undefined, recurNextDate: recurring ? (inv?.recurring && inv?.recurNextDate ? inv.recurNextDate : addMonthsISO(issueDate, 1)) : undefined, createdAt: inv?.createdAt || todayISO() } as Invoice)
  }
  const next = () => {
    if (step === 0 && !clientId) return toast('ابتدا مشتری را انتخاب کنید', 'err')
    if (step === 1 && !validItems.length) return toast('حداقل یک ردیف خدمت با مبلغ وارد کنید', 'err')
    setStep(step + 1)
  }
  const chips: { label: string; value: string; step: number }[] = []
  if (step >= 1) { chips.push({ label: 'نوع فاکتور', value: kind === 'expense' ? 'هزینه (پرداختنی)' : 'درآمد', step: 0 }); chips.push({ label: 'مشتری', value: clientName, step: 0 }) }
  if (step >= 2) chips.push({ label: 'خدمات', value: `${faNum(validItems.length)} سطر · ${money(total)}`, step: 1 })
  return <Modal open onClose={onClose} title={isNew ? (kind === 'expense' ? 'صدور فاکتور هزینه' : 'صدور فاکتور درآمد') : `ویرایش فاکتور ${inv.number}`} subtitle="سه قدم ساده — مشتری، خدمت و مبلغ، بعد سررسید">
    <WizardSteps labels={steps} current={step} onGo={setStep} />
    <SumChips items={chips} onGo={setStep} />

    {step === 0 && <div className="step-panel" key="s0">
      <h4 className="step-title">این فاکتور درآمد است یا هزینه؟</h4>
      <p className="step-sub">{kind === 'expense' ? 'فاکتور هزینه یعنی قرار است برای انجام کاری پول پرداخت کنید؛ مبلغ آن از موجودی کم می‌شود.' : 'فاکتور درآمد یعنی مشتری بابت خدمات به شما پول می‌دهد.'}</p>
      <div className="kind-pick">
        <button type="button" className={`kind-opt ${kind === 'income' ? 'sel' : ''}`} onClick={() => setKind('income')}><span className="kind-dot" style={{ background: '#12B76A' }} /><span><b>فاکتور درآمد</b><small>دریافت از مشتری — به درآمد مجموعه اضافه می‌شود</small></span></button>
        <button type="button" className={`kind-opt ${kind === 'expense' ? 'sel exp' : ''}`} onClick={() => setKind('expense')}><span className="kind-dot" style={{ background: '#F04438' }} /><span><b>فاکتور هزینه</b><small>پرداختنی — هزینه انجام کار از موجودی کم می‌شود</small></span></button>
      </div>
      <Field label={kind === 'expense' ? 'نام طرف حساب' : 'مشتری'} req>
        <div style={{ display: 'flex', gap: 7 }}>
          <Select className="big-inp" searchable value={clientId} onChange={v => { setClientId(v); setProjectId('') }} options={db.clients.map((c: Client) => ({ value: c.id, label: c.name }))} />
          {onNewClient && <button type="button" className="icon-btn" style={{ width: 48, height: 48, flex: '0 0 auto' }} title="مشتری جدید" onClick={onNewClient}><IconPlus /></button>}
        </div>
      </Field>
      {clientObj && <div className="review-box" style={{ marginTop: 14, marginBottom: 0 }}>
        <div className="r"><span>نام مشتری</span><b>{clientObj.name}</b></div>
        <div className="r"><span>موبایل</span><b className="num">{clientObj.phone || '—'}</b></div>
        <div className="r"><span>{kind === 'expense' ? 'مانده پرداخت قبلی' : 'مانده بدهی قبلی'}</span><b className="num" style={{ color: 'var(--red)' }}>{moneyShort(db.invoices.filter((i: Invoice) => i.clientId === clientObj.id && i.status !== 'cancelled' && (i.kind === 'expense') === (kind === 'expense')).reduce((s: number, i: Invoice) => s + invoiceRemaining(i), 0))}</b></div>
      </div>}
    </div>}

    {step === 1 && <div className="step-panel" key="s1">
      <h4 className="step-title">{kind === 'expense' ? 'شرح هزینه و مبلغ' : 'خدمات و مبلغ'}</h4>
      <p className="step-sub">هر سطری که بنویسید، جمع آن خودکار حساب می‌شود.</p>
      {(db.services || []).length > 0 && <div className="svc-quick">
        <Select small searchable value={svcPick} onChange={setSvcPick} placeholder="انتخاب سریع از خدمات تعریف‌شده در تنظیمات" options={(db.services || []).map((sv: Service) => ({ value: sv.id, label: sv.title, sub: moneyShort(sv.price) }))} />
        <button type="button" className="btn btn-ghost btn-sm" disabled={!svcPick} onClick={addFromService}><IconPlus width={15} height={15} /> افزودن به فاکتور</button>
      </div>}
      <div className="items-head"><span>شرح خدمت</span><span>تعداد / ساعت</span><span>مبلغ واحد (تومان)</span><span></span></div>
      {items.map((it: any, idx: number) => <div className="item-row" key={it.id}>
        <input className="input" placeholder="مثلاً طراحی صفحه فرود" value={it.desc} onChange={e => setItems(items.map((x: any, i: number) => i === idx ? { ...x, desc: e.target.value } : x))} />
        <NumField value={it.qty || 1} min={0.5} max={50} step={0.5} decimals={1} onChange={v => setItems(items.map((x: any, i: number) => i === idx ? { ...x, qty: v } : x))} />
        <input className="input" inputMode="numeric" placeholder="0" value={it.rate ? String(it.rate) : ''} onChange={e => setItems(items.map((x: any, i: number) => i === idx ? { ...x, rate: Number(e.target.value.replace(/[^\d]/g, '')) || 0 } : x))} />
        <button type="button" className="icon-btn plain" onClick={() => setItems(items.length > 1 ? items.filter((_: any, i: number) => i !== idx) : items)}><IconTrash width={16} height={16} /></button>
        {it.qty * it.rate > 0 && <span style={{ gridColumn: '1/-1', fontSize: 12, color: 'var(--muted)', marginTop: -4 }}>جمع این سطر: {money(it.qty * it.rate)}</span>}
      </div>)}
      <button type="button" className="add-row-btn" onClick={() => setItems([...items, { id: uid(), desc: '', qty: 1, rate: 0 }])}>+ افزودن خدمت دیگر</button>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <Field label="نرخ تخفیف (%)"><NumField value={discountPct} min={0} max={100} onChange={setDiscountPct} /></Field>
        <Field label={db.settings.taxTitle + ' (%)'}><NumField value={taxRate} min={0} max={50} onChange={setTaxRate} /></Field>
      </div>
      <div className="calc-box" style={{ marginTop: 14 }}>
        <div className="r"><span>جمع خدمات</span><b className="num">{money(sub)}</b></div>
        <div className="r"><span>تخفیف ({faNum(discountPct)}%)</span><span className="num" style={{ color: disc > 0 ? 'var(--red)' : 'var(--muted)' }}>{disc > 0 ? '− ' + money(disc) : 'ندارد'}</span></div>
        <div className="r"><span>{db.settings.taxTitle} ({faNum(taxRate)}%)</span><span className="num">{taxRate > 0 ? '+ ' + money(tax) : 'ندارد'}</span></div>
        <div className="r total"><span>{kind === 'expense' ? 'مبلغ پرداختی' : 'قابل پرداخت توسط مشتری'}</span><span className="num">{money(total)}</span></div>
      </div>
    </div>}

    {step === 2 && <div className="step-panel" key="s2">
      <h4 className="step-title">سررسید و صدور</h4>
      <p className="step-sub">مرور کنید و فاکتور را صادر کنید.</p>
      <div className="review-box">
        <div className="r"><span>مشتری</span><b>{clientName}</b></div>
        {validItems.map((it: any) => <div className="r" key={it.id}><span>{it.desc} × {faNum(it.qty)}</span><span className="num">{money(it.qty * it.rate)}</span></div>)}
        {disc > 0 && <div className="r"><span>تخفیف ({faNum(discountPct)}%)</span><span className="num" style={{ color: 'var(--red)' }}>− {money(disc)}</span></div>}
        {tax > 0 && <div className="r"><span>{db.settings.taxTitle} ({faNum(taxRate)}%)</span><span className="num">+ {money(tax)}</span></div>}
        <div className="r"><span>نوع فاکتور</span><b style={{ color: kind === 'expense' ? 'var(--red)' : 'var(--green)' }}>{kind === 'expense' ? 'هزینه (پرداختنی)' : 'درآمد'}</b></div>
        <div className="r" style={{ borderTop: '1px solid var(--line)', paddingTop: 9, fontWeight: 800, fontSize: 16, color: 'var(--ink)' }}><span>{kind === 'expense' ? 'مبلغ پرداختی' : 'مبلغ قابل پرداخت'}</span><span className="num">{money(total)}</span></div>
        {inv && <div className="r"><span>پرداخت‌شده تا امروز</span><span className="num" style={{ color: 'var(--green)' }}>{money(invoicePaid(inv))}</span></div>}
      </div>
      <Field label="مهلت پرداخت" req hint={relDayLabel(dueDate)}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <JalaliDatePicker style={{ flex: 1, minWidth: 180 }} value={dueDate} onChange={setDueDate} />
          <div className="due-presets">{[7, 14, 30].map(n => <button type="button" key={n} className={`chip-opt ${dueDate === offsetISO(n) ? 'sel' : ''}`} onClick={() => setDueDate(offsetISO(n))}>{faNum(n)} روزه</button>)}</div>
        </div>
      </Field>
      <div className="form-grid" style={{ marginTop: 14 }}>
        <Field label={kind === 'expense' ? 'تأمین از پروژه (اختیاری)' : 'پروژه مرتبط (اختیاری)'} hint={kind === 'expense' ? 'فقط برای یادداشت روی فاکتور؛ در حساب‌های پروژه نمی‌نشیند' : undefined}><Select value={projectId} onChange={setProjectId} placeholder={kind === 'expense' ? 'بدون پروژه مشخص' : 'بدون پروژه'} options={[{ value: '', label: 'بدون پروژه' }, ...clientProjects.map((pr: Project) => ({ value: pr.id, label: pr.name }))]} /></Field>
        <Field label="عنوان فاکتور" hint="خالی بماند تا از شرح اولین خدمت پر شود"><input className="input" placeholder="مثلاً صورتحساب مرحله دوم پروژه" value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <Field label="تاریخ صدور"><JalaliDatePicker value={issueDate} onChange={setIssueDate} /></Field>
        <Field label="وضعیت فاکتور"><Select value={status} onChange={v => setStatus(v as any)} options={[{ value: 'draft', label: 'پیش‌نویس', sub: kind === 'expense' ? 'هنوز ثبت نهایی نشده' : 'هنوز برای مشتری ارسال نشده' }, { value: 'sent', label: 'ارسال‌شده', sub: kind === 'expense' ? 'منتظر پرداخت ما' : 'منتظر پرداخت مشتری' }, ...(inv?.status === 'partial' ? [{ value: 'partial', label: 'پرداخت جزئی شده' }] : []), { value: 'paid', label: 'پرداخت‌شده کامل' }, { value: 'cancelled', label: 'ابطال‌شده' }]} /></Field>
        <Field label="شماره فاکتور" hint="خودکار ساخته شده؛ در صورت نیاز قابل تغییر است"><input className="input" value={number} onChange={e => setNumber(e.target.value)} /></Field>
        <Field label={kind === 'expense' ? 'توضیحات' : 'توضیح برای مشتری'}><textarea className="input" placeholder="شرایط پرداخت، نکات تحویل…" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      </div>
      <div style={{ marginTop: 14 }}><Tick checked={recurring} onChange={setRecurring} label="تکرار ماهانه خودکار" desc="این فاکتور هر ماه با مبلغ و شرح یکسان صادر می‌شود؛ برای توقف، تیک را از ویرایش فاکتور بردارید" /></div>
    </div>}

    <div className="wizard-actions">
      {step === 0
        ? <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
        : <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>بازگشت</button>}
      <span className="step-count">مرحله {faNum(step + 1)} از {faNum(steps.length)}</span>
      {step < 2
        ? <button className="btn btn-accent next-btn" onClick={next}>{step === 0 ? 'مرحله بعد: خدمات و مبلغ' : 'مرحله بعد: سررسید و صدور'}</button>
        : <button className="btn btn-accent next-btn" onClick={save}><IconCheck width={16} height={16} /> {isNew ? 'صدور فاکتور' : 'ذخیره تغییرات'}</button>}
    </div>
  </Modal>
}

function InvoiceView({ db, inv, client, project, onClose, onPay, onEdit, onDelete }: any) {
  const st = effectiveStatus(inv); const sub = invoiceSubtotal(inv); const disc = invoiceDiscountAmt(inv); const tax = invoiceTaxAmt(inv); const total = invoiceTotal(inv); const paid = invoicePaid(inv); const rem = invoiceRemaining(inv)
  const isExp = inv.kind === 'expense'
  const sourceProj = db.projects.find((pr: Project) => pr.id === (inv.sourceProjectId || inv.projectId))
  const sourceClient = sourceProj ? db.clients.find((c: Client) => c.id === sourceProj.clientId) : undefined
  const s = db.settings
  return <Modal open onClose={onClose} title={`فاکتور ${inv.number}`} subtitle={inv.title} wide>
    <div className="doc" id="invoice-doc">
      <div className="doc-head">
        <div><h2>{s.businessName}</h2><p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 13 }}>{s.businessSub}</p>
          <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--ink2)' }}>{s.address}<br />{s.phone} · {s.email}</p></div>
        <div style={{ textAlign: 'left' }}><div style={{ fontSize: 13, color: 'var(--muted)' }}>{isExp ? 'فاکتور هزینه — پرداختنی' : 'صورتحساب فروش خدمات'}</div><div className="num" style={{ fontSize: 22, fontWeight: 600 }}>{inv.number}</div><Badge tone={STATUS_META[st].tone}>{STATUS_META[st].label}</Badge>{isExp && <span style={{ marginInlineStart: 6, display: 'inline-block', verticalAlign: 'middle' }}><Badge tone="red">هزینه‌ای</Badge></span>}</div>
      </div>
      <div className="doc-meta">
        <div className="box"><small>{isExp ? 'پرداخت به' : 'صورتحساب برای'}</small><b>{client?.name || (db.staff || []).find((s: Staff) => s.id === inv.staffId)?.name || '—'}</b><div style={{ fontSize: 13, color: 'var(--ink2)', marginTop: 3 }}>{client?.phone}{client?.email ? ' · ' + client.email : ''}<br />{client?.address || ''}</div></div>
        <div className="box"><small>جزئیات فاکتور</small><div style={{ fontSize: 13.5, lineHeight: 2 }}>تاریخ صدور: <b>{formatJalali(inv.issueDate)}</b><br />مهلت پرداخت: <b>{formatJalali(inv.dueDate)}</b> ({relDayLabel(inv.dueDate)}){isExp ? (sourceProj && <><br />تأمین از پروژه: <b>{sourceProj.name}{sourceClient ? ` (${sourceClient.name})` : ''}</b></>) : (project && <><br />پروژه: <b>{project.name}</b></>)}</div></div>
      </div>
      <div className="table-wrap"><table><thead><tr><th>#</th><th>شرح خدمت</th><th>تعداد</th><th>نرخ واحد</th><th>مبلغ</th></tr></thead><tbody>
        {inv.items.map((it: any, i: number) => <tr key={it.id}><td>{faNum(i + 1)}</td><td className="row-main">{it.desc}</td><td className="num">{faNum(it.qty)}</td><td className="num">{money(it.rate)}</td><td className="num">{money(it.qty * it.rate)}</td></tr>)}
      </tbody></table></div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}><div className="calc-box" style={{ width: 320, maxWidth: '100%' }}>
        <div className="r"><span>جمع خدمات</span><span className="num">{money(sub)}</span></div>
        {disc > 0 && <div className="r"><span>تخفیف ({faNum(inv.discountPct)}%)</span><span className="num">− {money(disc)}</span></div>}
        {tax > 0 && <div className="r"><span>{s.taxTitle} ({faNum(inv.taxRate)}%)</span><span className="num">+ {money(tax)}</span></div>}
        <div className="r total"><span>{isExp ? 'مبلغ پرداختی' : 'مبلغ قابل پرداخت'}</span><span className="num">{money(total)}</span></div>
        {paid > 0 && <div className="r"><span>پرداخت‌شده</span><span className="num" style={{ color: 'var(--green)' }}>− {money(paid)}</span></div>}
        {rem > 0 && <div className="r" style={{ fontWeight: 800, color: 'var(--red)' }}><span>مانده</span><span className="num">{money(rem)}</span></div>}
      </div></div>
      {inv.payments.length > 0 && <div style={{ marginTop: 18 }}><h4 style={{ margin: '0 0 8px', fontSize: 14 }}>سوابق پرداخت</h4>{inv.payments.map((p: any) => { const a = db.accounts.find((x: Account) => x.id === p.accountId); return <div className="pl-row" key={p.id}><span>{formatJalali(p.date)} · {p.method} {a ? '· ' + a.name : ''}</span><b className="num" style={{ color: isExp ? 'var(--red)' : 'var(--green)' }}>{isExp ? '−' : '+'} {money(p.amount)}</b></div> })}</div>}
      {(inv.notes || s.sheba) && <div style={{ marginTop: 18, background: 'var(--card2)', border: '1px solid var(--line2)', borderRadius: 12, padding: '12px 16px', fontSize: 13.5 }}>
        {inv.notes && <div>{inv.notes}</div>}
        {!isExp && <div style={{ color: 'var(--muted)' }}>اطلاعات پرداخت: شبا <b className="num" dir="ltr">{s.sheba}</b> · کارت <b className="num">{s.cardNumber}</b> · {s.businessName}</div>}
      </div>}
      <div style={{ marginTop: 22, display: 'flex', justifyContent: 'space-between', fontSize: 13, color: 'var(--muted)' }}><span>{s.ownerName}</span><span>با تشکر از اعتماد شما — {s.businessName}</span></div>
    </div>
    <div className="modal-actions no-print">
      <button className="btn btn-ghost" onClick={onClose}>بستن</button>
      <button className="btn btn-ghost" onClick={() => window.print()}><IconPrint width={16} height={16} /> چاپ / PDF</button>
      <button className="btn btn-ghost" onClick={onEdit}><IconEdit width={15} height={15} /> ویرایش</button>
      {rem > 0 && st !== 'draft' && st !== 'cancelled' && <button className="btn btn-accent" onClick={onPay}><IconCheck width={16} height={16} /> {isExp ? 'ثبت پرداخت هزینه' : 'ثبت پرداخت'}</button>}
      <button className="btn btn-danger" style={{ marginInlineStart: 'auto' }} onClick={onDelete}><IconTrash width={15} height={15} /> حذف فاکتور</button>
    </div>
  </Modal>
}

function GroupPayModal({ db, invoices, onClose, onConfirm }: any) {
  const [amounts, setAmounts] = useState<Record<string, number>>(() => Object.fromEntries(invoices.map((i: Invoice) => [i.id, invoiceRemaining(i)])))
  const [accountId, setAccountId] = useState(db.accounts[0]?.id || '')
  const [date, setDate] = useState(todayISO())
  const [method, setMethod] = useState('انتقال بانکی')
  const total = invoices.reduce((s: number, i: Invoice) => s + (amounts[i.id] || 0), 0)
  const valid = invoices.length > 0 && invoices.every((i: Invoice) => (amounts[i.id] || 0) > 0 && (amounts[i.id] || 0) <= invoiceRemaining(i))
  const confirm = () => { if (!valid) return; onConfirm(invoices.map((i: Invoice) => ({ invoiceId: i.id, payment: { id: uid(), date, amount: amounts[i.id], accountId, method } }))) }
  return <Modal open onClose={onClose} title="ثبت پرداخت گروهی" subtitle={`${faNum(invoices.length)} فاکتور با یک تراکنش واحد تسویه می‌شود`}>
    <div className="gp-list">
      {invoices.map((i: Invoice) => { const c = db.clients.find((x: Client) => x.id === i.clientId); const rem = invoiceRemaining(i); return <div className="gp-row" key={i.id}>
        <div className="grow"><div className="t">{c?.name || '—'}</div><div className="s"><span className="num">{i.number}</span> · مانده: <b className="num">{moneyShort(rem)}</b></div></div>
        <div style={{ width: 150, flex: '0 0 auto' }}><NumInput value={amounts[i.id] || 0} onChange={v => setAmounts(a => ({ ...a, [i.id]: v }))} /></div>
      </div> })}
    </div>
    <div className="form-grid" style={{ marginTop: 14 }}>
      <Field label="حساب واریز"><Select value={accountId} onChange={setAccountId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name }))} /></Field>
      <Field label="تاریخ دریافت"><JalaliDatePicker value={date} onChange={setDate} /></Field>
      <Field label="روش دریافت"><Select value={method} onChange={setMethod} options={['انتقال بانکی', 'کارتخوان', 'نقد', 'چک'].map(m => ({ value: m, label: m }))} /></Field>
    </div>
    <div className="calc-box" style={{ marginTop: 14 }}><div className="r total"><span>جمع دریافتی این تراکنش</span><b className="num">{moneyShort(total)}</b></div></div>
    <div className="modal-actions">
      <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
      <button className="btn btn-accent" disabled={!valid} onClick={confirm}><IconCheck width={16} height={16} /> ثبت پرداخت گروهی</button>
    </div>
  </Modal>
}

function PaymentModal({ db, inv, onClose, onSave }: any) {
  const rem = invoiceRemaining(inv)
  const isExp = inv.kind === 'expense'
  const [amount, setAmount] = useState(rem); const [date, setDate] = useState(todayISO()); const [accountId, setAccountId] = useState(db.accounts[0]?.id || ''); const [method, setMethod] = useState('انتقال بانکی')
  return <Modal open onClose={onClose} title={isExp ? 'ثبت پرداخت هزینه' : 'ثبت دریافت وجه'} subtitle={`${inv.number} · مانده: ${money(rem)}`}>
    <div className="form-grid">
      <Field label={isExp ? 'مبلغ پرداختی (تومان)' : 'مبلغ دریافتی (تومان)'} hint={amount > rem ? '⚠ بیشتر از مانده است — مانده فاکتور کامل می‌شود' : moneyShort(amount)}>{moneyField(amount, setAmount)}</Field>
      <Field label={isExp ? 'تاریخ پرداخت' : 'تاریخ دریافت'}><JalaliDatePicker value={date} onChange={setDate} /></Field>
      <Field label={isExp ? 'پرداخت از حساب' : 'واریز به حساب'}><Select value={accountId} onChange={setAccountId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name, sub: `موجودی ${moneyShort(accountBalance(db, a.id))}` }))} /></Field>
      <Field label="روش پرداخت"><Select value={method} onChange={setMethod} options={['انتقال بانکی', 'کارتخوان', 'نقد', 'چک', 'درگاه آنلاین'].map(m => ({ value: m, label: m }))} /></Field>
    </div>
    <div className="calc-box" style={{ marginTop: 14 }}><div className="r"><span>مانده بعد از این پرداخت</span><b className="num">{money(Math.max(0, rem - amount))}</b></div>{amount >= rem && <div className="r"><span style={{ color: 'var(--green)', fontWeight: 700 }}>✓ فاکتور کامل تسویه می‌شود</span></div>}</div>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onClose}>انصراف</button><button className="btn btn-accent" disabled={!amount || !accountId} onClick={() => onSave({ id: uid(), date, amount, accountId, method })}><IconCheck width={16} height={16} /> {isExp ? 'ثبت پرداخت' : 'ثبت دریافت'}</button></div>
  </Modal>
}

function ExpenseFormModal({ db, exp, onClose, onSave, onDelete, onCreateInvoice }: any) {
  const [step, setStep] = useState(0)
  const steps = ['عنوان و دسته', 'مبلغ', 'تاریخ و پرداخت', 'فاکتور مرتبط']
  const [title, setTitle] = useState(exp?.title || ''); const [category, setCategory] = useState(exp?.category || EXPENSE_CATEGORIES[0])
  const [amount, setAmount] = useState(exp?.amount || 0); const [date, setDate] = useState(exp?.date || todayISO())
  const [accountId, setAccountId] = useState(exp?.accountId || db.accounts[0]?.id || ''); const [method, setMethod] = useState(exp?.method || 'انتقال بانکی')
  const [projectId, setProjectId] = useState(exp?.projectId || ''); const [invoiceId, setInvoiceId] = useState(exp?.invoiceId || '');
  const [staffId, setStaffId] = useState(exp?.staffId || '')
  const [showCreate, setShowCreate] = useState(false); const [cTitle, setCTitle] = useState(''); const [cAmount, setCAmount] = useState(0); const [cDue, setCDue] = useState(todayISO()); const [cClientId, setCClientId] = useState(''); const [recurring, setRecurring] = useState(!!exp?.recurring); const [notes, setNotes] = useState(exp?.notes || '')
  const chips: { label: string; value: string; step: number }[] = []
  if (step >= 1) { chips.push({ label: 'هزینه', value: title.trim() || '—', step: 0 }); chips.push({ label: 'دسته', value: category, step: 0 }) }
  if (step >= 2) chips.push({ label: 'مبلغ', value: money(amount), step: 1 })
  if (step >= 3) { const ivx = db.invoices.find((i: Invoice) => i.id === invoiceId); chips.push({ label: 'فاکتور مرتبط', value: ivx ? ivx.number : 'انتخاب نشده', step: 3 }) }
  const expInvoices = db.invoices.filter((i: Invoice) => i.kind === 'expense' && i.status !== 'cancelled').sort((x: Invoice, y: Invoice) => y.issueDate.localeCompare(x.issueDate))
  const staffObj = (db.staff || []).find((s: Staff) => s.id === staffId)
  const openCreate = () => { setCTitle(title.trim()); setCAmount(amount); setCDue(date); setCClientId(db.clients[0]?.id || ''); setShowCreate(true) }
  const createInvoice = () => {
    const inv: Invoice = { id: uid(), number: nextInvoiceNumber(db), clientId: staffId ? '' : cClientId, staffId: staffId || undefined, sourceProjectId: projectId || undefined, title: cTitle.trim() || title.trim() || category, kind: 'expense', items: [{ id: uid(), desc: cTitle.trim() || title.trim() || category, qty: 1, rate: cAmount }], discountPct: 0, taxRate: 0, status: 'paid', issueDate: date, dueDate: cDue, notes: '', payments: [], createdAt: todayISO() }
    onCreateInvoice?.(inv); setInvoiceId(inv.id); setShowCreate(false)
  }
  return <Modal open onClose={onClose} title={exp ? 'ویرایش هزینه' : 'ثبت هزینه جدید'} subtitle="چهار قدم ساده — عنوان، مبلغ، پرداخت، فاکتور مرتبط">
    <WizardSteps labels={steps} current={step} onGo={setStep} />
    <SumChips items={chips} onGo={setStep} />
    {step === 0 && <div className="step-panel" key="s0">
      <h4 className="step-title">چی خریدید؟</h4>
      <p className="step-sub">اسم هزینه را بنویسید و دسته‌اش را انتخاب کنید.</p>
      <Field label="عنوان هزینه" req><input className="input big-inp" placeholder="مثلاً اجاره دفتر، خرید هاست، ناهار تیم…" value={title} onChange={e => setTitle(e.target.value)} autoFocus /></Field>
      <div style={{ marginTop: 16 }}>
        <span className="field" style={{ marginBottom: 9 }}><span>این هزینه برای چیه؟</span></span>
        <div className="chip-grid">{EXPENSE_CATEGORIES.map(c => <button type="button" key={c} className={`chip-opt ${category === c ? 'sel' : ''}`} onClick={() => setCategory(c)}>{c}</button>)}</div>
      </div>
    </div>}
    {step === 1 && <div className="step-panel" key="s1">
      <h4 className="step-title">مبلغ هزینه چقدر است؟</h4>
      <p className="step-sub">مبلغ دقیق پرداختی را به تومان وارد کنید.</p>
      <Field label="مبلغ (تومان)" req hint="با جداکننده هزار نوشته می‌شود"><div className="amount-big">{moneyField(amount, setAmount)}</div></Field>
      <div className="chip-grid" style={{ marginTop: 14 }}>
        {[500_000, 1_000_000, 5_000_000, 10_000_000].map(v => <button type="button" key={v} className={`chip-opt ${amount === v ? 'sel' : ''}`} onClick={() => setAmount(v)}>{moneyShort(v)}</button>)}
        <span style={{ alignSelf: 'center', fontSize: 12, color: 'var(--muted)' }}>مبلغ‌های رایج</span>
      </div>
    </div>}
    {step === 2 && <div className="step-panel" key="s2">
      <h4 className="step-title">کی و از کجا پرداخت شده؟</h4>
      <p className="step-sub">موجودی حساب بعد از ثبت این هزینه مشخص می‌شود.</p>
      <div className="grid2">
        <Field label="تاریخ پرداخت" req><JalaliDatePicker value={date} onChange={setDate} /></Field>
        <Field label="پرداخت از حساب" req><Select value={accountId} onChange={setAccountId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name, sub: `موجودی ${moneyShort(accountBalance(db, a.id))}` }))} /></Field>
        <Field label="پروژه تأمین‌کننده هزینه (اختیاری)" hint="هزینه از بودجه این پروژه تأمین می‌شود"><Select value={projectId} onChange={setProjectId} placeholder="هزینه عمومی دفتر" options={[{ value: '', label: 'هزینه عمومی دفتر' }, ...db.projects.map((pr: Project) => ({ value: pr.id, label: pr.name }))]} /></Field>
        <Field label="پرداخت به نیروی مجموعه"><Select value={staffId} onChange={setStaffId} placeholder="بدون نیروی مشخص" options={[{ value: '', label: 'بدون نیروی مشخص' }, ...(db.staff || []).map((s: Staff) => ({ value: s.id, label: s.name, sub: s.role || undefined }))]} /></Field>
        <Field label="روش پرداخت"><Select value={method} onChange={setMethod} options={['انتقال بانکی', 'کارتخوان', 'نقد', 'چک'].map(m => ({ value: m, label: m }))} /></Field>
        <div style={{ paddingTop: 24 }}><Tick checked={recurring} onChange={setRecurring} label="هزینه تکرارشونده" desc="حقوق، اجاره و اشتراک‌های ماهانه" /></div>
        <Field label="توضیحات"><textarea className="input" placeholder="هر نکته‌ای که بعداً به یاد بیاورید…" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
      </div>
    </div>}
    {step === 3 && <div className="step-panel" key="s3">
      <h4 className="step-title">این هزینه مربوط به کدام فاکتور است؟</h4>
      <p className="step-sub">انتخاب فاکتور الزامی است؛ اگر برای این هزینه فاکتوری ندارید، همین‌جا بسازید تا خودش ثبت و به هزینه وصل شود — دیگر لازم نیست جدا فاکتور بزنید.</p>
      <Field label="فاکتور هزینه مرتبط" req hint={expInvoices.length === 0 ? 'هنوز فاکتور هزینه‌ای نیست؛ با دکمه زیر بسازید' : undefined}><Select searchable value={invoiceId} onChange={setInvoiceId} placeholder="انتخاب فاکتور هزینه…" options={expInvoices.map((i: Invoice) => ({ value: i.id, label: `${i.number} · ${db.clients.find((c: Client) => c.id === i.clientId)?.name || (db.staff || []).find((s: Staff) => s.id === i.staffId)?.name || '—'}${(i.sourceProjectId || i.projectId) && db.projects.find((pr: Project) => pr.id === (i.sourceProjectId || i.projectId)) ? ' · از پروژه ' + db.projects.find((pr: Project) => pr.id === (i.sourceProjectId || i.projectId))?.name : ''}`, sub: moneyShort(invoiceTotal(i)) }))} /></Field>
      {!showCreate ? <button type="button" className="btn btn-ghost btn-sm" onClick={openCreate}><IconPlus width={15} height={15} /> ساخت فاکتور هزینه جدید</button> :
      <div className="review-box" style={{ marginTop: 14 }}>
        <div className="r"><span>نوع</span><b style={{ color: 'var(--red)' }}>فاکتور هزینه (پرداختنی)</b></div>
        {projectId && <div className="r"><span>تأمین از پروژه</span><b>{db.projects.find((pr: Project) => pr.id === projectId)?.name || ''}{db.clients.find((c: Client) => c.id === db.projects.find((pr: Project) => pr.id === projectId)?.clientId) ? ` (${db.clients.find((c: Client) => c.id === db.projects.find((pr: Project) => pr.id === projectId)?.clientId)?.name})` : ''}</b></div>}
        <Field label="شرح فاکتور"><input className="input" value={cTitle} onChange={e => setCTitle(e.target.value)} placeholder="مثلاً حقوق مدیر محتوا" /></Field>
        <Field label="مبلغ فاکتور (تومان)" req>{moneyField(cAmount, setCAmount)}</Field>
        {staffId ? <div className="r"><span>طرف حساب</span><b>نیروی مجموعه — {staffObj?.name || ''}</b></div> : <Field label="طرف حساب" req hint="مشتری یا پیمانکار این هزینه"><Select searchable value={cClientId} onChange={setCClientId} placeholder="انتخاب طرف حساب…" options={db.clients.map((c: Client) => ({ value: c.id, label: c.name }))} /></Field>}
        <Field label="سررسید پرداخت"><JalaliDatePicker value={cDue} onChange={setCDue} /></Field>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" className="btn btn-accent btn-sm" disabled={!cAmount || (!staffId && !cClientId)} onClick={createInvoice}><IconPlus width={15} height={15} /> ساخت فاکتور و اتصال</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreate(false)}>انصراف</button>
        </div>
      </div>}
    </div>}
    <div className="wizard-actions">
      {step === 0
        ? <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
        : <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>بازگشت</button>}
      <span className="step-count">مرحله {faNum(step + 1)} از {faNum(steps.length)}</span>
      {step < steps.length - 1
        ? <button className="btn btn-accent next-btn" disabled={step === 0 ? !title.trim() : !amount} onClick={() => setStep(step + 1)}>{step === 0 ? 'مرحله بعد: مبلغ' : step === 1 ? 'مرحله بعد: تاریخ و پرداخت' : 'مرحله بعد: فاکتور مرتبط'}</button>
        : <button className="btn btn-accent next-btn" disabled={!title.trim() || !amount || !invoiceId} onClick={() => onSave({ id: exp?.id || uid(), title: title.trim(), category, amount, date, accountId, method, projectId: projectId || (invoiceId ? db.invoices.find((i: Invoice) => i.id === invoiceId)?.projectId : undefined), invoiceId: invoiceId || undefined, staffId: staffId || undefined, recurring, notes, createdAt: exp?.createdAt || todayISO() } as Expense)}><IconCheck width={16} height={16} /> {exp ? 'ذخیره تغییرات' : 'ثبت هزینه'}</button>}
      {exp && onDelete && <button className="btn btn-danger" style={{ marginInlineStart: 'auto' }} onClick={onDelete}><IconTrash width={15} height={15} /> حذف هزینه</button>}
    </div>
  </Modal>
}

function IncomeFormModal({ db, inc, onClose, onSave, onDelete, onCreateInvoice }: any) {
  const [title, setTitle] = useState(inc?.title || ''); const [category, setCategory] = useState(inc?.category || INCOME_CATEGORIES[0]); const [amount, setAmount] = useState(inc?.amount || 0); const [date, setDate] = useState(inc?.date || todayISO()); const [accountId, setAccountId] = useState(inc?.accountId || db.accounts[0]?.id || ''); const [notes, setNotes] = useState(inc?.notes || ''); const [invoiceId, setInvoiceId] = useState(inc?.invoiceId || '')
  const [showCreate, setShowCreate] = useState(false); const [cTitle, setCTitle] = useState(''); const [cAmount, setCAmount] = useState(0); const [cDue, setCDue] = useState(todayISO()); const [cClientId, setCClientId] = useState('')
  const openCreate = () => { setCTitle(title.trim()); setCAmount(amount); setCDue(date); setCClientId(db.clients[0]?.id || ''); setShowCreate(true) }
  const createInvoice = () => {
    const inv: Invoice = { id: uid(), number: nextInvoiceNumber(db), clientId: cClientId, title: cTitle.trim() || title.trim() || category, kind: 'income', items: [{ id: uid(), desc: cTitle.trim() || title.trim() || category, qty: 1, rate: cAmount }], discountPct: 0, taxRate: 0, status: 'paid', issueDate: date, dueDate: cDue, notes: '', payments: [], createdAt: todayISO() }
    onCreateInvoice?.(inv); setInvoiceId(inv.id); setShowCreate(false)
  }
  return <Modal open onClose={onClose} title={inc ? 'ویرایش درآمد' : 'ثبت سایر درآمد'} subtitle="درآمدهایی غیر از دریافت فاکتور — مثل سود بانکی یا فروش جانبی">
    <div className="form-grid">
      <Field label="عنوان درآمد"><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder="مثلاً سود سپرده بانکی" /></Field>
      <Field label="دسته"><Select value={category} onChange={setCategory} options={INCOME_CATEGORIES.map(c => ({ value: c, label: c }))} /></Field>
      <Field label="مبلغ (تومان)">{moneyField(amount, setAmount)}</Field>
      <Field label="تاریخ واریز"><JalaliDatePicker value={date} onChange={setDate} /></Field>
      <Field label="واریز به حساب"><Select value={accountId} onChange={setAccountId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name, sub: `موجودی ${moneyShort(accountBalance(db, a.id))}` }))} /></Field>
      <Field label="فاکتور درآمد مرتبط" req hint="انتخاب فاکتور الزامی است"><Select searchable value={invoiceId} onChange={setInvoiceId} placeholder="انتخاب فاکتور درآمد…" options={db.invoices.filter((i: Invoice) => i.kind !== 'expense' && i.status !== 'cancelled').sort((x: Invoice, y: Invoice) => y.issueDate.localeCompare(x.issueDate)).map((i: Invoice) => ({ value: i.id, label: `${i.number} · ${db.clients.find((c: Client) => c.id === i.clientId)?.name || ''}`, sub: moneyShort(invoiceTotal(i)) }))} /></Field>
      {!showCreate ? <button type="button" className="btn btn-ghost btn-sm" style={{ gridColumn: '1/-1' }} onClick={openCreate}><IconPlus width={14} height={14} /> ساخت فاکتور درآمد جدید</button> :
      <div className="review-box" style={{ marginTop: 12, gridColumn: '1/-1' }}>
        <Field label="شرح فاکتور"><input className="input" value={cTitle} onChange={e => setCTitle(e.target.value)} /></Field>
        <Field label="مبلغ فاکتور (تومان)" req>{moneyField(cAmount, setCAmount)}</Field>
        <Field label="مشتری" req><Select searchable value={cClientId} onChange={setCClientId} placeholder="انتخاب مشتری…" options={db.clients.map((c: Client) => ({ value: c.id, label: c.name }))} /></Field>
        <Field label="سررسید دریافت"><JalaliDatePicker value={cDue} onChange={setCDue} /></Field>
        <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
          <button type="button" className="btn btn-accent btn-sm" disabled={!cAmount || !cClientId} onClick={createInvoice}><IconPlus width={14} height={14} /> ساخت فاکتور و اتصال</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowCreate(false)}>انصراف</button>
        </div>
      </div>}
      <Field label="توضیحات"><input className="input" value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    </div>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onClose}>انصراف</button><button className="btn btn-accent" disabled={!title.trim() || !amount || !invoiceId} onClick={() => onSave({ id: inc?.id || uid(), title: title.trim(), category, amount, date, accountId, invoiceId: invoiceId || undefined, notes, createdAt: inc?.createdAt || todayISO() } as OtherIncome)}><IconCheck width={16} height={16} /> ذخیره درآمد</button>{inc && onDelete && <button className="btn btn-danger" style={{ marginInlineStart: 'auto' }} onClick={onDelete}><IconTrash width={15} height={15} /> حذف درآمد</button>}</div>
  </Modal>
}
function ClientFormModal({ client, onClose, onSave }: any) {
  const [step, setStep] = useState(0)
  const steps = ['اطلاعات اصلی', 'اطلاعات بیشتر']
  const [f, setF] = useState({ name: client?.name || '', phone: client?.phone || '', email: client?.email || '', address: client?.address || '', notes: client?.notes || '' })
  const set = (k: string, v: string) => setF({ ...f, [k]: v })
  const chips: { label: string; value: string; step: number }[] = []
  if (step >= 1) {
    chips.push({ label: 'مشتری', value: f.name || '—', step: 0 })
    if (f.phone) chips.push({ label: 'موبایل', value: f.phone, step: 0 })
  }
  return <Modal open onClose={onClose} title={client ? 'ویرایش مشتری' : 'افزودن مشتری جدید'} subtitle="دو قدم ساده — اسم و تماس، بعد بقیه اطلاعات">
    <WizardSteps labels={steps} current={step} onGo={setStep} />
    <SumChips items={chips} onGo={setStep} />
    {step === 0 && <div className="step-panel" key="s0">
      <h4 className="step-title">مشتری کیست؟</h4>
      <p className="step-sub">نام و شماره تماس برای شروع کافی است.</p>
      <div className="form-grid">
        <Field label="نام مشتری" req><input className="input big-inp" value={f.name} onChange={e => set('name', e.target.value)} placeholder="مثلاً سارا محمدی" autoFocus /></Field>
        <Field label="شماره موبایل" hint="برای ارسال فاکتور و پیگیری پرداخت"><input className="input" value={f.phone} onChange={e => set('phone', e.target.value)} placeholder="0912 …" dir="ltr" style={{ textAlign: 'right' }} /></Field>
      </div>
    </div>}
    {step === 1 && <div className="step-panel" key="s1">
      <h4 className="step-title">اطلاعات بیشتر</h4>
      <p className="step-sub">اختیاری است — هر وقت خواستید می‌توانید رد شوید و مشتری را ثبت کنید.</p>
      <div className="form-grid">
        <Field label="ایمیل"><input className="input" value={f.email} onChange={e => set('email', e.target.value)} placeholder="name@company.ir" dir="ltr" style={{ textAlign: 'right' }} /></Field>
        <Field label="آدرس"><input className="input" value={f.address} onChange={e => set('address', e.target.value)} placeholder="شهر و نشانی محل کار" /></Field>
        <Field label="یادداشت داخلی" hint="فقط برای خودتان است و روی فاکتور چاپ نمی‌شود"><textarea className="input" value={f.notes} onChange={e => set('notes', e.target.value)} placeholder="مثلاً پرداخت معمولاً سر وقت است…" /></Field>
      </div>
    </div>}
    <div className="wizard-actions">
      {step === 0
        ? <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
        : <button className="btn btn-ghost" onClick={() => setStep(0)}>بازگشت</button>}
      <span className="step-count">مرحله {faNum(step + 1)} از {faNum(steps.length)}</span>
      {step < 1
        ? <button className="btn btn-accent next-btn" disabled={!f.name.trim()} onClick={() => setStep(1)}>مرحله بعد: اطلاعات بیشتر</button>
        : <button className="btn btn-accent next-btn" disabled={!f.name.trim()} onClick={() => onSave({ id: client?.id || uid(), ...f, createdAt: client?.createdAt || todayISO() } as Client)}><IconCheck width={16} height={16} /> {client ? 'ذخیره تغییرات' : 'افزودن مشتری'}</button>}
    </div>
  </Modal>
}

function ProjectFormModal({ db, proj, onClose, onSave }: any) {
  const [name, setName] = useState(proj?.name || ''); const [clientId, setClientId] = useState(proj?.clientId || db.clients[0]?.id || ''); const [service, setService] = useState(proj?.service || 'طراحی وب‌سایت'); const [status, setStatus] = useState<Project['status']>(proj?.status || 'active'); const [budget, setBudget] = useState(proj?.budget || 0); const [progress, setProgress] = useState(proj?.progress || 0); const [deadline, setDeadline] = useState(proj?.deadline || offsetISO(30)); const [startDate, setStartDate] = useState(proj?.startDate || proj?.createdAt || todayISO()); const [description, setDescription] = useState(proj?.description || '')
  return <Modal open onClose={onClose} title={proj ? 'ویرایش پروژه' : 'تعریف پروژه جدید'} subtitle="بودجه، پیشرفت و مهلت تحویل را مشخص کنید">
    <div className="form-grid">
      <Field label="نام پروژه"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً طراحی فروشگاه اینترنتی…" autoFocus /></Field>
      <Field label="مشتری"><Select searchable value={clientId} onChange={setClientId} options={db.clients.map((c: Client) => ({ value: c.id, label: c.name }))} /></Field>
      <Field label="نوع خدمت"><Select value={service} onChange={setService} options={['طراحی وب‌سایت', 'برندینگ', 'تبلیغات دیجیتال', 'تولید محتوا', 'مشاوره', 'پشتیبانی و نگهداری', 'سئو', 'اپلیکیشن موبایل', 'سایر خدمات'].map(x => ({ value: x, label: x }))} /></Field>
      <Field label="وضعیت"><Select value={status} onChange={v => setStatus(v as any)} options={[{ value: 'active', label: 'در حال انجام' }, { value: 'paused', label: 'متوقف' }, { value: 'completed', label: 'تکمیل‌شده' }]} /></Field>
      <Field label="بودجه کل پروژه (تومان)">{moneyField(budget, setBudget)}</Field>
      <Field label="از تاریخ" hint={relDayLabel(startDate)}><JalaliDatePicker value={startDate} onChange={setStartDate} /></Field>
      <Field label="تا تاریخ (مهلت تحویل)" hint={deadline < startDate ? 'تاریخ پایان باید بعد از تاریخ شروع باشد' : relDayLabel(deadline)}><JalaliDatePicker value={deadline} onChange={setDeadline} /></Field>
      <Field label="پیشرفت کار (%)"><NumField value={progress} min={0} max={100} onChange={setProgress} /><div className="progress" style={{ marginTop: 10 }}><div style={{ width: progress + '%' }} /></div></Field>
      <Field label="شرح پروژه"><textarea className="input" value={description} onChange={e => setDescription(e.target.value)} /></Field>
    </div>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onClose}>انصراف</button><button className="btn btn-accent" disabled={!name.trim() || !clientId || deadline < startDate} onClick={() => onSave({ id: proj?.id || uid(), name: name.trim(), clientId, service, status, budget, progress, startDate, deadline, description, createdAt: proj?.createdAt || todayISO() } as Project)}><IconCheck width={16} height={16} /> ذخیره پروژه</button></div>
  </Modal>
}
function AccountFormModal({ acct, onClose, onSave }: any) {
  const [name, setName] = useState(acct?.name || ''); const [type, setType] = useState<Account['type']>(acct?.type || 'bank'); const [openingBalance, setOpeningBalance] = useState(acct?.openingBalance || 0); const [note, setNote] = useState(acct?.note || ''); const [last4, setLast4] = useState(acct?.last4 || '')
  return <Modal open onClose={onClose} title={acct ? 'ویرایش حساب' : 'حساب جدید'} subtitle="موجودی واقعی از مجموع تراکنش‌ها محاسبه می‌شود">
    <div className="form-grid">
      <Field label="نام حساب"><input className="input" value={name} onChange={e => setName(e.target.value)} placeholder="مثلاً حساب اصلی بانک ملت" autoFocus /></Field>
      <Field label="نوع حساب"><Select value={type} onChange={v => setType(v as any)} options={[{ value: 'bank', label: 'حساب بانکی', sub: 'واریز و برداشت از بانک' }, { value: 'card', label: 'کارت / کارتخوان', sub: 'تسویه فروش با کارت' }, { value: 'cash', label: 'صندوق نقد', sub: 'پرداخت‌های نقدی دفتر' }, { value: 'wallet', label: 'کیف پول', sub: 'کیف پول دیجیتال' }]} /></Field>
      <Field label="موجودی اولیه (تومان)" hint="مانده‌ای که همین حالا در حساب دارید">{moneyField(openingBalance, setOpeningBalance)}</Field>
      <Field label="4 رقم آخر (اختیاری)"><input className="input" value={last4} onChange={e => setLast4(e.target.value)} placeholder="7214" /></Field>
      <Field label="توضیح"><input className="input" value={note} onChange={e => setNote(e.target.value)} /></Field>
    </div>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onClose}>انصراف</button><button className="btn btn-accent" disabled={!name.trim()} onClick={() => onSave({ id: acct?.id || uid(), name: name.trim(), type, openingBalance, note, last4 } as Account)}><IconCheck width={16} height={16} /> ذخیره حساب</button></div>
  </Modal>
}
function TransferModal({ db, onClose, onSave }: any) {
  const [step, setStep] = useState(0)
  const steps = ['مبدأ و مقصد', 'مبلغ', 'مرور و تأیید']
  const [fromId, setFromId] = useState(db.accounts[0]?.id || ''); const [toId, setToId] = useState(db.accounts[1]?.id || ''); const [amount, setAmount] = useState(0); const [date, setDate] = useState(todayISO()); const [note, setNote] = useState('')
  const fromObj = db.accounts.find((a: Account) => a.id === fromId)
  const toObj = db.accounts.find((a: Account) => a.id === toId)
  const fromBal = accountBalance(db, fromId)
  const afterBal = fromBal - amount
  const same = fromId === toId
  const chips: { label: string; value: string; step: number }[] = []
  if (step >= 1) chips.push({ label: 'انتقال', value: `${fromObj?.name || '—'} ← ${toObj?.name || '—'}`, step: 0 })
  if (step >= 2) chips.push({ label: 'مبلغ', value: money(amount), step: 1 })
  return <Modal open onClose={onClose} title="انتقال وجه بین حساب‌ها" subtitle="سه قدم — از کجا، چقدر، و تأیید نهایی">
    <WizardSteps labels={steps} current={step} onGo={setStep} />
    <SumChips items={chips} onGo={setStep} />
    {step === 0 && <div className="step-panel" key="s0">
      <h4 className="step-title">پول از کجا به کجا برود؟</h4>
      <p className="step-sub">حساب مبدأ و مقصد را انتخاب کنید.</p>
      <Field label="از این حساب برداشته شود" req>
        <Select className="big-inp" value={fromId} onChange={setFromId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name, sub: `موجودی ${moneyShort(accountBalance(db, a.id))}` }))} />
      </Field>
      <div className="swap-wrap">
        <button type="button" className="swap-btn" title="جابه‌جایی جهت انتقال" onClick={() => { setFromId(toId); setToId(fromId) }}><IconSwap width={16} height={16} /></button>
      </div>
      <Field label="به این حساب اضافه شود" req>
        <Select className="big-inp" value={toId} onChange={setToId} options={db.accounts.map((a: Account) => ({ value: a.id, label: a.name, sub: `موجودی ${moneyShort(accountBalance(db, a.id))}` }))} />
      </Field>
      {same && <p style={{ color: 'var(--red)', fontSize: 13, margin: '10px 0 0' }}>حساب مبدأ و مقصد نباید یکی باشند.</p>}
    </div>}
    {step === 1 && <div className="step-panel" key="s1">
      <h4 className="step-title">چه مبلغی انتقال یابد؟</h4>
      <p className="step-sub">مبلغ را به تومان وارد کنید.</p>
      <Field label="مبلغ انتقال (تومان)" req><div className="amount-big">{moneyField(amount, setAmount)}</div></Field>
      <div className="review-box" style={{ marginTop: 14, marginBottom: 0 }}>
        <div className="r"><span>موجودی فعلی مبدأ</span><b className="num">{money(fromBal)}</b></div>
        <div className="r"><span>موجودی مبدأ بعد از انتقال</span><b className="num" style={{ color: afterBal < 0 ? 'var(--red)' : 'var(--green)' }}>{moneyShort(afterBal)}</b></div>
        <div className="r"><span>موجودی مقصد بعد از انتقال</span><b className="num" style={{ color: 'var(--green)' }}>{moneyShort(accountBalance(db, toId) + amount)}</b></div>
      </div>
      {amount > fromBal && <p style={{ color: 'var(--amber)', fontSize: 12.5, margin: '10px 0 0' }}>توجه: مبلغ از موجودی حساب مبدأ بیشتر است و آن را منفی می‌کند.</p>}
    </div>}
    {step === 2 && <div className="step-panel" key="s2">
      <h4 className="step-title">مرور و تأیید انتقال</h4>
      <p className="step-sub">قبل از ثبت، همه چیز را یک بار چک کنید.</p>
      <div className="review-box">
        <div className="r"><span>از حساب</span><b>{fromObj?.name}</b></div>
        <div className="r"><span>به حساب</span><b>{toObj?.name}</b></div>
        <div className="r"><span>مبلغ انتقال</span><b className="num" style={{ fontSize: 16, color: 'var(--ink)' }}>{money(amount)}</b></div>
        <div className="r"><span>تاریخ انتقال</span><b>{formatJalali(date)}</b></div>
        {note && <div className="r"><span>توضیح</span><b>{note}</b></div>}
      </div>
      <div className="grid2">
        <Field label="تاریخ انتقال" hint="پیش‌فرض: امروز"><JalaliDatePicker value={date} onChange={setDate} /></Field>
        <Field label="توضیح (اختیاری)"><input className="input" value={note} onChange={e => setNote(e.target.value)} placeholder="مثلاً شارژ صندوق دفتر" /></Field>
      </div>
    </div>}
    <div className="wizard-actions">
      {step === 0
        ? <button className="btn btn-ghost" onClick={onClose}>انصراف</button>
        : <button className="btn btn-ghost" onClick={() => setStep(step - 1)}>بازگشت</button>}
      <span className="step-count">مرحله {faNum(step + 1)} از {faNum(steps.length)}</span>
      {step < 2
        ? <button className="btn btn-accent next-btn" disabled={step === 0 ? same : !amount} onClick={() => setStep(step + 1)}>{step === 0 ? 'مرحله بعد: مبلغ' : 'مرحله بعد: مرور و تأیید'}</button>
        : <button className="btn btn-accent next-btn" disabled={!amount || same} onClick={() => onSave({ id: uid(), fromId, toId, amount, date, note })}><IconSwap width={16} height={16} /> انجام انتقال</button>}
    </div>
  </Modal>
}

function ClientStatementModal({ db, client, onClose }: any) {
  const events: any[] = []
  db.invoices.filter((i: Invoice) => i.clientId === client.id && i.status !== 'cancelled' && i.status !== 'draft' && i.kind !== 'expense').forEach((inv: Invoice) => {
    events.push({ date: inv.issueDate, title: `فاکتور ${inv.number}`, sub: inv.title, debit: invoiceTotal(inv), credit: 0 })
    inv.payments.forEach((p: any) => events.push({ date: p.date, title: 'دریافت وجه', sub: `تسویه فاکتور ${inv.number} · ${p.method}`, debit: 0, credit: p.amount }))
  })
  events.sort((a, b) => a.date.localeCompare(b.date))
  let bal = 0
  const rows = events.map(e => { bal += e.debit - e.credit; return { ...e, bal } })
  const totalDebit = rows.reduce((s: number, r: any) => s + r.debit, 0)
  const totalCredit = rows.reduce((s: number, r: any) => s + r.credit, 0)
  const owed = totalDebit - totalCredit
  return <Modal open onClose={onClose} title={`صورتحساب ${client.name}`} subtitle="گردش بدهی و دریافتی مشتری از ابتدا تا امروز" wide>
    <div className="stmt-print">
      <div className="stmt-head">
        <div><b style={{ fontSize: 15 }}>{db.settings.businessName}</b><br />{db.settings.businessSub}<br />{db.settings.phone}</div>
        <div style={{ textAlign: 'left' }}>مشتری: <b>{client.name}</b><br />{client.phone}{client.email && <><br />{client.email}</>}<br />تاریخ تهیه: {formatJalali(todayISO())}</div>
      </div>
      {rows.length === 0 ? <Empty title="تراکنشی نیست" desc="برای این مشتری هنوز فاکتور یا دریافتی ثبت نشده است." /> :
      <div className="table-wrap"><table>
        <thead><tr><th>تاریخ</th><th>شرح</th><th>بدهی</th><th>بستانکاری</th><th>مانده</th></tr></thead>
        <tbody>{rows.map((r: any, i: number) => <tr key={i}><td className="num">{formatJalali(r.date, false)}</td><td><span className="row-main">{r.title}</span><span className="row-sub">{r.sub}</span></td><td className="num" style={{ color: 'var(--red)' }}>{r.debit ? money(r.debit) : '—'}</td><td className="num" style={{ color: 'var(--green)' }}>{r.credit ? money(r.credit) : '—'}</td><td className="num" style={{ fontWeight: 750 }}>{money(r.bal)}</td></tr>)}</tbody>
      </table></div>}
      <div className="stmt-foot">
        <span>جمع صورتحساب‌ها: <b className="num">{money(totalDebit)}</b></span>
        <span>جمع دریافتی‌ها: <b className="num">{money(totalCredit)}</b></span>
        <span>مانده نهایی: <b className="num" style={{ color: owed > 0 ? 'var(--red)' : 'var(--green)' }}>{owed > 0 ? money(owed) + ' بدهی مشتری' : owed < 0 ? money(-owed) + ' بستانکاری مشتری' : 'تسویه کامل'}</b></span>
      </div>
    </div>
    <div className="modal-actions">
      <button className="btn btn-ghost" onClick={onClose}>بستن</button>
      <button className="btn btn-accent" onClick={() => window.print()}><IconPrint width={16} height={16} /> چاپ صورتحساب</button>
    </div>
  </Modal>
}


function ClientDetail({ db, client, onClose, onEdit, onViewInvoice, onNewInvoice }: any) {
  const [stmtOpen, setStmtOpen] = useState(false)
  const invs = db.invoices.filter((i: Invoice) => i.clientId === client.id && i.kind !== 'expense').sort((a: Invoice, b: Invoice) => b.issueDate.localeCompare(a.issueDate))
  const projs = db.projects.filter((p: Project) => p.clientId === client.id)
  const invoiced = invs.filter((i: Invoice) => i.status !== 'cancelled').reduce((s: number, i: Invoice) => s + invoiceTotal(i), 0)
  const paid = invs.reduce((s: number, i: Invoice) => s + invoicePaid(i), 0); const owed = invoiced - paid
  return <><Modal open onClose={onClose} title={client.name} subtitle={`مشتری از ${formatJalali(client.createdAt)}`} wide>
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap', marginBottom: 16 }}>
      <Avatar name={client.name} size={54} />
      <div style={{ flex: 1, minWidth: 220, fontSize: 13.5, color: 'var(--ink2)', lineHeight: 2 }}>موبایل: <b>{client.phone}</b>{client.email && <> · ایمیل: {client.email}</>}<br />{client.address}{client.notes && <><br /><span style={{ color: 'var(--muted)' }}>{client.notes}</span></>}</div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}><button className="btn btn-ghost" onClick={() => setStmtOpen(true)}><IconPrint width={16} height={16} /> صورتحساب</button><button className="btn btn-ghost" onClick={onEdit}><IconEdit width={15} height={15} /> ویرایش</button><button className="btn btn-accent" onClick={onNewInvoice}><IconPlus width={15} height={15} /> فاکتور جدید</button></div>
    </div>
    <div className="stat-mini" style={{ marginBottom: 16, textAlign: 'center' }}><div><small>کل صورتحساب</small><b className="num">{money(invoiced)}</b></div><div><small>دریافتی</small><b className="num" style={{ color: 'var(--green)' }}>{money(paid)}</b></div><div><small>مانده بدهی</small><b className="num" style={{ color: owed > 0 ? 'var(--red)' : 'var(--green)' }}>{owed > 0 ? money(owed) : 'تسویه کامل'}</b></div><div><small>پروژه‌ها</small><b>{faNum(projs.length)}</b></div></div>
    <div className="grid2" style={{ alignItems: 'start' }}>
      <div className="card card-pad" style={{ boxShadow: 'none' }}><h4 style={{ marginTop: 0 }}>فاکتورهای اخیر</h4>{invs.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>هنوز فاکتوری صادر نشده.</p> : invs.slice(0, 6).map((i: Invoice) => <div className="list-row" key={i.id} style={{ cursor: 'pointer' }} onClick={() => onViewInvoice(i.id)}><div className="grow"><div className="t num">{i.number}</div><div className="s">{i.title}</div></div><Badge tone={STATUS_META[effectiveStatus(i)].tone}>{STATUS_META[effectiveStatus(i)].label}</Badge><b className="num">{moneyShort(invoiceTotal(i))}</b></div>)}</div>
      <div className="card card-pad" style={{ boxShadow: 'none' }}><h4 style={{ marginTop: 0 }}>پروژه‌ها</h4>{projs.length === 0 ? <p style={{ color: 'var(--muted)', fontSize: 13 }}>پروژه‌ای ثبت نشده است.</p> : projs.map((p: Project) => <div key={p.id} style={{ padding: '8px 0', borderBottom: '1px solid #F0F1F0' }}><b style={{ fontSize: 13.5 }}>{p.name}</b><div className="progress" style={{ margin: '6px 0' }}><div style={{ width: p.progress + '%' }} /></div><small style={{ color: 'var(--muted)' }}>{p.service} · پیشرفت {faNum(p.progress)}% · بودجه {moneyShort(p.budget)} · {formatJalali(p.startDate || p.createdAt, false)} تا {formatJalali(p.deadline, false)}</small></div>)}</div>
    </div>
  </Modal>
  {stmtOpen && <ClientStatementModal db={db} client={client} onClose={() => setStmtOpen(false)} />}
  </>
}
