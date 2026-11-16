import { useMemo, useState } from 'react'
import { ExternalLink, ScanLine, ShieldCheck, Store, Ticket, TriangleAlert, Wallet } from 'lucide-react'
import { useWeb3 } from './context/Web3Context'
import { CONTRACT_ADDRESS, isContractConfigured } from './config/contract'
import { isSupabaseConfigured } from './config/supabase'
import { addressUrl, shortenAddress } from './utils/helpers'
import Navbar from './components/Navbar'
import AttendeeView from './components/AttendeeView'
import OrganizerView from './components/OrganizerView'
import StaffView from './components/StaffView'
import AdminView from './components/AdminView'
import { Alert, Spinner } from './components/ui'

const TABS = [
  { id: 'attendee', label: 'Acara & Tiket', icon: Ticket, roleKey: 'always', Component: AttendeeView },
  { id: 'organizer', label: 'Organizer', icon: Store, roleKey: 'isOrganizer', Component: OrganizerView },
  { id: 'staff', label: 'Check-in', icon: ScanLine, roleKey: 'isStaff', Component: StaffView },
  { id: 'admin', label: 'Admin', icon: ShieldCheck, roleKey: 'isAdmin', Component: AdminView },
]

function SetupNotice() {
  if (isContractConfigured && isSupabaseConfigured) return null
  return (
    <div className="mb-6 space-y-3">
      {!isContractConfigured && (
        <Alert type="warning" title="Alamat smart contract belum diisi">
          Deploy <code className="font-mono">BlockTicket.sol</code> lewat Remix ke Sepolia, lalu isi{' '}
          <code className="font-mono">VITE_CONTRACT_ADDRESS</code> di file <code className="font-mono">.env</code> dan restart{' '}
          <code className="font-mono">npm run dev</code>.
        </Alert>
      )}
      {!isSupabaseConfigured && (
        <Alert type="warning" title="Supabase belum dikonfigurasi">
          Jalankan <code className="font-mono">supabase/schema.sql</code> di SQL Editor, lalu isi{' '}
          <code className="font-mono">VITE_SUPABASE_URL</code> dan <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> di{' '}
          <code className="font-mono">.env</code>. Data on-chain tetap tampil tanpa detail acara & profil.
        </Alert>
      )}
    </div>
  )
}

export default function App() {
  const { account, isCorrectNetwork, switchToSepolia, roles, rolesLoading, error, clearError, setError } = useWeb3()
  const [activeTab, setActiveTab] = useState('attendee')
  const [switching, setSwitching] = useState(false)

  const availableTabs = useMemo(
    () => TABS.filter((tab) => tab.roleKey === 'always' || (account && roles[tab.roleKey])),
    [account, roles],
  )

  // Jika role untuk tab aktif dicabut / wallet berganti, otomatis kembali ke tab Attendee
  const current = availableTabs.find((tab) => tab.id === activeTab) || TABS[0]
  const ActiveComponent = current.Component

  const handleSwitch = async () => {
    setSwitching(true)
    try {
      await switchToSepolia()
    } catch (err) {
      setError(err?.message || 'Gagal mengganti jaringan.')
    } finally {
      setSwitching(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />

      {availableTabs.length > 1 && (
        <nav className="border-b border-line bg-white/60">
          <div className="no-scrollbar mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
            {availableTabs.map((tab) => {
              const Icon = tab.icon
              const active = tab.id === current.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative flex shrink-0 items-center gap-2 px-3 py-3.5 text-sm font-semibold transition ${
                    active ? 'text-ink' : 'text-muted hover:text-ink'
                  }`}
                >
                  <Icon className={`size-4 ${active ? 'text-accent' : ''}`} />
                  {tab.label}
                  {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-ink" />}
                </button>
              )
            })}
            {rolesLoading && (
              <span className="flex items-center px-3 text-xs text-muted">
                <Spinner className="size-3.5" />
              </span>
            )}
          </div>
        </nav>
      )}

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
        <SetupNotice />

        {account && !isCorrectNetwork && (
          <div className="mb-6">
            <Alert
              type="error"
              title="Jaringan salah"
              action={
                <button type="button" onClick={handleSwitch} disabled={switching} className="btn btn-primary btn-sm">
                  {switching ? <Spinner className="size-3.5" /> : <TriangleAlert className="size-3.5" />} Ganti ke Sepolia
                </button>
              }
            >
              BlockTicket berjalan di Ethereum Sepolia Testnet (chain ID 11155111). Transaksi dinonaktifkan sampai MetaMask
              pindah ke Sepolia.
            </Alert>
          </div>
        )}

        {error && (
          <div className="mb-6">
            <Alert type="error" onClose={clearError}>
              {error}
            </Alert>
          </div>
        )}

        {!account && current.id === 'attendee' && (
          <div className="mb-8 overflow-hidden rounded-3xl bg-ink p-6 text-white sm:p-10">
            <p className="text-xs font-semibold tracking-[0.2em] text-accent uppercase">Decentralized Ticketing</p>
            <h2 className="mt-3 max-w-xl font-display text-3xl leading-tight font-extrabold sm:text-4xl">
              Tiket yang tidak bisa dipalsukan, dicatat di blockchain.
            </h2>
            <p className="mt-3 max-w-xl text-sm text-white/70">
              Kepemilikan tiket, pembayaran, dan status check-in tersimpan di smart contract Sepolia. Hubungkan MetaMask untuk
              membeli tiket dan melihat role Anda.
            </p>
            <div className="mt-6 flex flex-wrap gap-2 text-xs text-white/60">
              <span className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1">
                <Wallet className="size-3.5" /> Bayar dengan Sepolia ETH
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1">
                <ShieldCheck className="size-3.5" /> Anti check-in ganda
              </span>
              <span className="flex items-center gap-1.5 rounded-full border border-white/15 px-3 py-1">
                <Ticket className="size-3.5" /> QR code per tiket
              </span>
            </div>
          </div>
        )}

        <ActiveComponent key={current.id} />
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>BlockTicket · Blockchain Fundamental COMP6873001 · Group 4</p>
          {isContractConfigured && (
            <a href={addressUrl(CONTRACT_ADDRESS)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-mono hover:text-ink">
              Contract {shortenAddress(CONTRACT_ADDRESS, 6)} <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      </footer>
    </div>
  )
}
