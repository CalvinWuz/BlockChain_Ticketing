# BlockTicket

Decentralized event ticketing & check-in (dApp) di Ethereum Sepolia: tiket tidak bisa dipalsukan, tidak bisa dipakai dua kali, dan setiap transaksi bisa diverifikasi publik.

Mini project **Blockchain Fundamental (COMP6873001)**, Group 4.

| | |
|---|---|
| **Website** | https://blockticket-group4.vercel.app |
| **Smart contract (Sepolia)** | [`0xa2498776a339C3b76B635FC58e9F27CC07b6DB65`](https://eth-sepolia.blockscout.com/address/0xa2498776a339C3b76B635FC58e9F27CC07b6DB65) (source terverifikasi) |
| **Panduan lengkap (PDF)** | [`docs/Panduan_Penggunaan_BlockTicket_Group4.pdf`](docs/Panduan_Penggunaan_BlockTicket_Group4.pdf) |

## Fitur

- **Connect wallet** MetaMask, otomatis pindah ke Sepolia.
- **4 role** dengan OpenZeppelin `AccessControl`: Admin, Organizer, Check-in Staff, Attendee. Tab menu menyesuaikan role wallet.
- **Organizer** membuat acara (harga & kuota on-chain, detail di Supabase), membuka/menutup penjualan, dan menarik hasil penjualan.
- **Attendee** membeli tiket dengan Sepolia ETH dan menampilkan **QR check-in bertanda tangan** (berlaku 2 menit).
- **Staff** memverifikasi QR terhadap data on-chain dan melakukan check-in; check-in ganda ditolak contract.
- **Admin** memberi dan mencabut role.

## Arsitektur

```
Browser + MetaMask ──► React (Vite) ──ethers.js──► BlockTicket.sol (Sepolia)
                                     └─supabase-js─► Supabase (users, events_metadata)
```

| On-chain (`BlockTicket.sol`) | Off-chain (Supabase) |
|---|---|
| Acara (harga, kuota, terjual, status, saldo), tiket (pemilik, status check-in), role | Profil (nama, email), detail acara (judul, deskripsi, lokasi, tanggal, banner) |
| Menentukan uang & hak akses, harus tidak bisa dimanipulasi | Teks panjang & data pribadi, hemat gas, bisa diedit |

## Tech stack

Solidity ^0.8.20 · OpenZeppelin 5.x · Remix IDE · React 19 (Vite) · Tailwind CSS v4 · ethers.js v6 · Supabase · Vercel

## Struktur folder

```
contracts/BlockTicket.sol          smart contract
tests/BlockTicket_test.sol         15 unit test Remix (+ TicketActor.sol helper)
supabase/schema.sql                skema database baru (RLS + least privilege)
supabase/migration_002_security.sql  migrasi keamanan untuk database lama
src/config/contract.js             alamat contract + ABI
src/config/supabase.js             query Supabase
src/context/Web3Context.jsx        MetaMask, jaringan, deteksi role, profil
src/components/                    Navbar, Attendee, Organizer, Staff, Admin
src/utils/signing.js               tanda tangan wallet (profil, detail acara, QR)
public/vercel.json                 security header untuk Vercel
docs/                              panduan PDF
```

## Menjalankan secara lokal

Butuh Node.js 20+, browser dengan MetaMask, dan Sepolia ETH dari faucet.

```bash
git clone <url-repo-ini>
cd blockticket
npm install
cp .env.example .env    # isi nilainya, lihat di bawah
npm run dev             # http://localhost:5173
```

Isi `.env`:

```
VITE_CONTRACT_ADDRESS=0xa2498776a339C3b76B635FC58e9F27CC07b6DB65
VITE_CONTRACT_DEPLOY_BLOCK=12147330
VITE_SEPOLIA_RPC_URL=https://ethereum-sepolia-rpc.publicnode.com
VITE_SUPABASE_URL=<Project URL Supabase>
VITE_SUPABASE_ANON_KEY=<publishable / anon key, BUKAN secret key>
```

## Deploy ulang dari nol

1. **Smart contract (Remix):** buka https://remix.ethereum.org, paste `contracts/BlockTicket.sol`, compile (0.8.20+, optimization 200), Environment **Injected Provider - MetaMask** di Sepolia, lalu **Deploy**. Wallet deployer menjadi Admin.
2. **Unit test (Remix):** upload `tests/BlockTicket_test.sol` dan `tests/TicketActor.sol`, aktifkan plugin **Solidity Unit Testing**, jalankan. Hasil: 15 passed.
3. **Supabase:** buat project, jalankan `supabase/schema.sql` di SQL Editor, matikan *Allow new users to sign up* di Authentication.
4. **Frontend:** isi `.env`, lalu `npm run build` dan deploy folder `dist/` (mis. `npx vercel deploy dist --prod`).

## Cara pakai singkat

| Role | Langkah |
|---|---|
| Admin | Tab **Admin** → tempel alamat wallet → pilih role → **Grant** |
| Organizer | Tab **Organizer** → isi **Buat Acara Baru** → konfirmasi transaksi + tanda tangan detail |
| Attendee | **Katalog** → **Beli Tiket** → **Tiket Saya** → **Perbesar QR** → **Buat QR Check-in** |
| Staff | Tab **Check-in** → pindai/tempel QR → **Verifikasi** → **Konfirmasi Check-In** |

Panduan lengkap dengan screenshot ada di [PDF panduan](docs/Panduan_Penggunaan_BlockTicket_Group4.pdf).

## Keamanan

- Contract: `onlyRole` untuk fungsi penting, `nonReentrant` + checks-effects-interactions pada `buyTicket` dan `withdrawFunds`, validasi harga tepat, anti check-in ganda. Slither: tanpa temuan High/Medium.
- Database: email tidak bisa dibaca publik, detail acara insert-only, banner wajib `https://`, pendaftaran Auth dimatikan.
- Tanda tangan wallet (EIP-191) untuk profil, detail acara, dan QR check-in; data yang tidak ditandatangani pemiliknya diabaikan aplikasi.
- Web: Content-Security-Policy, anti-clickjacking, HSTS.
- Risiko sisa: tanpa login di sisi server, database masih bisa dibanjiri baris tidak sah (tidak ditampilkan). Pada contract: belum ada refund/escrow, batas tiket per wallet, dan admin cadangan.

## Tim

| Nama | NIM |
|---|---|
| Adriel Hagai Brenta S. Meliala | 2802533503 |
| Dimas Pramatya Wijaya | 2802488361 |
| Dimas Alvaro Raditya | 2802512732 |
| Ida Bagus Gede Calvin Suta Subagia Manuaba | 2802498103 |
| Yudha Dwi Anantha Laurens | 2802524732 |

Dosen: D6954 · Christopher Limawan, S.Kom., M.Kom.
