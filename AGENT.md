# Konstitusi & Aturan Operasional AI (`AGENT.md`)
## Peracik Prompt untuk Guru — Tata Kelola Pembangunan Aplikasi & Mesin Peracik Prompt

- **Versi Dokumen**: 1.0
- **Tanggal**: 13 Desember 2026
- **Hirarki Otoritas Dokumen** (bila terjadi keraguan, tingkat yang lebih atas selalu menang):
  1. **Data Regulasi Resmi**: `/data/bskap-2025/` ([index.json](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/data/bskap-2025/index.json) + `578` file JSON modular hasil ekstraksi `KepKaBSKAP-046_2025-ttg-CP.pdf`).
  2. **Kontrak Produk & Alur Kerja**: [PRD.md](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/PRD.md).
  3. **Kontrak Visual & Token UI**: [DESIGN.md](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/DESIGN.md).
  4. **Konstitusi Eksekusi AI**: `AGENT.md` (dokumen ini).

Setiap agen AI atau pengembang yang menulis kode, menyusun antarmuka, meracik prompt di dalam aplikasi, maupun menguji fitur **WAJIB** mematuhi seluruh aturan dalam dokumen ini tanpa pengecualian.

---

## 1. Kepatuhan Mutlak terhadap `PRD.md` dan `DESIGN.md`

### 1.1. Kebijakan Anti-Halusinasi Regulasi (*Zero Hallucination Policy*)
1. **Dilarang Keras Mengubah Teks CP Resmi**:
   - Seluruh teks pada cabang `cp` (`rasional`, `tujuan`, `karakteristik`, dan `capaian_pembelajaran_fase.elemen[].deskripsi_utuh`) yang berasal dari `/data/bskap-2025/*.json` adalah **fakta regulasi tak dapat diganggu gugat (*immutable*)**.
   - AI **dilarang** memarafrasa, meringkas diam-diam, "memperbaiki" ejaan naskah resmi (termasuk salah ketik asli SK seperti `"persaman linear dua variabel"` pada Matematika Fase D), menambah elemen fiktif, atau menggabungkan teks dari fase/lampiran lain.
2. **Pemisahan Ketat *Snapshot Verbatim* vs *Turunan Pedagogis***:
   - Data BSKAP yang dimuat wajib dikunci pada objek `ws.bskapSnapshot` yang bersifat *read-only*.
   - Setiap output yang bersifat penurunan atau racikan prompt (TP, ATP, indikator asesmen, skenario RPM, LKPD, rubrik, dan prompt MPI) **wajib** diberi label visual dan penanda metadata yang jelas:
     - `Verbatim KepKa BSKAP 046/2025` → pil `#CBE8DB / #156148`
     - `Turunan Deterministik` / `Racikan Perangkat Ajar` → pil `#DCD8ED / #3C2888`
3. **Transparansi Sumber Asesmen & Pembelajaran Mendalam**:
   - AI **wajib** mempertahankan `asesmen.catatan_sumber` dari JSON BSKAP (menjelaskan secara jujur bila Lampiran terkait tidak memuat bab Asesmen khusus) dan tidak boleh mengklaim indikator turunan sebagai kutipan pasal SK.

### 1.2. Determinisme Mutlak Kalender, Minggu Efektif & Anggaran JP
1. **Haram Menggunakan AI/LLM untuk Hitungan Kalender & JP**:
   - Seluruh kalkulasi tanggal semester, hari libur/non-KBM, jumlah **Minggu Efektif (ME)**, **Pertemuan Efektif Spesifik Mapel**, **Total JP Efektif**, alokasi cadangan, penguncian sel minggu tidak efektif pada matriks **Promes**, serta validasi `Σ JP(TP) == Total JP Efektif` mengikuti **lingkup periode penyusunan aktif** (`Semester 1`, `Semester 2`, atau `1 Tahun Penuh`) **wajib** dieksekusi sebagai fungsi deterministik murni di kode aplikasi (`domain/calendar/` dan `domain/curriculum/`).
