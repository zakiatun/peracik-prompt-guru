# Design System & UI Architecture Specification (`DESIGN.md`)
## Peracik Prompt untuk Guru — Sistem Desain Terkunci Referensi Visual & Workspace Hulu-ke-Hilir

- **Versi Dokumen**: 1.0
- **Tanggal**: 13 Desember 2026
- **Dokumen Rujukan Utama**: [PRD.md](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/PRD.md)
- **Sumber Kebenaran Data**: [index.json](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/data/bskap-2025/index.json) (`290` mapel CP, `576` kombinasi mapel × fase, `578` file JSON modular di `/data/bskap-2025/`)
- **Referensi Visual Terkunci**: 3 tangkapan layar UI `EduCore` (`media_1797131512661_c73b97a4.png`, `media_1797131533063_300e208b.jpg`, `media_1797131542834_a71eba2d.jpg`)

---

## 1. Hasil Analisis Ekstraksi Visual Gambar Referensi

Audit piksel dan struktur dilakukan terhadap ketiga gambar referensi (`EduCore`) sebelum menetapkan satu pun token desain:

1. **Pemisahan Tegas *Mockup Wallpaper* vs *UI Produk***:
   - Gelombang ungu-biru di *luar* bingkai browser Safari pada gambar referensi adalah **latar presentasi mockup**, bukan bagian dari antarmuka aplikasi.
   - Di *dalam* viewport aplikasi (`app.educore.com`), sistem desainnya adalah **mode terang editorial (*daylight-first alabaster*)** yang tenang, datar, dan bebas kilau neon.
2. **Hierarki Permukaan Berbasis *Tint* Alabaster & Garis Tipis (`1px`)**:
   - Referensi tidak menggunakan bayangan kotak (*drop-shadow*) tebal untuk memisahkan panel. Pemisahan tercipta dari selisih kecerahan antara **kanvas latar** (`#F3F3F3`), **permukaan panel & sidebar** (`#F9F9F9`), dan **sub-blok dalam** (`#FAFAFA` / `#FFFFFF`), yang dikunci dengan garis batas tipis (`1px solid #EAEAEA`).
3. **Aksen Tunggal Lavender-Violet Datar + Semantik Pastel Organik**:
   - Aksen utama berupa **lavender-violet datar** (`#A888F5` pada ikon sidebar aktif, `#B89BF7` pada grafik batang, `#7B5CE0` untuk tombol primer kontras AA, serta `#EDE9F5` untuk banner konteks atas).
   - Aksen pendampingnya bersifat tenang dan terukur: **terakota jingga** (`#F85E06`) khusus untuk *badge* pengalih konteks ruang kerja kiri atas (`Design / CORE#DES1` → diadaptasi menjadi `Matematika / Fase D`), **hijau sage/emerald** (`#CBE8DB` / `#156148`), **aprikot hangat** (`#F3E1D2` / `#974716`), dan **rose lembut** (`#FDECEC` / `#B93842`).
4. **Komposisi Fungsional Asimetris (Bukan *Card-Heavy Grid*)**:
   - Referensi menggabungkan *persistent left sidebar*, *inline contextual banner*, *segmented metric bar* (`Course Progress Overview`), *inline segmented switch* (`Day | Week`), daftar peringkat tipis, dan **tabel data berdensitas nyaman** (`Student List` / `Top Performance Courses`) dengan angka `tabular-nums` dan pil status ber-dot `6px`.

---

## 2. Design Tokens Terkunci (100% Dari Gambar Referensi)

### 2.1. Palet Warna Eksak (HEX & Peran Semantik)

