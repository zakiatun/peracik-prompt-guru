/**
 * Peracik prompt deterministik MPI (Multimedia Pembelajaran Interaktif)
 * teroptimasi layar sentuh PID / IFP 16:9 (Milestone M6).
 *
 * Mematuhi penuh PRD.md Bagian 4.6, DESIGN.md Bagian 5.6, dan AGENT.md Bagian 2.3:
 * - Menarik konteks otomatis dari Modul 2 (CP verbatim), Modul 3 (TP),
 *   Modul 4 (KKTP), dan Modul 5 (RPM, skenario Memahami->Mengaplikasi->Merefleksi,
 *   LKPD 1-on-1, serta soal cek pemahaman).
 * - Menanamkan seluruh batasan teknis PID/IFP: rasio 16:9 (4–5 scene tanpa vertical scroll),
 *   target sentuh >= 64×64 px, font >= 24 px / heading >= 44 px, kontras >= 7:1,
 *   zero hover-only interaction, pointer events, lab manipulatif sentuh,
 *   kanvas anotasi stylus, dan output Single-File HTML5 offline-ready tanpa CDN.
 */

import { calculateTpMeetingAllocation, createDeterministicRpmForTp, PRINSIP_PM_META } from "../domain/rpmEngine";
import type {
  PrinsipPembelajaranMendalam,
  RpmItem,
  TeacherWorkspaceState,
  TujuanPembelajaranItem,
} from "../domain/types";

export interface MpiPidConfig {
  /** Jumlah scene penuh (4 atau 5 scene; default 5 sesuai PRD 4.6.C) */
  sceneCount: 4 | 5;
  /** Ukuran minimal target sentuh interaktif dalam px (minimal 64px) */
  touchTargetMinPx: number;
  /** Ukuran minimal tipografi isi/label dalam px (minimal 24px) */
  fontBodyMinPx: number;
  /** Ukuran minimal tipografi judul dalam px (minimal 44px) */
  fontHeadingMinPx: number;
  /** Wajib nonaktifkan interaksi hover-only & gunakan Pointer Events */
  enforceZeroHover: boolean;
  /** Sertakan overlay kanvas anotasi stylus di dalam MPI */
  includeStylusCanvas: boolean;
  /** Sertakan opsi mode kolaborasi 2 tim (split-screen) pada Lab Manipulatif */
  includeSplitScreenCollab: boolean;
  /** Sertakan timer kelas & audio feedback Web Audio API (dengan tombol Mute) */
  includeClassTools: boolean;
}

export const DEFAULT_MPI_PID_CONFIG: MpiPidConfig = {
  sceneCount: 5,
  touchTargetMinPx: 64,
  fontBodyMinPx: 24,
  fontHeadingMinPx: 44,
  enforceZeroHover: true,
  includeStylusCanvas: true,
  includeSplitScreenCollab: true,
  includeClassTools: true,
};

export interface BuildMpiPidPromptOptions {
  /** Kode TP target (default: TP pertama di ws.tp_atp atau RPM pertama) */
  kodeTp?: string;
  /** Opsional: override objek RPM aktif dari Modul 5 */
  rpmOverride?: RpmItem;
  /** Konfigurasi optimasi PID/IFP */
  config?: Partial<MpiPidConfig>;
}

export interface MpiContextSummary {
  ready: boolean;
  mataPelajaran: string;
  fase: string;
  targetJenjang: string;
  kelas: string;
  semester: 1 | 2;
  kodeTp: string;
  kalimatTp: string;
  kodeElemen: string;
  namaElemen: string;
  topikPembelajaran: string;
  alokasiJp: number;
  durasiJpMenit: number;
  totalMenit: number;
  jumlahLangkahSkenario: number;
  jumlahSoalCekPemahaman: number;
  dimensiProfil: string[];
  hasSavedRpm: boolean;
}

function normalizeConfig(partial?: Partial<MpiPidConfig>): MpiPidConfig {
  return {
    sceneCount: partial?.sceneCount === 4 ? 4 : 5,
    touchTargetMinPx: Math.max(64, Math.round(partial?.touchTargetMinPx ?? 64)),
    fontBodyMinPx: Math.max(24, Math.round(partial?.fontBodyMinPx ?? 24)),
    fontHeadingMinPx: Math.max(44, Math.round(partial?.fontHeadingMinPx ?? 44)),
    enforceZeroHover: partial?.enforceZeroHover ?? true,
    includeStylusCanvas: partial?.includeStylusCanvas ?? true,
    includeSplitScreenCollab: partial?.includeSplitScreenCollab ?? true,
    includeClassTools: partial?.includeClassTools ?? true,
  };
}

function formatPrinsipLabels(prinsip: readonly PrinsipPembelajaranMendalam[]): string {
  if (prinsip.length === 0) return "[Berkesadaran / Mindful]";
  return prinsip
    .map((key) => {
      const meta = PRINSIP_PM_META.find((m) => m.key === key);
      return meta ? `[${meta.shortLabel} / ${meta.englishLabel}]` : `[${key}]`;
    })
    .join(" ");
}

function resolveTargetTp(
  ws: TeacherWorkspaceState,
  kodeTp?: string
): TujuanPembelajaranItem | null {
  if (ws.tp_atp.length === 0) return null;
  if (kodeTp) {
    const found = ws.tp_atp.find((t) => t.kode_tp === kodeTp);
    if (found) return found;
  }
  const sorted = [...ws.tp_atp].sort((a, b) => a.urutan_atp - b.urutan_atp);
  return sorted[0] ?? null;
}

export function resolveActiveRpmForMpi(
  ws: TeacherWorkspaceState,
  options: Pick<BuildMpiPidPromptOptions, "kodeTp" | "rpmOverride"> = {}
): { tp: TujuanPembelajaranItem | null; rpm: RpmItem | null; hasSavedRpm: boolean } {
  const tp = resolveTargetTp(ws, options.kodeTp ?? options.rpmOverride?.kode_tp);
  if (!tp) {
    return { tp: null, rpm: null, hasSavedRpm: false };
  }
  if (options.rpmOverride) {
    return { tp, rpm: options.rpmOverride, hasSavedRpm: true };
  }
  const saved = ws.rpm_list.find((r) => r.kode_tp === tp.kode_tp);
  if (saved) {
    return { tp, rpm: saved, hasSavedRpm: true };
  }
  return {
    tp,
    rpm: createDeterministicRpmForTp(tp, ws),
    hasSavedRpm: false,
  };
}

