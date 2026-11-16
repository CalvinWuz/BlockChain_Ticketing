import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Info,
  LoaderCircle,
  Ticket,
  TriangleAlert,
  X,
} from 'lucide-react'
import { shortenAddress, txUrl } from '../utils/helpers'

export function Spinner({ className = 'size-4' }) {
  return <LoaderCircle className={`${className} animate-spin`} aria-hidden="true" />
}

const ALERT_STYLES = {
  info: { box: 'border-sky-200 bg-sky-50 text-sky-900', Icon: Info },
  success: { box: 'border-emerald-200 bg-emerald-50 text-emerald-900', Icon: CircleCheck },
  warning: { box: 'border-amber-200 bg-amber-50 text-amber-900', Icon: TriangleAlert },
  error: { box: 'border-red-200 bg-red-50 text-red-900', Icon: CircleAlert },
}

export function Alert({ type = 'info', title, children, onClose, action }) {
  const { box, Icon } = ALERT_STYLES[type] || ALERT_STYLES.info
  return (
    <div className={`flex gap-3 rounded-xl border px-4 py-3 text-sm ${box}`} role="alert">
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className={`break-words ${title ? 'mt-0.5 opacity-90' : ''}`}>{children}</div>}
        {action && <div className="mt-2">{action}</div>}
      </div>
      {onClose && (
        <button type="button" onClick={onClose} className="shrink-0 opacity-60 hover:opacity-100" aria-label="Tutup">
          <X className="size-4" />
        </button>
      )}
    </div>
  )
}

export function Modal({ open, onClose, title, description, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleKey)
    }
  }, [open, onClose])

  if (!open) return null

  const width = { sm: 'max-w-sm', md: 'max-w-lg', lg: 'max-w-2xl' }[size] || 'max-w-lg'

  // Portal ke <body> agar tidak terkurung parent yang memakai backdrop-filter/transform (mis. navbar sticky)
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <button
        type="button"
        className="absolute inset-0 cursor-default bg-ink/40 backdrop-blur-[2px]"
        onClick={onClose}
        aria-label="Tutup modal"
      />
      <div
        className={`relative flex max-h-[92vh] w-full ${width} flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn btn-ghost -mr-2 p-2" aria-label="Tutup">
            <X className="size-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-line bg-paper/60 px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

export function EmptyState({ icon: Icon = Ticket, title, description, action }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-paper text-muted">
        <Icon className="size-6" />
      </div>
      <p className="font-display text-lg font-semibold">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

const BADGE_TONES = {
  neutral: 'bg-paper text-muted border-line',
  accent: 'bg-accent-soft text-accent-dark border-accent/20',
  success: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  dark: 'bg-ink text-white border-ink',
}

export function Badge({ tone = 'neutral', icon: Icon, children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${BADGE_TONES[tone] || BADGE_TONES.neutral} ${className}`}
    >
      {Icon && <Icon className="size-3.5" aria-hidden="true" />}
      {children}
    </span>
  )
}

export function StatCard({ label, value, hint, icon: Icon }) {
  return (
    <div className="card p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold tracking-wide text-muted uppercase">{label}</p>
        {Icon && <Icon className="size-4 text-muted" aria-hidden="true" />}
      </div>
      <p className="mt-2 truncate font-display text-2xl font-bold">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-muted">{hint}</p>}
    </div>
  )
}

export function TxLink({ hash, label = 'Lihat di Etherscan' }) {
  if (!hash) return null
  return (
    <a
      href={txUrl(hash)}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 font-medium underline decoration-current/30 underline-offset-2 hover:decoration-current"
    >
      {label} <span className="font-mono text-xs">({shortenAddress(hash, 6)})</span>
      <ExternalLink className="size-3.5" />
    </a>
  )
}

/** Banner acara dengan fallback jika URL kosong / gagal dimuat. compact = thumbnail kecil (ikon saja) */
export function EventBanner({ url, title, eventId, className = '', compact = false }) {
  const [failedUrl, setFailedUrl] = useState(null)
  const showImage = Boolean(url) && failedUrl !== url
  const gradient =
    'bg-[radial-gradient(circle_at_20%_20%,#ff5a1f_0,transparent_55%),radial-gradient(circle_at_85%_80%,#7c3aed_0,transparent_50%)]'

  return (
    <div className={`relative overflow-hidden bg-ink ${className}`}>
      {showImage ? (
        <img src={url} alt={title} className="size-full object-cover" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedUrl(url)} />
      ) : compact ? (
        <div className={`flex size-full items-center justify-center ${gradient}`}>
          <Ticket className="size-7 text-white/70" aria-label={`Event #${eventId}`} />
        </div>
      ) : (
        <div className={`relative flex size-full items-end p-4 ${gradient}`}>
          <Ticket className="absolute top-4 right-4 size-8 text-white/40" />
          <span className="font-mono text-xs text-white/70">EVENT #{String(eventId).padStart(3, '0')}</span>
        </div>
      )}
    </div>
  )
}

export function SectionHeader({ eyebrow, title, description, action }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && <p className="text-xs font-semibold tracking-[0.18em] text-accent uppercase">{eyebrow}</p>}
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
    </div>
  )
}