| Token CSS | Nilai HEX | Nilai RGB | Sumber di Referensi | Peran & Aturan Pakai |
| :--- | :--- | :--- | :--- | :--- |
| `--bg-canvas` | `#F3F3F3` | `243, 243, 243` | Gutter antar-panel & latar luar | Latar belakang utama *workspace* di balik panel |
| `--bg-surface` | `#F9F9F9` | `249, 249, 249` | Sidebar kiri & panel utama | Permukaan sidebar, editor RPM, & panel tabel |
| `--bg-surface-elevated` | `#FFFFFF` | `255, 255, 255` | Baris/dropdown aktif & inset putih | Popover, modal ringan, sel input aktif, bezel kanvas PID |
| `--bg-surface-muted` | `#F2F2F2` | `242, 242, 242` | Pill aktif sidebar & header tabel `#F4F4F4` | State *active/hover* navigasi, header tabel, sel Promes non-KBM |
| `--bg-icon-inactive` | `#EFEFEF` | `239, 239, 239` | Kotak ikon navigasi tidak aktif | Latar ikon `26×26px` di sidebar & header ikon modul |
| `--border-hairline` | `#EAEAEA` | `234, 234, 234` | Garis pemisah `#E9E9E9–#EBEBEB` | Pembatas `1px` semua panel, sidebar, dan baris tabel |
| `--border-input` | `#DCDCE0` | `220, 220, 224` | Garis tepi *filter*, *search*, & *dropdown* | Border kontrol form, tombol sekunder, & *segmented control* |
| `--border-accent-soft` | `#DCD6F2` | `220, 214, 242` | Tepi banner informasi atas | Border `1px` banner konteks & kontainer sorotan aktif |
| `--text-primary` | `#1B1B1B` | `27, 27, 27` | Judul halaman & angka KPI `#1A1A1A–#202020` | Judul H1/H2, angka JP/ME, teks utama tabel & editor |
| `--text-secondary` | `#545357` | `84, 83, 87` | Teks banner & sub-konten | Teks isi paragraf, label form, teks banner |
| `--text-muted` | `#6C6C6C` | `108, 108, 108` | Header kolom & teks sekunder | Label tabel, metadata sekunder (lolos kontras AA di `#F9F9F9`) |
| `--text-subtle` | `#888888` | `136, 136, 136` | Teks navigasi inaktif & timestamp | Ikon pasif, *placeholder*, metadata waktu tidak kritis |
| `--accent-violet-visual` | `#A888F5` | `168, 136, 245` | Kotak ikon aktif sidebar & dot aktif | Ikon step aktif, fokus ring, indikator langkah aktif |
| `--accent-violet-cta` | `#7B5CE0` | `123, 92, 224` | Adaptasi AA dari CTA `Add Students` (`#AE8DF8`) | Tombol aksi primer solid (`#FFFFFF` teks; hover `#6949CC`, rasio >= `4.6:1`) |
| `--accent-violet-surface` | `#EDE9F5` | `237, 233, 245` | Latar banner `Improve Course Engagement` | Banner konteks atas, *chip* prinsip *Mindful*, sorotan baris |
| `--accent-violet-pill-bg` | `#DCD8ED` | `220, 216, 237` | Latar pil `Advanced` | Latar badge `Merefleksi`, `Mahir`, `Turunan Deterministik` |
| `--accent-violet-pill-text` | `#3C2888` | `60, 40, 136` | Teks pil `Advanced` | Teks badge ungu dengan kontras tinggi (`> 8:1`) |
| `--accent-violet-stroke` | `#8377A7` | `131, 119, 167` | Garis grafik `Total New Students` | Garis tren/konektor & border fokus sekunder |
| `--accent-terracotta` | `#F85E06` | `248, 94, 6` | Badge oranye switcher `Design` | Khusus ikon penanda Mapel/Fase aktif di kiri atas & tinta stylus aksen |
| `--semantic-emerald-bg` | `#CBE8DB` | `203, 232, 219` | Latar pil `Beginner` | Badge `Verbatim SK 046/2025`, `Memahami`, `Cakap`, `JP Sesuai` |
| `--semantic-emerald-tint` | `#E9F5F1` | `233, 245, 241` | Kartu ranking #3 & bar progres | Latar blok konfirmasi halus |
| `--semantic-emerald-bar` | `#5BB98A` | `91, 185, 138` | Segmen progres hijau (`#8BCDA9` halus) | Segmen teralokasi pada meteran anggaran JP & grafik |
| `--semantic-emerald-text` | `#156148` | `21, 97, 72` | Teks pil `Beginner` | Teks status positif kontras tinggi |
| `--semantic-apricot-bg` | `#F3E1D2` | `243, 225, 210` | Latar pil `Intermediate` | Badge `Mengaplikasi`, `Layak`, `Minggu Cadangan/STS` |
| `--semantic-apricot-tint` | `#F5EDE6` | `245, 237, 230` | Kartu ranking #1 | Latar lembut blok sorotan hangat |
| `--semantic-apricot-bar` | `#FFB96F` | `255, 185, 111` | Segmen atas bar `Learner Activity` | Segmen cadangan/sisa JP pada meteran anggaran |
| `--semantic-apricot-text` | `#974716` | `151, 71, 22` | Teks pil `Intermediate` | Teks peringatan/tahap menengah kontras tinggi |
| `--semantic-rose-bg` | `#FDECEC` | `253, 236, 236` | Latar sparkline turun `#FFDBDA` | Latar peringatan *Over-Budget JP*, *Baru Berkembang*, *Libur* |
| `--semantic-rose-text` | `#B93842` | `185, 56, 66` | Adaptasi AA dari `#BA787C` | Teks & garis penanda error / kelebihan JP |

### 2.2. Blok CSS Custom Properties (`:root`) Siap Pakai

