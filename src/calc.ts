import type { DB, Invoice } from './types'
import { jalaliMonthKey, lastNJalaliMonths, todayISO } from './utils'

export function invoiceSubtotal(inv: Invoice) { return inv.items.reduce((s, i) => s + i.qty * i.rate, 0) }
export function invoiceDiscountAmt(inv: Invoice) { return Math.round(invoiceSubtotal(inv) * (inv.discountPct || 0) / 100) }
export function invoiceTaxAmt(inv: Invoice) { return Math.round((invoiceSubtotal(inv) - invoiceDiscountAmt(inv)) * (inv.taxRate || 0) / 100) }
export function invoiceTotal(inv: Invoice) { return invoiceSubtotal(inv) - invoiceDiscountAmt(inv) + invoiceTaxAmt(inv) }
export function invoicePaid(inv: Invoice) { return inv.payments.reduce((s, p) => s + p.amount, 0) }
export function invoiceRemaining(inv: Invoice) { return inv.status === 'paid' && inv.payments.length === 0 ? 0 : Math.max(0, invoiceTotal(inv) - invoicePaid(inv)) }
export function invKind(inv: Invoice): 'income' | 'expense' { return inv.kind === 'expense' ? 'expense' : 'income' }

/** effective status: paid / overdue derived */
export function effectiveStatus(inv: Invoice): Invoice['status'] {
  if (inv.status === 'cancelled' || inv.status === 'draft') return inv.status
  const total = invoiceTotal(inv), paid = invoicePaid(inv)
  if (total > 0 && paid >= total) return 'paid'
  if (inv.status === 'paid' && inv.payments.length === 0) return 'paid'
  if (inv.dueDate < todayISO() && paid > 0) return 'overdue'
  if (inv.dueDate < todayISO() && paid === 0) return 'overdue'
  if (paid > 0) return 'partial'
  return inv.status === 'paid' ? 'partial' : inv.status
}

export function accountBalance(db: DB, accountId: string): number {
  const acc = db.accounts.find(a => a.id === accountId)
  let bal = acc?.openingBalance || 0
  db.invoices.forEach(inv => inv.payments.forEach(p => { if (p.accountId === accountId) bal += inv.kind === 'expense' ? -p.amount : p.amount }))
  db.expenses.forEach(e => { if (e.accountId === accountId) bal -= e.amount })
  db.incomes.forEach(i => { if (i.accountId === accountId) bal += i.amount })
  db.transfers.forEach(t => {
    if (t.toId === accountId) bal += t.amount
    if (t.fromId === accountId) bal -= t.amount
  })
  return bal
}

export interface LedgerRow { id: string; date: string; title: string; sub: string; amount: number; kind: 'income' | 'expense'; ref?: string; accountId: string }
export function buildLedger(db: DB): LedgerRow[] {
  const rows: LedgerRow[] = []
  db.invoices.forEach(inv => {
    if (inv.status === 'cancelled') return
    const client = db.clients.find(c => c.id === inv.clientId)
    inv.payments.forEach(p => rows.push(inv.kind === 'expense' ? { id: 'pay-' + p.id, date: p.date, title: `پرداخت به ${client?.name || 'طرف حساب'}`, sub: `${inv.number} — ${p.method}`, amount: p.amount, kind: 'expense', ref: inv.number, accountId: p.accountId } : { id: 'pay-' + p.id, date: p.date, title: `دریافت از ${client?.name || 'مشتری'}`, sub: `${inv.number} — ${p.method}`, amount: p.amount, kind: 'income', ref: inv.number, accountId: p.accountId }))
  })
  db.expenses.forEach(e => rows.push({ id: 'exp-' + e.id, date: e.date, title: e.title, sub: e.category, amount: e.amount, kind: 'expense', accountId: e.accountId }))
  db.incomes.forEach(i => rows.push({ id: 'inc-' + i.id, date: i.date, title: i.title, sub: i.category, amount: i.amount, kind: 'income', accountId: i.accountId }))
  db.transfers.forEach(t => {
    const from = db.accounts.find(a => a.id === t.fromId), to = db.accounts.find(a => a.id === t.toId)
    rows.push({ id: 'tr-' + t.id, date: t.date, title: `انتقال به ${to?.name || ''}`, sub: `از ${from?.name || ''} ـ انتقال داخلی`, amount: 0, kind: 'income', accountId: t.toId })
  })
  return rows.sort((a, b) => b.date.localeCompare(a.date))
}

export function monthlySeries(db: DB, months = 6) {
  const slots = lastNJalaliMonths(months)
  return slots.map(s => {
    let income = 0, expense = 0
    db.invoices.forEach(inv => { if (inv.status !== 'cancelled') inv.payments.forEach(p => { if (jalaliMonthKey(p.date) === s.key) { if (inv.kind === 'expense') expense += p.amount; else income += p.amount } }) })
    db.incomes.forEach(i => { if (jalaliMonthKey(i.date) === s.key) income += i.amount })
    db.expenses.forEach(e => { if (jalaliMonthKey(e.date) === s.key) expense += e.amount })
    // invoiced (accrual)
    let invoiced = 0
    db.invoices.forEach(inv => { if (inv.status !== 'cancelled' && inv.status !== 'draft' && inv.kind !== 'expense' && jalaliMonthKey(inv.issueDate) === s.key) invoiced += invoiceTotal(inv) })
    return { ...s, income, expense, invoiced, profit: income - expense }
  })
}

export function sumInMonth<T extends { date: string }>(items: T[], key: string, getDate: (x: T) => string = (x: any) => x.date) {
  return items.reduce((s, x) => s + (jalaliMonthKey(getDate(x)) === key ? (x as any).amount || 0 : 0), 0)
}
export function currentMonthKey() { return jalaliMonthKey(todayISO()) }
export function prevMonthKey(offsetBack = 1) {
  const slots = lastNJalaliMonths(offsetBack + 1)
  return slots[0].key
}
