import { useState } from 'react'
import {
  Check,
  Copy,
  ExternalLink,
  LogOut,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Store,
  Ticket,
  UserRound,
  Wallet,
} from 'lucide-react'
import { useWeb3 } from '../context/Web3Context'
import { isSupabaseConfigured } from '../config/supabase'
import { addressUrl, formatTimestamp, getErrorMessage, shortenAddress } from '../utils/helpers'
import { Alert, Badge, Modal, Spinner } from './ui'

export function RoleBadges({ roles, className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {roles.isAdmin && (
        <Badge tone="dark" icon={ShieldCheck}>
          Admin
        </Badge>
      )}
      {roles.isOrganizer && (
        <Badge tone="accent" icon={Store}>
          Organizer
        </Badge>
      )}
      {roles.isStaff && (
        <Badge tone="success" icon={ScanLine}>
          Staff
        </Badge>
      )}
      {roles.isAttendee && (
        <Badge tone="neutral" icon={Ticket}>
          Attendee
        </Badge>
      )}
    </div>
  )
}

// Dipasang hanya saat modal dibuka, jadi form selalu diisi ulang dari profil terbaru
function ProfileModal({ onClose }) {
  const { account, profile, profileLoading, saveProfile, disconnectWallet } = useWeb3()
  const [form, setForm] = useState(() => ({ name: profile?.name || '', email: profile?.email || '' }))
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState(null)
  const [copied, setCopied] = useState(false)

  const handleChange = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }))

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!form.name.trim()) {
      setStatus({ type: 'error', message: 'Nama wajib diisi.' })
      return
    }
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setStatus({ type: 'error', message: 'Format email tidak valid.' })
      return
    }
    setSaving(true)
    setStatus(null)
    try {
      await saveProfile(form)
      setStatus({ type: 'success', message: 'Profil tersimpan di Supabase.' })
    } catch (err) {
      setStatus({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setSaving(false)
    }
  }

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(account)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const handleDisconnect = async () => {
    await disconnectWallet()
    onClose()
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit Profil"
      description="Profil disimpan off-chain di Supabase dan terhubung ke alamat wallet Anda."
      footer={
        <>
          <button type="button" onClick={handleDisconnect} className="btn btn-ghost mr-auto text-red-600 hover:text-red-700">
            <LogOut className="size-4" /> Putuskan Wallet
          </button>
          <button type="button" onClick={onClose} className="btn btn-secondary">
            Tutup
          </button>
          <button type="submit" form="profile-form" className="btn btn-primary" disabled={saving || !isSupabaseConfigured}>
            {saving ? <Spinner /> : <Check className="size-4" />} Simpan Profil
          </button>
        </>
      }
    >
      <form id="profile-form" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <span className="label">Alamat Wallet</span>
          <div className="flex items-center gap-2 rounded-xl border border-line bg-paper px-3.5 py-2.5">
            <span className="min-w-0 flex-1 truncate font-mono text-sm">{account}</span>
            <button type="button" onClick={copyAddress} className="text-muted hover:text-ink" aria-label="Salin alamat">
              {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
            </button>
            <a href={addressUrl(account)} target="_blank" rel="noreferrer" className="text-muted hover:text-ink" aria-label="Buka di Etherscan">
              <ExternalLink className="size-4" />
            </a>
          </div>
        </div>

        {!isSupabaseConfigured && (
          <Alert type="warning" title="Supabase belum dikonfigurasi">
            Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di file .env untuk menyimpan profil.
          </Alert>
        )}

        {profileLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted">
            <Spinner /> Memuat profil...
          </div>
        ) : (
          <>
            {profile?.unverified && (
              <Alert type="warning" title="Nama profil tidak terverifikasi">
                Data profil di database tidak cocok dengan tanda tangan wallet Anda (kemungkinan diubah pihak lain). Simpan
                ulang profil untuk memperbaikinya.
              </Alert>
            )}
            <div>
              <label htmlFor="profile-name" className="label">
                Nama Lengkap
              </label>
              <input
                id="profile-name"
                name="name"
                className="input"
                placeholder="Contoh: Budi Santoso"
                value={form.name}
                onChange={handleChange}
                maxLength={80}
                disabled={!isSupabaseConfigured}
              />
            </div>
            <div>
              <label htmlFor="profile-email" className="label">
                Email
              </label>
              <input
                id="profile-email"
                name="email"
                type="email"
                className="input"
                placeholder="nama@email.com"
                value={form.email}
                onChange={handleChange}
                maxLength={120}
                disabled={!isSupabaseConfigured}
              />
              <p className="mt-1.5 text-xs text-muted">
                Demi privasi, email yang tersimpan tidak ditampilkan kembali. Kosongkan untuk mempertahankan email lama.
              </p>
            </div>
            <p className="text-xs text-muted">
              Saat menyimpan, MetaMask meminta tanda tangan (gratis, tanpa gas) untuk membuktikan profil ini milik wallet
              Anda.
            </p>
            {profile?.created_at && (
              <p className="text-xs text-muted">
                Terdaftar sejak {formatTimestamp(Math.floor(new Date(profile.created_at).getTime() / 1000))}
              </p>
            )}
          </>
        )}

        {status && <Alert type={status.type}>{status.message}</Alert>}
      </form>
    </Modal>
  )
}