```css
:root {
  /* Surfaces */
  --bg-canvas: #F3F3F3;
  --bg-surface: #F9F9F9;
  --bg-surface-elevated: #FFFFFF;
  --bg-surface-muted: #F2F2F2;
  --bg-table-header: #F4F4F4;
  --bg-icon-inactive: #EFEFEF;

  /* Borders */
  --border-hairline: #EAEAEA;
  --border-input: #DCDCE0;
  --border-accent-soft: #DCD6F2;

  /* Ink */
  --text-primary: #1B1B1B;
  --text-secondary: #545357;
  --text-muted: #6C6C6C;
  --text-subtle: #888888;

  /* Brand & Accents */
  --accent-violet-visual: #A888F5;
  --accent-violet-cta: #7B5CE0;
  --accent-violet-cta-hover: #6949CC;
  --accent-violet-surface: #EDE9F5;
  --accent-violet-pill-bg: #DCD8ED;
  --accent-violet-pill-text: #3C2888;
  --accent-violet-stroke: #8377A7;
  --accent-terracotta: #F85E06;

  /* Semantics */
  --semantic-emerald-bg: #CBE8DB;
  --semantic-emerald-tint: #E9F5F1;
  --semantic-emerald-bar: #5BB98A;
  --semantic-emerald-text: #156148;

  --semantic-apricot-bg: #F3E1D2;
  --semantic-apricot-tint: #F5EDE6;
  --semantic-apricot-bar: #FFB96F;
  --semantic-apricot-text: #974716;

  --semantic-rose-bg: #FDECEC;
  --semantic-rose-text: #B93842;

  /* Radius & Elevation */
  --radius-panel: 16px;
  --radius-subpanel: 12px;
  --radius-control: 8px;
  --radius-badge: 6px;
  --shadow-none: none;
  --shadow-popover: 0 2px 8px rgba(27, 27, 27, 0.06);

  /* Typography */
  --font-display: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
  --font-sans: "Inter", system-ui, -apple-system, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
}
```

### 2.3. Pasangan Tipografi & Skala Hierarki

- **Font Judul & Navigasi**: `Plus Jakarta Sans` (bobot `500` dan `600`, *letter-spacing* `-0.02em` pada judul besar).
- **Font Isi, Form, & Tabel**: `Inter` (bobot `400` dan `500`). **Wajib** mengaktifkan `font-variant-numeric: tabular-nums` pada seluruh angka JP, minggu efektif, persentase, tanggal kalender, dan skor rubrik agar kolom angka sejajar vertikal persis seperti pada tabel `Student List` di referensi.
- **Font Kode / Prompt / JSON**: `JetBrains Mono` (`13px`, *line-height* `1.6`) — khusus untuk inspektor JSON BSKAP, panel racikan Prompt RPM/MPI, dan peninjau kode HTML5.

| Level Tipografi | Font Family | Ukuran | Bobot | Line-Height | Warna | Penggunaan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Display Metric (KPI)** | `Plus Jakarta Sans` | `26px` (`1.625rem`) | `600` | `1.15` | `#1B1B1B` | Angka Total JP Efektif, Minggu Efektif, Kuota TP |
| **Page Title (H1)** | `Plus Jakarta Sans` | `20px` (`1.25rem`) | `600` | `1.30` | `#1B1B1B` | Judul modul aktif di header atas |
| **Section Title (H2)** | `Plus Jakarta Sans` | `15px` (`0.9375rem`) | `600` | `1.40` | `#1B1B1B` | Judul panel/bagian kerja (mis. `Rincian Minggu Efektif`) |
| **Body & Table Cell** | `Inter` | `13.5px`–`14px` | `400` / `500` | `1.50` | `#1B1B1B` / `#545357` | Paragraf CP, butir TP, sel tabel ATP/Promes, editor RPM |
| **Navigasi Sidebar** | `Inter` | `13.5px` | `500` (aktif `600`) | `1.35` | `#1B1B1B` / `#6C6C6C` | Menu langkah 1–6 & sub-menu |
| **Table Header & Pill** | `Inter` | `12px` | `500` | `1.30` | `#6C6C6C` | Header kolom `#F4F4F4`, badge status, caption bantu |
| **Stage PID/IFP (Simulasi)** | `Plus Jakarta Sans` / `Inter` | Heading `>= 44px`, Body `>= 24px` | `600` / `500` | `1.35` | `#1B1B1B` (kontras `>= 7:1`) | **Khusus** di dalam pratinjau kanvas MPI 16:9 sesuai `PRD.md` 4.6.B |

### 2.4. Kepadatan Spasi, Grid, & Sudut (*Corner Radius*)

- **Grid Dasar**: kelipatan `4px` (`4, 8, 12, 16, 20, 24px`).
- **Kepadatan Ruang Kerja (*Compact Editorial SaaS*)**:
  - Jarak antar panel di atas kanvas `#F3F3F3`: `12px`.
  - *Padding* dalam panel utama: `16px` vertikal × `20px` horizontal.
  - Tinggi baris tabel data (ATP, Daftar Mapel, Minggu Efektif): `42px–46px` dengan batas bawah `1px solid #EAEAEA`.
  - Tinggi kontrol input, *dropdown*, dan tombol standar: `36px` (tombol kompak header `32px`).
