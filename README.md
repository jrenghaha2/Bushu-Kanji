# Bushu Studio (部首) — Kartu Radikal Kanji Berdasarkan Frekuensi

Aplikasi web statis untuk mempelajari **211 bushu (radikal pembentuk kanji)** berdasarkan tingkat frekuensi kemunculannya, dilengkapi sorotan guratan radikal KanjiVG, simulasi urutan guratan, mode flashcard interaktif, tema terang/gelap, serta penyimpanan otomatis progres dan posisi scroll di browser (`localStorage`).

## Fitur Utama

- **211 Radikal Kanji Lengkap**: Dikelompokkan berdasarkan frekuensi (`Top 10`, `11–25`, `26–50`, `51–100`, `101–150`, `151–214`, dan `Bushu Lain`) dengan penanda bushu wajib.
- **Sorotan Guratan & Simulasi Urutan Guratan**: Setiap kanji contoh menampilkan guratan radikal berwarna merah vermilion serta pemutar urutan guratan interaktif di modal detail.
- **Posisi Scroll Terjaga**: Membuka dan menutup detail kartu, menu progres, maupun berpindah antara mode Katalog dan Flashcard tidak akan mengembalikan tampilan ke baris paling atas.
- **State Persistence Otomatis**: Progres hafalan, posisi scroll, tema (terang/gelap), filter, urutan acak, dan indeks flashcard tersimpan otomatis di `localStorage` dan dipulihkan saat halaman dimuat ulang.
- **Mode Flashcard 3D**: Mendukung klik/ketuk, geser layar sentuh, serta pintasan keyboard (`Spasi` balik kartu, `←`/`→` navigasi, `H` tandai hafal, `/` fokus pencarian).

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka `http://localhost:3000` di browser.

### Perintah Lainnya

```bash
npm run test     # Menjalankan unit test logika filter & state persistence
npm run lint     # Pengecekan tipe TypeScript
npm run build    # Build produksi statis ke folder dist/
npm run preview  # Pratinjau hasil build produksi
```

## Cara Hosting ke GitHub Pages

Proyek ini sudah dikonfigurasi siap tayang untuk **GitHub Pages** (menggunakan path aset relatif `./`, fallback `404.html`, file `.nojekyll`, dan workflow GitHub Actions di `.github/workflows/deploy.yml`).

1. Buat repositori baru di GitHub lalu unggah kode proyek ini ke branch `main`:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Bushu Studio"
   git branch -M main
   git remote add origin https://github.com/<username>/<nama-repo>.git
   git push -u origin main
   ```
2. Buka repositori di GitHub, masuk ke menu **Settings → Pages**.
3. Pada bagian **Build and deployment → Source**, pilih **GitHub Actions**.
4. Workflow **Deploy Bushu Studio to GitHub Pages** akan otomatis berjalan dan menayangkan situs di:
   `https://<username>.github.io/<nama-repo>/`
5. Agar **Login Google (Firebase)** berjalan di domain GitHub Pages, tambahkan `<username>.github.io` di **Firebase Console → Authentication → Settings → Authorized domains**.