export function extractMpiContextSummary(
  ws: TeacherWorkspaceState,
  options: Pick<BuildMpiPidPromptOptions, "kodeTp" | "rpmOverride"> = {}
): MpiContextSummary {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;
  const { tp, rpm, hasSavedRpm } = resolveActiveRpmForMpi(ws, options);

  if (!snapshot || !tp || !rpm) {
    return {
      ready: false,
      mataPelajaran: snapshot?.metadata.mata_pelajaran ?? "Belum dipilih",
      fase: snapshot?.metadata.fase ?? profil.fase,
      targetJenjang: snapshot?.metadata.target_jenjang ?? "-",
      kelas: profil.kelas,
      semester: 1,
      kodeTp: "-",
      kalimatTp: "Belum ada TP/RPM aktif. Susun TP di Modul 3 & RPM di Modul 5 terlebih dahulu.",
      kodeElemen: "-",
      namaElemen: "-",
      topikPembelajaran: "-",
      alokasiJp: 0,
      durasiJpMenit: profil.durasi_jp_menit,
      totalMenit: 0,
      jumlahLangkahSkenario: 0,
      jumlahSoalCekPemahaman: 0,
      dimensiProfil: [],
      hasSavedRpm: false,
    };
  }

  const elemen =
    snapshot.cp.capaian_pembelajaran_fase.elemen.find((el) => el.kode === tp.kode_elemen) ??
    snapshot.cp.capaian_pembelajaran_fase.elemen[0];

  const alloc = calculateTpMeetingAllocation(
    tp.alokasi_jp,
    profil.durasi_jp_menit,
    profil.jadwal_mingguan
  );

  return {
    ready: true,
    mataPelajaran: snapshot.metadata.mata_pelajaran,
    fase: snapshot.metadata.fase,
    targetJenjang: snapshot.metadata.target_jenjang,
    kelas: profil.kelas,
    semester: tp.semester,
    kodeTp: tp.kode_tp,
    kalimatTp: tp.kalimat_tp,
    kodeElemen: elemen?.kode ?? tp.kode_elemen,
    namaElemen: elemen?.elemen ?? tp.kode_elemen,
    topikPembelajaran: rpm.desain_pembelajaran.topik_pembelajaran,
    alokasiJp: alloc.alokasiJp,
    durasiJpMenit: alloc.durasiJpMenit,
    totalMenit: alloc.totalMenit,
    jumlahLangkahSkenario: rpm.pengalaman_belajar.langkah_kegiatan.length,
    jumlahSoalCekPemahaman: rpm.lampiran_rubrik.butir_soal.length,
    dimensiProfil: rpm.identifikasi.dimensi_profil_lulusan,
    hasSavedRpm,
  };
}

/**
 * Meracik Prompt MPI Layar Sentuh PID/IFP 16:9 secara 100% deterministik.
 * Menarik seluruh konteks dari Modul 2–5 dan mengunci spesifikasi teknis PID/IFP.
 */