- **Hierarki Sudut**:
  - Frame panel utama & kontainer sidebar: `16px`.
  - Banner informasi, kotak pengalih mapel aktif, & sub-panel: `12px`.
  - Tombol, input, *segmented toggle*, & item aktif sidebar: `8px`.
  - Ikon kotak `26×26px` di sidebar & pil status semantik: `6px`.

---

## 3. Piagam Anti-AI-Slop (Larangan Keras Desain)

Dokumen ini melarang keras estetika generik "buatan AI" yang sering merusak keterbacaan aplikasi pendidikan:

| Dilarang Keras (*Anti-AI Slop*) | Pengganti Wajib Terkunci Referensi |
| :--- | :--- |
| Gradasi ungu-biru neon (`linear-gradient(135deg, #6366f1, #a855f7)`) di tombol, header, atau banner | Warna datar solid (`#7B5CE0` untuk tombol primer, `#EDE9F5` datar untuk banner informasi, `#F9F9F9` datar untuk panel) |
| Efek *glow* bercahaya, *glassmorphism* (`backdrop-filter: blur`), atau mode gelap neon | Permukaan *alabaster* terang (`#F9F9F9`) dengan batas garis tipis presisi (`1px solid #EAEAEA`) |
| *Drop-shadow* tebal atau kartu mengambang dramatis | `box-shadow: none` pada semua panel; bayangan hanya `0 2px 8px rgba(27,27,27,0.06)` untuk *popover* mengambang |
| Tata letak *card-heavy uniform grid* (deretan kotak KPI 3×3 / 4×2 yang seragam dan mubazir) | Komposisi **asimetris berorientasi tugas**: *sidebar bertahap + banner kontekstual + split master-detail / tabel terstruktur / meteran segmen horizontal / editor dokumen / panggung 16:9* |
| Penomoran atau dekorasi ikon gradasi warna-warni acak | Ikon monokrom tipis (`1.5px` *stroke*) di kotak `26×26px` `#EFEFEF`, berubah ke `#A888F5` hanya pada langkah aktif |

---

## 4. Arsitektur Shell & Navigasi Alur Bertahap (*Step-by-Step Workspace*)

Mengadaptasi langsung struktur kerangka `EduCore`:

```text
+---------------------------------------------------------------------------------------------------+
| [Sidebar Kiri 248px — #F9F9F9, border-right 1px #EAEAEA] | [Area Kerja Utama — #F3F3F3 canvas]     |
|                                                          |                                         |
|  [Logo App]  Peracik Prompt Guru              [Collapse] |  [Top Header Bar 56px — #F9F9F9]        |
|                                                          |  Judul Langkah + Breadcrumb Fase/Mapel  |
|  +----------------------------------------------------+  |  Kanan: [Status Simpan] [Ekspor v] [CTA]|
|  | [Badge #F85E06] Matematika • Fase D            [v] |  |-----------------------------------------|
|  |                 SMP/MTs • VII-A • 2025/2026        |  |  [Inline Banner 40px — #EDE9F5]         |
|  +----------------------------------------------------+  |  Info sinkronisasi JP / rujukan silang  |
|                                                          |-----------------------------------------|
|  ALUR KERJA HULU KE HILIR                                |                                         |
|  [1] Kalender & Minggu Efektif        (dot #5BB98A)      |  [Main Workspace Canvas — Asimetris]    |
|  [2] Katalog BSKAP 2025               (dot #5BB98A)      |  Menyesuaikan struktur tiap Modul 1–6   |
|  [3] Penyusun CP -> TP -> ATP         (dot #A888F5)*     |  (Split-pane, Matrix Table, Document    |
|  [4] Prota, Promes & KKTP             (belum)            |   Editor, atau Stage Pratinjau 16:9)    |
|  [5] Editor RPM, LKPD & Rubrik        (belum)            |                                         |
|  [6] Studio MPI (PID / IFP 16:9)      (belum)            |                                         |
|                                                          |                                         |
|  ------------------------------------------------------  |                                         |
|  [Settings] Preferensi Sekolah & Durasi JP               |                                         |
|  [Export]   Pusat Unduhan Multi-Format                   |                                         |
|  [Avatar]   Profil Guru • NIP / Sekolah                  |                                         |
+---------------------------------------------------------------------------------------------------+
```

