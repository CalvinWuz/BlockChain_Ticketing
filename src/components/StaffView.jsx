import { useCallback, useEffect, useRef, useState } from 'react'
import {
  CalendarDays,
  CircleCheck,
  CircleX,
  Clock,
  MapPin,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from 'lucide-react'
import { useWeb3 } from '../context/Web3Context'
import { fetchEventsMetadata } from '../config/supabase'
import {
  addressUrl,
  formatEventDate,
  formatTimestamp,
  getErrorMessage,
  getRevertReason,
  normalizeEvent,
  normalizeTicket,
  shortenAddress,
} from '../utils/helpers'
import { verifyTicketProof } from '../utils/signing'
import { Alert, Badge, EmptyState, SectionHeader, Spinner, TxLink } from './ui'

const POLL_INTERVAL_MS = 5000

/** Terima input berupa ticketId ("12") atau isi QR JSON ({"ticketId":12,"eventId":3,"owner":"0x..."}) */
function parseTicketInput(rawInput) {
  const value = rawInput.trim()
  if (!value) throw new Error('Masukkan Ticket ID atau tempel isi QR code.')

  if (value.startsWith('{')) {
    let payload
    try {
      payload = JSON.parse(value)
    } catch {
      throw new Error('Isi QR bukan JSON yang valid.')
    }
    const ticketId = Number(payload.ticketId)
    if (!Number.isSafeInteger(ticketId) || ticketId < 1) throw new Error('ticketId pada QR tidak valid.')
    return {
      ticketId,
      qrEventId: payload.eventId !== undefined ? Number(payload.eventId) : null,
      qrOwner: typeof payload.owner === 'string' ? payload.owner : null,
      proof: { ts: payload.ts, sig: typeof payload.sig === 'string' ? payload.sig : null },
    }
  }

  const ticketId = Number(value.replace(/^#/, ''))
  if (!Number.isSafeInteger(ticketId) || ticketId < 1) throw new Error('Ticket ID harus berupa angka bulat positif.')
  return { ticketId, qrEventId: null, qrOwner: null, proof: null }
}

function StatusHero({ result }) {
  if (result.status === 'invalid') {
    return (
      <div className="flex items-center gap-4 rounded-2xl bg-red-600 p-5 text-white">
        <CircleX className="size-10 shrink-0" />
        <div>
          <p className="font-display text-2xl font-extrabold">TIDAK VALID</p>
          <p className="text-sm text-white/85">Tiket #{result.ticketId} tidak ditemukan di smart contract.</p>
        </div>
      </div>
    )
  }
  if (result.mismatches.length > 0) {
    return (
      <div className="flex items-center gap-4 rounded-2xl bg-red-600 p-5 text-white">
        <CircleX className="size-10 shrink-0" />
        <div>
          <p className="font-display text-2xl font-extrabold">QR TIDAK COCOK</p>
          <p className="text-sm text-white/85">Data di QR berbeda dengan data on-chain. Kemungkinan QR palsu atau milik tiket lain.</p>
        </div>
      </div>
    )
  }
  if (result.ticket.isCheckedIn) {
    return (
      <div className="flex items-center gap-4 rounded-2xl bg-amber-500 p-5 text-white">
        <TriangleAlert className="size-10 shrink-0" />
        <div>
          <p className="font-display text-2xl font-extrabold">SUDAH CHECK-IN</p>
          <p className="text-sm text-white/90">Tiket ini sudah dipakai. Tolak masuk untuk mencegah penggunaan berulang.</p>
        </div>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-4 rounded-2xl bg-emerald-600 p-5 text-white">
      <CircleCheck className="size-10 shrink-0" />
      <div>
        <p className="font-display text-2xl font-extrabold">VALID</p>
        <p className="text-sm text-white/85">Tiket terdaftar on-chain dan belum pernah check-in.</p>
      </div>
    </div>
  )
}

export default function StaffView() {
  const { contract, readContract } = useWeb3()

  const [input, setInput] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [inputError, setInputError] = useState('')
  const [result, setResult] = useState(null) // { status: 'found' | 'invalid', ticketId, ticket, event, meta, mismatches }
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  const [syncing, setSyncing] = useState(false)

  const [checkingIn, setCheckingIn] = useState(false)
  const [checkInMessage, setCheckInMessage] = useState(null)
  const [history, setHistory] = useState([])

  const inputRef = useRef(null)

  const verifyTicket = async (event) => {
    event?.preventDefault()
    setInputError('')
    setCheckInMessage(null)

    let parsed
    try {
      parsed = parseTicketInput(input)
    } catch (err) {
      setInputError(err.message)
      return
    }
    if (!readContract) {
      setInputError('Kontrak belum dikonfigurasi.')
      return
    }

    setVerifying(true)
    setResult(null)
    try {
      let rawTicket
      try {
        rawTicket = await readContract.getTicket(parsed.ticketId)
      } catch (err) {
        if (getRevertReason(err) === 'Ticket does not exist') {
          setResult({ status: 'invalid', ticketId: parsed.ticketId })
          return
        }
        throw err
      }

      const ticket = normalizeTicket(rawTicket)
      const rawEvent = await readContract.getEventDetails(ticket.eventId)
      const metadata = await fetchEventsMetadata({ [ticket.eventId]: rawEvent.organizer }).catch(() => ({}))

      const mismatches = []
      if (parsed.qrEventId !== null && parsed.qrEventId !== ticket.eventId) {
        mismatches.push(`eventId di QR (${parsed.qrEventId}) berbeda dengan on-chain (${ticket.eventId})`)
      }
      if (parsed.qrOwner && parsed.qrOwner.toLowerCase() !== ticket.owner.toLowerCase()) {
        mismatches.push(`owner di QR (${shortenAddress(parsed.qrOwner)}) bukan pemilik on-chain (${shortenAddress(ticket.owner)})`)
      }

      // Bukti kepemilikan: QR harus ditandatangani wallet pemilik on-chain dan belum kedaluwarsa
      const proofCheck = verifyTicketProof(parsed.proof, ticket)
      if (proofCheck.reason === 'invalid') {
        mismatches.push('Tanda tangan QR tidak cocok dengan pemilik tiket on-chain (QR palsu atau dimodifikasi)')
      }
      if (proofCheck.reason === 'expired') {
        mismatches.push('QR sudah kedaluwarsa (berlaku 2 menit). Minta pemilik menekan "Perbarui QR".')
      }

      setResult({
        status: 'found',
        ticketId: ticket.ticketId,
        ticket,
        event: normalizeEvent(rawEvent),
        meta: metadata[ticket.eventId] || null,
        mismatches,
        needsProof: proofCheck.reason === 'missing',
        fromQr: parsed.qrOwner !== null || parsed.qrEventId !== null,
      })
      setLastSyncedAt(new Date())
    } catch (err) {
      setInputError(getErrorMessage(err))
    } finally {
      setVerifying(false)
    }
  }

  // ticketId yang sedang ditampilkan (null jika tidak ada tiket valid di layar)
  const activeTicketId = result?.status === 'found' ? result.ticketId : null

  // Sinkronisasi status tiket langsung dari blockchain
  const syncStatus = useCallback(
    async (ticketId) => {
      if (!readContract || !ticketId) return
      setSyncing(true)
      try {
        const fresh = normalizeTicket(await readContract.getTicket(ticketId))
        setResult((prev) => (prev && prev.status === 'found' && prev.ticketId === fresh.ticketId ? { ...prev, ticket: fresh } : prev))
        setLastSyncedAt(new Date())
      } catch {
        // abaikan error jaringan sementara, polling berikutnya akan mencoba lagi
      } finally {
        setSyncing(false)
      }
    },
    [readContract],
  )

  // Polling setiap 5 detik selama ada tiket yang ditampilkan
  useEffect(() => {
    if (!activeTicketId) return undefined
    const timer = setInterval(() => syncStatus(activeTicketId), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [activeTicketId, syncStatus])

  const handleCheckIn = async () => {
    if (!contract || result?.status !== 'found') return
    setCheckingIn(true)
    setCheckInMessage(null)
    try {
      // Cek ulang status terbaru sebelum mengirim transaksi
      const stillValid = await readContract.isTicketValid(result.ticketId)
      if (!stillValid) {
        await syncStatus(result.ticketId)
        setCheckInMessage({ type: 'error', message: 'Tiket ini sudah check-in. Check-in ganda ditolak.' })
        return
      }

      const tx = await contract.checkInTicket(result.ticketId)
      setCheckInMessage({ type: 'info', message: 'Transaksi check-in dikirim, menunggu konfirmasi...', hash: tx.hash })
      await tx.wait()

      const fresh = normalizeTicket(await readContract.getTicket(result.ticketId))
      setResult((prev) => ({ ...prev, ticket: fresh }))
      setLastSyncedAt(new Date())
      setCheckInMessage({ type: 'success', message: `Check-in tiket #${result.ticketId} berhasil.`, hash: tx.hash })
      setHistory((prev) =>
        [
          {
            ticketId: result.ticketId,
            eventTitle: result.meta?.title || `Acara #${result.ticket.eventId}`,
            owner: result.ticket.owner,
            hash: tx.hash,
            at: new Date(),
          },
          ...prev,
        ].slice(0, 10),
      )
    } catch (err) {
      setCheckInMessage({ type: 'error', message: getErrorMessage(err) })
      syncStatus(result.ticketId)
    } finally {
      setCheckingIn(false)
    }
  }

  const resetScanner = () => {
    setInput('')
    setResult(null)
    setInputError('')
    setCheckInMessage(null)
    inputRef.current?.focus()
  }

  const canCheckIn =
    result?.status === 'found' && !result.ticket.isCheckedIn && result.mismatches.length === 0 && !result.needsProof

  return (
    <div>
      <SectionHeader
        eyebrow="Check-in Staff"
        title="Verifikasi Tiket"
        description="Masukkan Ticket ID atau tempel isi QR code. Status dibaca langsung dari smart contract dan disinkronkan setiap 5 detik."
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <form onSubmit={verifyTicket} className="card p-5 sm:p-6">
            <label htmlFor="ticket-input" className="label">
              Ticket ID / Isi QR
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <ScanLine className="pointer-events-none absolute top-3 left-3 size-4 text-muted" />
                <textarea
                  id="ticket-input"
                  ref={inputRef}
                  rows={2}
                  className="input resize-none pl-9 font-mono"
                  placeholder={'12  atau  {"ticketId":12,"eventId":3,"owner":"0x..."}'}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) verifyTicket(event)
                  }}
                />
              </div>
              <button type="submit" className="btn btn-primary sm:self-stretch" disabled={verifying}>
                {verifying ? <Spinner /> : <Search className="size-4" />} Verifikasi
              </button>
            </div>
            {inputError && (
              <div className="mt-3">
                <Alert type="error">{inputError}</Alert>
              </div>
            )}
          </form>

          {!result && !verifying && (
            <EmptyState
              icon={ScanLine}
              title="Siap memindai"
              description="Gunakan scanner QR (mode keyboard) atau ketik Ticket ID secara manual, lalu tekan Enter."
            />
          )}

          {verifying && (
            <div className="card flex items-center justify-center gap-2 p-10 text-sm text-muted">
              <Spinner /> Membaca data tiket dari blockchain...
            </div>
          )}

          {result && (
            <div className="space-y-4">
              <StatusHero result={result} />

              {result.status === 'found' && (
                <>
                  {result.needsProof && !result.ticket.isCheckedIn && (
                    <Alert type="warning" title="Butuh QR bertanda tangan untuk check-in">
                      Ticket ID saja tidak membuktikan pembawanya pemilik tiket. Minta pemilik membuka Tiket Saya → Perbesar QR →
                      Buat QR Check-in, lalu pindai atau tempel isi QR tersebut.
                    </Alert>
                  )}
                  {result.mismatches.length > 0 && (
                    <Alert type="error" title="Data QR tidak cocok dengan blockchain">
                      <ul className="list-disc pl-4">
                        {result.mismatches.map((message) => (
                          <li key={message}>{message}</li>
                        ))}
                      </ul>
                    </Alert>
                  )}

                  <div className="card divide-y divide-line">
                    <div className="flex flex-wrap items-center justify-between gap-2 p-5">
                      <div>
                        <p className="text-xs text-muted">Tiket</p>
                        <p className="font-display text-xl font-bold">#{result.ticket.ticketId}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted">
                        <span className="relative flex size-2">
                          <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                        </span>
                        Live · sinkron {lastSyncedAt ? lastSyncedAt.toLocaleTimeString('id-ID') : '-'}
                        <button
                          type="button"
                          onClick={() => syncStatus(result.ticketId)}
                          className="btn btn-ghost p-1"
                          aria-label="Sinkron sekarang"
                          disabled={syncing}
                        >
                          <RefreshCw className={`size-3.5 ${syncing ? 'animate-spin' : ''}`} />
                        </button>
                      </div>
                    </div>

                    <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="mb-0.5 text-xs text-muted">Acara</dt>
                        <dd className="font-semibold">{result.meta?.title || `Acara #${result.ticket.eventId}`}</dd>
                        <dd className="mt-1 flex items-center gap-1.5 text-muted">
                          <CalendarDays className="size-3.5" /> {formatEventDate(result.meta?.event_date)}
                        </dd>
                        <dd className="mt-0.5 flex items-center gap-1.5 text-muted">
                          <MapPin className="size-3.5" /> {result.meta?.location || 'Lokasi belum diisi'}
                        </dd>
                      </div>
                      <div>
                        <dt className="mb-0.5 text-xs text-muted">Pemilik (on-chain)</dt>
                        <dd className="flex items-center gap-1.5">
                          <UserRound className="size-3.5 text-muted" />
                          <a href={addressUrl(result.ticket.owner)} target="_blank" rel="noreferrer" className="font-mono text-xs break-all hover:underline">
                            {result.ticket.owner}
                          </a>
                        </dd>
                        <dt className="mt-3 mb-0.5 text-xs text-muted">Dibeli</dt>
                        <dd className="flex items-center gap-1.5">
                          <Clock className="size-3.5 text-muted" /> {formatTimestamp(result.ticket.purchasedAt)}
                        </dd>
                      </div>
                      <div>
                        <dt className="mb-0.5 text-xs text-muted">Status check-in</dt>
                        <dd>
                          {result.ticket.isCheckedIn ? <Badge tone="warning">isCheckedIn = true</Badge> : <Badge tone="success">isCheckedIn = false</Badge>}
                        </dd>
                      </div>
                      <div>
                        <dt className="mb-0.5 text-xs text-muted">Status penjualan acara</dt>
                        <dd>{result.event.isActive ? <Badge tone="neutral">Aktif</Badge> : <Badge tone="neutral">Ditutup</Badge>}</dd>
                      </div>
                    </dl>

                    <div className="flex flex-col gap-2 p-5 sm:flex-row">
                      <button type="button" onClick={handleCheckIn} disabled={!canCheckIn || checkingIn || !contract} className="btn btn-success flex-1 py-3 text-base">
                        {checkingIn ? <Spinner className="size-5" /> : <ShieldCheck className="size-5" />}
                        {checkingIn ? 'Memproses check-in...' : 'Konfirmasi Check-In'}
                      </button>
                      <button type="button" onClick={resetScanner} className="btn btn-secondary py-3">
                        Scan Berikutnya
                      </button>
                    </div>
                  </div>
                </>
              )}

              {result.status === 'invalid' && (
                <button type="button" onClick={resetScanner} className="btn btn-secondary w-full">
                  Scan Berikutnya
                </button>
              )}

              {checkInMessage && (
                <Alert type={checkInMessage.type}>
                  {checkInMessage.message} {checkInMessage.hash && <TxLink hash={checkInMessage.hash} />}
                </Alert>
              )}
            </div>
          )}
        </div>

        <aside className="card h-fit p-5">
          <h2 className="font-display text-base font-bold">Riwayat sesi ini</h2>
          <p className="mb-4 text-xs text-muted">Check-in yang Anda lakukan sejak halaman dibuka.</p>
          {history.length === 0 ? (
            <p className="rounded-xl bg-paper p-4 text-center text-sm text-muted">Belum ada check-in.</p>
          ) : (
            <ul className="space-y-2">
              {history.map((item) => (
                <li key={item.hash} className="rounded-xl border border-line p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">Tiket #{item.ticketId}</span>
                    <span className="text-xs text-muted">{item.at.toLocaleTimeString('id-ID')}</span>
                  </div>
                  <p className="truncate text-xs text-muted">{item.eventTitle}</p>
                  <p className="mt-1 font-mono text-[11px] text-muted">{shortenAddress(item.owner)}</p>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </div>
  )
}
