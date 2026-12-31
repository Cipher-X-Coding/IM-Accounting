import type { DB } from './types'
import { offsetISO, uid, todayISO, addMonthsISO } from './utils'

export function seedDB(): DB {
  const accBank = uid(), accCash = uid(), accCard = uid()
  const c1 = uid(), c2 = uid(), c3 = uid(), c4 = uid(), c5 = uid(), c6 = uid()
  const p1 = uid(), p2 = uid(), p3 = uid(), p4 = uid(), p5 = uid()

  const clients = [
    { id: c1, name: 'سارا محمدی', phone: '0912 485 7321', email: 'sara@aramesh.cafe', address: 'تهران، خیابان ولیعصر، بالاتر از پارک ساعی', notes: 'مشتری ثابت — پرداخت معمولاً سر وقت، گاهی نقدی', createdAt: offsetISO(-240) },
    { id: c2, name: 'امیر رضایی', phone: '0935 217 9408', email: 'amir@medicalshop.ir', address: 'تهران، سعادت‌آباد، برج تجارت', notes: 'پروژه فروشگاه اینترنتی، فاکتور مرحله‌ای', createdAt: offsetISO(-200) },
    { id: c3, name: 'نگار کریمی', phone: '0919 632 1854', email: 'negar@puya.academy', address: 'اصفهان، مرداویج', notes: 'کمپین تبلیغاتی فصلی', createdAt: offsetISO(-170) },
    { id: c4, name: 'شرکت دنا', phone: '021-8854 2107', email: 'finance@dnapardaz.com', address: 'تهران، میرداماد، پلاک 42', notes: 'قرارداد پشتیبانی ماهانه — پرداخت 30 روزه', createdAt: offsetISO(-320) },
    { id: c5, name: 'لیلا حسینی', phone: '0903 874 2619', email: 'leila@butikleila.ir', address: 'شیراز، قصرالدشت', notes: 'هویت بصری و اینستاگرام', createdAt: offsetISO(-95) },
    { id: c6, name: 'مهدی زمانی', phone: '0912 904 5573', email: 'mahdi@romafood.ir', address: 'تهران، زعفرانیه', notes: 'منوی دیجیتال و وب‌سایت رزرو', createdAt: offsetISO(-60) },
  ]

  const projects = [
    { id: p1, name: 'طراحی و توسعه فروشگاه اینترنتی مدیکال', clientId: c2, service: 'طراحی وب‌سایت', status: 'active' as const, budget: 185_000_000, progress: 65, deadline: offsetISO(28), createdAt: offsetISO(-48), description: 'فروشگاه ووکامرس، درگاه پرداخت، سئوی پایه و پنل مدیریت' },
    { id: p2, name: 'هویت بصری بوتیک لیلا', clientId: c5, service: 'برندینگ', status: 'active' as const, budget: 64_000_000, progress: 80, deadline: offsetISO(12), createdAt: offsetISO(-38), description: 'لوگو، پالت رنگ، بسته‌بندی و قالب اینستاگرام' },
    { id: p3, name: 'کمپین تبلیغاتی پاییزه آکادمی پویا', clientId: c3, service: 'تبلیغات دیجیتال', status: 'active' as const, budget: 92_000_000, progress: 45, deadline: offsetISO(40), createdAt: offsetISO(-22), description: 'تبلیغات گوگل و اینستاگرام، تولید محتوا و لندینگ' },
    { id: p4, name: 'وب‌سایت و منوی دیجیتال رستوران رما', clientId: c6, service: 'طراحی وب‌سایت', status: 'paused' as const, budget: 78_000_000, progress: 30, deadline: offsetISO(55), createdAt: offsetISO(-18), description: 'رزرو آنلاین میز و منوی QR' },
    { id: p5, name: 'پشتیبانی ماهانه زیرساخت دنا', clientId: c4, service: 'پشتیبانی و نگهداری', status: 'active' as const, budget: 36_000_000, progress: 100, deadline: offsetISO(9), createdAt: offsetISO(-300), description: 'قرارداد سالانه — پرداخت ماهانه' },
  ]

  const inv = (number: string, clientId: string, projectId: string | undefined, title: string, items: [string, number, number][], discountPct: number, status: any, issueOffset: number, dueOffset: number, payments: { off: number; amount: number; acc: string; method: string }[] = []) => ({
    id: uid(), number, clientId, projectId, title,
    items: items.map(([desc, qty, rate]) => ({ id: uid(), desc, qty, rate })),
    discountPct, taxRate: 10, status, issueDate: offsetISO(issueOffset), dueDate: offsetISO(dueOffset),
    notes: '', payments: payments.map(p => ({ id: uid(), date: offsetISO(p.off), amount: p.amount, accountId: p.acc, method: p.method })),
    createdAt: offsetISO(issueOffset),
  })

  const invoices = [
    inv('INV-1404-012', c2, p1, 'صورتحساب مرحله دوم — فروشگاه مدیکال', [['پیاده‌سازی درگاه و سبد خرید', 1, 45_000_000], ['اتصال انبار و حسابداری فروشگاه', 1, 28_000_000], ['سئوی تکنیکال و سرعت سایت', 1, 12_000_000]], 0, 'sent', -16, 14),
    inv('INV-1404-011', c5, p2, 'هویت بصری — مرحله تحویل نهایی', [['بسته نهایی هویت بصری و فایل‌های لایه‌باز', 1, 26_000_000], ['قالب اینستاگرام (30 قالب)', 30, 400_000]], 5, 'sent', -9, 6, [{ off: -4, amount: 15_000_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-010', c3, p3, 'کمپین پاییزه — فاز اول اجرا', [['مدیریت تبلیغات گوگل (ماه اول)', 1, 18_000_000], ['تولید محتوای تصویری کمپین', 12, 1_200_000], ['طراحی لندینگ کمپین', 1, 14_000_000]], 0, 'overdue', -38, -8),
    inv('INV-1404-009', c4, p5, 'پشتیبانی ماهانه — صورتحساب این ماه', [['پشتیبانی زیرساخت و مانیتورینگ', 1, 12_000_000], ['به‌روزرسانی امنیتی و بک‌آپ', 1, 6_000_000]], 0, 'paid', -52, -38, [{ off: -36, amount: 19_800_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-008', c1, p1, 'طراحی منوی دیجیتال کافه آرامش', [['طراحی منوی دیجیتال QR', 1, 22_000_000], ['عکاسی محصول (20 آیتم)', 20, 650_000]], 10, 'paid', -74, -60, [{ off: -58, amount: 34_650_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-007', c2, p1, 'پیش‌پرداخت پروژه فروشگاه مدیکال', [['پیش‌پرداخت طراحی و توسعه', 1, 55_000_000]], 0, 'paid', -48, -34, [{ off: -44, amount: 30_000_000, acc: accCard, method: 'کارتخوان' }, { off: -40, amount: 30_250_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-006', c4, p5, 'پشتیبانی ماهانه — ماه گذشته', [['پشتیبانی زیرساخت و مانیتورینگ', 1, 12_000_000], ['به‌روزرسانی امنیتی و بک‌آپ', 1, 6_000_000]], 0, 'paid', -82, -68, [{ off: -66, amount: 19_800_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-005', c6, p4, 'پیش‌پرداخت وب‌سایت رستوران رما', [['پیش‌پرداخت طراحی وب‌سایت و رزرو', 1, 24_000_000]], 0, 'partial', -20, -5, [{ off: -12, amount: 10_000_000, acc: accCard, method: 'کارتخوان' }]),
    inv('INV-1404-004', c3, undefined, 'مشاوره برندینگ آکادمی پویا', [['جلسات مشاوره استراتژی برند (4 جلسه)', 4, 3_500_000]], 0, 'paid', -96, -84, [{ off: -80, amount: 15_400_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-003', c5, p2, 'هویت بصری — پیش‌پرداخت', [['پیش‌پرداخت طراحی هویت بصری', 1, 20_000_000]], 0, 'paid', -38, -24, [{ off: -30, amount: 22_000_000, acc: accCash, method: 'نقد' }]),
    inv('INV-1404-002', c1, undefined, 'مدیریت اینستاگرام کافه — ماه گذشته', [['تولید محتوا و مدیریت صفحه (یک ماه)', 1, 16_000_000]], 0, 'paid', -112, -98, [{ off: -95, amount: 17_600_000, acc: accCard, method: 'کارتخوان' }]),
    inv('INV-1404-001', c2, p1, 'مشاوره و شروع پروژه فروشگاه', [['مشاوره معماری فروشگاه و انتخاب قالب', 1, 9_000_000]], 0, 'draft', -3, 22),
    // older paid for chart history (previous months)
    inv('INV-1404-118', c3, p3, 'کمپین تابستانه — تسویه نهایی', [['مدیریت تبلیغات و تولید محتوا', 1, 42_000_000]], 0, 'paid', -128, -114, [{ off: -110, amount: 46_200_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-117', c4, p5, 'پشتیبانی ماهانه — دو ماه پیش', [['پشتیبانی زیرساخت و مانیتورینگ', 1, 11_000_000], ['بک‌آپ و به‌روزرسانی', 1, 5_000_000]], 0, 'paid', -142, -128, [{ off: -126, amount: 17_600_000, acc: accBank, method: 'انتقال بانکی' }]),
    inv('INV-1404-116', c6, undefined, 'عکاسی منو رستوران رما', [['عکاسی غذا و فضای رستوران', 1, 28_000_000]], 0, 'paid', -156, -142, [{ off: -140, amount: 30_800_000, acc: accCard, method: 'کارتخوان' }]),
    inv('INV-1404-115', c1, undefined, 'مدیریت اینستاگرام — دو ماه پیش', [['مدیریت صفحه و تولید محتوا', 1, 15_000_000]], 0, 'paid', -172, -158, [{ off: -155, amount: 16_500_000, acc: accBank, method: 'انتقال بانکی' }]),
  ] as any

  const serie = invoices.find(i => i.number === 'INV-1404-009')
  if (serie) { serie.recurring = true; serie.recurNextDate = addMonthsISO(serie.issueDate, 1) }


  const exp = (title: string, category: string, amount: number, off: number, acc: string, extra: any = {}) => ({
    id: uid(), title, category, amount, date: offsetISO(off), accountId: acc, method: extra.method || 'انتقال بانکی',
    projectId: extra.projectId, clientId: extra.clientId, recurring: !!extra.recurring, notes: extra.notes || '', createdAt: offsetISO(off),
  })

  const expenses = [
    exp('حقوق تیم طراحی (مهر)'.replace('مهر', 'این ماه'), 'حقوق و دستمزد', 68_000_000, -6, accBank, { recurring: true, notes: 'حقوق پایه + اضافه‌کاری پروژه مدیکال' }),
    exp('حقوق تیم طراحی — ماه گذشته', 'حقوق و دستمزد', 62_000_000, -36, accBank, { recurring: true }),
    exp('حقوق تیم طراحی — دو ماه پیش', 'حقوق و دستمزد', 58_000_000, -66, accBank, { recurring: true }),
    exp('حقوق تیم طراحی — سه ماه پیش', 'حقوق و دستمزد', 54_000_000, -96, accBank, { recurring: true }),
    exp('حقوق تیم طراحی — چهار ماه پیش', 'حقوق و دستمزد', 51_000_000, -126, accBank, { recurring: true }),
    exp('حقوق تیم طراحی — پنج ماه پیش', 'حقوق و دستمزد', 48_000_000, -156, accBank, { recurring: true }),
    exp('اجاره دفتر کار', 'اجاره و دفتر', 22_000_000, -8, accBank, { recurring: true, notes: 'اجاره ماهانه دفتر سعادت‌آباد' }),
    exp('اجاره دفتر — ماه گذشته', 'اجاره و دفتر', 21_000_000, -38, accBank, { recurring: true }),
    exp('اجاره دفتر — دو ماه پیش', 'اجاره و دفتر', 20_000_000, -68, accBank, { recurring: true }),
    exp('اجاره دفتر — سه ماه پیش', 'اجاره و دفتر', 19_000_000, -98, accBank, { recurring: true }),
    exp('اشتراک Adobe Creative Cloud (سالانه)', 'نرم‌افزار و اشتراک', 18_500_000, -14, accCard),
    exp('اشتراک Figma و Notion', 'نرم‌افزار و اشتراک', 4_200_000, -11, accCard, { recurring: true }),
    exp('تبلیغات اینستاگرام کمپین پویا', 'تبلیغات و بازاریابی', 9_500_000, -17, accCard, { projectId: p3 }),
    exp('هاست و سرور پروژه‌ها', 'نرم‌افزار و اشتراک', 6_800_000, -4, accBank, { recurring: true }),
    exp('خرید لپ‌تاپ طراح ارشد', 'تجهیزات', 74_000_000, -72, accBank, { notes: 'MacBook Pro — پرداخت نقدی بانکی' }),
    exp('خدمات حسابداری و اظهارنامه', 'خدمات برون‌سپاری', 7_500_000, -30, accBank, { recurring: true }),
    exp('پذیرایی جلسات مشتری', 'پذیرایی و مهمانی', 1_850_000, -3, accCash),
    exp('بنزین و حمل‌ونقل جلسات', 'حمل‌ونقل', 2_400_000, -9, accCash),
    exp('دوره آموزش UI پیشرفته تیم', 'آموزش', 12_000_000, -44, accBank),
    exp('تبلیغات گوگل — تست کمپین', 'تبلیغات و بازاریابی', 5_000_000, -66, accCard),
    exp('قبض برق و اینترنت دفتر', 'اجاره و دفتر', 3_100_000, -130, accBank),
    exp('تعریف و تمبر و ملزومات اداری', 'اجاره و دفتر', 940_000, -22, accCash),
  ] as any

  projects.forEach((p: any) => { if (!p.startDate) p.startDate = p.createdAt })
  const demoProj = projects[1] || projects[0]
  if (demoProj) {
    invoices.push({ id: uid(), number: `INV-1404-${String(invoices.length + 1).padStart(3, '0')}`, clientId: demoProj.clientId, sourceProjectId: demoProj.id, title: 'هزینه برون‌سپاری تولید محتوا', kind: 'expense', items: [{ id: uid(), desc: 'تولید محتوای متنی — برون‌سپاری به فریلنسر', qty: 1, rate: 6_000_000 }], discountPct: 0, taxRate: 0, status: 'partial', issueDate: offsetISO(-20), dueDate: offsetISO(4), notes: 'پرداخت دوم بعد از تحویل نهایی محتوا', payments: [{ id: uid(), date: offsetISO(-5), amount: 2_000_000, accountId: accBank, method: 'انتقال بانکی' }], createdAt: offsetISO(-20) } as any)
  }
  const staffList = [
    { id: uid(), name: 'علی کریمی', role: 'طراح رابط کاربری', phone: '0912 111 2233', monthlySalary: 18_000_000, createdAt: offsetISO(-300) },
    { id: uid(), name: 'مریم صادقی', role: 'مدیر محتوا', phone: '0935 444 5566', monthlySalary: 12_000_000, createdAt: offsetISO(-180) },
    { id: uid(), name: 'رضا احمدی', role: 'پشتیبانی فنی', phone: '0919 777 8899', monthlySalary: 9_500_000, createdAt: offsetISO(-90) },
  ]
  if (demoProj && staffList[1]) {
    const salInv = { id: uid(), number: `INV-1404-${String(invoices.length + 1).padStart(3, '0')}`, clientId: '', staffId: staffList[1].id, sourceProjectId: demoProj.id, title: 'حقوق مدیر محتوا', kind: 'expense' as const, items: [{ id: uid(), desc: 'حقوق ماهانه مدیر محتوا', qty: 1, rate: 12_000_000 }], discountPct: 0, taxRate: 0, status: 'paid' as const, issueDate: offsetISO(-12), dueDate: offsetISO(-12), notes: '', payments: [] as any[], createdAt: offsetISO(-12) } as any
    invoices.push(salInv)
    expenses.push({ id: uid(), title: 'حقوق مدیر محتوا', category: 'حقوق و دستمزد', amount: 12_000_000, date: offsetISO(-12), accountId: accBank, method: 'انتقال بانکی', staffId: staffList[1].id, invoiceId: salInv.id, projectId: demoProj.id, notes: '', createdAt: offsetISO(-12) } as any)
  }
  return {
    accounts: [
      { id: accBank, name: 'حساب اصلی بانک ملت', type: 'bank', openingBalance: 120_000_000, note: 'حساب شرکت — همه واریزهای بانکی', last4: '7214' },
      { id: accCard, name: 'کارتخوان فروشگاه', type: 'card', openingBalance: 8_000_000, note: 'تسویه روزانه کارتخوان' },
      { id: accCash, name: 'صندوق نقد دفتر', type: 'cash', openingBalance: 3_500_000, note: 'پرداخت‌های نقدی خرد' },
    ],
    clients, projects, invoices, expenses,
    incomes: [
      { id: uid(), title: 'سود سپرده بانکی', category: 'سود بانکی', amount: 2_800_000, date: offsetISO(-15), accountId: accBank, notes: '', createdAt: offsetISO(-15) },
      { id: uid(), title: 'فروش قالب آماده به همکار', category: 'فروش خدمات', amount: 6_500_000, date: offsetISO(-58), accountId: accCard, notes: '', createdAt: offsetISO(-58) },
    ],
    staff: staffList,
    transfers: [
      { id: uid(), fromId: accBank, toId: accCash, amount: 5_000_000, date: offsetISO(-10), note: 'شارژ صندوق دفتر' },
    ],
    services: [
      { id: uid(), title: 'طراحی هویت بصری', price: 18_000_000, unit: 'پروژه' },
      { id: uid(), title: 'طراحی و توسعه وب‌سایت', price: 45_000_000, unit: 'پروژه' },
      { id: uid(), title: 'مدیریت شبکه‌های اجتماعی', price: 12_000_000, unit: 'ماه' },
      { id: uid(), title: 'مشاوره برندینگ', price: 3_500_000, unit: 'جلسه' },
      { id: uid(), title: 'تولید محتوای متنی', price: 850_000, unit: 'مورد' },
      { id: uid(), title: 'پشتیبانی فنی', price: 600_000, unit: 'ساعت' },
    ],
    settings: {
      businessName: 'استودیو پیشرو', businessSub: 'آژانس خدمات دیجیتال — طراحی، برندینگ و تبلیغات',
      phone: '021-2234 5678', email: 'hello@pishro.studio', address: 'تهران، سعادت‌آباد، خیابان سرو، ساختمان نوآوران، طبقه 3',
      sheba: 'IR28 0120 0000 0000 1234 5678 90', cardNumber: '6104-3379-****-7214', defaultTax: 10, monthlyGoal: 80_000_000, targetMargin: 30, taxTitle: 'مالیات بر ارزش افزوده', ownerName: 'علی مرادی — مدیر مالی',
    },
  }
}
export const today = () => todayISO()