### Pola Komponen Inti Hasil Adaptasi Referensi
1. **Workspace Context Switcher** (kiri atas): kotak `#FFFFFF`, `1px solid #DCDCE0`, radius `12px`, badge ikon terakota `#F85E06` (`32×32px`), menampilkan **Mapel + Fase aktif** beserta **Rombel & Tahun Ajaran**. Mengklik kotak ini membuka *quick-switcher* proyek ajar tanpa kehilangan progres.
2. **Step-by-Step Navigation List**: tiap modul memiliki ikon kotak `26×26px` (`#EFEFEF` pasif, `#A888F5` + ikon putih saat aktif) dan indikator status di kanan (*titik hijau `#5BB98A` selesai*, *titik violet `#A888F5` sedang dikerjakan*, *kosong belum diisi*). Sidebar dapat diciutkan menjadi `64px` (ikon saja) pada layar laptop kecil atau saat memakai Studio MPI Modul 6.
3. **Inline Contextual Banner** (`40px`, latar `#EDE9F5`, border `1px solid #DCD6F2`, radius `12px`): tepat di bawah header halaman, menampilkan status penting lintas modul (mis. *"Kuota Semester 1: 85 JP (18 Minggu Efektif) — Sinkron dari Modul 1"* atau catatan rujukan Lampiran II untuk guru SMK/Paket) beserta satu tautan aksi cepat di sisi kanan.
4. **Segmented Horizontal Meter** (adaptasi `Course Progress Overview`): bar garis vertikal kecil rapat yang merepresentasikan alokasi JP secara visual instan (`#5BB98A` terpakai, `#FFB96F` cadangan/sisa, `#B93842` melebihi kuota).
5. **Status Pills Ber-Dot**: kapsul *soft-rounded* (`6px` radius, padding `4px 10px`, dot `6px` di kiri teks) untuk membedakan asal data & tingkat kompetensi secara langsung.

---

## 5. Blueprint Antarmuka Rinci Modul 1 sampai Modul 6

### 5.1. Modul 1 — Input Kalender, Jadwal, Beban Ajar & Analisis Minggu Efektif Otomatis
- **Tata Letak Asimetris**: `2 kolom (42% kiri : 58% kanan)` di atas kanvas `#F3F3F3` dengan jarak `12px`.
- **Panel Kiri (Input Hulu — `#F9F9F9`)**:
  - **Identitas & Beban Ajar**: Nama Sekolah, Tahun Ajaran, Jenjang (menentukan default durasi JP: `30/35/40/45 menit`), Hari Belajar (`Segmented Control`: `5 Hari` | `6 Hari`).
  - **Jadwal Mingguan Interaktif**: baris hari (`Senin`–`Sabtu`) dengan tombol *toggle* aktif dan input angka `JP` (`tabular-nums`).
  - **Kalender Rentang Semester & Daftar Hari Non-KBM**: pemilih tanggal mulai–selesai Semester 1 & 2, ditambah tabel ringkas *Agenda Non-Efektif* (`Libur Nasional`, `STS`, `SAS`, `MPLS`, `Classmeeting`) dengan *pill* warna aprikot/rose.
- **Panel Kanan (Output Deterministik — `#F9F9F9`)**:
  - **Strip Ringkasan Atas (3 metrik sebaris dalam 1 panel horizontal berpemisah hairline vertikal, bukan 3 kartu terpisah)**: `Minggu Efektif Sem 1 & 2`, `Pertemuan Efektif Spesifik Mapel`, `Total JP Efektif (Bersih setelah Cadangan)`.
  - **Segmented Progress Bar** proporsi Minggu Efektif (`#5BB98A`) vs Tidak Efektif (`#FFB96F`) vs Libur (`#B93842`).
  - **Tabel Matriks Rincian Bulanan**: kolom `Bulan | Jml Minggu | Tidak Efektif | Minggu Efektif | Pertemuan Mapel | Total JP | Keterangan`, seluruh angka `tabular-nums`, langsung menjadi sumber angka Modul 3 & 4.

### 5.2. Modul 2 — Katalog Cascading BSKAP 2025 (`/data/bskap-2025/`)
- **Tata Letak Asimetris**: *Top Cascading Filter Strip* + *Split Master-Detail (`32%` kiri daftar elemen : `68%` kanan inspektor 3 tab)*.
- **Top Cascading Selector Bar (`#F9F9F9`, `1px solid #EAEAEA`, radius `12px`)**:
  1. `Jenjang / Lampiran` (dibaca dari `index.json -> jenjang_menu`).
  2. `Mata Pelajaran` (pencarian cepat + indikator badge khusus jika guru SMK/Paket memilih mapel umum yang merujuk ke `Lampiran II`).
  3. `Fase` (`Fase Fondasi` / `A`–`F` sesuai daftar fase mapel terpilih).
