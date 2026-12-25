# Kasir Laundry (PWA + Firebase Firestore)

Aplikasi **Kasir Laundry** mobile-first (dark mode) yang bisa di-**install ke layar utama Android** seperti APK melalui Chrome (PWA) dan mendukung sinkronisasi real-time **Firebase Firestore**.

## Fitur Utama
- **Beranda**: Omzet hari ini, jumlah order hari ini, piutang belum lunas, dan ringkasan status (`Antri`, `Cuci/Setrika`, `Siap Diambil`, `Selesai`).
- **Kasir (Order Baru)**: Input pelanggan & no. WA, pilih layanan & atur qty/kg (mendukung desimal `0.5 kg`), hitung total & estimasi selesai otomatis, status bayar (`Lunas` / `DP` / `Belum`), metode (`Tunai` / `QRIS` / `Transfer`).
- **Daftar Order**: Pencarian cepat, filter status, tombol 1-ketuk lanjut status (`Antri → Cuci → Setrika → Siap → Selesai`), tandai lunas, hapus dengan konfirmasi.
- **Struk Digital**: Tampilan struk siap cetak (`Cetak / PDF`), salin teks, dan **kirim langsung ke WhatsApp** pelanggan.
- **Laporan & Pengaturan**: Rekap omzet harian/bulanan, rekap metode bayar, kelola harga layanan, profil outlet, dan **Backup / Restore JSON**.
- **Database**: **Firebase Firestore** real-time (dengan fallback otomatis ke `localStorage` sebelum Firebase dihubungkan).

## Demo Publik
https://melvinhiaja.github.io/mobile-lab/

## Cara Menghubungkan Firebase Firestore
1. Buka [Firebase Console](https://console.firebase.google.com/) dan buat proyek gratis.
2. Aktifkan **Firestore Database** (lokasi yang disarankan: `asia-southeast2` Jakarta).
3. Di **Project Settings → Your apps → Web**, salin objek `firebaseConfig`.
4. Buka aplikasi → tab **Menu → Firebase** → tempel `firebaseConfig` → ketuk **Hubungkan Firestore**.
5. Salin isi file `firestore.rules` ke tab **Rules** di Firestore Console.
   > **Catatan keamanan:** `firestore.rules` saat ini adalah aturan awal MVP. Sebelum dipakai publik/tim, aktifkan **Firebase Authentication** dan batasi akses dengan `request.auth != null`.

## Install di Android (Seperti APK)
1. Buka https://melvinhiaja.github.io/mobile-lab/ di **Google Chrome Android**.
2. Ketuk menu titik tiga (`⋮`) → **Instal aplikasi** / **Tambahkan ke layar utama**.
3. Aplikasi akan muncul di home screen dan berjalan full-screen.
