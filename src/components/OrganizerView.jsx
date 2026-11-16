import { useCallback, useEffect, useMemo, useState } from 'react'
import { parseEther } from 'ethers'
import {
  Banknote,
  CalendarDays,
  CircleCheck,
  Coins,
  Database,
  MapPin,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RefreshCw,
  Store,
  Ticket,
  TriangleAlert,
  Wallet,
} from 'lucide-react'
import { useWeb3 } from '../context/Web3Context'
import { fetchEventsMetadata, fetchLatestMetadataDraft, isSupabaseConfigured, saveEventMetadata } from '../config/supabase'
import { findEventLog, formatEth, formatEventDate, getErrorMessage, normalizeEvent } from '../utils/helpers'
import { Alert, Badge, EmptyState, EventBanner, Modal, SectionHeader, Spinner, StatCard, TxLink } from './ui'

const EMPTY_FORM = {
  title: '',
  description: '',
  location: '',
  eventDate: '',
  bannerUrl: '',
  price: '',
  maxTickets: '',
}

const CREATE_STEPS = [
  { id: 'wallet', label: 'Konfirmasi MetaMask' },
  { id: 'mining', label: 'Transaksi createEvent' },
  { id: 'saving', label: 'Tanda tangan & simpan detail ke Supabase' },
  { id: 'done', label: 'Selesai' },
]

function MetadataFields({ form, onChange, disabled, idPrefix = 'create' }) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-title`} className="label">
          Judul Acara *
        </label>
        <input
          id={`${idPrefix}-title`}
          name="title"
          className="input"
          placeholder="Contoh: Web3 Night Jakarta 2026"
          value={form.title}
          onChange={onChange}
          maxLength={120}
          disabled={disabled}
          required
        />
      </div>
      <div>
        <label htmlFor={`${idPrefix}-description`} className="label">
          Deskripsi
        </label>
        <textarea
          id={`${idPrefix}-description`}
          name="description"
          className="input min-h-24 resize-y"
          placeholder="Ceritakan tentang acara ini"
          value={form.description}
          onChange={onChange}
          maxLength={2000}
          disabled={disabled}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${idPrefix}-location`} className="label">
            Lokasi
          </label>
          <input
            id={`${idPrefix}-location`}
            name="location"
            className="input"
            placeholder="BINUS Anggrek, Jakarta"
            value={form.location}
            onChange={onChange}
            maxLength={160}
            disabled={disabled}
          />
        </div>
        <div>
          <label htmlFor={`${idPrefix}-date`} className="label">
            Tanggal & Waktu
          </label>
          <input
            id={`${idPrefix}-date`}
            name="eventDate"
            type="datetime-local"
            className="input"
            value={form.eventDate}
            onChange={onChange}
            disabled={disabled}
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${idPrefix}-banner`} className="label">
          URL Banner
        </label>
        <input
          id={`${idPrefix}-banner`}
          name="bannerUrl"
          type="url"
          className="input"
          placeholder="https://images.unsplash.com/..."
          value={form.bannerUrl}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
    </>
  )
}

function OrganizerEventRow({ event, pendingAction, onWithdraw, onToggle, onEdit }) {
  const title = event.meta?.title || `Acara #${event.eventId}`
  const percent = Math.min(100, Math.round((event.ticketsSold / event.maxTickets) * 100))
  const isPending = pendingAction?.eventId === event.eventId
  const busy = Boolean(pendingAction)

  return (
    <article className="card p-4 sm:p-5">
      <div className="flex gap-4">
        <EventBanner
          url={event.meta?.banner_url}
          title={title}
          eventId={event.eventId}
          className="hidden size-20 shrink-0 rounded-xl sm:block"
          compact
        />

        <div className="min-w-0 flex-1">
          <div className="mb-1 flex flex-wrap items-center gap-1.5">
            <Badge tone="neutral">#{event.eventId}</Badge>
            {event.isActive ? <Badge tone="success">Penjualan dibuka</Badge> : <Badge tone="warning">Penjualan ditutup</Badge>}
            {!event.meta && (
              <Badge tone="danger" icon={Database}>
                Detail belum ditandatangani
              </Badge>
            )}
          </div>
          <h3 className="truncate font-display text-lg font-bold">{title}</h3>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted">
            <CalendarDays className="size-3.5 shrink-0" />
            <span className="truncate">{formatEventDate(event.meta?.event_date)}</span>
          </p>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted">
            <MapPin className="size-3.5 shrink-0" />
            <span className="truncate">{event.meta?.location || 'Lokasi belum diisi'}</span>
          </p>
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 rounded-xl bg-paper/70 px-4 py-3 text-sm">
        <div className="min-w-0">
          <dt className="text-xs text-muted">Harga</dt>
          <dd className="truncate font-semibold">{formatEth(event.ticketPrice)} ETH</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted">Terjual</dt>
          <dd className="truncate font-semibold">
            {event.ticketsSold}/{event.maxTickets} <span className="text-xs font-normal text-muted">({percent}%)</span>
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-muted">Saldo</dt>
          <dd className="truncate font-semibold text-accent-dark">{formatEth(event.fundsBalance)} ETH</dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => onWithdraw(event)} disabled={busy || event.fundsBalance === 0n} className="btn btn-accent btn-sm">
          {isPending && pendingAction.type === 'withdraw' ? <Spinner className="size-3.5" /> : <Banknote className="size-3.5" />}
          Withdraw
        </button>
        <button type="button" onClick={() => onToggle(event)} disabled={busy} className="btn btn-secondary btn-sm">
          {isPending && pendingAction.type === 'toggle' ? (
            <Spinner className="size-3.5" />
          ) : event.isActive ? (
            <PowerOff className="size-3.5" />
          ) : (
            <Power className="size-3.5" />
          )}
          {event.isActive ? 'Tutup Penjualan' : 'Buka Penjualan'}
        </button>
        <button type="button" onClick={() => onEdit(event)} disabled={busy || !isSupabaseConfigured} className="btn btn-ghost btn-sm">
          <Pencil className="size-3.5" /> {event.meta ? 'Edit Detail' : 'Lengkapi Detail'}
        </button>
      </div>
    </article>
  )
}

