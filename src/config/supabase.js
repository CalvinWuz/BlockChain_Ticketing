import { createClient } from '@supabase/supabase-js'
import {
  eventMetadataMessage,
  isValidEventMetadata,
  isValidProfile,
  normalizeEventMetadata,
  profileMessage,
} from '../utils/signing'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(
  supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('your-project-ref'),
)

// Tanpa Supabase Auth: semua request memakai role anon (lihat policy di supabase/schema.sql).
// Keaslian data dibuktikan dengan tanda tangan wallet (src/utils/signing.js).
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY di file .env.')
  }
  return supabase
}

// Kolom publik tabel users. Kolom email sengaja tidak bisa dibaca role publik (lihat schema.sql).
const USER_PUBLIC_COLUMNS = 'wallet_address, name, signature, signed_at, created_at'
const EVENT_META_COLUMNS = 'id, event_id, title, description, location, event_date, banner_url, signer, signature, signed_at, created_at'

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------

/** Catat wallet ke tabel users saat pertama kali connect (tidak menimpa profil yang sudah ada). */
export async function ensureUserRow(walletAddress) {
  const client = requireSupabase()
  const { error } = await client
    .from('users')
    .upsert({ wallet_address: walletAddress.toLowerCase() }, { onConflict: 'wallet_address', ignoreDuplicates: true })
  if (error) throw error
}

/**
 * Profil publik milik wallet. Nama hanya dipercaya bila tanda tangannya valid;
 * jika tidak (mis. diubah pihak lain lewat API), nama dikosongkan dan `unverified` = true.
 */
export async function fetchUserProfile(walletAddress) {
  const client = requireSupabase()
  const { data, error } = await client
    .from('users')
    .select(USER_PUBLIC_COLUMNS)
    .eq('wallet_address', walletAddress.toLowerCase())
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  if (!data.name || isValidProfile(data)) return { ...data, unverified: false }
  return { ...data, name: null, unverified: true }
}

/**
 * Simpan profil: nama ditandatangani wallet; email hanya dikirim jika diisi
 * (email lama tetap tersimpan dan tidak pernah dibaca kembali oleh frontend).
 */
export async function saveUserProfile({ signer, walletAddress, name, email }) {
  const client = requireSupabase()
  const wallet = walletAddress.toLowerCase()
  const cleanName = name?.trim() || ''
  const signedAt = Date.now()
  const signature = await signer.signMessage(profileMessage(wallet, cleanName, signedAt))

  const payload = { name: cleanName || null, signature, signed_at: signedAt }
  if (email?.trim()) payload.email = email.trim()

  await ensureUserRow(wallet)
  const { error } = await client.from('users').update(payload).eq('wallet_address', wallet)
  if (error) throw error

  return { wallet_address: wallet, name: payload.name, signature, signed_at: signedAt, unverified: false }
}

// ---------------------------------------------------------------------------
// events_metadata (insert-only, setiap versi ditandatangani organizer)
// ---------------------------------------------------------------------------

/**
 * Ambil detail acara terverifikasi.
 * @param {Record<number, string>} organizerByEvent  { eventId: alamat organizer dari smart contract }
 * @returns {Promise<Record<number, object>>}         { eventId: versi terbaru yang tanda tangannya valid }
 */
export async function fetchEventsMetadata(organizerByEvent) {
  const eventIds = Object.keys(organizerByEvent || {}).map(Number)
  if (!supabase || !eventIds.length) return {}
  const signers = [...new Set(Object.values(organizerByEvent).map((address) => address.toLowerCase()))]

  const { data, error } = await supabase
    .from('events_metadata')
    .select(EVENT_META_COLUMNS)
    .in('event_id', eventIds)
    .in('signer', signers)
    .order('signed_at', { ascending: false })
    .limit(1000)
  if (error) throw error

  const result = {}
  for (const row of data || []) {
    const eventId = Number(row.event_id)
    if (result[eventId]) continue
    if (isValidEventMetadata(row, organizerByEvent[eventId])) result[eventId] = row
  }
  return result
}

/** Versi terakhir (belum tentu terverifikasi) untuk mengisi ulang form "Lengkapi Detail" */
export async function fetchLatestMetadataDraft(eventId) {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('events_metadata')
    .select(EVENT_META_COLUMNS)
    .eq('event_id', Number(eventId))
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data
}

/** Organizer menandatangani detail acara lalu menyimpannya sebagai versi baru */
export async function saveEventMetadata({ signer, eventId, title, description, location, eventDate, bannerUrl }) {
  const client = requireSupabase()
  const meta = normalizeEventMetadata({ title, description, location, eventDate, bannerUrl })
  if (meta.banner_url && !/^https:\/\//i.test(meta.banner_url)) {
    throw new Error('URL banner harus diawali https://')
  }
  const signedAt = Date.now()
  const signature = await signer.signMessage(eventMetadataMessage(Number(eventId), meta, signedAt))
  const signerAddress = (await signer.getAddress()).toLowerCase()

  const row = { event_id: Number(eventId), ...meta, signer: signerAddress, signature, signed_at: signedAt }
  const { error } = await client.from('events_metadata').insert(row)
  if (error) throw error
  return row
}
