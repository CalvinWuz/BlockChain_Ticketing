-- =====================================================================
-- BlockTicket: skema database off-chain (Supabase / PostgreSQL)
-- Untuk database BARU: jalankan seluruh script ini di Supabase Dashboard > SQL Editor > Run.
-- Database lama (versi pertama schema ini): jalankan migration_002_security.sql.
--
-- Model keamanan: frontend tidak memakai Supabase Auth, jadi semua request datang sebagai role "anon".
-- Karena itu:
--   - kolom email hanya bisa DITULIS, tidak bisa DIBACA publik (column-level privilege);
--   - profil dan detail acara DITANDATANGANI wallet (EIP-191), lalu diverifikasi di frontend
--     terhadap alamat wallet / organizer on-chain (src/utils/signing.js);
--   - events_metadata insert-only: tidak ada UPDATE/DELETE, setiap edit adalah versi baru bertanda tangan.
-- Disarankan juga mematikan "Allow new users to sign up" di Authentication > Sign In / Providers.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Tabel users: profil off-chain per wallet
-- ---------------------------------------------------------------------
create table if not exists public.users (
  wallet_address text primary key,
  name           text,
  email          text,
  signature      text,
  signed_at      bigint,
  created_at     timestamptz not null default now(),
  constraint users_wallet_lowercase check (wallet_address = lower(wallet_address)),
  constraint users_wallet_format    check (wallet_address ~ '^0x[0-9a-f]{40}$'),
  constraint users_name_length      check (name is null or char_length(name) <= 80),
  constraint users_email_format     check (email is null or (char_length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  constraint users_signature_format check (signature is null or signature ~ '^0x[0-9a-fA-F]{130}$')
);

-- ---------------------------------------------------------------------
-- Tabel events_metadata: detail acara, event_id = eventId di smart contract.
-- Satu acara bisa punya banyak versi; frontend memakai versi terbaru yang
-- tanda tangannya cocok dengan organizer on-chain.
-- ---------------------------------------------------------------------
create table if not exists public.events_metadata (
  id          bigint generated always as identity primary key,
  event_id    bigint not null,
  title       text not null,
  description text,
  location    text,
  event_date  text,
  banner_url  text,
  signer      text not null,
  signature   text not null,
  signed_at   bigint not null,
  created_at  timestamptz not null default now(),
  constraint events_metadata_event_id_positive check (event_id > 0),
  constraint events_metadata_field_lengths check (
    char_length(title) between 1 and 120
    and (description is null or char_length(description) <= 2000)
    and (location is null or char_length(location) <= 160)
    and (event_date is null or char_length(event_date) <= 40)
  ),
  constraint events_metadata_banner_https check (banner_url is null or (banner_url ~ '^https://' and char_length(banner_url) <= 500)),
  constraint events_metadata_signed check (
    signer ~ '^0x[0-9a-f]{40}$' and signature ~ '^0x[0-9a-fA-F]{130}$' and signed_at > 0
  )
);

create index if not exists events_metadata_event_signed_idx on public.events_metadata (event_id, signed_at desc);

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.users           enable row level security;
alter table public.events_metadata enable row level security;

drop policy if exists "users_public_select" on public.users;
drop policy if exists "users_public_insert" on public.users;
drop policy if exists "users_public_update" on public.users;

create policy "users_public_select" on public.users
  for select to anon, authenticated using (true);
create policy "users_public_insert" on public.users
  for insert to anon, authenticated with check (true);
create policy "users_public_update" on public.users
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "events_metadata_public_select" on public.events_metadata;
drop policy if exists "events_metadata_public_insert" on public.events_metadata;
drop policy if exists "events_metadata_public_update" on public.events_metadata;

create policy "events_metadata_public_select" on public.events_metadata
  for select to anon, authenticated using (true);
create policy "events_metadata_public_insert" on public.events_metadata
  for insert to anon, authenticated with check (true);

-- ---------------------------------------------------------------------
-- Hak akses minimal (least privilege)
-- ---------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

revoke all on public.users from anon, authenticated;
grant select (wallet_address, name, signature, signed_at, created_at) on public.users to anon, authenticated;
grant insert (wallet_address, name, email, signature, signed_at) on public.users to anon, authenticated;
grant update (name, email, signature, signed_at) on public.users to anon, authenticated;

revoke all on public.events_metadata from anon, authenticated;
grant select on public.events_metadata to anon, authenticated;
grant insert (event_id, title, description, location, event_date, banner_url, signer, signature, signed_at)
  on public.events_metadata to anon, authenticated;
