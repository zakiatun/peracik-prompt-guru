# Product Requirements Document (PRD)
## Peracik Prompt untuk Guru — Orkestrasi Perangkat Ajar BSKAP 2025, Rencana Pembelajaran Mendalam (RPM), dan MPI Layar Sentuh PID/IFP

- **Versi Dokumen**: 1.0 (Fondasi Arsitektur & Produk)
- **Tanggal**: 13 Desember 2026
- **Basis Regulasi Utama**:
  - Keputusan Kepala BSKAP Kemendikdasmen Nomor `046/H/KR/2025` tentang Capaian Pembelajaran pada PAUD, Jenjang Pendidikan Dasar, dan Jenjang Pendidikan Menengah (ditetapkan 16 Juli 2025; mencabut KepKa BSKAP `32/H/KR/2024`).
  - Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 10 Tahun 2025 (Standar Kompetensi Lulusan — 8 Dimensi Profil Lulusan).
  - Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 12 Tahun 2025 (Standar Isi) & Nomor 13 Tahun 2025 (Perubahan Kurikulum).
- **Basis Data Lokal Terverifikasi**: `/data/bskap-2025/` (`index.json` + `578` file JSON modular mencakup `290` mata pelajaran CP dan `576` kombinasi mata pelajaran × fase di seluruh Lampiran I–V).

---

## 1. Visi Produk & Masalah yang Diselesaikan

