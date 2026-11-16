import { useCallback, useEffect, useMemo, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  CalendarDays,
  Check,
  CircleCheck,
  Copy,
  LayoutGrid,
  MapPin,
  QrCode,
  RefreshCw,
  Search,
  Ticket,
  Users,
  Wallet,
} from 'lucide-react'
import { useWeb3 } from '../context/Web3Context'
import { fetchEventsMetadata } from '../config/supabase'
import { QR_VALIDITY_MS, createTicketProof } from '../utils/signing'
import {
  findEventLog,
  formatEth,
  formatEventDate,
  formatTimestamp,
  getErrorMessage,
  normalizeEvent,
  normalizeTicket,
  shortenAddress,
} from '../utils/helpers'
import { Alert, Badge, EmptyState, EventBanner, Modal, SectionHeader, Spinner, TxLink } from './ui'

const buildQrPayload = (ticket) =>
  JSON.stringify({ ticketId: ticket.ticketId, eventId: ticket.eventId, owner: ticket.owner })

function EventCard({ event, onBuy, account }) {
  const remaining = event.maxTickets - event.ticketsSold
  const soldOut = remaining <= 0
  const percent = Math.min(100, Math.round((event.ticketsSold / event.maxTickets) * 100))
  const title = event.meta?.title || `Acara #${event.eventId}`
  const isOwnEvent = account && event.organizer.toLowerCase() === account.toLowerCase()

  return (
    <article className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-ink/5">
      <EventBanner url={event.meta?.banner_url} title={title} eventId={event.eventId} className="aspect-[16/9]" />
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral">#{event.eventId}</Badge>
          {soldOut ? <Badge tone="danger">Sold out</Badge> : remaining <= 5 ? <Badge tone="warning">Sisa {remaining}</Badge> : null}
          {isOwnEvent && <Badge tone="accent">Acara Anda</Badge>}
        </div>
        <h3 className="font-display text-lg leading-snug font-bold">{title}</h3>
        {event.meta?.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{event.meta.description}</p>}

        <dl className="mt-4 space-y-1.5 text-sm">
          <div className="flex items-center gap-2 text-muted">
            <CalendarDays className="size-4 shrink-0" />
            <dd className="truncate">{formatEventDate(event.meta?.event_date)}</dd>
          </div>
          <div className="flex items-center gap-2 text-muted">
            <MapPin className="size-4 shrink-0" />
            <dd className="truncate">{event.meta?.location || 'Lokasi belum diisi'}</dd>
          </div>
        </dl>

        <div className="mt-4">
          <div className="mb-1.5 flex justify-between text-xs text-muted">
            <span>
              {event.ticketsSold} / {event.maxTickets} terjual
            </span>
            <span>{percent}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-paper">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>

        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div>
            <p className="text-xs text-muted">Harga</p>
            <p className="font-display text-xl font-bold">
              {formatEth(event.ticketPrice)} <span className="text-sm font-semibold text-muted">ETH</span>
            </p>
          </div>
          <button type="button" onClick={() => onBuy(event)} disabled={soldOut} className="btn btn-accent">
            <Ticket className="size-4" />
            {soldOut ? 'Habis' : 'Beli Tiket'}
          </button>
        </div>
      </div>
    </article>
  )
}

function TicketCard({ ticket, onShowQr }) {
  const title = ticket.meta?.title || `Acara #${ticket.eventId}`
  return (
    <article className="card flex flex-col overflow-hidden md:flex-row">
      <div className="flex min-w-0 flex-1 gap-4 p-5">
        <EventBanner
          url={ticket.meta?.banner_url}
          title={title}
          eventId={ticket.eventId}
          className="hidden size-24 shrink-0 rounded-xl sm:block"
          compact
        />
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <Badge tone="dark">TIKET #{ticket.ticketId}</Badge>
            {ticket.isCheckedIn ? (
              <Badge tone="neutral" icon={Check}>
                Sudah check-in
              </Badge>
            ) : (
              <Badge tone="success" icon={CircleCheck}>
                Valid
              </Badge>
            )}
          </div>
          <h3 className="truncate font-display text-lg font-bold">{title}</h3>
          <div className="mt-2 space-y-1 text-sm text-muted">
            <p className="flex items-center gap-2">
              <CalendarDays className="size-4 shrink-0" />
              <span className="truncate">{formatEventDate(ticket.meta?.event_date)}</span>
            </p>
            <p className="flex items-center gap-2">
              <MapPin className="size-4 shrink-0" />
              <span className="truncate">{ticket.meta?.location || 'Lokasi belum diisi'}</span>
            </p>
          </div>
          <p className="mt-3 text-xs text-muted">
            Dibeli {formatTimestamp(ticket.purchasedAt)}
            {ticket.event && <> · {formatEth(ticket.event.ticketPrice)} ETH</>}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onShowQr(ticket)}
        className={`ticket-stub flex items-center justify-center gap-4 bg-paper/50 p-5 transition hover:bg-paper md:w-44 md:flex-col ${ticket.isCheckedIn ? 'opacity-60' : ''}`}
      >
        <div className="rounded-lg bg-white p-2 shadow-sm">
          <QRCodeSVG value={buildQrPayload(ticket)} size={88} level="M" />
        </div>
        <span className="flex items-center gap-1 text-xs font-semibold text-muted">
          <QrCode className="size-3.5" /> Perbesar QR
        </span>
      </button>
    </article>
  )
}

