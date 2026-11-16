import { Interface, formatEther } from 'ethers'
import { CONTRACT_ABI, SEPOLIA_EXPLORER } from '../config/contract'

const contractInterface = new Interface(CONTRACT_ABI)

export const shortenAddress = (address, chars = 4) =>
  address ? `${address.slice(0, chars + 2)}…${address.slice(-chars)}` : ''

export const txUrl = (hash) => `${SEPOLIA_EXPLORER}/tx/${hash}`
export const addressUrl = (address) => `${SEPOLIA_EXPLORER}/address/${address}`

/** 10000000000000000n -> "0.01" */
export function formatEth(wei) {
  const value = formatEther(wei ?? 0n)
  return value.endsWith('.0') ? value.slice(0, -2) : value
}

/** Tanggal acara disimpan sebagai TEXT (format datetime-local), tampilkan dalam format Indonesia. */
export function formatEventDate(value) {
  if (!value) return 'Tanggal belum ditentukan'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Unix timestamp (detik, bigint/number) -> string lokal */
export function formatTimestamp(seconds) {
  if (!seconds) return '-'
  return new Date(Number(seconds) * 1000).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Ubah struct Event (ethers Result) menjadi object biasa */
export function normalizeEvent(raw) {
  return {
    eventId: Number(raw.eventId),
    organizer: raw.organizer,
    ticketPrice: BigInt(raw.ticketPrice),
    maxTickets: Number(raw.maxTickets),
    ticketsSold: Number(raw.ticketsSold),
    isActive: Boolean(raw.isActive),
    fundsBalance: BigInt(raw.fundsBalance),
  }
}

/** Ubah struct Ticket (ethers Result) menjadi object biasa */
export function normalizeTicket(raw) {
  return {
    ticketId: Number(raw.ticketId),
    eventId: Number(raw.eventId),
    owner: raw.owner,
    isCheckedIn: Boolean(raw.isCheckedIn),
    purchasedAt: Number(raw.purchasedAt),
  }
}

/** Cari event log tertentu (mis. EventCreated) dari receipt transaksi */
export function findEventLog(contract, receipt, eventName) {
  for (const log of receipt?.logs || []) {
    try {
      const parsed = contract.interface.parseLog(log)
      if (parsed && parsed.name === eventName) return parsed
    } catch {
      // log dari contract lain, abaikan
    }
  }
  return null
}

const REVERT_MESSAGES = {
  'Event does not exist': 'Acara tidak ditemukan di blockchain.',
  'Ticket does not exist': 'Tiket tidak ditemukan atau tidak valid.',
  'Ticket already checked in': 'Tiket ini sudah pernah check-in.',
  'Event is not active': 'Penjualan tiket untuk acara ini sedang ditutup.',
  'Event sold out': 'Tiket untuk acara ini sudah habis.',
  'Incorrect ETH amount': 'Jumlah ETH tidak sama dengan harga tiket.',
  'Not the event organizer': 'Wallet ini bukan organizer acara tersebut.',
  'No funds to withdraw': 'Belum ada dana yang bisa ditarik.',
  'Status unchanged': 'Status acara tidak berubah.',
  'Ticket price must be greater than 0': 'Harga tiket harus lebih dari 0.',
  'Max tickets must be greater than 0': 'Jumlah tiket harus lebih dari 0.',
  'ETH transfer failed': 'Transfer ETH ke organizer gagal.',
}

/**
 * Cari revert data (hex) di dalam objek error. Letaknya berbeda tiap wallet/node:
 * MetaMask -> error.data / info.error.data, Ganache -> info.error.data.result, dst.
 */
function findRevertData(value, depth = 0) {
  if (value === null || value === undefined || depth > 6) return null
  if (typeof value === 'string') return /^0x[0-9a-fA-F]{8,}$/.test(value) ? value : null
  if (typeof value !== 'object') return null
  for (const key of ['data', 'result', 'error', 'info', 'cause', 'originalError']) {
    const found = findRevertData(value[key], depth + 1)
    if (found) return found
  }
  return null
}

/** Decode revert menjadi { name, args } memakai ABI BlockTicket (termasuk Error(string) bawaan) */
function decodeRevert(error) {
  if (error?.revert?.name) return error.revert
  const data = findRevertData(error)
  if (!data) return null
  try {
    const parsed = contractInterface.parseError(data)
    return parsed ? { name: parsed.name, args: [...parsed.args] } : null
  } catch {
    return null
  }
}

/** Ubah error ethers / MetaMask / Supabase menjadi pesan yang mudah dibaca */
export function getErrorMessage(error) {
  if (!error) return 'Terjadi kesalahan yang tidak diketahui.'
  if (typeof error === 'string') return error

  const code = error.code ?? error.info?.error?.code
  if (code === 'ACTION_REJECTED' || code === 4001) return 'Permintaan dibatalkan di MetaMask.'
  if (code === -32002) return 'MetaMask sedang menunggu konfirmasi. Buka ekstensi MetaMask Anda.'
  if (code === 'INSUFFICIENT_FUNDS') return 'Saldo Sepolia ETH tidak cukup untuk harga tiket + gas fee.'

  const revert = decodeRevert(error)
  if (revert?.name === 'AccessControlUnauthorizedAccount') {
    return 'Akses ditolak: wallet ini tidak memiliki role yang dibutuhkan.'
  }
  if (revert?.name === 'ReentrancyGuardReentrantCall') return 'Panggilan reentrant ditolak oleh kontrak.'

  const reason = error.reason || (revert?.name === 'Error' ? revert.args?.[0] : null)
  if (reason && typeof reason === 'string') return REVERT_MESSAGES[reason] || reason

  // Transaksi sudah masuk blok tetapi statusnya gagal (receipt.status = 0)
  if (error.code === 'CALL_EXCEPTION' && error.receipt) {
    return 'Transaksi gagal (reverted) di blockchain. Cek detailnya di Etherscan.'
  }

  const nested = error.info?.error?.message || error.error?.message
  if (nested) {
    const match = Object.keys(REVERT_MESSAGES).find((key) => nested.includes(key))
    return match ? REVERT_MESSAGES[match] : nested
  }

  return error.shortMessage || error.message || 'Terjadi kesalahan yang tidak diketahui.'
}

/** Ambil pesan revert mentah (dipakai untuk membedakan tiket tidak ada vs error jaringan) */
export function getRevertReason(error) {
  if (error?.reason) return error.reason
  const revert = decodeRevert(error)
  return revert?.name === 'Error' ? revert.args?.[0] || '' : ''
}
