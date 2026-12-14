# Bushu Studio (部首) — Kartu Radikal Kanji Berdasarkan Frekuensi

Aplikasi web statis untuk mempelajari **211 radikal kanji (bushu) pilihan** berdasarkan tingkat frekuensi kemunculannya, dilengkapi sorotan guratan radikal KanjiVG, simulasi urutan guratan, mode flashcard 3D, tema terang/gelap, serta sinkronisasi progres hafalan dengan Firebase Auth & Firestore.

> **Catatan cakupan dataset:** Katalog ini berisi **211 item** radikal pilihan (bukan keseluruhan 214 radikal Kangxi), mencakup 178 radikal berperingkat frekuensi (`#001`–`#178`) serta 33 item pada kelompok **Bushu Lain** bernomor `L-179`–`L-211`.

## Fitur Utama

- **211 Radikal Kanji Terkurasi**: Dikelompokkan per tingkat frekuensi (`Top 10`, `11–25`, `26–50`, `51–100`, `101–150`, `151–214`, dan `Bushu Lain`), dengan bacaan romaji standar serta label arti Indonesia (`nameId`) untuk radikal berbentuk guratan/simbol.
- **Sorotan Guratan & Simulasi Urutan Guratan**: Setiap kanji contoh menampilkan guratan radikal berwarna merah vermilion serta pemutar urutan guratan interaktif di modal detail.
- **Posisi Scroll Terjaga**: Posisi scroll katalog disimpan di kunci `localStorage` terpisah (`bushu_studio_scroll_v1`), sehingga perubahan filter, tema, atau tanda hafal tidak menimpa posisi bacaan.
- **Sinkronisasi Cloud Cerdas (Last-Write-Wins)**:
  - Saat masuk dengan akun Google, progres `knownIds` disinkronkan menggunakan stempel waktu `knownUpdatedAt`. Data cloud yang lebih baru atau setara langsung dipakai apa adanya, sehingga pembatalan hafalan atau **Reset** di satu perangkat tidak muncul kembali dari perangkat lain. Penggabungan (*union*) hanya terjadi sekali untuk migrasi data lama tanpa stempel waktu.
  - Preferensi `theme` dan `highlightRadical` ikut disinkronkan ke cloud, sedangkan `flashcardIndex`, filter pencarian, dan posisi scroll disimpan lokal per perangkat.
- **Mode Flashcard 3D & Pintasan Keyboard**: Mendukung ketuk/klik, geser horizontal yang aman dari scroll vertikal, serta pintasan keyboard (`Spasi` balik kartu, `←`/`→` navigasi, `H` tandai hafal, `/` fokus pencarian) yang otomatis dinonaktifkan saat modal/input/slider aktif.

## Menjalankan Secara Lokal

Proyek ini menggunakan **npm** (`package-lock.json`).

```bash
npm ci        # atau npm install
npm run dev
```

Buka `http://localhost:3000` di browser.

### Perintah Pengembangan & Pengujian

```bash
npm run lint           # Pengecekan tipe TypeScript (strict mode)
npx eslint .           # Lint TypeScript, React Hooks, dan firestore.rules
npm test               # Unit test logika filter, sinkronisasi, scroll, dan pintasan
npm run validate:data  # Validasi integritas src/data/bushuData.json & jalur SVG
npm run build          # Build produksi statis ke folder dist/
npm run preview        # Pratinjau hasil build produksi
```

### Pengujian Firestore Security Rules (Emulator)

Suite uji rules sungguhan (`firestore.rules.test.ts`) menggunakan `@firebase/rules-unit-testing` dan **Firebase Firestore Emulator**. Untuk menjalankannya secara lokal, pastikan **Java (JDK 21+)** dan **Firebase CLI** (`npm install -g firebase-tools`) sudah terpasang:

```bash
npm run test:rules
```

Di GitHub Actions (`.github/workflows/deploy.yml`), pengujian ini berjalan pada job terpisah `rules-test` sebelum proses deploy.

## Cara Hosting ke GitHub Pages

Proyek ini siap tayang untuk **GitHub Pages** (menggunakan path aset relatif `./`, fallback `404.html`, file `.nojekyll`, dan workflow GitHub Actions di `.github/workflows/deploy.yml`).

1. Unggah proyek ke branch `main` di repositori GitHub.
2. Buka **Settings → Pages** di repositori GitHub, lalu pada **Build and deployment → Source** pilih **GitHub Actions**.
3. Workflow **Deploy Bushu Studio to GitHub Pages** akan menjalankan `rules-test`, `lint`, `eslint`, `test`, `validate:data`, dan `build` secara otomatis sebelum menayangkan situs di `https://<username>.github.io/<nama-repo>/`.

## Keamanan Firebase pada Aplikasi Web Statis

Konfigurasi web Firebase (`firebase-applet-config.json`, termasuk `apiKey`) bersifat **publik secara desain** pada aplikasi frontend—keamanan data tidak bergantung pada kerahasiaan `apiKey`. Untuk menjaga keamanan produksi:

1. **Deploy `firestore.rules`**: Pastikan aturan keamanan di `firestore.rules` selalu ter-deploy ke proyek Firebase Anda (membatasi akses dokumen `/userProgress/{uid}` hanya untuk pemilik dengan email terverifikasi, memblokir query `list`, dan memvalidasi skema field).
2. **Authorized Domains**: Daftarkan domain produksi (`<username>.github.io` atau custom domain Anda) di **Firebase Console → Authentication → Settings → Authorized domains**, dan hapus domain yang tidak dipakai.
3. **Pembatasan HTTP Referrer pada API Key**: Di **Google Cloud Console → APIs & Services → Credentials**, batasi Web API key Firebase Anda hanya untuk *HTTP referrers* domain produksi (misalnya `https://<username>.github.io/*`) serta `http://localhost:3000/*` bila diperlukan untuk pengembangan lokal.
