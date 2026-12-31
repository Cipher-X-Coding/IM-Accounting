import React from 'react'

type P = React.SVGProps<SVGSVGElement>
const s = (children: React.ReactNode) => (p: P) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" width="20" height="20" {...p}>{children}</svg>
)
export const IconGrid = s(<><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>)
export const IconInvoice = s(<><path d="M6 2.5h9L19 6v15a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3.5a1 1 0 0 1 1-1Z"/><path d="M14.5 2.5V7H19"/><path d="M9 12h6M9 16h4"/></>)
export const IconExpense = s(<><circle cx="9" cy="8" r="3.2"/><path d="M3.5 20c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><path d="M16 5.5h5M18.5 3v5M16.5 10h2"/></>)
export const IconUsers = s(<><circle cx="9" cy="8" r="3.5"/><path d="M3 20c.7-3.4 3-5 6-5s5.3 1.6 6 5"/><path d="M16 5a3.5 3.5 0 0 1 0 6.6M17.5 15.3c2 .6 3.2 2 3.6 4.2"/></>)
export const IconProject = s(<><path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/></>)
export const IconWallet = s(<><rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="M3 10.5h18"/><circle cx="16.5" cy="14.5" r="1" fill="currentColor"/></>)
export const IconChart = s(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>)
export const IconSettings = s(<><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.65 0-1.27.4-1.51 1Z"/></>)
export const IconSearch = s(<><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></>)
export const IconPlus = s(<path d="M12 5v14M5 12h14"/>)
export const IconArrowUp = s(<path d="M7 17 17 7M8 7h9v9"/>)
export const IconArrowDown = s(<path d="M7 7l10 10M17 8v9H8"/>)
export const IconDownload = s(<><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></>)
export const IconPrint = s(<><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/></>)
export const IconEdit = s(<><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></>)
export const IconTrash = s(<><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/></>)
export const IconEye = s(<><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></>)
export const IconX = s(<path d="M18 6 6 18M6 6l12 12"/>)
export const IconCheck = s(<path d="M20 6 9 17l-5-5"/>)
export const IconClock = s(<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>)
export const IconCard = s(<><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/></>)
export const IconCash = s(<><rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5h.01M18 14.5h.01"/></>)
export const IconSwap = s(<><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></>)
export const IconBell = s(<><path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></>)
export const IconTrend = s(<><path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/></>)
export const IconStaff = s(<><rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M9 7.5V6a3 3 0 0 1 6 0v1.5M3 13h18M12 13v2.4"/></>)
export const LogoMark = ({ size = 36 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
    <rect width="64" height="64" rx="16" fill="#fff" fillOpacity=".08"/>
    <rect x="14" y="30" width="8" height="20" rx="2.5" fill="#fff"/>
    <rect x="28" y="18" width="8" height="32" rx="2.5" fill="#2EE6A8"/>
    <rect x="42" y="36" width="8" height="14" rx="2.5" fill="#fff"/>
  </svg>
)
export function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  const clean = (name || '?').trim()
  const parts = clean.split(/\s+/)
  const txt = (parts[0]?.[0] || '') + (parts[1]?.[0] || '')
  const hue = Math.abs([...clean].reduce((a, c) => a + c.charCodeAt(0), 0)) % 360
  return <span className="avatar" style={{ width: size, height: size, background: `hsl(${hue} 45% 88%)`, color: `hsl(${hue} 55% 32%)`, fontSize: size * 0.36 }}>{txt || '؟'}</span>
}
export function Badge({ tone = 'gray', children }: { tone?: 'gray'|'green'|'amber'|'red'|'blue'|'violet'; children: React.ReactNode }) {
  return <span className={`badge badge-${tone}`}>{children}</span>
}
export function Empty({ title, desc, action }: { title: string; desc?: string; action?: React.ReactNode }) {
  return <div className="empty"><div className="empty-icon"><IconSearch /></div><h4>{title}</h4>{desc && <p>{desc}</p>}{action}</div>
}
export function Modal({ open, onClose, title, subtitle, children, wide }: { open: boolean; onClose: () => void; title: string; subtitle?: string; children: React.ReactNode; wide?: boolean }) {
  if (!open) return null
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal>
        <div className="modal-head">
          <div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
          <button className="icon-btn" onClick={onClose} aria-label="بستن"><IconX width={18} height={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
export function Field({ label, hint, req, children }: { label: string; hint?: string; req?: boolean; children: React.ReactNode }) {
  return <label className="field"><span>{label}{req && <span className="req">*</span>}</span>{children}{hint && <small>{hint}</small>}</label>
}
export function Confirm({ open, title, desc, onCancel, onOk }: { open: boolean; title: string; desc: string; onCancel: () => void; onOk: () => void }) {
  return <Modal open={open} onClose={onCancel} title={title}>
    <p className="confirm-text">{desc}</p>
    <div className="modal-actions"><button className="btn btn-ghost" onClick={onCancel}>انصراف</button><button className="btn btn-danger" onClick={onOk}>حذف قطعی</button></div>
  </Modal>
}