### 1.1. Latar Belakang Masalah
Guru di Indonesia menghadapi tiga beban administratif sekaligus saat mengimplementasikan pembaruan Kurikulum BSKAP 2025 dan pendekatan **Pembelajaran Mendalam (*Deep Learning*)**:
1. **Fragmentasi Dokumen**: Dokumen CP resmi (`KepKaBSKAP-046_2025-ttg-CP.pdf`) berisi `1.691` halaman. Guru harus mencari CP secara manual, menghitung minggu efektif dari kalender akademik, menyusun TP–ATP, Prota, Promes, KKTP, RPM, LKPD, hingga rubrik asesmen di file terpisah yang sering tidak sinkron jumlah jam pelajarannya (JP).
2. **Kesenjangan Pedagogi Pembelajaran Mendalam**: Banyak template modul ajar lama belum mengintegrasikan **8 Dimensi Profil Lulusan**, tiga prinsip pembelajaran (**Berkesadaran/*Mindful***, **Bermakna/*Meaningful***, **Menggembirakan/*Joyful***), serta tiga pengalaman belajar (**Memahami → Mengaplikasi → Merefleksi**) secara operasional hingga ke LKPD dan asesmen.
3. **Optimalisasi Perangkat Kelas Modern (PID / IFP)**: Sekolah penerima bantuan maupun pengguna **Papan Interaktif Digital (PID) / Interactive Flat Panel (IFP)** sering hanya memakai layar sentuh raksasa tersebut sebagai proyektor pasif (PDF/PPT statis), karena guru tidak memiliki waktu untuk merancang **Multimedia Pembelajaran Interaktif (MPI)** yang ramah sentuhan jari (*touch-first*), terbaca dari belakang kelas, dan berjalan *offline*.

### 1.2. Visi Produk
**Peracik Prompt untuk Guru** adalah aplikasi orkestrasi perangkat ajar **hulu-ke-hilir** berbasis *Single Source of Truth* (SSOT). Guru cukup mengisi konfigurasi kalender, jadwal, dan memilih mata pelajaran–fase sekali di hulu; seluruh perangkat ajar (Analisis Minggu Efektif, CP–TP–ATP, Prota, Promes, KKTP, RPM + LKPD + Rubrik Asesmen) terhitung dan tersusun selaras, lalu menghasilkan **Prompt MPI siap eksekusi** (maupun pratinjau HTML5 langsung) yang dioptimalkan khusus untuk layar sentuh PID/IFP.

---

## 2. Persona Pengguna & Cakupan Jenjang

Basis data [index.json](file:///Users/zakiatunnufus/Documents/PERACIK%20PROMPT%20UNTUK%20GURU/data/bskap-2025/index.json) mencakup seluruh 5 Lampiran resmi BSKAP 2025:

| Persona Guru | Lampiran Sumber | Cakupan Fase | Jumlah Entri di `data/bskap-2025/` |
| :--- | :--- | :--- | :--- |
| **Guru PAUD / TK / RA** | Lampiran I (`lampiran-1-paud`) | Fase Fondasi | 1 program (3 elemen) |
| **Guru SD/MI, SMP/MTs, SMA/MA** | Lampiran II (`lampiran-2-sd-smp-sma`) | Fase A–F | 46 mapel (`132` kombinasi mapel × fase) |
| **Guru SMK/MAK** | Lampiran III (`lampiran-3-smk-mak`) + rujukan Lampiran II untuk 16 mapel umum | Fase E–F | 183 mapel kejuruan (`184` kombinasi) + 2 ketentuan (`ketentuan_umum.json`, `ketentuan_mapel_pilihan.json`) |
| **Tutor Kesetaraan Paket A/B/C** | Lampiran IV (`lampiran-4-paket-a-b-c`) + rujukan Lampiran II untuk mapel umum | Fase A–F | 11 muatan pemberdayaan & keterampilan (`64` kombinasi) |
| **Guru Pendidikan Khusus (TKLB–SMALB)** | Lampiran V (`lampiran-5-pendidikan-khusus`) | Fase Fondasi–F | 49 mapel/program kebutuhan khusus (`195` kombinasi) |

---

## 3. Peta Alur Kerja Hulu-ke-Hilir (*End-to-End Workflow*)

Prinsip inti arsitektur: **data mengalir ke hilir secara deterministik**; perubahan pada kalender atau jadwal di Modul 1 otomatis memperbarui kuota JP di Modul 3–5 tanpa menimpa suntingan teks guru secara destruktif.

```mermaid
flowchart TD
    M1["Modul 1: Profil Mengajar, Kalender Akademik, Jadwal & Beban Ajar"] --> AME["Engine Analisis Minggu Efektif (ME) & Kuota JP Semester 1 & 2"]
    M2["Modul 2: Katalog BSKAP 2025 (/data/bskap-2025/index.json)"] --> JSON3["Data Modular: CP + Pembelajaran Mendalam + Asesmen"]
    AME --> M3["Modul 3: Penurunan CP -> TP -> ATP (Validasi Σ JP = Total JP Efektif)"]
    JSON3 --> M3
    M3 --> M4["Modul 4: Prota, Promes (Matriks Kalender), & KKTP"]
    M4 --> M5["Modul 5: Generator RPM (Mindful-Meaningful-Joyful & Memahami-Mengaplikasi-Merefleksi)"]
    M5 --> LAMP["Lampiran Otomatis: LKPD Interaktif & Rubrik Asesmen"]
    M5 --> M6["Modul 6: Generator Prompt MPI (Dioptimalkan untuk Layar Sentuh PID/IFP)"]
    LAMP --> M6
    M6 --> OUT["Output: Single-File HTML5 Offline-Ready / Prompt Siap Salin untuk AI"]
```

---

## 4. Spesifikasi Fungsional Per Modul

### 4.1. Modul 1 — Input Kalender Akademik, Jadwal Pelajaran, Beban Ajar & Analisis Minggu Efektif Otomatis

#### A. Input Pengguna (Hulu)
1. **Identitas Satuan Pendidikan & Mengajar**:
   - Nama sekolah, tahun ajaran (mis. `2025/2026`), jenjang/lampiran, fase, kelas/rombel (mis. `VII-A`), nama guru, NIP/NUPTK, kepala sekolah.
2. **Lingkup Periode Penyusunan & Kalender Akademik**:
   - **Lingkup Periode Penyusunan** (*Segmented Switch*): `Semester 1 (Ganjil)` | `Semester 2 (Genap)` | `1 Tahun Penuh`. Penggantian periode bersifat **non-destruktif** (data rentang tanggal, agenda non-KBM, JP cadangan, TP, Promes, dan RPM milik semester lain tetap tersimpan aman di *state*).
   - Tanggal mulai & akhir semester (atau impor template kalender dinas provinsi/kabupaten + edit manual); hanya form rentang semester & JP cadangan yang termasuk periode terpilih yang ditampilkan.
   - Daftar rentang tanggal **Hari Non-Efektif / Tidak Ada KBM**:
     - Hari libur nasional & cuti bersama.
     - Libur semester / awal puasa / hari raya.
     - Kegiatan terstruktur sekolah non-tatap muka (MPLS, STS/PTS, SAS/PAS, classmeeting, jeda semester, ANBK/ujian sekolah, pembagian rapor).
   - Pengaturan hari belajar per minggu (`5 hari`: Senin–Jumat, atau `6 hari`: Senin–Sabtu).
3. **Jadwal Pelajaran & Beban Ajar**:
   - Pemetaan jadwal tatap muka kelas yang diampu: hari apa saja mapel diajarkan dan berapa **JP per pertemuan** (mis. Matematika SMP: Senin `3 JP` + Kamis `2 JP` = `5 JP/minggu`).
   - Durasi 1 JP sesuai jenjang (PAUD `30 mnt`, SD `35 mnt`, SMP `40 mnt`, SMA/SMK `45 mnt`, dapat disesuaikan untuk SLB/Paket).
   - Opsi alokasi JP cadangan/asesmen sumatif (mis. 1–2 pertemuan per semester disisihkan otomatis untuk asesmen lingkup materi & pengayaan).

#### B. Logika Kalkulasi Analisis Minggu Efektif (Deterministik)
Sistem menghitung kalender secara presisi hingga level **hari dan tanggal pertemuan**, bukan sekadar taksiran bulan:
- $\text{Total Minggu Kalender}$ per bulan & per semester.
- $\text{Minggu Tidak Efektif}$: minggu di mana tidak ada hari belajar efektif atau seluruh hari jadwal mapel bertepatan dengan agenda non-KBM.
- $\text{Minggu Efektif (ME)} = \text{Total Minggu} - \text{Minggu Tidak Efektif}$.
- $\text{Pertemuan Efektif Spesifik Mapel}$: jumlah tanggal aktual yang jatuh pada hari jadwal mapel dan **tidak** bertabrakan dengan tanggal libur/non-KBM.
- $\text{Total JP Efektif} = \sum (\text{Pertemuan Efektif}_i \times \text{JP per Hari}_i)$.
- $\text{Total JP Intrakurikuler Tersedia} = \text{Total JP Efektif} - \text{JP Cadangan/Sumatif}$.

#### C. Output Modul 1
- Ringkasan metrik, *progress bar* minggu efektif, dan tabel **Rincian Minggu Efektif** per bulan (Juli–Desember untuk Semester 1; Januari–Juni untuk Semester 2) ditampilkan fokus sesuai **Lingkup Periode Penyusunan** terpilih.
- Ringkasan **Total Pertemuan Efektif**, **Total JP Efektif**, dan daftar tanggal KBM aktual yang siap disuntikkan ke **Promes**.

---

### 4.2. Modul 2 — Katalog & Selector Kurikulum BSKAP 2025 (`data/bskap-2025/`)

1. **Menu Bertingkat (*Cascading Dropdown*)** membaca `data/bskap-2025/index.json`:
   - **Langkah 1**: Pilih Jenjang / Lampiran (`Lampiran I`–`V`).
   - **Langkah 2**: Pilih Mata Pelajaran (jika guru SMK/Paket memilih mapel umum, sistem otomatis menampilkan rujukan ke `Lampiran II` sesuai `catatan_lintas_lampiran` dan `ketentuan_umum.json`).
   - **Langkah 3**: Pilih Fase (`Fase Fondasi`, `Fase A`–`F`).
   - **Langkah 4**: Pilih atau centang **Elemen CP** yang akan dirancang pada semester berjalan.
2. **Pratinjau 3 Pilar JSON**:
   - Tab **CP Resmi**: Rasional, Tujuan, Karakteristik (Elemen Konten/Proses), dan teks verbatim CP + `butir_kompetensi`.
   - Tab **Pembelajaran Mendalam**: Dimensi Profil Lulusan eksplisit dari PDF, Elemen Proses, prinsip *Mindful-Meaningful-Joyful*, serta pemetaan awal *Memahami–Mengaplikasi–Merefleksi*.
   - Tab **Asesmen**: Kata Kerja Operasional (KKO) terdeteksi, indikator awal, dan catatan transparansi sumber PDF.

---

### 4.3. Modul 3 — Penurunan CP → TP → ATP

1. **Dekomposisi CP ke Tujuan Pembelajaran (TP)**:
   - Setiap `butir_kompetensi` di dalam `cp.capaian_pembelajaran_fase.elemen` dipecah menjadi satu atau lebih **TP** berstruktur:
     - `kode_tp` (mis. `MTK.D.4.1.1`)
     - `elemen_asal` (`4.1 Bilangan`)
     - `kompetensi_kko` (diambil langsung dari KKO CP)
     - `lingkup_materi`
     - `kalimat_tp` (memuat Kompetensi + Lingkup Materi + Konteks/Variasi bermakna)
     - `dimensi_profil_lulusan` (tag dari 8 Dimensi Profil Lulusan)
     - `alokasi_jp` (input/saran JP per TP)
     - `semester` (`1` atau `2`)
2. **Penyusunan Alur Tujuan Pembelajaran (ATP)**:
   - Guru dapat menyusun urutan TP (*drag-and-drop* / naik-turun) secara progresif (dari konkret ke abstrak, sederhana ke kompleks).
   - Pengelompokan TP lintas elemen dalam satu semester diperbolehkan (mis. `Bilangan` lalu `Aljabar` lalu `Pengukuran` di Semester 1).
3. **Validasi Anggaran JP (*Budget Guardrail*)**:
   - Indikator *real-time* (*Sticky JP Budget Meter*): `Terpakai: X JP / Kuota Efektif: Y JP`, serta daftar TP dan aksi penurunan TP otomatis berfokus pada **Lingkup Periode Penyusunan** aktif dari Modul 1.
   - Sistem memberi peringatan jika `Σ JP(TP) > Total JP Efektif` (kelebihan beban) atau `Σ JP(TP) < Total JP Efektif` (sisa jam belum teralokasi) pada semester dalam periode aktif.

---

### 4.4. Modul 4 — Generator Prota, Promes & KKTP

1. **Program Tahunan (Prota)**:
   - Rekap otomatis menyesuaikan **Lingkup Periode Penyusunan** (Semester 1, Semester 2, atau Semester 1 & 2 untuk 1 Tahun Penuh) berisi: Nomor/Kode TP, Elemen, Ringkasan Materi/TP, dan Alokasi JP, dengan total akhir sama persis dengan Analisis Minggu Efektif Modul 1.
2. **Program Semester (Promes)**:
   - Matriks tabel otomatis **TP × Bulan × Minggu ke-1..5** yang otomatis mengikuti semester aktif (dan menyediakan pengalih Sem 1 / Sem 2 saat periode 1 Tahun Penuh).
   - Minggu tidak efektif dari Modul 1 otomatis diarsir/ditandai (mis. `STS`, `Libur`, `SAS`) dan tidak dapat diisi distribusi JP sehingga jadwal tidak pernah bertabrakan dengan hari libur.
   - Distribusi JP tiap TP ditampilkan per minggu hingga tanggal asesmen akhir semester.
3. **Kriteria Ketercapaian Tujuan Pembelajaran (KKTP)**:
   - Untuk setiap TP, sistem menyediakan **3 format resmi** yang dapat dipilih guru:
     1. **Deskripsi Kriteria** (daftar kriteria *Memadai / Belum Memadai*).
     2. **Rubrik 4 Tingkat** (*Baru Berkembang*, *Layak*, *Cakap*, *Mahir*).
     3. **Interval Nilai** (mis. `0–40%` belum mencapai; `41–65%` remedial bagian tertentu; `66–85%` tuntas; `86–100%` pengayaan).

---

### 4.5. Modul 5 — Generator RPM (Rencana Pembelajaran Mendalam), Lampiran LKPD & Rubrik Asesmen

Modul ini adalah inti penyusunan skenario kelas untuk 1 TP atau 1 unit pertemuan (mis. `2–3 JP`). Pemilih TP pada Modul 5 dan Modul 6 otomatis memfilter daftar TP sesuai **Lingkup Periode Penyusunan** aktif dari Modul 1 dengan label periode yang jelas.

#### A. Struktur Wajib RPM (Rencana Pembelajaran Mendalam)
1. **Identitas & Informasi Umum**: Satuan pendidikan, mata pelajaran, fase/kelas, semester, elemen CP, TP terkait, alokasi waktu (JP & menit), jumlah pertemuan.
2. **Bagian I — Identifikasi**:
   - **Asesmen/Kesiapan Awal Murid**: pemetaan pengetahuan prasyarat, minat, dan profil belajar.
   - **Karakteristik Materi Pelajaran**: jenis pengetahuan (faktual, konseptual, prosedural, metakognitif), relevansi kehidupan nyata, dan tingkat kesulitan.
   - **Dimensi Profil Lulusan**: centang dimensi dominan dari 8 dimensi resmi (*Keimanan & Ketakwaan, Kewargaan, Penalaran Kritis, Kreativitas, Kolaborasi, Kemandirian, Kesehatan, Komunikasi*) sesuai jangkar JSON `pembelajaran_mendalam`.
3. **Bagian II — Desain Pembelajaran**:
   - Capaian Pembelajaran (verbatim dari JSON `cp`), Tujuan Pembelajaran (dari ATP), Topik Pembelajaran.
   - **Lintas Disiplin Ilmu** (koneksi antarmapel yang relevan).
   - **Praktik Pedagogis** (model/strategi seperti *Problem-Based Learning*, *Inquiry*, *Discovery*, *Project-Based Learning*, *Contextual Teaching*).
   - **Kemitraan Pembelajaran** (kolaborasi sejawat, orang tua, narasumber/komunitas/dunia kerja).
   - **Lingkungan Pembelajaran** (penataan ruang fisik/virtual yang aman, inklusif, mendukung eksplorasi).
   - **Pemanfaatan Digital** (termasuk integrasi layar sentuh PID/IFP, simulasi interaktif, atau kuis digital).
4. **Bagian III — Pengalaman Belajar (Inti Pembelajaran Mendalam)**:
   - Tersusun per pertemuan dengan rincian durasi menit sesuai JP, meliputi **Kegiatan Awal**, **Kegiatan Inti**, dan **Kegiatan Penutup**.
   - Setiap langkah inti wajib memuat **dua label eksplisit**:
     - **Tahap Pengalaman Belajar**: `[Memahami]` → `[Mengaplikasi]` → `[Merefleksi]`.
     - **Prinsip Pembelajaran Mendalam**: `[Berkesadaran / Mindful]`, `[Bermakna / Meaningful]`, dan/atau `[Menggembirakan / Joyful]`.
   - **Keterkaitan Tahap**:
     - **Memahami** (*Berkesadaran & Bermakna*): membangun konsep esensial, mengaitkan pengetahuan awal dengan fenomena nyata.
     - **Mengaplikasi** (*Bermakna & Menggembirakan*): menerapkan konsep melalui eksplorasi, pemecahan masalah, diskusi kelompok, atau eksperimen manipulatif pada LKPD/PID.
     - **Merefleksi** (*Berkesadaran & Bermakna*): mengevaluasi proses berpikir, menggeneralisasi temuan, menyimpulkan strategi terbaik, dan merencanakan tindak lanjut belajar.
5. **Bagian IV — Asesmen Pembelajaran**:
   - **Asesmen pada Awal Pembelajaran** (*Assessment for Learning* / Diagnostik Kognitif & Non-Kognitif).
   - **Asesmen pada Proses Pembelajaran** (*Assessment as/for Learning* — observasi, umpan balik formatif, cek pemahaman).
   - **Asesmen pada Akhir Pembelajaran** (*Assessment of Learning* — tes sumatif/unjuk kerja/proyek terikat KKTP).

#### B. Lampiran 1 — LKPD (Lembar Kerja Peserta Didik)
Dihasilkan otomatis agar **100% sinkron** dengan skenario di Bagian III RPM:
- **Header LKPD**: Judul aktivitas, identitas murid/kelompok, TP, petunjuk penggunaan, alat & bahan (atau instruksi mode kelompok di depan PID).
- **Aktivitas 1 — Zona Memahami**: pertanyaan pemantik visual/kontekstual untuk menggali pemahaman konsep.
- **Aktivitas 2 — Zona Mengaplikasi**: tantangan pemecahan masalah bertahap, tabel pencatatan data/eksplorasi, soal kontekstual berdiferensiasi (dasar & tantangan).
- **Aktivitas 3 — Zona Merefleksi**: kotak kesimpulan mandiri (*"Hari ini saya menemukan bahwa..."*, *"Kesalahan yang berhasil saya perbaiki adalah..."*).

#### C. Lampiran 2 — Rubrik Asesmen & Instrumen Penilaian
- **Kisi-Kisi & Butir Soal / Tugas**: terikat langsung ke `indikator_ketercapaian` & KKTP (termasuk variasi tingkat kognitif/HOTS dan konteks dunia nyata).
- **Kunci Jawaban / Kriteria Penyelesaian**.
- **Rubrik Penilaian Analitik (4 Level)**: selaras dengan skala KKTP (*Baru Berkembang / Layak / Cakap / Mahir*), disertai rumus konversi skor.
- **Lembar Observasi Dimensi Profil Lulusan**: ceklis indikator perilaku yang diamati selama fase Mengaplikasi dan Merefleksi.

---

### 4.6. Modul 6 — Generator Prompt MPI (Multimedia Pembelajaran Interaktif) Teroptimasi Layar Sentuh PID / IFP

Modul ini meracik **Prompt Rekayasa Perangkat Lunak Pendidikan** (siap disalin ke LLM pembuat kode maupun dieksekusi langsung jika API terhubung) untuk menghasilkan **MPI interaktif satu file (`HTML5 + CSS + Vanilla JS`, *offline-ready*)** yang diturunkan langsung dari RPM, LKPD, dan Kuis di Modul 5.

#### A. Konteks Pedagogis yang Disuntikkan Otomatis ke Prompt
- Identitas mapel, fase, kelas, dan kalimat **TP** & **CP** resmi dari Modul 2–3.
- Konten skenario **Memahami → Mengaplikasi → Merefleksi** dari RPM Modul 5 (agar MPI menjadi pasangan digital dari LKPD, bukan media yang terpisah dari alur mengajar guru).
- Bank soal/cek pemahaman interaktif dari Lampiran Asesmen untuk sesi kuis kelas di PID.

#### B. Spesifikasi Wajib UI/UX & Ergonomi Layar Sentuh PID (*Interactive Flat Panel / IFP*)
Setiap prompt MPI yang diracik oleh aplikasi **wajib** mengunci aturan teknis berikut agar optimal di layar kelas berukuran **65"–86"** (rasio `16:9`, resolusi `1920×1080` atau `4K`, dilihat dari jarak `2–8 meter` di ruang kelas terang):

| Aspek Desain PID/IFP | Spesifikasi Teknis Wajib dalam Prompt MPI | Alasan Ergonomi Kelas |
| :--- | :--- | :--- |
| **Target Sentuh (*Touch Target*)** | Minimal **`64×64 px`** (ideal `72×72 px`), jarak antar-tombol minimal `16 px` | Jari guru & murid lebih besar daripada kursor mouse; mencegah salah tekan |
| **Tipografi Jarak Jauh** | Judul `>= 44 px` (clamp), Subjudul `>= 32 px`, Teks isi/label `>= 24 px`, Angka simulasi `>= 28 px` | Terbaca jelas hingga bangku paling belakang (jarak 6–8 m) |
| **Kontras & Pencahayaan** | Rasio kontras minimal **`7:1`** (teks gelap di latar terang bersih atau mode kontras tinggi); hindari teks tipis (`font-weight < 500`) | Ruang kelas memiliki cahaya lampu/jendela yang memantul di kaca panel |
| **Zero Hover-Only Interaction** | Dilarang mengandalkan `:hover` atau *tooltip* hover untuk informasi penting; gunakan **tap/click toggle** & **pointer events** (`pointerdown`, `pointermove`, `pointerup`, `touch-action: none`) | Layar sentuh PID tidak memiliki status *hover* |
| **Zona Jangkau Ergonomis** | Bilah navigasi utama, tombol *Next/Prev*, kontrol simulasi, dan reset diletakkan di **bagian bawah / sisi kiri-kanan** layar (ketinggian bahu–pinggang) | Mudah dijangkau oleh murid SD/SMP maupun guru tanpa menjangkau sudut atas layar 86" |
| **Tata Letak Tanpa Scroll Panjang** | Desain `100vw × 100vh` berbasis **Scene / Slide Penuh** (*Zero Vertical Page Scroll*) dengan `overflow: hidden` pada container utama | Mencegah halaman bergeser tak sengaja saat murid menyentuh/menyeret objek |
| **Alat Bantu Mengajar di PID** | Tersedia tombol **Mode Anotasi / Coretan Stylus** (*overlay canvas* transparan + pilihan warna + *clear*), tombol **Fullscreen**, dan **Timer Kelas** opsional | Mendukung guru menulis/melingkari langsung di atas simulasi saat berdiskusi |
| **Mode Manipulatif & Kolaborasi** | Wajib ada minimal 1 **lab virtual / manipulatif sentuh** (*drag-and-drop* dengan *snap*, *slider* parameter berumpan balik visual instan, atau *split-screen* 2 murid di kiri-kanan layar) | Mengubah murid dari penonton pasif menjadi pelaku eksplorasi aktif |
| **Kemandirian Teknis (*Offline-Ready*)** | Output berupa **Single-File HTML5** (`index.html`) tanpa dependensi CDN eksternal wajib (SVG/Canvas/CSS/JS murni, suara opsional via Web Audio API dengan tombol *Mute*) | Langsung berjalan di browser bawaan PID/IFP sekolah meski tanpa koneksi internet |

#### C. Struktur Arsitektur Prompt MPI yang Dihasilkan Sistem
1. **Blok 1 — Peran & Target Hardware**: Instruksi berperan sebagai *Senior EdTech Interactive Designer* yang membangun MPI khusus layar sentuh PID/IFP 16:9.
2. **Blok 2 — Konteks Kurikulum BSKAP 2025**: Suntikan otomatis `mata_pelajaran`, `fase`, `elemen`, `tp`, `dimensi_profil_lulusan`, dan prinsip `Mindful-Meaningful-Joyful`.
3. **Blok 3 — Arsitektur Scene Wajib (4–5 Scene)**:
   - *Scene 1 (Judul & Peta Belajar — Berkesadaran)*: Apersepsi visual pemantik + tujuan belajar bahasa ramah murid.
   - *Scene 2 (Eksplorasi Konsep — Memahami)*: Visualisasi interaktif yang dapat diketuk/digeser untuk menemukan konsep inti.
   - *Scene 3 (Lab Manipulatif / Tantangan — Mengaplikasi)*: Simulasi/eksplorasi *drag-and-drop* atau *slider* (mendukung skenario LKPD di depan kelas, termasuk opsi mode 2 tim/split-screen).
   - *Scene 4 (Cek Pemahaman Cepat — Menggembirakan)*: 3–5 soal interaktif berbasis sentuhan dengan umpan balik formatif langsung + pembahasan visual.
   - *Scene 5 (Refleksi Kelas — Merefleksi)*: Papan refleksi cepat / kesimpulan interaktif sebelum penutupan.
4. **Blok 4 — Constraint UI/UX PID & Pointer Events**: Memuat seluruh aturan tabel bagian 4.6.B (ukuran tombol `>=64px`, font `>=24px`, `pointerdown/move/up`, kanvas anotasi stylus, zero-CDN offline).
5. **Blok 5 — Checklist Verifikasi Kode Output**: Instruksi agar kode yang dihasilkan lengkap tanpa placeholder `// TODO`, responsif `1280×720` hingga `3840×2160`, dan bebas bug sentuh.

---

## 5. Arsitektur Data & Kontrak JSON

### 5.1. Struktur Repositori Data BSKAP 2025
```text
data/bskap-2025/
├── index.json                              # Katalog menu cascading (5 Lampiran, 290 mapel CP, 576 mapel×fase)
├── lampiran-1-paud/                        # 1 file (paud_fase_fondasi.json)
├── lampiran-2-sd-smp-sma/                  # 132 file (Fase A–F)
├── lampiran-3-smk-mak/                     # 184 file mapel×fase + ketentuan_umum.json + ketentuan_mapel_pilihan.json
├── lampiran-4-paket-a-b-c/                 # 64 file (Fase A–F)
└── lampiran-5-pendidikan-khusus/           # 195 file (Fase Fondasi–F)
```

### 5.2. Kontrak State Aplikasi Hulu-ke-Hilir (`TeacherWorkspaceState`)
Setiap entitas saling merujuk dengan ID stabil sehingga perubahan di hulu dapat dilacak di hilir:

```json
{
  "workspace_id": "ws_mtk_7_2025_2026",
  "profil_dan_kalender": {
    "tahun_ajaran": "2025/2026",
    "lingkup_periode": "tahunan",
    "lampiran_kode": "Lampiran II",
    "file_bskap": "lampiran-2-sd-smp-sma/matematika_fase_d.json",
    "fase": "Fase D",
    "kelas": "VII",
    "durasi_jp_menit": 40,
    "jadwal_mingguan": [
      { "hari": "Senin", "jp": 3 },
      { "hari": "Kamis", "jp": 2 }
    ],
    "hari_non_efektif": ["2025-08-17", "2025-12-08..2025-12-12"],
    "analisis_minggu_efektif": {
      "semester_1": { "minggu_efektif": 18, "pertemuan_efektif": 34, "total_jp_efektif": 85 },
      "semester_2": { "minggu_efektif": 17, "pertemuan_efektif": 32, "total_jp_efektif": 80 }
    }
  },
  "tp_atp": [
    {
      "kode_tp": "MTK.D.4.1.1",
      "kode_elemen": "4.1",
      "semester": 1,
      "urutan_atp": 1,
      "alokasi_jp": 10,
      "kalimat_tp": "...",
      "dimensi_profil_lulusan": ["Penalaran Kritis", "Kemandirian"],
      "kktp": { "model": "rubrik_4_level", "kriteria": [] }
    }
  ],
  "prota_promes": {
    "distribusi_mingguan": [
      { "kode_tp": "MTK.D.4.1.1", "bulan": "Juli", "minggu_ke": 3, "jp": 5 }
    ]
  },
  "rpm_list": [
    {
      "rpm_id": "rpm_mtk_d_4_1_1",
      "kode_tp": "MTK.D.4.1.1",
      "identifikasi": {},
      "desain_pembelajaran": {},
      "pengalaman_belajar": { "memahami": [], "mengaplikasi": [], "merefleksi": [] },
      "asesmen": { "awal": {}, "proses": {}, "akhir": {} },
      "lampiran_lkpd": {},
      "lampiran_rubrik": {},
      "prompt_mpi_pid": {
        "target_hardware": "PID_IFP_16_9_TOUCH",
        "scene_count": 5,
        "prompt_text": "...",
        "generated_html_artifact": null
      }
    }
  ]
}
```

---

## 6. Kebutuhan Non-Fungsional (NFR) & Penjaminan Mutu

1. **Integritas Regulasi (*Zero Hallucination Policy*)**:
   - Kalimat CP dan deskripsi elemen **tidak boleh** diubah atau diparafrasa oleh AI ketika ditampilkan sebagai rujukan resmi (`cp` diambil 100% dari JSON `/data/bskap-2025/`).
   - Bidang yang merupakan turunan pedagogis (TP, ATP, indikator asesmen, skenario RPM, dan prompt MPI) ditandai jelas sebagai hasil perancangan berbasis data CP resmi.
2. **Keandalan Kalkulasi Waktu**:
   - Perhitungan kalender, hari libur, Minggu Efektif, dan total JP bersifat **100% deterministik** di kode aplikasi (bukan dihitung oleh LLM agar tidak terjadi kesalahan aritmetika).
3. **Kinerja & Offline-Readiness**:
   - Pembacaan `index.json` dan pemuatan JSON mata pelajaran target (`~15–45 KB` per file) harus merespons `< 100 ms`.
   - Hasil akhir **MPI HTML5** wajib dapat disimpan sebagai satu file `.html` dan dijalankan di sekolah tanpa internet (*offline-first*).
4. **Dukungan Ekspor Multi-Format**:
   - Dokumen administratif (Analisis ME, TP–ATP, Prota, Promes, KKTP, RPM, LKPD, Rubrik): ekspor ke **DOCX** (siap edit untuk pengesahan kepala sekolah), **PDF** (siap cetak), dan **Markdown/JSON** — isi bundel, peringatan validasi JP, kop dokumen, dan nama berkas otomatis mengikuti **Lingkup Periode Penyusunan** aktif (`Semester 1 (Ganjil)` / `Semester 2 (Genap)` / `1 Tahun Penuh`).
   - Prompt & Media: **Copy Prompt Sekali Klik** (untuk RPM & MPI) dan **Unduh / Pratinjau `.html`** untuk MPI PID/IFP.

---

## 7. Roadmap Implementasi & Metrik Keberhasilan

### 7.1. Tahapan Rilis
- **Fase 1 — Fondasi Data & Mesin Hulu (Selesai Sebagian / Prioritas Awal)**:
  - Ekstraksi penuh `data/bskap-2025/` + `index.json` (**Selesai**: `578` file JSON terverifikasi).
  - UI *Cascading Menu* BSKAP 2025 + Mesin **Analisis Minggu Efektif** + Validasi Jadwal/JP.
- **Fase 2 — Mesin Kurikulum & Perangkat Ajar Lengkap**:
  - Generator **CP → TP → ATP**, **Prota**, **Promes**, **KKTP**, serta **RPM + LKPD + Rubrik Asesmen** dengan penandaan eksplisit *Mindful-Meaningful-Joyful* & *Memahami-Mengaplikasi-Merefleksi* + ekspor DOCX/PDF.
- **Fase 3 — Studio Prompt & Pratinjau MPI Layar Sentuh PID/IFP**:
  - Generator **Prompt MPI Teroptimasi PID/IFP**, *sandbox preview* simulasi rasio `16:9` (simulasi sentuh & mode anotasi stylus), serta unduh paket **Single-File HTML5 Offline**.

### 7.2. Metrik Keberhasilan (KPI)
- **Efisiensi Waktu Guru**: Penyusunan perangkat lengkap 1 semester (ME s.d. Promes) + 1 paket RPM/LKPD/Rubrik + Prompt MPI selesai dalam **< 15 menit** (dibandingkan berhari-hari secara manual).
- **Akurasi Sinkronisasi JP**: **100%** konsistensi antara Analisis Minggu Efektif, alokasi JP pada ATP, Prota, dan Promes.
- **Keterpakaian di PID/IFP**: **>= 90%** MPI hasil racikan prompt memenuhi checklist *touch target >= 64px*, *zero horizontal/vertical page overflow*, dan berjalan *offline* di browser PID tanpa error konsol.