export default function Navbar() {
  const {
    account,
    hasMetaMask,
    isConnecting,
    connectWallet,
    isCorrectNetwork,
    roles,
    rolesLoading,
    refreshRoles,
    profile,
    profileLoading,
  } = useWeb3()
  const [profileOpen, setProfileOpen] = useState(false)

  const profileIncomplete = account && isSupabaseConfigured && !profile?.name

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-ink text-accent">
            <Ticket className="size-5" />
          </span>
          <span className="font-display text-xl font-extrabold tracking-tight">BlockTicket</span>
          <span className="hidden rounded-full border border-line bg-white px-2 py-0.5 font-mono text-[10px] font-medium text-muted sm:inline">
            SEPOLIA
          </span>
        </a>

        <div className="flex items-center gap-2">
          {account && (
            <div className="hidden items-center gap-1.5 lg:flex">
              {rolesLoading ? (
                <span className="flex items-center gap-1.5 text-xs text-muted">
                  <Spinner className="size-3.5" /> Cek role...
                </span>
              ) : (
                <RoleBadges roles={roles} />
              )}
              <button type="button" onClick={refreshRoles} className="btn btn-ghost p-1.5" title="Muat ulang role" aria-label="Muat ulang role">
                <RefreshCw className="size-3.5" />
              </button>
            </div>
          )}

          {!account ? (
            hasMetaMask ? (
              <button type="button" onClick={connectWallet} disabled={isConnecting} className="btn btn-primary">
                {isConnecting ? <Spinner /> : <Wallet className="size-4" />}
                {isConnecting ? 'Menghubungkan...' : 'Connect Wallet'}
              </button>
            ) : (
              <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="btn btn-primary">
                <Wallet className="size-4" /> Install MetaMask
              </a>
            )
          ) : (
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="relative flex items-center gap-2 rounded-xl border border-line bg-white py-1.5 pr-3 pl-1.5 text-left transition hover:border-ink/30"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-accent-soft text-accent-dark">
                <UserRound className="size-4" />
              </span>
              <span className="min-w-0">
                <span className="block max-w-[9rem] truncate text-sm leading-tight font-semibold">
                  {profile?.name || 'Profil Saya'}
                </span>
                <span className="flex items-center gap-1 font-mono text-[11px] leading-tight text-muted">
                  <span className={`size-1.5 rounded-full ${isCorrectNetwork ? 'bg-emerald-500' : 'bg-red-500'}`} />
                  {shortenAddress(account)}
                </span>
              </span>
              {profileIncomplete && (
                <span className="absolute -top-1 -right-1 size-3 rounded-full border-2 border-paper bg-accent" title="Lengkapi profil" />
              )}
            </button>
          )}
        </div>
      </div>

      {account && (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-line px-4 py-2 lg:hidden">
          <span className="shrink-0 text-xs text-muted">Role aktif:</span>
          {rolesLoading ? <Spinner className="size-3.5" /> : <RoleBadges roles={roles} className="flex-nowrap" />}
        </div>
      )}

      {account && profileOpen && (
        <ProfileModal key={profileLoading ? 'loading' : 'ready'} onClose={() => setProfileOpen(false)} />
      )}
    </header>
  )
}