export default function OrganizerView() {
  const { account, signer, contract, readContract, isCorrectNetwork, switchToSepolia } = useWeb3()

  const [form, setForm] = useState(EMPTY_FORM)
  const [createStep, setCreateStep] = useState('idle')
  const [createHash, setCreateHash] = useState('')
  const [createResult, setCreateResult] = useState(null)
  const [createError, setCreateError] = useState('')

  const [myEvents, setMyEvents] = useState([])
  const [loading, setLoading] = useState(false)
  const [listError, setListError] = useState('')

  const [pendingAction, setPendingAction] = useState(null)
  const [actionMessage, setActionMessage] = useState(null)

  const [editingEvent, setEditingEvent] = useState(null)
  const [editForm, setEditForm] = useState(EMPTY_FORM)
  const [editSaving, setEditSaving] = useState(false)
  const [editError, setEditError] = useState('')

  const loadMyEvents = useCallback(async () => {
    if (!readContract || !account) return
    setLoading(true)
    setListError('')
    try {
      const raw = await readContract.getEventsByOrganizer(account)
      const list = raw.map(normalizeEvent)
      let metadata = {}
      try {
        metadata = await fetchEventsMetadata(Object.fromEntries(list.map((event) => [event.eventId, event.organizer])))
      } catch (err) {
        setListError(`Detail acara dari Supabase gagal dimuat: ${getErrorMessage(err)}`)
      }
      setMyEvents(list.map((event) => ({ ...event, meta: metadata[event.eventId] || null })).sort((a, b) => b.eventId - a.eventId))
    } catch (err) {
      setListError(getErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [readContract, account])

  useEffect(() => {
    loadMyEvents()
  }, [loadMyEvents])

  const stats = useMemo(() => {
    const ticketsSold = myEvents.reduce((sum, event) => sum + event.ticketsSold, 0)
    const revenue = myEvents.reduce((sum, event) => sum + event.ticketPrice * BigInt(event.ticketsSold), 0n)
    const available = myEvents.reduce((sum, event) => sum + event.fundsBalance, 0n)
    return { ticketsSold, revenue, available, active: myEvents.filter((event) => event.isActive).length }
  }, [myEvents])

  const handleFormChange = (event) => setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }))

  const handleCreate = async (event) => {
    event.preventDefault()
    setCreateError('')
    setCreateResult(null)

    if (!isCorrectNetwork) {
      try {
        await switchToSepolia()
      } catch (err) {
        setCreateError(getErrorMessage(err))
      }
      return
    }
    if (!contract) {
      setCreateError('Kontrak belum siap. Hubungkan wallet dan pastikan alamat kontrak sudah diisi.')
      return
    }
    if (!form.title.trim()) {
      setCreateError('Judul acara wajib diisi.')
      return
    }

    let priceWei
    try {
      priceWei = parseEther(form.price.trim().replace(',', '.'))
    } catch {
      setCreateError('Harga tiket tidak valid. Gunakan format angka, contoh 0.001')
      return
    }
    if (priceWei <= 0n) {
      setCreateError('Harga tiket harus lebih dari 0 ETH.')
      return
    }

    const maxTickets = Number(form.maxTickets)
    if (!Number.isInteger(maxTickets) || maxTickets < 1 || maxTickets > 1000000) {
      setCreateError('Jumlah tiket harus bilangan bulat 1 sampai 1.000.000.')
      return
    }

    setCreateStep('wallet')
    let eventId = null
    let txHash = ''
    try {
      // 1. Transaksi on-chain
      const tx = await contract.createEvent(priceWei, BigInt(maxTickets))
      txHash = tx.hash
      setCreateHash(tx.hash)
      setCreateStep('mining')
      const receipt = await tx.wait()

      // 2. Ambil eventId dari event log EventCreated
      const log = findEventLog(contract, receipt, 'EventCreated')
      if (!log) throw new Error('Event log EventCreated tidak ditemukan pada receipt transaksi.')
      eventId = Number(log.args.eventId)
    } catch (err) {
      setCreateError(getErrorMessage(err))
      setCreateStep('idle')
      return
    }

    // 3. Simpan detail off-chain ke Supabase dengan event_id yang sama
    setCreateStep('saving')
    try {
      if (!isSupabaseConfigured) throw new Error('Supabase belum dikonfigurasi.')
      await saveEventMetadata({ signer, eventId, ...form })
      setCreateResult({ eventId, hash: txHash, metadataSaved: true })
    } catch (err) {
      setCreateResult({ eventId, hash: txHash, metadataSaved: false, metadataError: getErrorMessage(err) })
    }

    setCreateStep('done')
    setForm(EMPTY_FORM)
    loadMyEvents()
  }

  const runEventAction = async (event, type, action, successMessage) => {
    if (!contract) {
      setActionMessage({ type: 'error', message: 'Wallet belum terhubung ke Sepolia.' })
      return
    }
    setPendingAction({ eventId: event.eventId, type })
    setActionMessage(null)
    try {
      const tx = await action()
      setActionMessage({ type: 'info', message: 'Transaksi dikirim, menunggu konfirmasi...', hash: tx.hash })
      await tx.wait()
      setActionMessage({ type: 'success', message: successMessage, hash: tx.hash })
      await loadMyEvents()
    } catch (err) {
      setActionMessage({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setPendingAction(null)
    }
  }

  const handleWithdraw = (event) =>
    runEventAction(
      event,
      'withdraw',
      () => contract.withdrawFunds(event.eventId),
      `${formatEth(event.fundsBalance)} ETH dari acara #${event.eventId} berhasil ditarik ke wallet Anda.`,
    )

  const handleToggle = (event) =>
    runEventAction(
      event,
      'toggle',
      () => contract.setEventActive(event.eventId, !event.isActive),
      `Penjualan tiket acara #${event.eventId} ${event.isActive ? 'ditutup' : 'dibuka kembali'}.`,
    )

  const fillEditForm = (meta) =>
    setEditForm({
      ...EMPTY_FORM,
      title: meta?.title || '',
      description: meta?.description || '',
      location: meta?.location || '',
      eventDate: meta?.event_date || '',
      bannerUrl: meta?.banner_url || '',
    })

  const openEdit = async (event) => {
    setEditingEvent(event)
    setEditError('')
    fillEditForm(event.meta)
    if (!event.meta) {
      // Detail lama belum bertanda tangan: isi form dari versi terakhir agar organizer tinggal menandatangani ulang
      try {
        const draft = await fetchLatestMetadataDraft(event.eventId)
        if (draft) fillEditForm(draft)
      } catch {
        // biarkan form kosong
      }
    }
  }

  const handleSaveMetadata = async (event) => {
    event.preventDefault()
    if (!editForm.title.trim()) {
      setEditError('Judul acara wajib diisi.')
      return
    }
    setEditSaving(true)
    setEditError('')
    try {
      await saveEventMetadata({ signer, eventId: editingEvent.eventId, ...editForm })
      setEditingEvent(null)
      setActionMessage({ type: 'success', message: `Detail acara #${editingEvent.eventId} tersimpan di Supabase.` })
      await loadMyEvents()
    } catch (err) {
      setEditError(getErrorMessage(err))
    } finally {
      setEditSaving(false)
    }
  }

  const creating = createStep === 'wallet' || createStep === 'mining' || createStep === 'saving'
  const activeStepIndex = CREATE_STEPS.findIndex((step) => step.id === createStep)

  return (
    <div>
      <SectionHeader
        eyebrow="Organizer"
        title="Kelola Acara"
        description="Buat acara baru (on-chain + Supabase), pantau penjualan, dan tarik hasil penjualan tiket."
        action={
          <button type="button" onClick={loadMyEvents} className="btn btn-secondary" disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Acara" value={myEvents.length} hint={`${stats.active} sedang dijual`} icon={Store} />
        <StatCard label="Tiket terjual" value={stats.ticketsSold} icon={Ticket} />
        <StatCard label="Total penjualan" value={`${formatEth(stats.revenue)} ETH`} icon={Coins} />
        <StatCard label="Siap ditarik" value={`${formatEth(stats.available)} ETH`} icon={Wallet} />
      </div>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        {/* Form buat acara */}
        <section className="card h-fit p-5 sm:p-6 lg:sticky lg:top-24">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <Plus className="size-5 text-accent" /> Buat Acara Baru
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted">Harga & kuota disimpan di smart contract, detail lainnya di Supabase.</p>

          <form onSubmit={handleCreate} className="space-y-4">
            <MetadataFields form={form} onChange={handleFormChange} disabled={creating} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="create-price" className="label">
                  Harga (ETH) *
                </label>
                <input
                  id="create-price"
                  name="price"
                  inputMode="decimal"
                  className="input font-mono"
                  placeholder="0.001"
                  value={form.price}
                  onChange={handleFormChange}
                  disabled={creating}
                  required
                />
              </div>
              <div>
                <label htmlFor="create-max" className="label">
                  Kuota Tiket *
                </label>
                <input
                  id="create-max"
                  name="maxTickets"
                  type="number"
                  min="1"
                  step="1"
                  className="input font-mono"
                  placeholder="100"
                  value={form.maxTickets}
                  onChange={handleFormChange}
                  disabled={creating}
                  required
                />
              </div>
            </div>

            {createStep !== 'idle' && (
              <ol className="space-y-2 rounded-xl border border-line bg-paper/60 p-3 text-sm">
                {CREATE_STEPS.map((step, index) => {
                  const done = createStep === 'done' || index < activeStepIndex
                  const current = index === activeStepIndex && createStep !== 'done'
                  const metadataFailed =
                    step.id === 'saving' && createStep === 'done' && createResult && !createResult.metadataSaved
                  return (
                    <li key={step.id} className={`flex items-center gap-2 ${done || current ? 'text-ink' : 'text-muted/60'}`}>
                      {metadataFailed ? (
                        <TriangleAlert className="size-4 text-amber-600" />
                      ) : done ? (
                        <CircleCheck className="size-4 text-emerald-600" />
                      ) : current ? (
                        <Spinner className="size-4 text-accent" />
                      ) : (
                        <span className="grid size-4 place-items-center rounded-full border border-current text-[9px]">{index + 1}</span>
                      )}
                      {step.label}
                    </li>
                  )
                })}
                {createHash && (
                  <li className="pt-1 text-xs">
                    <TxLink hash={createHash} />
                  </li>
                )}
              </ol>
            )}

            {createError && <Alert type="error">{createError}</Alert>}

            {createResult && createStep === 'done' && (
              createResult.metadataSaved ? (
                <Alert type="success" title={`Acara #${createResult.eventId} berhasil dibuat`} onClose={() => setCreateStep('idle')}>
                  Tercatat on-chain dan detail tersimpan di Supabase.
                </Alert>
              ) : (
                <Alert type="warning" title={`Acara #${createResult.eventId} dibuat on-chain`} onClose={() => setCreateStep('idle')}>
                  Detail belum tersimpan ke Supabase: {createResult.metadataError} Klik &quot;Lengkapi Detail&quot; pada acara
                  tersebut untuk mencoba lagi.
                </Alert>
              )
            )}

            <button type="submit" className="btn btn-primary w-full" disabled={creating || !account}>
              {creating ? <Spinner /> : <Plus className="size-4" />}
              {creating ? 'Memproses...' : isCorrectNetwork ? 'Buat Acara' : 'Ganti ke Sepolia'}
            </button>
          </form>
        </section>

        {/* Daftar acara milik organizer */}
        <section className="min-w-0">
          <h2 className="mb-4 font-display text-lg font-bold">Acara Saya</h2>

          {actionMessage && (
            <div className="mb-4">
              <Alert type={actionMessage.type} onClose={() => setActionMessage(null)}>
                {actionMessage.message} {actionMessage.hash && <TxLink hash={actionMessage.hash} />}
              </Alert>
            </div>
          )}

          {listError && (
            <div className="mb-4">
              <Alert type="error">{listError}</Alert>
            </div>
          )}

          {loading && myEvents.length === 0 ? (
            <div className="space-y-4">
              {[0, 1].map((key) => (
                <div key={key} className="card h-36 animate-pulse bg-white/60" />
              ))}
            </div>
          ) : myEvents.length === 0 ? (
            <EmptyState icon={Store} title="Belum ada acara" description="Acara yang Anda buat lewat form di samping akan tampil di sini." />
          ) : (
            <div className="space-y-4">
              {myEvents.map((event) => (
                <OrganizerEventRow
                  key={event.eventId}
                  event={event}
                  pendingAction={pendingAction}
                  onWithdraw={handleWithdraw}
                  onToggle={handleToggle}
                  onEdit={openEdit}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <Modal
        open={Boolean(editingEvent)}
        onClose={() => !editSaving && setEditingEvent(null)}
        title={editingEvent ? `Detail Acara #${editingEvent.eventId}` : ''}
        description="Detail disimpan sebagai versi baru bertanda tangan wallet Anda (MetaMask meminta tanda tangan, tanpa gas). Harga & kuota tetap di blockchain."
        footer={
          <>
            <button type="button" onClick={() => setEditingEvent(null)} className="btn btn-secondary" disabled={editSaving}>
              Batal
            </button>
            <button type="submit" form="edit-metadata-form" className="btn btn-primary" disabled={editSaving}>
              {editSaving ? <Spinner /> : <CircleCheck className="size-4" />} Simpan Detail
            </button>
          </>
        }
      >
        <form id="edit-metadata-form" onSubmit={handleSaveMetadata} className="space-y-4">
          <MetadataFields idPrefix="edit" form={editForm} onChange={(event) => setEditForm((prev) => ({ ...prev, [event.target.name]: event.target.value }))} disabled={editSaving} />
          {editError && <Alert type="error">{editError}</Alert>}
        </form>
      </Modal>
    </div>
  )
}