2. **Wajib Dilengkapi Unit Test**:
   - Setiap fungsi kalkulasi Minggu Efektif dan anggaran JP wajib memiliki *unit test* terotomatisasi (menguji kasus batas 5 hari vs 6 hari belajar, hari libur beruntun, STS/SAS, dan kelebihan/kekurangan JP).

### 1.3. Kepatuhan Mutlak Sistem Desain & Piagam Anti-AI-Slop
1. **Kunci Token CSS dari `DESIGN.md`**:
   - Seluruh warna, tipografi, spasi, dan *corner radius* wajib merujuk variabel `:root` di [DESIGN.md](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/DESIGN.md) (`#F3F3F3` kanvas, `#F9F9F9` panel/sidebar, `#FFFFFF` elevasi, `#EAEAEA` border hairline, `#1B1B1B` teks utama, `#545357` sekunder, `#6C6C6C` muted AA, `#A888F5` / `#7B5CE0` / `#EDE9F5` aksen lavender-violet datar, `#F85E06` badge konteks switcher, serta pasangan semantik Emerald/Apricot/Rose).
   - Angka JP, tanggal, skor, dan tabel **wajib** memakai `font-variant-numeric: tabular-nums`.
2. **Larangan Keras (*Anti-AI Slop*)**:
   - **DILARANG** memakai gradasi ungu-biru neon (`linear-gradient(...)` mencolok) di header, banner, tombol, maupun latar aplikasi (jangan pernah meniru wallpaper presentasi di *luar* bingkai browser referensi).
   - **DILARANG** memakai efek *glow*, *glassmorphism* (`backdrop-filter: blur`), mode gelap neon, atau *drop-shadow* tebal.
   - **DILARANG** membuat tata letak *card-heavy uniform grid* (deretan kotak seragam 3×3/4×2). Gunakan tata letak asimetris sesuai blueprint Modul 1–6 pada `DESIGN.md`.

---

## 2. Aturan Operasional Mesin Peracik Prompt di Dalam Aplikasi (*In-App Prompt Engine*)

Seluruh *prompt builder* internal aplikasi (untuk TP–ATP, RPM + LKPD + Rubrik, dan MPI PID/IFP) wajib dibangun sebagai **pure deterministic functions** (`prompts/`) dengan kontrak berikut:

1. **Injeksi Konteks Hulu Wajib (Anti-Prompt Kosong)**:
   - Tidak ada prompt yang boleh diracik tanpa menyuntikkan data aktual dari `TeacherWorkspaceState`:
     - **Dari `bskapSnapshot`**: `mata_pelajaran`, `fase`, `target_jenjang`, `kode_elemen`, teks verbatim `deskripsi_utuh` & `butir_kompetensi`, `dimensi_profil_lulusan`, serta `elemen_proses`.
     - **Dari Modul 1**: `durasi_jp_menit`, alokasi `JP`, dan jumlah pertemuan untuk TP tersebut.
     - **Dari Modul 3–4**: kalimat `TP`, urutan `ATP`, dan model `KKTP`.
2. **Kontrak Prompt RPM + Lampiran LKPD & Rubrik (Modul 5)**:
   - Prompt RPM wajib mewajibkan struktur **4 bagian inti RPM** (Identifikasi, Desain Pembelajaran, Pengalaman Belajar, Asesmen Awal–Proses–Akhir), penandaan eksplisit **3 Prinsip Pembelajaran Mendalam** (`Berkesadaran/Mindful`, `Bermakna/Meaningful`, `Menggembirakan/Joyful`), sintaks **Memahami → Mengaplikasi → Merefleksi**, serta **Lampiran LKPD** yang sinkron 1-on-1 per tahap dan **Lampiran Rubrik 4 Tingkat** (*Baru Berkembang / Layak / Cakap / Mahir*) sesuai KKTP.