export function buildMpiPidPrompt(
  ws: TeacherWorkspaceState,
  options: BuildMpiPidPromptOptions = {}
): string {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;
  const cfg = normalizeConfig(options.config);

  if (!snapshot) {
    return [
      "# PERACIK PROMPT MPI PID/IFP — BELUM ADA SNAPSHOT BSKAP 2025",
      "Silakan pilih Mata Pelajaran dan Fase pada Modul 2 (Katalog BSKAP 2025) terlebih dahulu",
      "agar konteks CP resmi (KepKa BSKAP Nomor 046/H/KR/2025) dapat disuntikkan secara verbatim.",
    ].join("\n");
  }

  const { tp: targetTp, rpm: activeRpm } = resolveActiveRpmForMpi(ws, options);
  if (!targetTp || !activeRpm) {
    return [
      "# PERACIK PROMPT MPI PID/IFP — BELUM ADA TP & RPM MODUL 5",
      `Mata Pelajaran Aktif: ${snapshot.metadata.mata_pelajaran} (${snapshot.metadata.fase})`,
      "Silakan turunkan minimal 1 Tujuan Pembelajaran (TP) di Modul 3 dan lengkapi RPM di Modul 5",
      "agar skenario kegiatan, LKPD, dan soal cek pemahaman dapat diturunkan otomatis ke Prompt MPI.",
    ].join("\n");
  }

  const elemen =
    snapshot.cp.capaian_pembelajaran_fase.elemen.find((el) => el.kode === targetTp.kode_elemen) ??
    snapshot.cp.capaian_pembelajaran_fase.elemen[0];

  const alloc = calculateTpMeetingAllocation(
    targetTp.alokasi_jp,
    profil.durasi_jp_menit,
    profil.jadwal_mingguan
  );

  const lines: string[] = [
    "# BLOK 1 — PERAN & TARGET HARDWARE PID / IFP 16:9",
    "Anda adalah Senior EdTech Interactive Designer dan Frontend Engineer spesialis media pembelajaran kelas.",
    "Bangunlah satu file aplikasi **Multimedia Pembelajaran Interaktif (MPI)** berbentuk **Single-File HTML5 offline-ready** (`HTML5 + CSS + Vanilla JS`, tanpa dependensi CDN eksternal) yang dirancang khusus untuk **Papan Interaktif Digital (PID) / Interactive Flat Panel (IFP)** layar sentuh berukuran **65\"–86\"** berasio **16:9** (resolusi `1280×720`, `1920×1080 FHD`, hingga `3840×2160 4K`), dilihat murid dari jarak **2–8 meter** di ruang kelas terang.",
    "",
    "# BLOK 2 — KONTEKS KURIKULUM BSKAP 2025 & SINKRONISASI MODUL 5 (RPM, LKPD & SOAL)",
    `- Satuan Pendidikan / Guru: ${profil.nama_sekolah || "-"} / ${profil.nama_guru || "-"}`,
    `- Mata Pelajaran: ${snapshot.metadata.mata_pelajaran}`,
    `- Lampiran Sumber CP: ${snapshot.metadata.lampiran} (KepKa BSKAP Nomor 046/H/KR/2025)`,
    `- Fase / Target Jenjang / Kelas: ${snapshot.metadata.fase} (${snapshot.metadata.target_jenjang}) • Kelas ${profil.kelas} • Semester ${targetTp.semester}`,
    `- Alokasi Waktu TP: ${alloc.alokasiJp} JP (${alloc.totalMenit} menit; 1 JP = ${alloc.durasiJpMenit} menit)`,
    `- Kode & Kalimat Tujuan Pembelajaran (TP): [${targetTp.kode_tp}] ${targetTp.kalimat_tp}`,
    `- Topik Pembelajaran (Modul 5): ${activeRpm.desain_pembelajaran.topik_pembelajaran}`,
    `- Karakteristik Materi & Jenis Pengetahuan: ${activeRpm.identifikasi.jenis_pengetahuan} — ${activeRpm.identifikasi.karakteristik_materi}`,
    `- Relevansi Kehidupan Nyata: ${activeRpm.identifikasi.relevansi_kehidupan_nyata}`,
    `- Praktik & Strategi Pedagogis: ${activeRpm.desain_pembelajaran.praktik_pedagogis} (${activeRpm.desain_pembelajaran.strategi_pedagogis})`,
    `- Dimensi Profil Lulusan Fokus: ${activeRpm.identifikasi.dimensi_profil_lulusan.join(", ") || "Penalaran Kritis, Kolaborasi"}`,
  ];

  if (elemen) {
    lines.push(
      `- Elemen CP Resmi Verbatim (${elemen.kode} — ${elemen.elemen}, dilarang mengubah/memarafrasa):`
    );
    lines.push(`"""\n${elemen.deskripsi_utuh}\n"""`);
  }

  lines.push("");
  lines.push("## Skenario Kegiatan Pembelajaran Mendalam (Tersinkron dari RPM Modul 5)");
  activeRpm.pengalaman_belajar.langkah_kegiatan.forEach((step, idx) => {
    const sintaksTag = step.sintaks ? `[${step.sintaks}] ` : "";
    const prinsipTags = formatPrinsipLabels(step.prinsip);
    lines.push(
      `${idx + 1}. ${step.judul_tahap} (${step.durasi_menit} menit) — ${sintaksTag}${prinsipTags}`
    );
    lines.push(`   Deskripsi: ${step.deskripsi_kegiatan}`);
    step.aktivitas_murid.forEach((act) => {
      lines.push(`   - ${act}`);
    });
  });

  lines.push("");
  lines.push("## Konteks Pasangan Digital LKPD (Lampiran 1 Modul 5)");
  lines.push(`- Judul LKPD: ${activeRpm.lampiran_lkpd.judul_lkpd}`);
  lines.push(
    `- Zona Memahami: ${activeRpm.lampiran_lkpd.zona_memahami.pemantik_kontekstual}`
  );
  lines.push(
    `- Zona Mengaplikasi (Tantangan Lab): ${activeRpm.lampiran_lkpd.zona_mengaplikasi.tantangan_utama}`
  );
  lines.push(
    `  • Diferensiasi Dasar: ${activeRpm.lampiran_lkpd.zona_mengaplikasi.diferensiasi_dasar}`
  );
  lines.push(
    `  • Diferensiasi Tantangan: ${activeRpm.lampiran_lkpd.zona_mengaplikasi.diferensiasi_tantangan}`
  );
  lines.push(
    `- Zona Merefleksi: ${activeRpm.lampiran_lkpd.zona_merefleksi.panduan_kesimpulan}`
  );

  lines.push("");
  lines.push("## Bank Soal Cek Pemahaman Interaktif (Lampiran 2 Modul 5)");
  if (activeRpm.lampiran_rubrik.butir_soal.length > 0) {
    activeRpm.lampiran_rubrik.butir_soal.forEach((soal) => {
      lines.push(
        `- Soal #${soal.nomor} [${soal.level_kognitif} | ${soal.bentuk_soal} | Skor ${soal.skor_maksimal}]: ${soal.pertanyaan}`
      );
      lines.push(`  • Indikator KKTP: ${soal.indikator_kktp}`);
      lines.push(`  • Kunci / Pembahasan: ${soal.kunci_jawaban}`);
    });
  } else {
    lines.push(
      "- Susun 3–5 soal cek pemahaman kontekstual berbasis sentuhan yang selaras langsung dengan TP di atas lengkap dengan umpan balik instan."
    );
  }

  lines.push("");
  lines.push(
    `# BLOK 3 — ARSITEKTUR WAJIB ${cfg.sceneCount} SCENE PENUH (RASIO 16:9, ZERO VERTICAL PAGE SCROLL)`
  );
  lines.push(
    `Bangun navigasi berbasis **${cfg.sceneCount} Scene layar penuh** (\`100vw × 100vh\`, \`overflow: hidden\`, tanpa vertical scroll halaman) dengan alur Pembelajaran Mendalam:`
  );
  lines.push(
    `1. **Scene 1 — Judul & Peta Belajar [Berkesadaran / Mindful]**: Tampilkan judul topik "${activeRpm.desain_pembelajaran.topik_pembelajaran}", apersepsi visual pemantik dari Zona Memahami, serta Tujuan Pembelajaran dalam bahasa ramah murid.`
  );
  lines.push(
    `2. **Scene 2 — Eksplorasi Konsep [Memahami] [Berkesadaran & Bermakna]**: Sajikan visualisasi konsep inti yang dapat diketuk/digeser langsung oleh jari murid di papan PID untuk menemukan pola atau hubungan materi.`
  );
  lines.push(
    `3. **Scene 3 — Lab Manipulatif Sentuh [Mengaplikasi] [Bermakna & Menggembirakan]**: WAJIB menyediakan minimal 1 lab virtual / manipulatif sentuh interaktif (*drag-and-drop* dengan *snap* berbasis Pointer Events dan/atau *slider* parameter berumpan balik visual instan) yang menyelaraskan tantangan Zona Mengaplikasi LKPD${
      cfg.includeSplitScreenCollab
        ? ", lengkap dengan toggle **Mode Kolaborasi Split-Screen 2 Tim (Kiri vs Kanan)** agar 2 murid dapat maju bersamaan di papan PID 65\"–86\""
        : ""
    }.`
  );
  lines.push(
    `4. **Scene 4 — Cek Pemahaman Cepat [Menggembirakan / Joyful]**: Adaptasi langsung soal-soal pada Bank Soal Modul 5 di atas menjadi kuis sentuh interaktif dengan tombol jawaban besar (>= ${cfg.touchTargetMinPx}×${cfg.touchTargetMinPx} px), umpan balik formatif instan, skor kelas, dan panel pembahasan visual.`
  );
  if (cfg.sceneCount === 5) {
    lines.push(
      `5. **Scene 5 — Refleksi Kelas [Merefleksi] [Berkesadaran & Bermakna]**: Papan refleksi interaktif berbasis ketuk (kartu refleksi "Hari ini kami menemukan..." & kesimpulan kelas) selaras dengan Zona Merefleksi LKPD.`
    );
  }

  lines.push("");
  lines.push("# BLOK 4 — BATASAN TEKNIS WAJIB UI/UX LAYAR SENTUH PID / IFP");
  lines.push(
    `1. **Rasio 16:9 & Zero Vertical Page Scroll**: Kontainer utama terkunci \`width: 100vw; height: 100vh; overflow: hidden;\` pada seluruh scene; dilarang menghasilkan scroll halaman vertikal agar papan tidak bergeser saat murid menyentuh/menyeret objek.`
  );
  lines.push(
    `2. **Target Sentuh Minimal >= ${cfg.touchTargetMinPx}×${cfg.touchTargetMinPx} px**: Seluruh tombol, tab scene, pilihan kuis, pegangan slider, dan objek drag WAJIB memiliki ukuran minimal \`min-width: ${cfg.touchTargetMinPx}px; min-height: ${cfg.touchTargetMinPx}px;\` (ideal 72×72 px) dengan jarak antar-tombol (\`gap\`) minimal \`16px\`.`
  );
  lines.push(
    `3. **Tipografi Jarak Jauh (2–8 Meter)**: Judul utama \`>= ${cfg.fontHeadingMinPx}px\` (menggunakan \`clamp()\`), Subjudul \`>= 32px\`, Teks isi & label kontrol \`>= ${cfg.fontBodyMinPx}px\`, Angka simulasi \`>= 28px\` dengan \`font-variant-numeric: tabular-nums;\` dan \`font-weight >= 500\` (dilarang memakai teks tipis/kecil).`
  );
  lines.push(
    `4. **Kontras Tinggi >= 7:1 (Ruang Kelas Terang)**: Gunakan teks gelap pekat (mis. \`#111827\` / \`#1B1B1B\`) di atas latar terang bersih (\`#FFFFFF\` / \`#F8FAFC\`) dengan rasio kontras minimal **7:1**; hindari efek glassmorphism, neon, atau latar gelap redup yang memantul di kaca panel.`
  );
  if (cfg.enforceZeroHover) {
    lines.push(
      `5. **Zero Hover-Only Interaction & Pointer Events**: DILARANG mengandalkan \`:hover\` atau tooltip hover untuk informasi atau aksi penting. Seluruh interaksi seret, geser, dan ketuk WAJIB menggunakan **Pointer Events** (\`pointerdown\`, \`pointermove\`, \`pointerup\`, \`setPointerCapture\`) serta CSS \`touch-action: none;\` dan \`user-select: none;\` pada area manipulatif.`
    );
  }
  lines.push(
    `6. **Zona Jangkau Ergonomis (Bottom / Side Reach Bar)**: Letakkan bilah navigasi utama (\`Sebelumnya\`, indikator \`Scene 1..${cfg.sceneCount}\`, \`Berikutnya\`), kontrol simulasi, dan tombol \`Reset\` di **bagian bawah atau sisi kiri-kanan** layar (ketinggian bahu–pinggang) agar mudah dijangkau murid maupun guru.`
  );
  if (cfg.includeStylusCanvas) {
    lines.push(
      `7. **Alat Bantu Mengajar PID (Mode Anotasi Stylus & Fullscreen)**: Sediakan tombol **Anotasi Stylus** yang mengaktifkan kanvas coretan transparan di atas scene lengkap dengan pilihan warna tinta kontras tinggi, penghapus, tombol \`Hapus Coretan\`, serta tombol **Fullscreen** (\`document.documentElement.requestFullscreen()\`).`
    );
  }
  if (cfg.includeClassTools) {
    lines.push(
      `8. **Timer Kelas & Umpan Balik Audio Opsional**: Sediakan tombol **Timer Kelas** sederhana dan efek suara umpan balik ringan menggunakan **Web Audio API murni** (tanpa file audio eksternal) disertai tombol **Mute/Unmute**.`
    );
  }
  lines.push(
    `9. **Single-File HTML5 Offline-Ready (Zero CDN)**: Keluarkan **satu file HTML5 utuh** (\`<!DOCTYPE html> ... </html>\`) berisi HTML, CSS, Vanilla JavaScript, serta ilustrasi SVG/Canvas inline. DILARANG memuat \`<script src="http...">\`, \`<link rel="stylesheet" href="http...">\`, Google Fonts eksternal, atau aset internet apa pun agar 100% berjalan offline di browser PID/IFP sekolah.`
  );

  lines.push("");
  lines.push("# BLOK 5 — CHECKLIST VERIFIKASI KODE OUTPUT");
  lines.push(
    "- Keluarkan HANYA kode HTML5 lengkap yang langsung dapat disimpan sebagai `index.html` dan dibuka offline tanpa langkah build."
  );
  lines.push(
    "- Dilarang meninggalkan placeholder seperti `// TODO`, `/* lengkapi di sini */`, atau soal kosong."
  );
  lines.push(
    "- Pastikan semua tombol >= 64×64 px, font >= 24 px, kontras >= 7:1, nol overflow vertikal/horizontal pada 1280×720 hingga 3840×2160, dan seluruh interaksi bekerja menggunakan Pointer Events tanpa error konsol."
  );

  return lines.join("\n");
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeJsString(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "")
    .replace(/\n/g, "\\n")
    .replace(/<\/script>/gi, "<\\/script>");
}