- **Panel Kiri (Daftar Elemen CP)**: daftar seluruh elemen pada fase terpilih lengkap dengan *checkbox* pemilihan untuk semester berjalan, jumlah `butir_kompetensi`, serta nomor halaman SK sumber (mis. `hal. 116–118`).
- **Panel Kanan (Inspektor Modular 3 Tab — `Segmented Control`)**:
  - Tab **`CP Resmi`**: menampilkan `Rasional`, `Tujuan`, `Karakteristik`, dan teks CP verbatim elemen terpilih dengan badge hijau `#CBE8DB / #156148` bertuliskan `Verbatim KepKa BSKAP 046/2025`.
  - Tab **`Pembelajaran Mendalam`**: menampilkan 8 Dimensi Profil Lulusan yang termuat eksplisit, Elemen Proses pendukung, serta pemetaan awal **Memahami / Mengaplikasi / Merefleksi** dengan badge ungu lembut `#DCD8ED / #3C2888` bertuliskan `Turunan Deterministik`.
  - Tab **`Indikator Asesmen`**: menampilkan daftar KKO terdeteksi, `indikator_ketercapaian`, rekomendasi bentuk asesmen, serta `catatan_sumber` yang transparan.

### 5.3. Modul 3 — Penyusun CP → TP → ATP dengan Indikator Anggaran JP Real-Time
- **Tata Letak**: *Sticky JP Budget Bar* di atas + *Full-Width Reorderable ATP Table* + *Side Drawer Editor TP* (muncul hanya saat menyunting/memecah TP agar ruang tabel tetap lega).
- **Sticky JP Budget Meter (Adaptasi `Course Progress Overview`)**:
  - Menampilkan kuota dari Modul 1: `Terpakai: 80 JP / Kuota Efektif Sem 1: 85 JP (Sisa 5 JP)` lengkap dengan bar segmen tipis horizontal.
  - Status warna otomatis: hijau `#5BB98A` saat `Terpakai == Kuota`, aprikot `#FFB96F` saat masih ada sisa JP, dan rose `#B93842` + pesan peringatan di banner saat `Terpakai > Kuota`.
- **Tabel Penyusun ATP (`Student List` style)**:
  - Tombol primer `#7B5CE0`: `+ Turunkan TP dari Elemen CP` dan aksi sekunder `Auto-Susun TP Awal`.
  - Kolom tabel: `Handle Urut` | `Kode TP` | `Elemen` | `Kalimat Tujuan Pembelajaran (TP)` | `Dimensi Profil` | `Sem` | `JP` (`input inline tabular-nums`) | `Aksi`.

### 5.4. Modul 4 — Generator Matriks Prota, Promes & KKTP
- **Tata Letak**: `Segmented Switch` utama (`Program Tahunan (Prota)` | `Program Semester (Promes)` | `KKTP`) di baris toolbar atas, diikuti satu kanvas kerja lebar penuh agar tabel matriks tidak terpotong.
- **Tampilan Prota**: tabel ringkas Semester 1 & Semester 2 berisi `No`, `Kode TP`, `Elemen`, `TP / Lingkup Materi`, `Alokasi JP`, dengan baris total bawah yang terkunci ke Analisis Minggu Efektif.
- **Tampilan Promes (Matriks Kalender)**:
  - Kolom kiri: `TP & JP`. Kolom kanan: grup bulan (`Jul`–`Des` / `Jan`–`Jun`) terbagi ke kolom minggu `M1–M5`.
  - **Sinkronisasi Visual Modul 1**: kolom minggu yang tidak efektif otomatis diarsir abu-abu `#F2F2F2` (atau rose muda `#FDECEC` untuk libur/STS/SAS) dan **terkunci** (*non-editable*) sehingga JP tidak dapat dialokasikan ke minggu libur. Sel aktif menampilkan input angka JP kompak (`tabular-nums`).
- **Tampilan KKTP (3 Pendekatan Resmi)**:
  - Pemilih pendekatan per TP: `Deskripsi Kriteria` | `Rubrik 4 Tingkat` | `Interval Nilai`.
  - Pada mode **Rubrik 4 Tingkat**, keempat level memakai skema warna pil referensi yang konsisten:
    1. `Baru Berkembang` → `#FDECEC / #B93842`
    2. `Layak` → `#F3E1D2 / #974716`
    3. `Cakap` → `#CBE8DB / #156148`
    4. `Mahir` → `#DCD8ED / #3C2888`