3. **Kontrak Prompt MPI Layar Sentuh PID/IFP (Modul 6)**:
   - Setiap prompt MPI yang dihasilkan aplikasi **wajib** menanamkan seluruh batasan teknis PID/IFP dari `PRD.md` bagian 4.6.B dan `DESIGN.md` bagian 5.6:
     - Rasio layar `16:9` berbasis **4–5 Scene Penuh** (*Zero Vertical Page Scroll*, `overflow: hidden` pada container utama).
     - Target sentuh interaktif minimal **`64×64 px`** dengan jarak antar-tombol `>= 16 px`.
     - Tipografi kelas jarak 2–8 meter: heading **`>= 44 px`**, subjudul `>= 32 px`, teks isi **`>= 24 px`**, rasio kontras **`>= 7:1`**.
     - **Zero hover-only interaction**: wajib memakai *pointer events* (`pointerdown`, `pointermove`, `pointerup`, `touch-action: none`) dan tap/click toggle.
     - Bilah navigasi & kontrol simulasi berada di **ergonomic reach zone** (bawah/samping layar).
     - Menyertakan minimal 1 **lab manipulatif sentuh** (*drag-and-drop*, *slider* real-time, atau *split-screen* kolaborasi), **kanvas anotasi stylus** transparan + tombol bersih/warna, serta **kuis cek pemahaman** yang diambil langsung dari Lampiran Asesmen Modul 5.
     - Output yang diminta dalam prompt adalah **Single-File HTML5 (`HTML + CSS + Vanilla JS`) yang 100% *offline-ready*** tanpa dependensi CDN eksternal wajib.

---

## 3. Standar Arsitektur Kode Bersih, Modular, Ringan & Aman

### 3.0. Tech Stack Resmi Terkunci
1. **Kerangka Aplikasi & Pengujian**: **Vite + React + TypeScript (`strict: true`)** dengan **Vitest** untuk unit test logika deterministik.
2. **Styling & Sistem Desain**: **CSS murni berbasis `src/ui/tokens.css`** yang mengunci 100% variabel warna, tipografi, spasi, dan radius dari [DESIGN.md](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/DESIGN.md). **Dilarang keras** memasang *UI component framework* atau preset gaya eksternal (seperti MUI, Ant Design, Chakra UI, Bootstrap, atau komponen preset yang menimpa palet/sudut `DESIGN.md`).
3. **Ekspor Dokumen Word (`.docx`)**: Menggunakan library resmi **`docx`** (pure client-side JS/TS, dipanggil terisolasi di `src/exporters/exportDocx.ts`).

### 3.1. Arsitektur *Lazy-Loading* Data `/data/bskap-2025/`
1. **Startup Super Ringan**:
   - Saat aplikasi dibuka, frontend **HANYA** memuat `/data/bskap-2025/index.json`.
   - File JSON mata pelajaran×fase (`578` file) **dilarang keras** di-*import* statis atau di-*bundle* ke dalam *main JavaScript chunk*.
   - Pemuatan file detail dilakukan secara **asinkron *on-demand*** (`fetch` berdasarkan `file_path` dari `index.json`), disertai *in-memory cache* agar pergantian tab tidak mengulang request.
2. **Resolusi Otomatis Lintas Lampiran**:
   - `bskapLoader` wajib membaca `catatan_lintas_lampiran` dan `ketentuan_umum.json` (khusus Lampiran III SMK/MAK dan Lampiran IV Paket A/B/C) sehingga ketika guru memilih mata pelajaran umum di jenjang tersebut, aplikasi otomatis mengarahkan rujukan ke JSON padanannya di `lampiran-2-sd-smp-sma/` sambil menampilkan banner informasi transparan `#EDE9F5`.