export default function AttendeeView() {
  const { account, signer, contract, readContract, isCorrectNetwork, connectWallet, switchToSepolia, isConnecting } = useWeb3()

  const [tab, setTab] = useState('catalog')
  const [search, setSearch] = useState('')

  const [events, setEvents] = useState([])
  const [eventsLoading, setEventsLoading] = useState(false)
  const [eventsError, setEventsError] = useState('')
  const [metaWarning, setMetaWarning] = useState('')

  const [tickets, setTickets] = useState([])
  const [ticketsLoading, setTicketsLoading] = useState(false)
  const [ticketsError, setTicketsError] = useState('')

  const [selectedEvent, setSelectedEvent] = useState(null)
  const [buyStep, setBuyStep] = useState('idle') // idle | wallet | mining | done
  const [buyHash, setBuyHash] = useState('')
  const [buyError, setBuyError] = useState('')
  const [purchasedTicketId, setPurchasedTicketId] = useState(null)

  const [qrTicket, setQrTicket] = useState(null)
  const [copied, setCopied] = useState(false)
  // QR check-in bertanda tangan: membuktikan pembawa QR memegang wallet pemilik tiket
  const [proof, setProof] = useState(null)
  const [proofLoading, setProofLoading] = useState(false)
  const [proofError, setProofError] = useState('')
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!proof) return undefined
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [proof])

  const loadEvents = useCallback(async () => {
    if (!readContract) return
    setEventsLoading(true)
    setEventsError('')
    try {
      const raw = await readContract.getAllEvents()
      const activeEvents = raw.map(normalizeEvent).filter((event) => event.isActive)

      let metadata = {}
      try {
        metadata = await fetchEventsMetadata(Object.fromEntries(activeEvents.map((event) => [event.eventId, event.organizer])))
        setMetaWarning('')
      } catch (err) {
        setMetaWarning(`Detail acara dari Supabase gagal dimuat: ${getErrorMessage(err)}`)
      }

      setEvents(
        activeEvents
          .map((event) => ({ ...event, meta: metadata[event.eventId] || null }))
          .sort((a, b) => b.eventId - a.eventId),
      )
    } catch (err) {
      setEventsError(getErrorMessage(err))
    } finally {
      setEventsLoading(false)
    }
  }, [readContract])

  const loadTickets = useCallback(async () => {
    if (!readContract || !account) {
      setTickets([])
      return
    }
    setTicketsLoading(true)
    setTicketsError('')
    try {
      const raw = await readContract.getTicketsByOwner(account)
      const owned = raw.map(normalizeTicket)
      const eventIds = [...new Set(owned.map((ticket) => ticket.eventId))]

      const onchainEvents = await Promise.all(eventIds.map((eventId) => readContract.getEventDetails(eventId)))
      const eventMap = Object.fromEntries(onchainEvents.map((raw) => normalizeEvent(raw)).map((event) => [event.eventId, event]))
      const metadata = await fetchEventsMetadata(
        Object.fromEntries(Object.values(eventMap).map((event) => [event.eventId, event.organizer])),
      ).catch(() => ({}))

      setTickets(
        owned
          .map((ticket) => ({ ...ticket, event: eventMap[ticket.eventId], meta: metadata[ticket.eventId] || null }))
          .sort((a, b) => b.ticketId - a.ticketId),
      )
    } catch (err) {
      setTicketsError(getErrorMessage(err))
    } finally {
      setTicketsLoading(false)
    }
  }, [readContract, account])

  useEffect(() => {
    loadEvents()
  }, [loadEvents])

  useEffect(() => {
    loadTickets()
  }, [loadTickets])

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return events
    return events.filter((event) =>
      [event.meta?.title, event.meta?.location, event.meta?.description, `#${event.eventId}`]
        .filter(Boolean)
        .some((field) => field.toLowerCase().includes(query)),
    )
  }, [events, search])

  const validTicketCount = tickets.filter((ticket) => !ticket.isCheckedIn).length

  const openBuyModal = (event) => {
    setSelectedEvent(event)
    setBuyStep('idle')
    setBuyHash('')
    setBuyError('')
    setPurchasedTicketId(null)
  }

  const closeBuyModal = () => {
    if (buyStep === 'wallet' || buyStep === 'mining') return
    setSelectedEvent(null)
  }

  // Data acara di modal diambil dari daftar terbaru, jadi sisa kuota ikut ter-update setelah pembelian
  const modalEvent = selectedEvent
    ? events.find((event) => event.eventId === selectedEvent.eventId) || selectedEvent
    : null

  const handleBuy = async () => {
    if (!selectedEvent) return
    if (!account) {
      await connectWallet()
      return
    }
    if (!isCorrectNetwork) {
      try {
        await switchToSepolia()
      } catch (err) {
        setBuyError(getErrorMessage(err))
      }
      return
    }
    if (!contract) {
      setBuyError('Kontrak belum siap. Pastikan alamat kontrak sudah diisi di .env.')
      return
    }

    setBuyError('')
    setBuyStep('wallet')
    try {
      const tx = await contract.buyTicket(selectedEvent.eventId, { value: selectedEvent.ticketPrice })
      setBuyHash(tx.hash)
      setBuyStep('mining')
      const receipt = await tx.wait()
      const log = findEventLog(contract, receipt, 'TicketPurchased')
      setPurchasedTicketId(log ? Number(log.args.ticketId) : null)
      setBuyStep('done')
      loadEvents()
      loadTickets()
    } catch (err) {
      setBuyError(getErrorMessage(err))
      setBuyStep('idle')
    }
  }

  const openQr = (ticket) => {
    setQrTicket(ticket)
    setProof(null)
    setProofError('')
  }

  const signProof = async () => {
    if (!signer || !qrTicket) return
    setProofLoading(true)
    setProofError('')
    try {
      const signed = await createTicketProof(signer, qrTicket)
      setNow(Date.now())
      setProof(signed)
    } catch (err) {
      setProofError(getErrorMessage(err))
    } finally {
      setProofLoading(false)
    }
  }

  const secondsLeft = proof ? Math.max(0, Math.ceil((proof.ts + QR_VALIDITY_MS - now) / 1000)) : 0
  const proofActive = secondsLeft > 0
  const qrValue = qrTicket ? (proofActive ? JSON.stringify(proof) : buildQrPayload(qrTicket)) : ''

  const copyQrPayload = async () => {
    if (!qrTicket) return
    try {
      await navigator.clipboard.writeText(qrValue)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }

  const buyButtonLabel = !account
    ? 'Connect Wallet'
    : !isCorrectNetwork
      ? 'Ganti ke Sepolia'
      : buyStep === 'wallet'
        ? 'Konfirmasi di MetaMask...'
        : buyStep === 'mining'
          ? 'Menunggu konfirmasi blok...'
          : `Bayar ${selectedEvent ? formatEth(selectedEvent.ticketPrice) : ''} ETH`

  return (
    <div>
      <SectionHeader
        eyebrow="Attendee"
        title={tab === 'catalog' ? 'Jelajahi Acara' : 'Tiket Saya'}
        description={
          tab === 'catalog'
            ? 'Data harga & kuota dibaca langsung dari smart contract, detail acara dari Supabase.'
            : 'Tunjukkan QR code ke petugas check-in saat tiba di lokasi acara.'
        }
        action={
          <button
            type="button"
            onClick={tab === 'catalog' ? loadEvents : loadTickets}
            className="btn btn-secondary"
            disabled={eventsLoading || ticketsLoading}
          >
            <RefreshCw className={`size-4 ${eventsLoading || ticketsLoading ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
        }
      />

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl border border-line bg-white p-1">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`btn btn-sm ${tab === 'catalog' ? 'btn-primary' : 'btn-ghost'}`}
          >
            <LayoutGrid className="size-3.5" /> Katalog
            <span className={`rounded-md px-1.5 font-mono ${tab === 'catalog' ? 'bg-white/15' : 'bg-paper'}`}>{events.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('tickets')}
            className={`btn btn-sm ${tab === 'tickets' ? 'btn-primary' : 'btn-ghost'}`}
          >
            <Ticket className="size-3.5" /> Tiket Saya
            {account && (
              <span className={`rounded-md px-1.5 font-mono ${tab === 'tickets' ? 'bg-white/15' : 'bg-paper'}`}>{validTicketCount}</span>
            )}
          </button>
        </div>

        {tab === 'catalog' && (
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              className="input pl-9"
              placeholder="Cari judul, lokasi, atau #id"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        )}
      </div>

      {tab === 'catalog' && (
        <>
          {metaWarning && (
            <div className="mb-4">
              <Alert type="warning">{metaWarning}</Alert>
            </div>
          )}
          {eventsError && (
            <div className="mb-4">
              <Alert type="error" title="Gagal membaca data dari blockchain">
                {eventsError}
              </Alert>
            </div>
          )}

          {eventsLoading && events.length === 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {[0, 1, 2].map((key) => (
                <div key={key} className="card h-96 animate-pulse bg-white/60" />
              ))}
            </div>
          ) : filteredEvents.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={search ? 'Tidak ada acara yang cocok' : 'Belum ada acara aktif'}
              description={
                search
                  ? 'Coba kata kunci lain.'
                  : 'Acara yang dibuat Organizer akan muncul di sini setelah transaksi createEvent terkonfirmasi.'
              }
            />
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredEvents.map((event) => (
                <EventCard key={event.eventId} event={event} onBuy={openBuyModal} account={account} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'tickets' && (
        <>
          {!account ? (
            <EmptyState
              icon={Wallet}
              title="Hubungkan wallet Anda"
              description="Tiket tersimpan on-chain di alamat wallet. Hubungkan MetaMask untuk melihat tiket milik Anda."
              action={
                <button type="button" onClick={connectWallet} disabled={isConnecting} className="btn btn-primary">
                  {isConnecting ? <Spinner /> : <Wallet className="size-4" />} Connect Wallet
                </button>
              }
            />
          ) : ticketsError ? (
            <Alert type="error" title="Gagal memuat tiket">
              {ticketsError}
            </Alert>
          ) : ticketsLoading && tickets.length === 0 ? (
            <div className="space-y-4">
              {[0, 1].map((key) => (
                <div key={key} className="card h-40 animate-pulse bg-white/60" />
              ))}
            </div>
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={Ticket}
              title="Belum punya tiket"
              description="Beli tiket dari katalog acara. Tiket akan tercatat di blockchain atas nama wallet Anda."
              action={
                <button type="button" onClick={() => setTab('catalog')} className="btn btn-accent">
                  <LayoutGrid className="size-4" /> Lihat Katalog
                </button>
              }
            />
          ) : (
            <div className="space-y-4">
              {tickets.map((ticket) => (
                <TicketCard key={ticket.ticketId} ticket={ticket} onShowQr={openQr} />
              ))}
            </div>
          )}
        </>
      )}

      {/* Modal beli tiket */}
      <Modal
        open={Boolean(selectedEvent)}
        onClose={closeBuyModal}
        title={buyStep === 'done' ? 'Tiket berhasil dibeli' : 'Konfirmasi Pembelian'}
        description={buyStep === 'done' ? 'Transaksi sudah tercatat di blockchain Sepolia.' : 'Pembayaran memakai Sepolia ETH dari wallet Anda.'}
        footer={
          buyStep === 'done' ? (
            <>
              <button type="button" onClick={closeBuyModal} className="btn btn-secondary">
                Tutup
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedEvent(null)
                  setTab('tickets')
                }}
                className="btn btn-primary"
              >
                <QrCode className="size-4" /> Lihat Tiket Saya
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={closeBuyModal} className="btn btn-secondary" disabled={buyStep !== 'idle'}>
                Batal
              </button>
              <button type="button" onClick={handleBuy} className="btn btn-accent" disabled={buyStep !== 'idle' || isConnecting}>
                {buyStep !== 'idle' ? <Spinner /> : <Wallet className="size-4" />}
                {buyButtonLabel}
              </button>
            </>
          )
        }
      >
        {modalEvent && (
          <div className="space-y-4">
            <div className="flex gap-4">
              <EventBanner
                url={modalEvent.meta?.banner_url}
                title={modalEvent.meta?.title || ''}
                eventId={modalEvent.eventId}
                className="size-20 shrink-0 rounded-xl"
                compact
              />
              <div className="min-w-0">
                <p className="font-display text-lg font-bold">{modalEvent.meta?.title || `Acara #${modalEvent.eventId}`}</p>
                <p className="text-sm text-muted">{formatEventDate(modalEvent.meta?.event_date)}</p>
                <p className="text-sm text-muted">{modalEvent.meta?.location || 'Lokasi belum diisi'}</p>
              </div>
            </div>

            <dl className="divide-y divide-line rounded-xl border border-line text-sm">
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted">Harga tiket</dt>
                <dd className="font-semibold">{formatEth(modalEvent.ticketPrice)} ETH</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted">Sisa kuota</dt>
                <dd className="flex items-center gap-1 font-semibold">
                  <Users className="size-3.5 text-muted" />
                  {modalEvent.maxTickets - modalEvent.ticketsSold} / {modalEvent.maxTickets}
                </dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted">Organizer</dt>
                <dd className="font-mono text-xs">{shortenAddress(modalEvent.organizer)}</dd>
              </div>
              <div className="flex justify-between px-4 py-2.5">
                <dt className="text-muted">Pemilik tiket</dt>
                <dd className="font-mono text-xs">{account ? shortenAddress(account) : 'Wallet belum terhubung'}</dd>
              </div>
            </dl>

            {buyStep === 'mining' && (
              <Alert type="info" title="Transaksi terkirim">
                Menunggu transaksi masuk ke blok. <TxLink hash={buyHash} />
              </Alert>
            )}

            {buyStep === 'done' && (
              <Alert type="success" title={purchasedTicketId ? `Tiket #${purchasedTicketId} milik Anda` : 'Pembelian berhasil'}>
                <TxLink hash={buyHash} />
              </Alert>
            )}

            {buyError && <Alert type="error">{buyError}</Alert>}

            {buyStep === 'idle' && (
              <p className="text-xs text-muted">
                Nilai yang dikirim harus sama persis dengan harga tiket. Gas fee ditanggung pembeli dan tampil di MetaMask.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Modal QR tiket */}
      <Modal
        open={Boolean(qrTicket)}
        onClose={() => setQrTicket(null)}
        title={qrTicket ? `Tiket #${qrTicket.ticketId}` : ''}
        description={qrTicket?.meta?.title || (qrTicket ? `Acara #${qrTicket.eventId}` : '')}
        size="sm"
      >
        {qrTicket && (
          <div className="flex flex-col items-center text-center">
            <div className="relative rounded-2xl border border-line bg-white p-4">
              <div className={!proofActive || qrTicket.isCheckedIn ? 'opacity-25 blur-[3px]' : ''}>
                <QRCodeSVG value={qrValue} size={232} level="L" marginSize={1} />
              </div>
              {!proofActive && !qrTicket.isCheckedIn && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-6">
                  <button type="button" onClick={signProof} disabled={proofLoading || !signer} className="btn btn-primary">
                    {proofLoading ? <Spinner /> : <QrCode className="size-4" />}
                    {proof ? 'Perbarui QR' : 'Buat QR Check-in'}
                  </button>
                  <span className="text-xs text-muted">Tanda tangan MetaMask, tanpa gas</span>
                </div>
              )}
            </div>
            <div className="mt-4">
              {qrTicket.isCheckedIn ? (
                <Badge tone="neutral" icon={Check}>
                  Tiket sudah dipakai untuk check-in
                </Badge>
              ) : proofActive ? (
                <Badge tone="success" icon={CircleCheck}>
                  Siap dipindai · berlaku {secondsLeft} detik
                </Badge>
              ) : (
                <Badge tone="warning">{proof ? 'QR kedaluwarsa, perbarui untuk check-in' : 'QR belum ditandatangani'}</Badge>
              )}
            </div>
            {proofError && (
              <div className="mt-3 w-full">
                <Alert type="error">{proofError}</Alert>
              </div>
            )}
            <p className="mt-3 text-xs text-muted">
              QR ditandatangani wallet Anda dan hanya berlaku {QR_VALIDITY_MS / 60000} menit, sehingga screenshot QR tidak bisa
              dipakai orang lain untuk masuk.
            </p>
            <div className="mt-4 w-full rounded-xl bg-paper p-3 text-left">
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold tracking-wide text-muted uppercase">Isi QR (JSON)</span>
                <button type="button" onClick={copyQrPayload} className="flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
                  {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
                  {copied ? 'Tersalin' : 'Salin'}
                </button>
              </div>
              <code className="block font-mono text-xs break-all">{qrValue}</code>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