### 5.5. Modul 5 — Editor RPM, Lampiran LKPD & Rubrik Asesmen
- **Tata Letak *Document-First Split* (`252px` outline kiri sticky : `1fr` kanvas dokumen `#F9F9F9` lebar baca maks `840px`)**:
  - **Navigasi Dokumen Kiri**: lompat cepat antar bagian (`Identitas`, `I. Identifikasi`, `II. Desain Pembelajaran`, `III. Pengalaman Belajar`, `IV. Asesmen`, `Lampiran 1: LKPD`, `Lampiran 2: Rubrik & Soal`) + tombol `Salin Prompt RPM` dan `Generate Draft` di bagian atas.
  - **Bagian III — Pengalaman Belajar (Inti RPM)**:
    - Setiap blok aktivitas (`Kegiatan Awal`, `Memahami`, `Mengaplikasi`, `Merefleksi`, `Penutup`) memiliki header datar `1px solid #EAEAEA` berisi **alokasi menit**, **pil Sintaks** (`Memahami` / `Mengaplikasi` / `Merefleksi`), dan **pil Prinsip Pembelajaran Mendalam**:
      - `Berkesadaran (Mindful)` → `#EDE9F5 / #3C2888`
      - `Bermakna (Meaningful)` → `#CBE8DB / #156148`
      - `Menggembirakan (Joyful)` → `#F3E1D2 / #974716`
  - **Tab / Bagian Terpadu Lampiran**:
    - **Lampiran 1 — LKPD**: setiap aktivitas di LKPD (`Zona Memahami`, `Zona Mengaplikasi`, `Zona Merefleksi`) menampilkan badge penaut ke langkah RPM terkait agar guru melihat keterikatan 1-on-1 secara langsung.
    - **Lampiran 2 — Rubrik Asesmen & Instrumen**: menampilkan kisi-kisi, soal HOTS/kontekstual, kunci jawaban, rubrik analitik 4 tingkat tersinkron dari KKTP Modul 4, serta lembar observasi 8 Dimensi Profil Lulusan.

### 5.6. Modul 6 — Studio MPI (Multimedia Pembelajaran Interaktif) untuk Layar Sentuh PID / IFP
- **Tata Letak Studio Split (`34%` panel konfigurasi & prompt kiri : `66%` panggung pratinjau `16:9` kanan)**:
  - **Panel Kiri (`#F9F9F9`)**:
    - **Sumber Konteks Otomatis**: ringkasan terikat dari Modul 5 (`TP Aktif`, `Aktivitas LKPD`, `Jumlah Soal Kuis`).
    - **Checklist Optimasi PID/IFP**: *toggle* aktif untuk `Touch Target >= 64px`, `Tipografi Kelas >= 24px/44px`, `Zero Hover`, `Kanvas Anotasi Stylus`, dan `Mode Kolaborasi Split-Screen`.
    - **Segmented Tab**: `Prompt MPI (Siap Salin)` | `Kode HTML5 Offline` (menggunakan `JetBrains Mono 13px` dengan tombol `Copy Prompt` & `Paste / Muat HTML5`).
  - **Panel Kanan — Stage Pratinjau Rasio `16:9` Terkunci**:
    - **Toolbar Kontrol Stage Atas**:
      - Pengalih Resolusi Simulasi (`1920×1080 FHD` | `1280×720` | `3840×2160 4K` diskalakan proporsional).
      - **Toggle `Simulasi Sentuh PID`**: mengubah kursor menjadi indikator sentuhan jari `64×64px`, menonaktifkan seluruh efek `:hover`, dan menampilkan *overlay* inspeksi batas minimal area sentuh `64×64px` (hijau jika lolos, rose jika terlalu kecil) + indikator *zero page scroll*.
      - **Toggle `Mode Anotasi Stylus`**: mengaktifkan *overlay canvas* transparan tepat di atas pratinjau `16:9` dengan pilihan tinta (`#1B1B1B`, `#F85E06`, `#7B5CE0`), penghapus, dan tombol `Bersihkan Coretan`.
      - Tombol `Fullscreen Preview` untuk uji langsung di layar kelas.
    - **Kanvas Stage `16:9` (`aspect-ratio: 16 / 9`, `#FFFFFF` di dalam bingkai panel gelap tipis `#1B1B1B` 2px)**:
      - Menampilkan *Scene 1–5* (`Berkesadaran` → `Memahami` → `Mengaplikasi` → `Cek Pemahaman` → `Merefleksi`) dengan **Ergonomic Bottom Reach Bar** di bagian bawah stage agar mudah dijangkau jari guru maupun murid di papan PID 65"–86".

---

## 6. Integrasi Data `/data/bskap-2025/` ke `TeacherWorkspaceState`

### 6.1. Alur Pemuatan Data (*Lazy Loading & Immutable Snapshot*)

```mermaid
flowchart LR
    IDX["/data/bskap-2025/index.json"] -->|"1. Muat saat boot (Menu Modul 2)"| UI2["Cascading Selector Jenjang -> Mapel -> Fase"]
    UI2 -->|"2. Pilih file_path (mis. matematika_fase_d.json)"| MOD["File JSON Modular BSKAP 2025"]
    MOD -->|"3. Kunci sbg bskapSnapshot (Read-Only)"| WS["TeacherWorkspaceState"]
    M1["Input Kalender & Jadwal (Modul 1)"] -->|"4. Kalkulasi deterministik ME & JP"| WS
    WS -->|"5. Sinkron reaktif ke hilir"| DOWN["TP/ATP -> Prota/Promes/KKTP -> RPM/LKPD/Rubrik -> Prompt MPI"]
```

### 6.2. Aturan Kontrak & Pemetaan Bidang Data