### 3.2. Modularitas & Struktur Direktori yang Disarankan
```text
src/
├── domain/
│   ├── types.ts                # Kontrak TeacherWorkspaceState, BskapModuleJson, ME, TP, RPM, MPI
│   ├── calendarEngine.ts       # Kalkulasi murni Minggu Efektif, Pertemuan Efektif & JP (deterministik)
│   └── jpBudgetEngine.ts       # Validasi anggaran JP ATP & penguncian matriks Promes
├── services/
│   ├── bskapLoader.ts          # Lazy loader index.json & file modular + cross-lampiran resolver
│   └── workspaceStorage.ts     # Persistensi lokal (localStorage / IndexedDB) yang aman
├── prompts/
│   ├── buildTpPrompt.ts        # Peracik prompt dekomposisi CP -> TP
│   ├── buildRpmPrompt.ts       # Peracik prompt RPM + LKPD + Rubrik
│   └── buildMpiPidPrompt.ts    # Peracik prompt MPI PID/IFP 16:9
├── exporters/
│   ├── exportDocx.ts           # Generator DOCX A4 (client-side, tanpa backend rapuh)
│   ├── exportPdf.ts            # Generator/Print-layout PDF (Landscape otomatis untuk Promes)
│   ├── copyPrompt.ts           # Clipboard API + fallback + estimasi karakter/token
│   └── exportMpiHtml.ts        # Validator PID Pra-Unduh + generator Single-File HTML5 offline
└── ui/
    ├── tokens.css              # Kunci variabel :root dari DESIGN.md
    ├── shell/                  # Sidebar 248px, Context Switcher #F85E06, Top Header, Inline Banner
    └── modules/                # Modul 1 s.d. Modul 6
```
- **Aturan Kebersihan Kode**:
  - Fungsi tunggal dan ringkas, hindari duplikasi logika antar-modul, berikan komentar/docstring ringkas pada bagian yang menjelaskan *mengapa* suatu aturan kurikulum/kalkulasi diterapkan.
  - Tidak ada *dead code*, *unused packages*, atau dependensi eksternal berat yang tidak diperlukan.

### 3.3. Keamanan, Privasi & Integritas Ekosistem
1. **Larangan Keras Menyimpan Rahasia di Kode Sumber**:
   - Dilarang menulis API key, token autentikasi, kata sandi, atau kredensial apa pun di dalam file kode frontend, JSON, `PRD.md`/`DESIGN.md`/`AGENT.md`, maupun riwayat commit.
   - Jika nanti ditambahkan fitur pemanggilan LLM langsung, kunci API hanya boleh dikelola melalui `.env` (tercantum di `.gitignore`) pada sisi server/proxy atau dimasukkan secara eksplisit oleh pengguna di memori sesi lokal tanpa diekspos ke log/ekspor.
2. **Isolasi Pratinjau HTML5 MPI (Anti-XSS)**:
   - Di Modul 6 (Studio MPI), HTML5 hasil tempelan/generasi yang dirender di Stage Pratinjau `16:9` **wajib** dimuat di dalam `<iframe sandbox="allow-scripts">` (tanpa `allow-same-origin`) agar skrip di dalam MPI tidak dapat mengakses state utama aplikasi maupun `localStorage` aplikasi induk.
3. **Keamanan Data Guru**:
   - Seluruh data identitas sekolah, jadwal, dan perangkat ajar disimpan *local-first* di peramban pengguna dengan fitur ekspor/impor state JSON cadangan, tanpa telemetri eksternal tersembunyi.

---

## 4. Standar Mutu & Validasi Ekspor Multi-Format

Setiap eksportir di `exporters/` wajib memastikan dependensi terpasang rapi, teruji berjalan di lingkungan target tanpa modul rusak, dan lolos pemeriksaan pra-unduh:

1. **Ekspor DOCX (`.docx`)**:
   - Wajib menggunakan library **`docx`** (`npm package: docx`) yang stabil dan kompatibel penuh di browser/Node tanpa dependensi biner OS yang rapuh.
   - Format halaman A4 resmi dengan kop identitas sekolah, tabel Prota/Promes/KKTP/RPM/LKPD/Rubrik yang rapi, dan peringatan lembut jika `Σ JP(TP) != Total JP Efektif`.
2. **Ekspor PDF (`.pdf`)**:
   - Menjamin tabel lebar (khususnya matriks **Promes** bulan × minggu) otomatis memakai orientasi **Landscape** agar tidak terpotong di tepi halaman, serta menerapkan `@media print` / generator PDF yang bersih dari elemen navigasi shell.
3. **Copy Prompt (`Clipboard`)**:
   - Wajib mendukung `navigator.clipboard.writeText()` dengan fallback `textarea` bila konteks tidak mengizinkan Clipboard API, serta menampilkan konfirmasi visual singkat (`2 detik`) + jumlah karakter & estimasi token.
