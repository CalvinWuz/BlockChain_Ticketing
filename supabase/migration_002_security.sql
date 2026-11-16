-- =====================================================================
-- BlockTicket: migrasi keamanan (self-audit BT-01, BT-02)
-- Jalankan SEKALI di Supabase SQL Editor pada database yang sudah memakai schema.sql versi lama.
-- Database baru cukup menjalankan schema.sql (sudah memuat isi migrasi ini).
-- =====================================================================

-- ---------------------------------------------------------------------
-- users: email tidak bisa dibaca publik, profil ditandatangani wallet
-- ---------------------------------------------------------------------
alter table public.users add column if not exists signature text;
alter table public.users add column if not exists signed_at bigint;

alter table public.users drop constraint if exists users_name_length;
alter table public.users drop constraint if exists users_email_format;
alter table public.users drop constraint if exists users_signature_format;
alter table public.users add constraint users_name_length check (name is null or char_length(name) <= 80);
alter table public.users add constraint users_email_format
  check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'));
alter table public.users add constraint users_signature_format
  check (signature is null or signature ~ '^0x[0-9a-fA-F]{130}$');

-- Least privilege: kolom email hanya bisa ditulis, tidak bisa dibaca role publik
revoke all on public.users from anon, authenticated;
grant select (wallet_address, name, signature, signed_at, created_at) on public.users to anon, authenticated;
grant insert (wallet_address, name, email, signature, signed_at) on public.users to anon, authenticated;
grant update (name, email, signature, signed_at) on public.users to anon, authenticated;

-- ---------------------------------------------------------------------
-- events_metadata: insert-only, setiap versi ditandatangani organizer
-- Frontend menampilkan versi terbaru yang tanda tangannya cocok dengan organizer on-chain.
-- ---------------------------------------------------------------------
alter table public.events_metadata drop constraint if exists events_metadata_pkey;
alter table public.events_metadata add column if not exists id bigint generated always as identity;
alter table public.events_metadata add primary key (id);
alter table public.events_metadata add column if not exists signer text;
alter table public.events_metadata add column if not exists signature text;
alter table public.events_metadata add column if not exists signed_at bigint;

create index if not exists events_metadata_event_signed_idx
  on public.events_metadata (event_id, signed_at desc);

alter table public.events_metadata drop constraint if exists events_metadata_field_lengths;
alter table public.events_metadata drop constraint if exists events_metadata_banner_https;
alter table public.events_metadata drop constraint if exists events_metadata_signed;
alter table public.events_metadata add constraint events_metadata_field_lengths check (
  char_length(title) between 1 and 120
  and (description is null or char_length(description) <= 2000)
  and (location is null or char_length(location) <= 160)
  and (event_date is null or char_length(event_date) <= 40)
);
alter table public.events_metadata add constraint events_metadata_banner_https
  check (banner_url is null or (banner_url ~ '^https://' and char_length(banner_url) <= 500)) not valid;
-- Baris lama (sebelum migrasi) tidak dicek; semua baris baru wajib bertanda tangan
alter table public.events_metadata add constraint events_metadata_signed check (
  signer is not null and signature is not null and signed_at is not null
  and signer ~ '^0x[0-9a-f]{40}$'
  and signature ~ '^0x[0-9a-fA-F]{130}$'
  and signed_at > 0
) not valid;

drop policy if exists "events_metadata_public_update" on public.events_metadata;

revoke all on public.events_metadata from anon, authenticated;
grant select on public.events_metadata to anon, authenticated;
grant insert (event_id, title, description, location, event_date, banner_url, signer, signature, signed_at)
  on public.events_metadata to anon, authenticated;