1. **Pemuatan Bertahap (*Lazy-Load*)**: Aplikasi **tidak** memuat seluruh 578 file sekaligus; pada awal sesi hanya memuat `index.json`, lalu mengunduh satu file modular terpilih sesuai `file_path` di `index.json`.
2. **Penanganan Rujukan Silang SMK/MAK & Paket A/B/C**: Jika pengguna di `Lampiran III` atau `Lampiran IV` memilih kelompok mata pelajaran umum (yang di `catatan_lintas_lampiran` atau `ketentuan_umum.json` merujuk ke `Lampiran II`), UI menampilkan *banner* informasi `#EDE9F5` dan secara transparan mengarahkan pemuatan JSON ke file padanannya di `lampiran-2-sd-smp-sma/`.
3. **Pemisahan *Immutable Snapshot* vs *Editable State***:
   - `ws.bskapSnapshot` menyimpan salinan `cp`, `pembelajaran_mendalam.sumber_eksplisit_pdf`, dan `asesmen.catatan_sumber` secara **read-only** (*anti-hallucination guardrail*).
   - Suntingan guru (`tp_atp`, `prota_promes`, `rpm_list`, `prompt_mpi_pid`) disimpan di cabang terpisah dalam `TeacherWorkspaceState` yang merujuk `kode_elemen` dan `butir_kompetensi` melalui ID stabil.
4. **Propagasi Reaktif Hulu-ke-Hilir**:
   - Perubahan tanggal libur atau jadwal JP di Modul 1 langsung memperbarui `analisis_minggu_efektif`, indikator kuota JP di Modul 3, dan sel minggu terkunci di matriks Promes Modul 4.
   - Perubahan TP atau KKTP di Modul 3–4 otomatis memperbarui konteks RPM Modul 5, sementara penyuntingan skenario & kuis di Modul 5 otomatis menyegarkan isi *blended context* pada Prompt MPI di Modul 6.

---

## 7. Spesifikasi Tombol & Pipeline Ekspor Multi-Format

### 7.1. Penempatan & Tata Letak Tombol Ekspor
- **Header Bar Global (kanan atas)**:
  - Tombol sekunder **`Ekspor v`** (`border 1px #DCDCE0`, `#FFFFFF`) membuka *dropdown* bersih berisi format yang tersedia untuk modul aktif, serta opsi **`Ekspor Bundel Lengkap (1 Semester)`**.
  - Tombol aksi utama di kanan (`#7B5CE0` teks putih) khusus untuk aksi kontekstual modul aktif (mis. **`Salin Prompt MPI`** di Modul 6 atau **`Unduh HTML5 Offline`**).
- **Footer / Toolbar Lokal Per Modul**: menyediakan tombol satu-klik langsung tanpa perlu membuka menu bertingkat saat guru sedang fokus di modul tertentu.

### 7.2. Matriks Format Ekspor & Perilaku Antarmuka

| Format Ekspor | Modul Tersedia | Penamaan File / Output | Perilaku UI & Validasi Sebelum Ekspor |
| :--- | :--- | :--- | :--- |
| **DOCX** (`.docx`) | Modul 1 (ME), Modul 3 (TP–ATP), Modul 4 (Prota/Promes/KKTP), Modul 5 (RPM + LKPD + Rubrik) | `Perangkat_<Mapel>_<Fase>_<Modul>.docx` | Jika `Σ JP(TP) != Total JP Efektif`, tampilkan dialog konfirmasi lembut (boleh lanjut dengan catatan atau kembali ke Modul 3). Memakai format kertas A4 siap tanda tangan kepala sekolah. |
| **PDF** (`.pdf`) | Modul 1, 3, 4, 5 | `Perangkat_<Mapel>_<Fase>_<Modul>.pdf` | Pratinjau cetak ringkas; khusus Promes otomatis memakai orientasi *Landscape* agar matriks bulan × minggu terbaca utuh tanpa terpotong. |
| **Copy Prompt** (*Clipboard*) | Modul 3 (bantu TP), Modul 5 (Prompt RPM lengkap), Modul 6 (**Prompt MPI PID/IFP**) | Teks terstruktur ke *clipboard* | Perubahan label tombol sementara `2 detik` menjadi `Tersalin ke Clipboard` dengan ikon centang `#156148` + indikator jumlah karakter/estimasi token. |
| **Single-File HTML5 Offline** (`.html`) | **Modul 6 (MPI PID/IFP)** | `MPI_<Mapel>_<Fase>_<KodeTP>.html` | Menjalankan **Checklist Validasi PID Pra-Unduh** (cek *single-file* tanpa `<script src="http...">` eksternal wajib, cek *meta viewport*, cek keberadaan *pointer events* / handler sentuh, cek *overflow*). File langsung dapat dibuka ganda di browser bawaan PID/IFP sekolah tanpa internet. |