4. **Ekspor Single-File HTML5 Offline PID/IFP (`.html`)**:
   - Wajib melewati **PID Pre-Export Validator** sebelum file diunduh:
     - Memeriksa **tidak ada** `<script src="http...">` atau `<link rel="stylesheet" href="http...">` eksternal wajib yang membuat file gagal dibuka saat kelas tidak memiliki internet.
     - Memeriksa keberadaan `<meta name="viewport" ...>` dan blok CSS/JS internal lengkap (tidak ada placeholder `// TODO`).
     - Memeriksa kepatuhan indikator PID (terdapat aturan `touch-action` / *pointer events*, tidak memakai pola `:hover`-only untuk elemen kontrol utama, ukuran kontrol sentuh `>= 64px`, font `>= 24px`, dan *zero vertical page overflow*).
     - Bila ditemukan peringatan pada validator, tampilkan daftar temuan yang jelas di panel Modul 6 sebelum pengguna mengunduh.

---

## 5. Alur Kerja Pengembangan Bertahap (*Step-by-Step Milestone Gate Protocol*)

### 5.1. Aturan Gerbang Wajib (*Hard Stop Gate*)
AI **DILARANG KERAS** membangun seluruh aplikasi sekaligus dalam satu lompatan besar. Pembangunan wajib mengikuti urutan milestone **M0 → M7** dengan protokol berikut pada **setiap** akhir milestone:
1. Selesaikan implementasi ruang lingkup milestone tersebut saja.
2. Jalankan pemeriksaan otomatis (`typecheck` / `lint` / `unit test` / `build` dan verifikasi UI nyata).
3. Laporkan ringkasan file yang diubah, hasil pengujian aktual, serta **tampilkan pratinjau/tangkapan layar atau panduan verifikasi langsung** kepada pengguna.
4. **BERHENTI dan minta konfirmasi persetujuan pengguna** sebelum menulis satu baris kode pun untuk milestone berikutnya.

### 5.2. Peta 8 Milestone Terurut

