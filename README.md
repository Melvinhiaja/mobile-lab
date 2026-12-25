# Mobile Lab

Website mini **dark mode** yang responsif untuk layar Android, dibuat dengan HTML, CSS, dan JavaScript murni (tanpa backend atau database).

## Fitur
- **Dashboard**: ringkasan waktu saat ini, status modul, riwayat hitung, dan akses cepat.
- **Jam Digital Real-Time**: format 24/12 jam, tanggal bahasa Indonesia, serta konversi zona waktu **WIB / WITA / WIT / UTC**.
- **Kalkulator Interaktif**: operasi dasar (`+`, `−`, `×`, `÷`, `%`, `AC`, `⌫`), parser ekspresi aman tanpa `eval()`, dan riwayat perhitungan sesi.
- **Navigasi SPA**: navigasi bawah (*bottom nav*) ramah layar sentuh Android.

## Demo Publik (GitHub Pages)
https://melvinhiaja.github.io/mobile-lab/

## Struktur File
- `index.html` — struktur 3 halaman SPA.
- `styles.css` — styling dark mode responsif.
- `app.js` — logika navigasi, jam real-time, dan kalkulator.
- `.github/workflows/deploy-pages.yml` — workflow deploy otomatis ke GitHub Pages.