/**
 * Membangun contoh Single-File HTML5 MPI Demo 100% offline-ready
 * yang menarik data aktual dari Modul 5 (TP, topik, skenario, soal cek pemahaman)
 * dan memenuhi seluruh kaidah PID/IFP 16:9 (>=64px touch target, >=24px/44px font,
 * kontras >=7:1, zero hover-only, pointer events, zero vertical scroll, zero CDN).
 */
export function buildDemoMpiHtml(
  ws: TeacherWorkspaceState,
  options: BuildMpiPidPromptOptions = {}
): string {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;
  const { tp, rpm } = resolveActiveRpmForMpi(ws, options);

  const mapel = snapshot?.metadata.mata_pelajaran ?? "Matematika";
  const fase = snapshot?.metadata.fase ?? profil.fase ?? "Fase D";
  const kelas = profil.kelas || "VII-A";
  const kodeTp = tp?.kode_tp ?? "DEMO.TP.1";
  const kalimatTp =
    tp?.kalimat_tp ??
    "Murid mampu memahami konsep inti materi, mengaplikasikannya dalam pemecahan masalah kontekstual, dan merefleksikan strategi penyelesaiannya.";
  const topik = rpm?.desain_pembelajaran.topik_pembelajaran ?? `Eksplorasi Interaktif ${mapel}`;
  const pemantik =
    rpm?.lampiran_lkpd.zona_memahami.pemantik_kontekstual ??
    "Amati fenomena kontekstual di sekitar kita dan temukan pola yang mendasarinya.";
  const tantangan =
    rpm?.lampiran_lkpd.zona_mengaplikasi.tantangan_utama ??
    "Ubah parameter pada lab manipulatif sentuh dan cocokkan target untuk membuktikan hipotesis kelompok.";
  const panduanRefleksi =
    rpm?.lampiran_lkpd.zona_merefleksi.panduan_kesimpulan ??
    "Simpulkan temuan utama kelas hari ini dan catat strategi terbaik yang berhasil digunakan.";

  const rawQuestions =
    rpm && rpm.lampiran_rubrik.butir_soal.length > 0
      ? rpm.lampiran_rubrik.butir_soal.slice(0, 4).map((s) => ({
          nomor: s.nomor,
          level: s.level_kognitif,
          pertanyaan: s.pertanyaan,
          kunci: s.kunci_jawaban,
          opsi: [
            `A. ${s.kunci_jawaban.slice(0, 95)}${s.kunci_jawaban.length > 95 ? "..." : ""}`,
            `B. Menggunakan tebakan tanpa memeriksa data & langkah ${mapel}.`,
            `C. Mengabaikan syarat soal dan langsung menyimpulkan tanpa verifikasi.`,
          ],
          benarIndex: 0,
        }))
      : [
          {
            nomor: 1,
            level: "L1 — Pemahaman",
            pertanyaan: `Manakah langkah awal paling tepat dalam mempelajari ${topik}?`,
            kunci: "Mengidentifikasi informasi penting dan menghubungkannya dengan konsep inti.",
            opsi: [
              "A. Mengidentifikasi informasi penting dan menghubungkannya dengan konsep inti.",
              "B. Langsung menghafal hasil akhir tanpa memahami konsep.",
              "C. Melewati tahap eksplorasi dan diskusi kelompok.",
            ],
            benarIndex: 0,
          },
          {
            nomor: 2,
            level: "L2 — Penerapan",
            pertanyaan: `Bagaimana cara memverifikasi hasil eksplorasi pada Lab Manipulatif ${mapel}?`,
            kunci: "Menguji kembali dengan variasi nilai/kasus dan membandingkannya dengan target TP.",
            opsi: [
              "A. Menguji kembali dengan variasi nilai/kasus dan membandingkannya dengan target TP.",
              "B. Cukup mencoba satu kali tanpa mengecek kesalahan.",
              "C. Tidak perlu membandingkan hasil antar kelompok.",
            ],
            benarIndex: 0,
          },
        ];

  const quizJson = JSON.stringify(rawQuestions).replace(/<\/script>/gi, "<\\/script>");

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<title>MPI PID/IFP — ${escapeHtml(mapel)} (${escapeHtml(kodeTp)})</title>
<style>
  :root {
    --bg: #FFFFFF;
    --surface: #F4F5F7;
    --ink: #111827;
    --ink-2: #1F2937;
    --border: #CBD5E1;
    --brand: #4328A8;
    --brand-soft: #EDE9FE;
    --ok: #065F46;
    --ok-bg: #D1FAE5;
    --warn: #9A3412;
    --warn-bg: #FFEDD5;
    --err: #991B1B;
    --err-bg: #FEE2E2;
  }
  * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
    background: var(--bg);
    color: var(--ink);
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    font-size: 24px;
    font-weight: 500;
    line-height: 1.35;
    user-select: none;
    touch-action: manipulation;
  }
  .mpi-app {
    display: grid;
    grid-template-rows: 78px 1fr 96px;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
  .mpi-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 28px;
    background: var(--surface);
    border-bottom: 2px solid var(--border);
  }
  .mpi-meta {
    display: flex;
    align-items: center;
    gap: 16px;
    font-size: 24px;
    font-weight: 700;
    color: var(--ink);
  }
  .mpi-badge {
    display: inline-flex;
    align-items: center;
    padding: 6px 14px;
    border-radius: 8px;
    background: var(--brand-soft);
    color: var(--brand);
    font-size: 24px;
    font-weight: 700;
    border: 2px solid #C4B5FD;
  }
  .mpi-stage {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    padding: 24px 32px;
    background: var(--bg);
  }
  .scene {
    display: none;
    width: 100%;
    height: 100%;
    overflow: hidden;
    flex-direction: column;
    justify-content: space-between;
    gap: 18px;
  }
  .scene.is-active { display: flex; }
  h1 {
    margin: 0;
    font-size: clamp(44px, 3.6vw, 56px);
    font-weight: 800;
    line-height: 1.15;
    color: var(--ink);
  }
  h2 {
    margin: 0;
    font-size: clamp(32px, 2.5vw, 40px);
    font-weight: 700;
    line-height: 1.2;
    color: var(--ink);
  }
  p {
    margin: 0;
    font-size: 24px;
    font-weight: 500;
    color: var(--ink-2);
  }
  .num { font-variant-numeric: tabular-nums; font-weight: 700; }
  .panel-box {
    background: var(--surface);
    border: 2px solid var(--border);
    border-radius: 16px;
    padding: 22px 26px;
  }
  .grid-2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 20px;
    flex: 1;
    min-height: 0;
  }
  .touch-btn {
    min-width: 64px;
    min-height: 64px;
    padding: 12px 22px;
    border-radius: 12px;
    border: 2px solid var(--ink);
    background: #FFFFFF;
    color: var(--ink);
    font-size: 24px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    touch-action: manipulation;
  }
  .touch-btn:active { transform: scale(0.98); }
  .touch-btn--primary {
    background: var(--brand);
    border-color: var(--brand);
    color: #FFFFFF;
  }
  .touch-btn--ok {
    background: var(--ok-bg);
    border-color: var(--ok);
    color: var(--ok);
  }
  .touch-btn--err {
    background: var(--err-bg);
    border-color: var(--err);
    color: var(--err);
  }
  .touch-btn--active {
    background: var(--brand-soft);
    border-color: var(--brand);
    color: var(--brand);
  }
  /* Ergonomic Bottom Reach Bar */
  .mpi-bottom {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    padding: 12px 28px;
    background: var(--surface);
    border-top: 2px solid var(--border);
  }
  .scene-dots {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  /* Lab Manipulatif Pointer Events */
  .drag-arena {
    position: relative;
    flex: 1;
    min-height: 220px;
    background: #FFFFFF;
    border: 3px dashed var(--brand);
    border-radius: 16px;
    touch-action: none;
    overflow: hidden;
  }
  .drag-token {
    position: absolute;
    left: 28px;
    top: 28px;
    min-width: 140px;
    min-height: 72px;
    padding: 12px 18px;
    border-radius: 14px;
    background: var(--brand);
    color: #FFFFFF;
    font-size: 24px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    touch-action: none;
    cursor: grab;
  }
  .drop-zone {
    position: absolute;
    right: 28px;
    top: 28px;
    width: 240px;
    height: 140px;
    border-radius: 16px;
    border: 3px solid var(--ok);
    background: var(--ok-bg);
    color: var(--ok);
    font-size: 24px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 12px;
  }
  .slider-row {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-top: 12px;
  }
  input[type="range"] {
    flex: 1;
    height: 44px;
    accent-color: var(--brand);
    touch-action: none;
  }
  .quiz-options {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .quiz-opt {
    width: 100%;
    min-height: 72px;
    justify-content: flex-start;
    text-align: left;
    padding: 14px 22px;
  }
  .refl-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 18px;
    flex: 1;
  }
  .refl-card {
    min-height: 140px;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    text-align: left;
    padding: 20px;
  }
</style>
</head>
<body>
<div class="mpi-app">
  <header class="mpi-topbar">
    <div class="mpi-meta">
      <span class="mpi-badge">${escapeHtml(mapel)} • ${escapeHtml(fase)}</span>
      <span>Kelas ${escapeHtml(kelas)} • ${escapeHtml(kodeTp)}</span>
    </div>
    <div class="mpi-meta">
      <span id="sceneLabel" class="mpi-badge num">Scene 1 / 5</span>
      <button id="btnReset" type="button" class="touch-btn">Reset</button>
    </div>
  </header>

  <main class="mpi-stage">
    <!-- SCENE 1: BERKESADARAN -->
    <section class="scene is-active" data-scene="1">
      <div>
        <span class="mpi-badge">Scene 1 • Berkesadaran (Mindful)</span>
        <h1 style="margin-top:12px;">${escapeHtml(topik)}</h1>
      </div>
      <div class="grid-2">
        <div class="panel-box">
          <h2>Tujuan Pembelajaran</h2>
          <p style="margin-top:12px;">${escapeHtml(kalimatTp)}</p>
        </div>
        <div class="panel-box">
          <h2>Apersepsi Pemantik</h2>
          <p style="margin-top:12px;">${escapeHtml(pemantik)}</p>
        </div>
      </div>
      <div style="display:flex;gap:16px;">
        <button type="button" class="touch-btn touch-btn--primary" data-jump="2">Mulai Eksplorasi Konsep →</button>
      </div>
    </section>

    <!-- SCENE 2: MEMAHAMI -->
    <section class="scene" data-scene="2">
      <div>
        <span class="mpi-badge">Scene 2 • Memahami (Berkesadaran &amp; Bermakna)</span>
        <h2 style="margin-top:10px;">Ketuk Kartu Konsep Inti di Papan Sentuh</h2>
      </div>
      <div class="grid-2">
        <div style="display:flex;flex-direction:column;gap:16px;">
          <button type="button" class="touch-btn touch-btn--active" data-concept="0">1. Amati Fenomena &amp; Data</button>
          <button type="button" class="touch-btn" data-concept="1">2. Hubungkan Pola Konsep</button>
          <button type="button" class="touch-btn" data-concept="2">3. Uji Pemahaman Awal</button>
        </div>
        <div class="panel-box" id="conceptDetail">
          <h2>1. Amati Fenomena &amp; Data</h2>
          <p style="margin-top:14px;">${escapeHtml(pemantik)}</p>
        </div>
      </div>
    </section>

    <!-- SCENE 3: MENGAPLIKASI (LAB MANIPULATIF SENTUH) -->
    <section class="scene" data-scene="3">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
        <div>
          <span class="mpi-badge">Scene 3 • Lab Manipulatif Sentuh (Mengaplikasi)</span>
          <h2 style="margin-top:8px;">Seret Token &amp; Atur Parameter Target</h2>
        </div>
        <button id="btnSplitMode" type="button" class="touch-btn">Mode 2 Tim: OFF</button>
      </div>
      <p>${escapeHtml(tantangan)}</p>
      <div id="labGrid" class="grid-2">
        <div class="panel-box" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Tim A — Kontrol Parameter</strong>
            <span id="valA" class="mpi-badge num">Skala: 50</span>
          </div>
          <div class="slider-row">
            <button type="button" class="touch-btn" id="decA">−10</button>
            <input type="range" id="rangeA" min="10" max="100" step="10" value="50" aria-label="Parameter Tim A" />
            <button type="button" class="touch-btn" id="incA">+10</button>
          </div>
          <div class="drag-arena" id="arenaA">
            <div class="drop-zone" id="dropA">Zona Target<br/>(Lepas di sini)</div>
            <div class="drag-token" id="tokenA">Seret Objek</div>
          </div>
        </div>
        <div class="panel-box" id="panelTeamB" style="display:flex;flex-direction:column;gap:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong>Status Eksplorasi Kelas</strong>
            <span id="statusLab" class="mpi-badge">Siap Diuji</span>
          </div>
          <p id="labFeedback">Seret kotak ungu ke Zona Target hijau atau geser skala hingga tepat di angka <strong>80</strong> untuk membuktikan hipotesis.</p>
          <div style="display:flex;gap:16px;margin-top:auto;">
            <button type="button" class="touch-btn" id="btnVerifyLab">Cek Hasil Lab</button>
          </div>
        </div>
      </div>
    </section>

    <!-- SCENE 4: CEK PEMAHAMAN (KUIS MODUL 5) -->
    <section class="scene" data-scene="4">
      <div style="display:flex;align-items:center;justify-content:space-between;">
        <div>
          <span class="mpi-badge">Scene 4 • Cek Pemahaman Cepat (Menggembirakan)</span>
          <h2 id="quizPrompt" style="margin-top:8px;">Memuat soal...</h2>
        </div>
        <span id="quizScore" class="mpi-badge num">Skor: 0</span>
      </div>
      <div id="quizOptions" class="quiz-options"></div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;">
        <p id="quizFeedback">Ketuk salah satu jawaban di atas.</p>
        <button id="btnNextQuiz" type="button" class="touch-btn touch-btn--primary">Soal Berikutnya →</button>
      </div>
    </section>

    <!-- SCENE 5: MEREFLEKSI -->
    <section class="scene" data-scene="5">
      <div>
        <span class="mpi-badge">Scene 5 • Refleksi Kelas (Merefleksi)</span>
        <h2 style="margin-top:8px;">${escapeHtml(panduanRefleksi)}</h2>
      </div>
      <div class="refl-grid">
        <button type="button" class="touch-btn refl-card" data-refl="0">
          <strong>Paham Mantap</strong>
          <span class="num" id="reflCount0">0 suara</span>
        </button>
        <button type="button" class="touch-btn refl-card" data-refl="1">
          <strong>Perlu Latihan Lagi</strong>
          <span class="num" id="reflCount1">0 suara</span>
        </button>
        <button type="button" class="touch-btn refl-card" data-refl="2">
          <strong>Siap Tantangan Baru</strong>
          <span class="num" id="reflCount2">0 suara</span>
        </button>
      </div>
    </section>
  </main>

  <footer class="mpi-bottom">
    <button id="btnPrev" type="button" class="touch-btn">← Sebelumnya</button>
    <div class="scene-dots">
      <button type="button" class="touch-btn touch-btn--primary" data-jump="1">1</button>
      <button type="button" class="touch-btn" data-jump="2">2</button>
      <button type="button" class="touch-btn" data-jump="3">3</button>
      <button type="button" class="touch-btn" data-jump="4">4</button>
      <button type="button" class="touch-btn" data-jump="5">5</button>
    </div>
    <button id="btnNext" type="button" class="touch-btn touch-btn--primary">Berikutnya →</button>
  </footer>
</div>

<script>
(function () {
  var currentScene = 1;
  var totalScenes = 5;
  var scenes = document.querySelectorAll(".scene");
  var jumpBtns = document.querySelectorAll("[data-jump]");
  var sceneLabel = document.getElementById("sceneLabel");

  function showScene(num) {
    currentScene = Math.max(1, Math.min(totalScenes, num));
    scenes.forEach(function (el) {
      el.classList.toggle("is-active", Number(el.getAttribute("data-scene")) === currentScene);
    });
    sceneLabel.textContent = "Scene " + currentScene + " / " + totalScenes;
    document.querySelectorAll(".scene-dots [data-jump]").forEach(function (btn) {
      var active = Number(btn.getAttribute("data-jump")) === currentScene;
      btn.classList.toggle("touch-btn--primary", active);
    });
  }

  document.getElementById("btnPrev").addEventListener("pointerdown", function () { showScene(currentScene - 1); });
  document.getElementById("btnNext").addEventListener("pointerdown", function () { showScene(currentScene + 1); });
  jumpBtns.forEach(function (btn) {
    btn.addEventListener("pointerdown", function () { showScene(Number(btn.getAttribute("data-jump"))); });
  });

  // Scene 2: Concept cards
  var conceptData = [
    { t: "1. Amati Fenomena & Data", d: "${escapeJsString(pemantik)}" },
    { t: "2. Hubungkan Pola Konsep", d: "Tujuan Pembelajaran (${escapeJsString(kodeTp)}): ${escapeJsString(kalimatTp)}" },
    { t: "3. Uji Pemahaman Awal", d: "Siap masuk ke Lab Manipulatif Sentuh pada Scene 3 untuk membuktikan pola secara langsung." }
  ];
  var conceptBtns = document.querySelectorAll("[data-concept]");
  var conceptDetail = document.getElementById("conceptDetail");
  conceptBtns.forEach(function (btn) {
    btn.addEventListener("pointerdown", function () {
      var idx = Number(btn.getAttribute("data-concept"));
      conceptBtns.forEach(function (b) { b.classList.toggle("touch-btn--active", b === btn); });
      conceptDetail.innerHTML = "<h2>" + conceptData[idx].t + "</h2><p style='margin-top:14px;'>" + conceptData[idx].d + "</p>";
    });
  });

  // Scene 3: Pointer Events Drag-and-Drop + Slider
  var rangeA = document.getElementById("rangeA");
  var valA = document.getElementById("valA");
  var statusLab = document.getElementById("statusLab");
  var labFeedback = document.getElementById("labFeedback");
  var token = document.getElementById("tokenA");
  var arena = document.getElementById("arenaA");
  var dropZone = document.getElementById("dropA");
  var snapped = false;
  var splitMode = false;

  function updateScale(v) {
    var clamped = Math.max(10, Math.min(100, v));
    rangeA.value = String(clamped);
    valA.textContent = "Skala: " + clamped;
  }
  rangeA.addEventListener("input", function () { updateScale(Number(rangeA.value)); });
  document.getElementById("decA").addEventListener("pointerdown", function () { updateScale(Number(rangeA.value) - 10); });
  document.getElementById("incA").addEventListener("pointerdown", function () { updateScale(Number(rangeA.value) + 10); });

  var dragging = false;
  var offsetX = 0;
  var offsetY = 0;

  token.addEventListener("pointerdown", function (e) {
    dragging = true;
    var rect = token.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    if (token.setPointerCapture) token.setPointerCapture(e.pointerId);
  });
  token.addEventListener("pointermove", function (e) {
    if (!dragging) return;
    var aRect = arena.getBoundingClientRect();
    var x = Math.max(8, Math.min(aRect.width - token.offsetWidth - 8, e.clientX - aRect.left - offsetX));
    var y = Math.max(8, Math.min(aRect.height - token.offsetHeight - 8, e.clientY - aRect.top - offsetY));
    token.style.left = x + "px";
    token.style.top = y + "px";
  });
  function endDrag() {
    if (!dragging) return;
    dragging = false;
    var tRect = token.getBoundingClientRect();
    var dRect = dropZone.getBoundingClientRect();
    var overlap = !(tRect.right < dRect.left || tRect.left > dRect.right || tRect.bottom < dRect.top || tRect.top > dRect.bottom);
    snapped = overlap;
    if (overlap) {
      statusLab.textContent = "Objek Masuk Target ✓";
      labFeedback.textContent = "Bagus! Objek berhasil masuk ke Zona Target. Sekarang pastikan Skala = 80 lalu ketuk Cek Hasil Lab.";
    }
  }
  token.addEventListener("pointerup", endDrag);
  token.addEventListener("pointercancel", endDrag);

  document.getElementById("btnVerifyLab").addEventListener("pointerdown", function () {
    var ok = Number(rangeA.value) === 80 && snapped;
    statusLab.textContent = ok ? "Tuntas ✓" : "Belum Tepat";
    labFeedback.textContent = ok
      ? "Tepat sekali! Skala 80 dan objek berada pada Zona Target. Kelompok siap mempresentasikan temuan."
      : "Periksa kembali: pastikan objek diseret ke Zona Target hijau dan Skala diatur ke angka 80.";
  });

  document.getElementById("btnSplitMode").addEventListener("pointerdown", function (e) {
    splitMode = !splitMode;
    e.currentTarget.textContent = "Mode 2 Tim: " + (splitMode ? "ON" : "OFF");
    e.currentTarget.classList.toggle("touch-btn--active", splitMode);
  });

  // Scene 4: Quiz from Modul 5
  var quizItems = ${quizJson};
  var quizIdx = 0;
  var score = 0;
  var answered = false;

  function renderQuiz() {
    answered = false;
    var q = quizItems[quizIdx];
    document.getElementById("quizPrompt").textContent = "Soal #" + q.nomor + " (" + q.level + "): " + q.pertanyaan;
    document.getElementById("quizFeedback").textContent = "Ketuk salah satu jawaban di atas.";
    var wrap = document.getElementById("quizOptions");
    wrap.innerHTML = "";
    q.opsi.forEach(function (optText, idx) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "touch-btn quiz-opt";
      btn.textContent = optText;
      btn.addEventListener("pointerdown", function () {
        if (answered) return;
        answered = true;
        if (idx === q.benarIndex) {
          score += 1;
          btn.classList.add("touch-btn--ok");
          document.getElementById("quizFeedback").textContent = "Benar! Pembahasan: " + q.kunci;
        } else {
          btn.classList.add("touch-btn--err");
          document.getElementById("quizFeedback").textContent = "Kurang tepat. Kunci: " + q.kunci;
        }
        document.getElementById("quizScore").textContent = "Skor: " + score + " / " + quizItems.length;
      });
      wrap.appendChild(btn);
    });
  }
  document.getElementById("btnNextQuiz").addEventListener("pointerdown", function () {
    quizIdx = (quizIdx + 1) % quizItems.length;
    renderQuiz();
  });
  renderQuiz();

  // Scene 5: Refleksi
  var reflCounts = [0, 0, 0];
  document.querySelectorAll("[data-refl]").forEach(function (btn) {
    btn.addEventListener("pointerdown", function () {
      var idx = Number(btn.getAttribute("data-refl"));
      reflCounts[idx] += 1;
      document.getElementById("reflCount" + idx).textContent = reflCounts[idx] + " suara";
      btn.classList.add("touch-btn--active");
    });
  });

  // Reset
  document.getElementById("btnReset").addEventListener("pointerdown", function () {
    showScene(1);
    updateScale(50);
    token.style.left = "28px";
    token.style.top = "28px";
    snapped = false;
    score = 0;
    quizIdx = 0;
    document.getElementById("quizScore").textContent = "Skor: 0";
    renderQuiz();
  });
})();
</script>
</body>
</html>`;
}