| Milestone | Ruang Lingkup Kerja | Kriteria Selesai (*Definition of Done*) & Bukti Pratinjau untuk Pengguna |
| :--- | :--- | :--- |
| **M0 — Fondasi Proyek & Design Tokens** | Inisialisasi stack resmi terkunci (**Vite + React + TypeScript + Vitest**), setup struktur direktori (`domain/`, `services/`, `prompts/`, `exporters/`, `ui/`), implementasi **CSS murni berbasis `tokens.css`** persis dari `DESIGN.md` (tanpa UI framework penabrak gaya), penetapan standar library **`docx`** untuk modul ekspor Word, dan konfigurasi akses statis `/data/bskap-2025/`. | `dev server`, `typecheck`, `test`, & `build` sukses; halaman uji token membuktikan warna `#F3F3F3`/`#F9F9F9`/`#7B5CE0`, tipografi, dan `/data/bskap-2025/index.json` terbaca via *lazy fetch*. |
| **M1 — App Shell & Modul 2 (Katalog BSKAP 2025)** | Membangun *Shell* (`Sidebar 248px`, `Context Switcher #F85E06`, `Top Header`, `Inline Banner #EDE9F5`) + Modul 2 *Cascading Selector* (`index.json`) + *cross-reference* SMK/Paket + Inspektor 3 Tab (`CP Resmi`, `Pembelajaran Mendalam`, `Asesmen`). | Pengguna dapat memilih `Lampiran II -> Matematika -> Fase D` (maupun SMK/PAUD/SLB) secara *lazy-load*, melihat teks CP verbatim tanpa perubahan, dan mengonfirmasi tampilan sesuai `DESIGN.md`. |
| **M2 — Modul 1 (Kalender & Analisis Minggu Efektif)** | Membangun input identitas/jadwal/libur + mesin `calendarEngine.ts` deterministik + tabel rincian bulanan & *segmented bar* + *unit test* lengkap. | Seluruh *unit test* kalender/JP lulus; UI menampilkan kalkulasi Minggu Efektif, Pertemuan Efektif, dan Total JP Efektif Semester 1 & 2 secara akurat. |
| **M3 — Modul 3 (Penyusun CP → TP → ATP & Anggaran JP)** | Membangun tabel ATP *reorderable*, fitur turunkan TP dari `butir_kompetensi` CP, tag 8 Dimensi Profil Lulusan, dan *Sticky Segmented JP Budget Meter* sinkron Modul 1. | Perubahan JP di tabel langsung mengubah meteran anggaran (`hijau/aprikot/rose`) secara *real-time*; urutan ATP & data tersimpan di `TeacherWorkspaceState`. |
| **M4 — Modul 4 (Prota, Promes & KKTP)** | Membangun *Segmented Switch* (`Prota \| Promes \| KKTP`), matriks Promes bulan × minggu yang mengunci sel libur/non-KBM dari Modul 1, serta editor KKTP 3 pendekatan resmi. | Sel libur/STS/SAS pada Promes terkunci non-editable (`#F2F2F2`/`#FDECEC`); KKTP 4 level memakai 4 pil semantik referensi; total JP Prota–Promes konsisten 100%. |
| **M5 — Modul 5 (Editor RPM + Lampiran LKPD & Rubrik)** | Membangun *document-first split editor* RPM (Identifikasi, Desain, Pengalaman Belajar bertanda `Mindful/Meaningful/Joyful` & `Memahami/Mengaplikasi/Merefleksi`, Asesmen), Lampiran LKPD sinkron 1-on-1, Lampiran Rubrik & Soal, serta `buildRpmPrompt.ts`. | Guru dapat menyunting RPM, melihat keterikatan LKPD & Rubrik dengan TP/KKTP, serta menyalin Prompt RPM lengkap yang memuat CP verbatim. |
| **M6 — Modul 6 (Studio MPI PID/IFP 16:9)** | Membangun `buildMpiPidPrompt.ts`, panel konfigurasi konteks otomatis dari Modul 5, *sandboxed iframe* Stage Pratinjau `16:9`, tombol **Simulasi Sentuh `64×64px`** (nonaktifkan hover + visualizer target sentuh), dan **Mode Anotasi Stylus**. | Pratinjau `16:9` berjalan aman di sandbox; *overlay* target sentuh `64×64px` dan kanvas coretan stylus berfungsi lancar tanpa *vertical page scroll*. |
| **M7 — Ekspor Multi-Format & Audit Akhir** | Implementasi penuh `exportDocx.ts`, `exportPdf.ts` (Promes Landscape), `copyPrompt.ts`, `exportMpiHtml.ts` (+ **PID Pre-Export Validator**), serta audit menyeluruh Anti-AI-Slop & Zero Hallucination. | Keempat format ekspor diuji dan menghasilkan file valid siap pakai/buka *offline* di PID/IFP; nol error build/runtime. |

---

## 6. Checklist Verifikasi Wajib Sebelum Menutup Setiap Milestone

Sebelum meminta persetujuan pengguna di akhir milestone, AI **wajib** memverifikasi dan melaporkan 8 poin berikut:
1. **Integritas Data BSKAP**: Tidak ada teks CP verbatim yang diubah atau dimodifikasi; data dimuat *lazy* dari `/data/bskap-2025/`.
2. **Determinisme Hitungan**: Semua hitungan tanggal, Minggu Efektif, dan JP berasal dari fungsi kode teruji, bukan tebakan teks.
3. **Kepatuhan Visual `DESIGN.md`**: Tidak ada gradasi neon, *glow*, *glassmorphism*, *drop-shadow* tebal, maupun *card-heavy grid*; semua HEX token cocok dengan `DESIGN.md`.
4. **Keterbacaan Angka**: Seluruh tabel dan angka jadwal/JP memakai `tabular-nums`.
5. **Keamanan**: Tidak ada rahasia/API key tertanam di kode; pratinjau HTML5 MPI berjalan di `iframe` ber-sandbox.
6. **Ekspor & Offline PID** *(bila relevan di milestone)*: File ekspor valid dan Single-File HTML5 lolos PID Pre-Export Validator (`>= 64px`, `>= 24px`, `16:9`, *zero CDN*).
7. **Pengujian Nyata**: Melaporkan perintah test/build/verifikasi yang benar-benar dijalankan dan hasilnya setelah edit terakhir.
8. **Gerbang Konfirmasi**: Berhenti dan menunggu persetujuan eksplisit pengguna sebelum melangkah ke milestone berikutnya.
