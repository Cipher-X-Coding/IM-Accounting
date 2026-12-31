export type InvoiceStatus = 'draft' | 'sent' | 'partial' | 'paid' | 'overdue' | 'cancelled'
export type ProjectStatus = 'active' | 'paused' | 'completed'
export type AccountType = 'bank' | 'cash' | 'card' | 'wallet'

export interface Account { id: string; name: string; type: AccountType; openingBalance: number; note?: string; last4?: string }
export interface Client { id: string; name: string; company?: string; phone: string; email?: string; address?: string; notes?: string; createdAt: string }
export interface Project { id: string; name: string; clientId: string; service: string; status: ProjectStatus; budget: number; progress: number; startDate?: string; deadline: string; createdAt: string; description?: string }
export interface InvoiceItem { id: string; desc: string; qty: number; rate: number }
export interface Payment { id: string; date: string; amount: number; accountId: string; method: string }
export interface Invoice {
  id: string; number: string; clientId: string; projectId?: string; title: string
  items: InvoiceItem[]; discountPct: number; taxRate: number; status: InvoiceStatus; staffId?: string; sourceProjectId?: string
  issueDate: string; dueDate: string; notes?: string; payments: Payment[]; createdAt: string
  recurring?: boolean; recurNextDate?: string; kind?: 'income' | 'expense'
}
export interface Expense {
  id: string; title: string; category: string; amount: number; date: string; accountId: string
  method: string; projectId?: string; clientId?: string; invoiceId?: string; staffId?: string; recurring?: boolean; notes?: string; createdAt: string
}
export interface OtherIncome {
  id: string; title: string; category: string; amount: number; date: string; accountId: string; invoiceId?: string; notes?: string; createdAt: string
}
export interface Transfer { id: string; fromId: string; toId: string; amount: number; date: string; note?: string }
export interface Staff { id: string; name: string; role?: string; phone: string; email?: string; monthlySalary?: number; notes?: string; createdAt: string }
export interface Service { id: string; title: string; price: number; unit: string }
export interface Settings {
  businessName: string; businessSub: string; phone: string; email: string; address: string
  sheba: string; cardNumber: string; defaultTax: number; taxTitle: string; monthlyGoal?: number; targetMargin?: number; ownerName: string
}
export interface DB {
  accounts: Account[]; clients: Client[]; projects: Project[]; staff: Staff[]; invoices: Invoice[]
  expenses: Expense[]; incomes: OtherIncome[]; transfers: Transfer[]; services: Service[]; settings: Settings
}
export const EXPENSE_CATEGORIES = ['حقوق و دستمزد','اجاره و دفتر','تبلیغات و بازاریابی','نرم‌افزار و اشتراک','حمل‌ونقل','پذیرایی و مهمانی','آموزش','خدمات برون‌سپاری','تجهیزات','مالیات و عوارض','سایر هزینه‌ها']
export const INCOME_CATEGORIES = ['فروش خدمات','مشاوره','سود بانکی','سایر درآمدها']
export const SERVICE_UNITS = ['پروژه', 'ساعت', 'جلسه', 'ماه', 'مورد']
