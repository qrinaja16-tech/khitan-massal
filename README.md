# Lensa26 — Event Photo Booth Real-Time (26 Desember 2026)

Aplikasi web full-stack **Event Photo Booth** berbasis format **JPG (`image/jpeg`)** end-to-end untuk acara **26 Desember 2026**. Dibangun dengan **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **Prisma ORM**, **TiDB (MySQL-compatible)**, dan **Cloudinary**.

## Arsitektur Peran & Halaman

1. **USER (Publik)** — `/` (atau `/galeri`) & `/qr`
   - Akses terbuka tanpa login (read-only).
   - Menampilkan galeri foto JPG terbaru secara real-time (polling 5 detik), sesi twibbon aktif, pencarian kode antrean/jam, filter per sesi, tombol **Unduh JPG** resolusi HD, dan modal/halaman **QR Code Event**.
2. **PANITIA (Outdoor Capture)** — `/panitia`
   - Terproteksi autentikasi peran `PANITIA` atau `ADMIN`.
   - Pengambilan foto langsung dari kamera HP/webcam (`CEKREK (.JPG)`) atau unggah file `.jpg` dari kamera DSLR, dikonversi ke `1080×1440` JPG berkualitas cetak, lalu dikirim ke `/api/photos/upload` (Cloudinary + TiDB).
3. **ADMIN (Indoor Twibbon, Cetak & Manajemen)** — `/admin` & `/login`
   - Terproteksi autentikasi peran `ADMIN` di `src/proxy.ts` dan server route.
   - Antrean foto real-time (`MENUNGGU_TWIBBON` → `SIAP_CETAK` → `SELESAI_CETAK`).
   - **Editor Twibbon HTML5 Canvas**: zoom, geser horizontal/vertikal, rotasi `-90°/+90°`, pilih preset frame (`Gala Navy`, `Teal Modern`, `Klasik Putih`) atau PNG transparan custom dari sesi, lalu ekspor ke file `.JPG` siap cetak.
   - Manajemen sesi twibbon, kontrol visibilitas galeri publik, dan QR Code event.

---

## Langkah Setup & Menjalankan Aplikasi

### 1. Install Dependencies
```bash
npm install
```

### 2. Konfigurasi Environment (`.env`)
Salin `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
Lengkapi variabel berikut di `.env`:
- `DATABASE_URL`: String koneksi TiDB Serverless / MySQL (`mysql://user:pass@host:4000/dbname?sslaccept=strict`).
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`: Kredensial dari dashboard Cloudinary.
- `AUTH_SESSION_SECRET`: String acak minimal 32 karakter untuk signing cookie JWT.
- `SEED_ADMIN_*` & `SEED_PANITIA_*`: Kredensial akun awal yang otomatis dibuat saat pertama kali aplikasi mengakses database.

### 3. Push Schema Prisma ke TiDB
```bash
npx prisma generate
npx prisma db push
```

### 4. Jalankan Development Server
```bash
npm run dev
```
Buka `http://localhost:3000`:
- Galeri Publik: `http://localhost:3000/`
- QR Code Event: `http://localhost:3000/qr`
- Login Petugas: `http://localhost:3000/login`
- Stasiun Panitia: `http://localhost:3000/panitia`
- Dashboard Admin: `http://localhost:3000/admin`

### 5. Build Produksi
```bash
npm run build
npm run start
```
