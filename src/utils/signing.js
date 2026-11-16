import { getAddress, verifyMessage } from 'ethers'
import { CONTRACT_ADDRESS, SEPOLIA_CHAIN_ID, isContractConfigured } from '../config/contract'

/**
 * Tanda tangan wallet (EIP-191 personal_sign) untuk data off-chain.
 * Database Supabase bisa ditulis siapa pun (tanpa login), jadi keaslian data dibuktikan di sini:
 * frontend hanya mempercayai data yang ditandatangani wallet pemiliknya.
 */

/** QR check-in berlaku 2 menit sejak ditandatangani */
export const QR_VALIDITY_MS = 120_000
/** Toleransi jam perangkat yang lebih cepat */
const CLOCK_SKEW_MS = 30_000

const contractLabel = () => (isContractConfigured ? getAddress(CONTRACT_ADDRESS) : CONTRACT_ADDRESS)
const text = (value) => (value === null || value === undefined ? '' : String(value).trim())

function recoverSigner(message, signature) {
  try {
    return verifyMessage(message, signature).toLowerCase()
  } catch {
    return null
  }
}

// ---------------------------------------------------------------------------
// Detail acara (events_metadata)
// ---------------------------------------------------------------------------

/** Rapikan isian form menjadi kolom tabel events_metadata */
export function normalizeEventMetadata({ title, description, location, eventDate, bannerUrl }) {
  return {
    title: text(title),
    description: text(description) || null,
    location: text(location) || null,
    event_date: text(eventDate) || null,
    banner_url: text(bannerUrl) || null,
  }
}

export function eventMetadataMessage(eventId, meta, signedAt) {
  return [
    'BlockTicket - Detail Acara',
    `Contract: ${contractLabel()}`,
    `Chain ID: ${SEPOLIA_CHAIN_ID}`,
    `Event ID: ${eventId}`,
    `Judul: ${text(meta.title)}`,
    `Deskripsi: ${text(meta.description)}`,
    `Lokasi: ${text(meta.location)}`,
    `Tanggal: ${text(meta.event_date)}`,
    `Banner: ${text(meta.banner_url)}`,
    `Ditandatangani: ${signedAt}`,
  ].join('\n')
}

/** true jika baris metadata ditandatangani oleh organizer acara (alamat dari smart contract) */
export function isValidEventMetadata(row, organizer) {
  if (!row?.signature || !row?.signer || !row?.signed_at || !organizer) return false
  const expected = organizer.toLowerCase()
  if (row.signer !== expected) return false
  return recoverSigner(eventMetadataMessage(row.event_id, row, row.signed_at), row.signature) === expected
}

// ---------------------------------------------------------------------------
// Profil (users)
// ---------------------------------------------------------------------------

export function profileMessage(walletAddress, name, signedAt) {
  return [
    'BlockTicket - Profil',
    `Wallet: ${walletAddress.toLowerCase()}`,
    `Nama: ${text(name)}`,
    `Ditandatangani: ${signedAt}`,
  ].join('\n')
}

export function isValidProfile(row) {
  if (!row?.wallet_address || !row?.signature || !row?.signed_at) return false
  const wallet = row.wallet_address.toLowerCase()
  return recoverSigner(profileMessage(wallet, row.name, row.signed_at), row.signature) === wallet
}

// ---------------------------------------------------------------------------
// QR check-in (bukti kepemilikan tiket)
// ---------------------------------------------------------------------------

export function ticketProofMessage({ ticketId, eventId, owner }, ts) {
  return [
    'BlockTicket - Bukti Tiket',
    `Contract: ${contractLabel()}`,
    `Chain ID: ${SEPOLIA_CHAIN_ID}`,
    `Ticket ID: ${ticketId}`,
    `Event ID: ${eventId}`,
    `Owner: ${getAddress(owner)}`,
    `Waktu: ${ts}`,
  ].join('\n')
}

/** Pemilik tiket menandatangani bukti kepemilikan; hasilnya menjadi isi QR */
export async function createTicketProof(signer, ticket) {
  const ts = Date.now()
  const sig = await signer.signMessage(ticketProofMessage(ticket, ts))
  return { ticketId: ticket.ticketId, eventId: ticket.eventId, owner: getAddress(ticket.owner), ts, sig }
}

/**
 * Verifikasi QR terhadap data on-chain.
 * @returns {{ ok: boolean, reason: string }}
 */
export function verifyTicketProof(proof, onchainTicket, now = Date.now()) {
  if (!proof?.sig || !proof?.ts) {
    return { ok: false, reason: 'missing' }
  }
  const ts = Number(proof.ts)
  if (!Number.isFinite(ts) || ts > now + CLOCK_SKEW_MS) return { ok: false, reason: 'invalid' }
  if (now - ts > QR_VALIDITY_MS) return { ok: false, reason: 'expired' }

  const message = ticketProofMessage(
    { ticketId: onchainTicket.ticketId, eventId: onchainTicket.eventId, owner: onchainTicket.owner },
    ts,
  )
  const recovered = recoverSigner(message, proof.sig)
  if (recovered !== onchainTicket.owner.toLowerCase()) return { ok: false, reason: 'invalid' }
  return { ok: true, reason: 'ok' }
}
