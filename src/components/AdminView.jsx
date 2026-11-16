import { useCallback, useEffect, useState } from 'react'
import { getAddress, isAddress } from 'ethers'
import { Pencil, RefreshCw, ScanLine, ShieldCheck, Store, UserMinus, UserPlus, Users } from 'lucide-react'
import { useWeb3 } from '../context/Web3Context'
import { CONTRACT_DEPLOY_BLOCK, ROLES, ROLE_LABELS } from '../config/contract'
import { addressUrl, getErrorMessage, shortenAddress } from '../utils/helpers'
import { Alert, Badge, SectionHeader, Spinner, TxLink } from './ui'

const MANAGEABLE_ROLES = [
  { key: 'ORGANIZER_ROLE', hash: ROLES.ORGANIZER_ROLE, label: 'Organizer', description: 'Membuat acara & menarik dana', icon: Store },
  { key: 'STAFF_ROLE', hash: ROLES.STAFF_ROLE, label: 'Check-in Staff', description: 'Verifikasi & check-in tiket', icon: ScanLine },
]

export default function AdminView() {
  const { account, contract, readContract, refreshRoles } = useWeb3()

  const [address, setAddress] = useState('')
  const [roleKey, setRoleKey] = useState('ORGANIZER_ROLE')
  const [lookup, setLookup] = useState(null) // { address, isOrganizer, isStaff, isAdmin }
  const [lookupLoading, setLookupLoading] = useState(false)

  const [pending, setPending] = useState(null) // 'grant' | 'revoke' | `revoke:${role}:${addr}`
  const [message, setMessage] = useState(null)

  const [members, setMembers] = useState({ ORGANIZER_ROLE: [], STAFF_ROLE: [] })
  const [membersLoading, setMembersLoading] = useState(false)
  const [membersError, setMembersError] = useState('')

  const selectedRole = MANAGEABLE_ROLES.find((role) => role.key === roleKey)
  const trimmedAddress = address.trim()
  const addressValid = isAddress(trimmedAddress)

  const lookupAddress = useCallback(
    async (target) => {
      if (!readContract || !isAddress(target)) {
        setLookup(null)
        return
      }
      setLookupLoading(true)
      try {
        const checksum = getAddress(target)
        const [isAdmin, isOrganizer, isStaff] = await Promise.all([
          readContract.hasRole(ROLES.DEFAULT_ADMIN_ROLE, checksum),
          readContract.hasRole(ROLES.ORGANIZER_ROLE, checksum),
          readContract.hasRole(ROLES.STAFF_ROLE, checksum),
        ])
        setLookup({ address: checksum, isAdmin, isOrganizer, isStaff })
      } catch {
        setLookup(null)
      } finally {
        setLookupLoading(false)
      }
    },
    [readContract],
  )

  // Cek role alamat secara otomatis saat input valid (debounce 400 ms)
  useEffect(() => {
    if (!addressValid) return undefined
    const timer = setTimeout(() => lookupAddress(trimmedAddress), 400)
    return () => clearTimeout(timer)
  }, [trimmedAddress, addressValid, lookupAddress])

  // Hanya tampilkan hasil lookup yang sesuai dengan alamat di input saat ini
  const currentLookup =
    lookup && addressValid && lookup.address.toLowerCase() === trimmedAddress.toLowerCase() ? lookup : null

  // Rekonstruksi daftar pemegang role dari event RoleGranted / RoleRevoked
  const loadMembers = useCallback(async () => {
    if (!readContract) return
    setMembersLoading(true)
    setMembersError('')
    try {
      const [granted, revoked] = await Promise.all([
        readContract.queryFilter(readContract.filters.RoleGranted(), CONTRACT_DEPLOY_BLOCK, 'latest'),
        readContract.queryFilter(readContract.filters.RoleRevoked(), CONTRACT_DEPLOY_BLOCK, 'latest'),
      ])

      const logs = [
        ...granted.map((log) => ({ log, granted: true })),
        ...revoked.map((log) => ({ log, granted: false })),
      ].sort((a, b) => a.log.blockNumber - b.log.blockNumber || a.log.index - b.log.index)

      const state = { [ROLES.ORGANIZER_ROLE]: new Map(), [ROLES.STAFF_ROLE]: new Map() }
      for (const { log, granted: isGrant } of logs) {
        const [role, member] = log.args
        if (!state[role]) continue
        if (isGrant) state[role].set(getAddress(member), log.blockNumber)
        else state[role].delete(getAddress(member))
      }

      setMembers({
        ORGANIZER_ROLE: [...state[ROLES.ORGANIZER_ROLE].keys()],
        STAFF_ROLE: [...state[ROLES.STAFF_ROLE].keys()],
      })
    } catch (err) {
      setMembersError(
        `Riwayat role tidak dapat dibaca (${getErrorMessage(err)}). Isi VITE_CONTRACT_DEPLOY_BLOCK dengan nomor block deploy agar rentang query lebih kecil.`,
      )
    } finally {
      setMembersLoading(false)
    }
  }, [readContract])

  useEffect(() => {
    loadMembers()
  }, [loadMembers])

  const sendRoleTx = async ({ type, roleHash, roleLabel, target, pendingKey }) => {
    if (!contract) {
      setMessage({ type: 'error', message: 'Wallet belum terhubung ke Sepolia.' })
      return
    }
    setPending(pendingKey)
    setMessage(null)
    try {
      const checksum = getAddress(target)
      const alreadyHasRole = await readContract.hasRole(roleHash, checksum)
      if (type === 'grant' && alreadyHasRole) {
        setMessage({ type: 'info', message: `${shortenAddress(checksum)} sudah memiliki role ${roleLabel}.` })
        return
      }
      if (type === 'revoke' && !alreadyHasRole) {
        setMessage({ type: 'info', message: `${shortenAddress(checksum)} tidak memiliki role ${roleLabel}.` })
        return
      }

      const tx = type === 'grant' ? await contract.grantRole(roleHash, checksum) : await contract.revokeRole(roleHash, checksum)
      setMessage({ type: 'info', message: 'Transaksi dikirim, menunggu konfirmasi...', hash: tx.hash })
      await tx.wait()

      setMessage({
        type: 'success',
        message:
          type === 'grant'
            ? `Role ${roleLabel} diberikan ke ${shortenAddress(checksum)}.`
            : `Role ${roleLabel} dicabut dari ${shortenAddress(checksum)}.`,
        hash: tx.hash,
      })

      if (account && checksum.toLowerCase() === account.toLowerCase()) refreshRoles()
      lookupAddress(checksum)
      loadMembers()
    } catch (err) {
      setMessage({ type: 'error', message: getErrorMessage(err) })
    } finally {
      setPending(null)
    }
  }

  const handleSubmit = (type) => {
    if (!addressValid) {
      setMessage({ type: 'error', message: 'Alamat wallet tidak valid.' })
      return
    }
    sendRoleTx({ type, roleHash: selectedRole.hash, roleLabel: selectedRole.label, target: trimmedAddress, pendingKey: type })
  }

  const busy = Boolean(pending)

  return (
    <div>
      <SectionHeader
        eyebrow="Admin"
        title="Manajemen Role"
        description="Berikan atau cabut ORGANIZER_ROLE dan STAFF_ROLE. Setiap perubahan adalah transaksi grantRole / revokeRole di smart contract."
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)]">
        <section className="card h-fit p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-display text-lg font-bold">
            <ShieldCheck className="size-5 text-accent" /> Atur Role Wallet
          </h2>
          <p className="mt-1 mb-5 text-sm text-muted">Hanya wallet dengan DEFAULT_ADMIN_ROLE yang bisa melakukan ini.</p>

          <div className="space-y-5">
            <div>
              <label htmlFor="role-address" className="label">
                Alamat Wallet
              </label>
              <input
                id="role-address"
                className={`input font-mono ${trimmedAddress && !addressValid ? 'border-red-400 focus:border-red-500 focus:ring-red-100' : ''}`}
                placeholder="0x..."
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              {trimmedAddress && !addressValid && <p className="mt-1.5 text-xs text-red-600">Format alamat Ethereum tidak valid.</p>}

              {addressValid && (
                <div className="mt-2 flex min-h-6 flex-wrap items-center gap-1.5 text-xs text-muted">
                  {lookupLoading ? (
                    <>
                      <Spinner className="size-3.5" /> Mengecek role...
                    </>
                  ) : currentLookup ? (
                    <>
                      <span>Role saat ini:</span>
                      {currentLookup.isAdmin && <Badge tone="dark">Admin</Badge>}
                      {currentLookup.isOrganizer && <Badge tone="accent">Organizer</Badge>}
                      {currentLookup.isStaff && <Badge tone="success">Staff</Badge>}
                      {!currentLookup.isAdmin && !currentLookup.isOrganizer && !currentLookup.isStaff && <Badge tone="neutral">Attendee saja</Badge>}
                    </>
                  ) : null}
                </div>
              )}
            </div>

            <div>
              <span className="label">Role</span>
              <div className="grid gap-2 sm:grid-cols-2">
                {MANAGEABLE_ROLES.map((role) => {
                  const Icon = role.icon
                  const active = role.key === roleKey
                  return (
                    <button
                      key={role.key}
                      type="button"
                      onClick={() => setRoleKey(role.key)}
                      className={`rounded-xl border p-3 text-left transition ${
                        active ? 'border-ink bg-ink text-white' : 'border-line bg-white hover:border-ink/30'
                      }`}
                    >
                      <Icon className={`mb-2 size-5 ${active ? 'text-accent' : 'text-muted'}`} />
                      <p className="text-sm font-semibold">{role.label}</p>
                      <p className={`text-xs ${active ? 'text-white/70' : 'text-muted'}`}>{role.description}</p>
                      <p className={`mt-1.5 font-mono text-[10px] ${active ? 'text-white/50' : 'text-muted/70'}`}>{role.key}</p>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => handleSubmit('grant')} disabled={busy || !addressValid} className="btn btn-primary">
                {pending === 'grant' ? <Spinner /> : <UserPlus className="size-4" />} Grant
              </button>
              <button type="button" onClick={() => handleSubmit('revoke')} disabled={busy || !addressValid} className="btn btn-danger">
                {pending === 'revoke' ? <Spinner /> : <UserMinus className="size-4" />} Revoke
              </button>
            </div>

            {message && (
              <Alert type={message.type} onClose={() => setMessage(null)}>
                {message.message} {message.hash && <TxLink hash={message.hash} />}
              </Alert>
            )}
          </div>
        </section>

        <section className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold">
              <Users className="size-5" /> Pemegang Role
            </h2>
            <button type="button" onClick={loadMembers} className="btn btn-secondary btn-sm" disabled={membersLoading}>
              <RefreshCw className={`size-3.5 ${membersLoading ? 'animate-spin' : ''}`} /> Muat Ulang
            </button>
          </div>

          {membersError && (
            <div className="mb-4">
              <Alert type="warning">{membersError}</Alert>
            </div>
          )}

          <div className="grid gap-4 xl:grid-cols-2">
            {MANAGEABLE_ROLES.map((role) => {
              const Icon = role.icon
              const list = members[role.key]
              return (
                <div key={role.key} className="card overflow-hidden">
                  <div className="flex items-center justify-between border-b border-line px-4 py-3">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      <Icon className="size-4 text-muted" /> {ROLE_LABELS[role.hash]}
                    </p>
                    <Badge tone="neutral">{list.length}</Badge>
                  </div>
                  {membersLoading && list.length === 0 ? (
                    <div className="flex items-center gap-2 p-4 text-sm text-muted">
                      <Spinner /> Membaca event log...
                    </div>
                  ) : list.length === 0 ? (
                    <p className="p-4 text-sm text-muted">Belum ada wallet dengan role ini.</p>
                  ) : (
                    <ul className="divide-y divide-line">
                      {list.map((member) => {
                        const pendingKey = `revoke:${role.key}:${member}`
                        return (
                          <li key={member} className="flex items-center justify-between gap-2 px-4 py-2.5">
                            <a href={addressUrl(member)} target="_blank" rel="noreferrer" className="min-w-0 truncate font-mono text-xs hover:underline">
                              {shortenAddress(member, 6)}
                              {account && member.toLowerCase() === account.toLowerCase() && <span className="ml-1.5 font-sans text-muted">(Anda)</span>}
                            </a>
                            <div className="flex shrink-0 gap-1">
                              <button
                                type="button"
                                onClick={() => setAddress(member)}
                                className="btn btn-ghost btn-sm"
                                title="Isi ke form"
                                aria-label="Isi ke form"
                              >
                                <Pencil className="size-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  sendRoleTx({ type: 'revoke', roleHash: role.hash, roleLabel: role.label, target: member, pendingKey })
                                }
                                disabled={busy}
                                className="btn btn-ghost btn-sm text-red-600 hover:bg-red-50 hover:text-red-700"
                              >
                                {pending === pendingKey ? <Spinner className="size-3.5" /> : <UserMinus className="size-3.5" />}
                                Cabut
                              </button>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
