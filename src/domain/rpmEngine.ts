/**
 * Mesin deterministik untuk Modul 5 — Rencana Pembelajaran Mendalam (RPM),
 * Lampiran 1 (LKPD sinkron 1-on-1), dan Lampiran 2 (Rubrik 4 Tingkat & Soal terikat KKTP).
 *
 * Aturan inti (PRD.md 4.5, DESIGN.md 5.5, AGENT.md 1.1–1.2):
 * - Tidak ada teks CP verbatim pada `ws.bskapSnapshot` yang dimodifikasi.
 * - Hitungan alokasi pertemuan, durasi menit per langkah kegiatan, dan konversi skor
 *   rubrik bersifat 100% deterministik murni di kode aplikasi.
 * - Setiap tahap inti Pengalaman Belajar wajib memuat label Sintaks
 *   (`Memahami` -> `Mengaplikasi` -> `Merefleksi`) dan Prinsip Pembelajaran Mendalam
 *   (`Berkesadaran/Mindful`, `Bermakna/Meaningful`, `Menggembirakan/Joyful`).
 */

import { resolveDefaultDimensiFromSnapshot } from "./jpBudgetEngine";
import { normalizeKktpConfig } from "./protaPromesEngine";
import type {
  BskapModuleJson,
  JadwalHari,
  PrinsipPembelajaranMendalam,
  RpmButirSoal,
  RpmItem,
  RpmLampiranLkpd,
  RpmLampiranRubrik,
  RpmLangkahKegiatan,
  RpmObservasiDimensi,
  RpmPengalamanBelajar,
  SintaksPengalamanBelajar,
  TeacherWorkspaceState,
  TujuanPembelajaranItem,
} from "./types";

export const PRINSIP_PM_META: ReadonlyArray<{
  key: PrinsipPembelajaranMendalam;
  label: string;
  shortLabel: string;
  englishLabel: string;
  cssModifier: string;
  hexBg: string;
  hexText: string;
}> = [
  {
    key: "berkesadaran",
    label: "Berkesadaran (Mindful)",
    shortLabel: "Berkesadaran",
    englishLabel: "Mindful",
    cssModifier: "mindful",
    hexBg: "#EDE9F5",
    hexText: "#3C2888",
  },
  {
    key: "bermakna",
    label: "Bermakna (Meaningful)",
    shortLabel: "Bermakna",
    englishLabel: "Meaningful",
    cssModifier: "meaningful",
    hexBg: "#CBE8DB",
    hexText: "#156148",
  },
  {
    key: "menggembirakan",
    label: "Menggembirakan (Joyful)",
    shortLabel: "Menggembirakan",
    englishLabel: "Joyful",
    cssModifier: "joyful",
    hexBg: "#F3E1D2",
    hexText: "#974716",
  },
] as const;

export const SINTAKS_PM_META: Record<
  SintaksPengalamanBelajar,
  { label: SintaksPengalamanBelajar; pillClass: string; zonaLkpd: string }
> = {
  Memahami: {
    label: "Memahami",
    pillClass: "pill--emerald",
    zonaLkpd: "Aktivitas 1 — Zona Memahami",
  },
  Mengaplikasi: {
    label: "Mengaplikasi",
    pillClass: "pill--apricot",
    zonaLkpd: "Aktivitas 2 — Zona Mengaplikasi",
  },
  Merefleksi: {
    label: "Merefleksi",
    pillClass: "pill--violet",
    zonaLkpd: "Aktivitas 3 — Zona Merefleksi",
  },
};

export const PRAKTIK_PEDAGOGIS_OPTIONS = [
  "Problem-Based Learning (PBL)",
  "Inquiry-Based Learning (Inkuiri Terbimbing)",
  "Discovery Learning (Penemuan Konsep)",
  "Project-Based Learning (PjBL)",
  "Contextual Teaching and Learning (CTL)",
  "Collaborative & Interactive Exploration (Berbantuan PID/IFP)",
] as const;

export interface TpMeetingAllocation {
  alokasiJp: number;
  durasiJpMenit: number;
  totalMenit: number;
  jpPerMinggu: number;
  pertemuanPerMinggu: number;
  estimasiPertemuan: number;
  rincianJpPerPertemuan: number[];
}

/**
 * Menghitung alokasi waktu (total menit dan jumlah pertemuan efektif) untuk 1 TP
 * secara deterministik dari jadwal mingguan & durasi JP Modul 1.
 */
export function calculateTpMeetingAllocation(
  alokasiJpRaw: number,
  durasiJpMenitRaw: number,
  jadwalMingguan: readonly JadwalHari[]
): TpMeetingAllocation {
  const alokasiJp = Math.max(0, Math.floor(Number.isFinite(alokasiJpRaw) ? alokasiJpRaw : 0));
  const durasiJpMenit = Math.max(
    10,
    Math.floor(Number.isFinite(durasiJpMenitRaw) ? durasiJpMenitRaw : 40)
  );
  const totalMenit = alokasiJp * durasiJpMenit;

  const activeDays = jadwalMingguan
    .map((h) => Math.max(0, Math.floor(Number.isFinite(h.jp) ? h.jp : 0)))
    .filter((jp) => jp > 0);

  const jpPerMinggu = activeDays.reduce((s, v) => s + v, 0);
  const pertemuanPerMinggu = activeDays.length;

  if (alokasiJp === 0) {
    return {
      alokasiJp: 0,
      durasiJpMenit,
      totalMenit: 0,
      jpPerMinggu,
      pertemuanPerMinggu,
      estimasiPertemuan: 1,
      rincianJpPerPertemuan: [0],
    };
  }

  if (activeDays.length === 0) {
    const defaultPerMeeting = 2;
    const count = Math.max(1, Math.ceil(alokasiJp / defaultPerMeeting));
    const rincian: number[] = [];
    let rem = alokasiJp;
    for (let i = 0; i < count; i += 1) {
      const take = Math.min(rem, defaultPerMeeting);
      rincian.push(take);
      rem -= take;
    }
    return {
      alokasiJp,
      durasiJpMenit,
      totalMenit,
      jpPerMinggu: 0,
      pertemuanPerMinggu: 0,
      estimasiPertemuan: rincian.length,
      rincianJpPerPertemuan: rincian,
    };
  }

  const rincianJpPerPertemuan: number[] = [];
  let remaining = alokasiJp;
  let dayCursor = 0;
  while (remaining > 0) {
    const slotJp = activeDays[dayCursor % activeDays.length];
    const take = Math.min(remaining, slotJp);
    rincianJpPerPertemuan.push(take);
    remaining -= take;
    dayCursor += 1;
  }

  return {
    alokasiJp,
    durasiJpMenit,
    totalMenit,
    jpPerMinggu,
    pertemuanPerMinggu,
    estimasiPertemuan: rincianJpPerPertemuan.length,
    rincianJpPerPertemuan,
  };
}

/**
 * Membagi `totalMenit` ke 5 blok kegiatan RPM (Awal, Memahami, Mengaplikasi, Merefleksi, Penutup)
 * secara deterministik sehingga jumlah menitnya 100% sama persis dengan `totalMenit`.
 */
export function distributeStepMinutes(totalMenitRaw: number): [number, number, number, number, number] {
  const total = Math.max(0, Math.floor(Number.isFinite(totalMenitRaw) ? totalMenitRaw : 0));
  if (total === 0) return [0, 0, 0, 0, 0];

  // Proporsi pedagogis Pembelajaran Mendalam: Awal 12%, Memahami 25%, Mengaplikasi 38%, Merefleksi 15%, Penutup 10%
  const weights = [0.12, 0.25, 0.38, 0.15, 0.1] as const;
  const raw = weights.map((w) => Math.floor(total * w));
  const used = raw.reduce((s, v) => s + v, 0);
  const diff = total - used;
  // Tambahkan sisa pembulatan ke blok inti Mengaplikasi agar total tepat = totalMenit
  raw[2] += diff;
  return [raw[0], raw[1], raw[2], raw[3], raw[4]];
}

export interface RpmDurationBudget {
  allocatedMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  status: "balanced" | "under" | "over";
}

/** Evaluasi deterministik kesesuaian Σ durasi_menit langkah RPM terhadap target `JP × durasi_jp_menit`. */
export function evaluateRpmDurationBudget(
  langkahList: readonly RpmLangkahKegiatan[],
  targetMinutesRaw: number
): RpmDurationBudget {
  const targetMinutes = Math.max(
    0,
    Math.floor(Number.isFinite(targetMinutesRaw) ? targetMinutesRaw : 0)
  );
  const allocatedMinutes = langkahList.reduce((sum, step) => {
    const val = Number.isFinite(step.durasi_menit) ? Math.max(0, Math.floor(step.durasi_menit)) : 0;
    return sum + val;
  }, 0);
  const remainingMinutes = targetMinutes - allocatedMinutes;
  const status: RpmDurationBudget["status"] =
    remainingMinutes === 0 ? "balanced" : remainingMinutes > 0 ? "under" : "over";
  return {
    allocatedMinutes,
    targetMinutes,
    remainingMinutes,
    status,
  };
}

export function buildRpmIdForTp(kodeTp: string): string {
  const slug = kodeTp
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return `rpm_${slug || "tp"}`;
}

/**
 * Menyelaraskan array `memahami`, `mengaplikasi`, dan `merefleksi` pada `pengalaman_belajar`
 * dari `langkah_kegiatan` agar kontrak JSON PRD.md 5.2 selalu mutakhir.
 */
export function syncPengalamanBelajarSummary(
  pengalaman: RpmPengalamanBelajar
): RpmPengalamanBelajar {
  const extract = (sintaks: SintaksPengalamanBelajar): string[] =>
    pengalaman.langkah_kegiatan
      .filter((s) => s.sintaks === sintaks)
      .flatMap((s) => {
        const items = s.aktivitas_murid.map((a) => a.trim()).filter(Boolean);
        return items.length > 0 ? items : [s.deskripsi_kegiatan.trim()].filter(Boolean);
      });

  return {
    ...pengalaman,
    memahami: extract("Memahami"),
    mengaplikasi: extract("Mengaplikasi"),
    merefleksi: extract("Merefleksi"),
  };
}

function summarizeTpTopic(tp: TujuanPembelajaranItem): string {
  const stripped = tp.kalimat_tp
    .replace(/^Murid\s+(mampu|dapat)\s+/i, "")
    .replace(/\.+$/, "")
    .trim();
  if (!stripped) return `Konsep Esensial Elemen ${tp.kode_elemen}`;
  return `${stripped.charAt(0).toUpperCase()}${stripped.slice(1)}`;
}

const DEFAULT_OBSERVASI_MAP: Record<string, string> = {
  "Keimanan & Ketakwaan":
    "Menunjukkan kejujuran akademik, rasa syukur, dan etika menghargai ciptaan Tuhan selama aktivitas belajar.",
  Kewargaan:
    "Menghargai perbedaan pendapat rekan kelompok dan mengaitkan solusi belajar dengan kepentingan bersama.",
  "Penalaran Kritis":
    "Mengajukan pertanyaan analitis, memeriksa bukti/data secara objektif, dan memberi alasan logis atas kesimpulan.",
  Kreativitas:
    "Mengeksplorasi lebih dari satu strategi penyelesaian atau representasi solusi secara orisinal.",
  Kolaborasi:
    "Berbagi peran aktif dalam diskusi kelompok dan membantu rekan sejawat memahami konsep pada LKPD/PID.",
  Kemandirian:
    "Mengelola waktu pengerjaan LKPD secara disiplin dan mengevaluasi kekeliruan sendiri saat refleksi.",
  Kesehatan:
    "Menjaga postur, fokus berkesadaran (mindful), dan ergonomi interaksi yang sehat selama belajar di kelas.",
  Komunikasi:
    "Menyampaikan argumen, langkah kerja, dan kesimpulan secara jelas, runtut, serta santun di depan kelas.",
};

export function buildObservasiDimensi(
  dimensiList: readonly string[]
): RpmObservasiDimensi[] {
  const effective = dimensiList.length > 0 ? dimensiList : ["Penalaran Kritis", "Kemandirian"];
  return effective.map((dim, idx) => ({
    dimensi: dim,
    indikator_perilaku:
      DEFAULT_OBSERVASI_MAP[dim] ??
      `Menunjukkan perilaku positif pada dimensi ${dim} selama pemecahan masalah dan refleksi.`,
    tahap_amati: idx % 2 === 0 ? "Mengaplikasi & Merefleksi" : "Mengaplikasi",
  }));
}

function deriveBatasTuntasFromKktp(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): number {
  const normalized = normalizeKktpConfig(tp, snapshot);
  if (normalized.model === "interval_nilai" && normalized.interval_bands) {
    const firstTuntas = normalized.interval_bands
      .filter((b) => b.tuntas)
      .sort((a, b) => a.min - b.min)[0];
    if (firstTuntas) return firstTuntas.min;
  }
  if (
    normalized.model === "deskripsi_kriteria" &&
    normalized.deskripsi_items &&
    normalized.deskripsi_items.length > 0
  ) {
    const minMemadai = normalized.minimal_memadai ?? normalized.deskripsi_items.length;
    return Math.round((minMemadai / normalized.deskripsi_items.length) * 100);
  }
  // Pada Rubrik 4 Tingkat, level Cakap = 3 dari 4 (75%)
  return 75;
}

export function createDefaultButirSoalFromKktp(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): RpmButirSoal[] {
  const normalized = normalizeKktpConfig(tp, snapshot);
  const topik = summarizeTpTopic(tp);
  const indicators =
    normalized.kriteria.length > 0
      ? normalized.kriteria
      : (normalized.deskripsi_items ?? []).map((d) => d.kriteria);

  const ind1 = indicators[0] ?? `Memahami konsep dasar: ${topik}`;
  const ind2 = indicators[1] ?? indicators[0] ?? `Menerapkan prosedur penyelesaian: ${topik}`;
  const ind3 =
    indicators[2] ??
    indicators[1] ??
    indicators[0] ??
    `Menganalisis dan mengevaluasi solusi kontekstual: ${topik}`;

  return [
    {
      id: `soal_${tp.kode_tp}_1`,
      nomor: 1,
      indikator_kktp: ind1,
      level_kognitif: "L1 — Pemahaman",
      bentuk_soal: "Pilihan Ganda Kompleks",
      pertanyaan: `Perhatikan fenomena sehari-hari yang berkaitan dengan ${topik}. Identifikasi pernyataan yang benar mengenai konsep inti dan jelaskan maknanya dengan kata-katamu sendiri!`,
      kunci_jawaban:
        "Murid memilih pernyataan konsep yang tepat dan merumuskan penjelasan sesuai definisi/prinsip pada elemen CP.",
      skor_maksimal: 25,
    },
    {
      id: `soal_${tp.kode_tp}_2`,
      nomor: 2,
      indikator_kktp: ind2,
      level_kognitif: "L2 — Penerapan",
      bentuk_soal: "Uraian Kontekstual",
      pertanyaan: `Sebuah situasi nyata di lingkungan sekitar memerlukan penerapan ${topik}. Tentukan langkah penyelesaiannya secara sistematis hingga diperoleh hasil yang valid!`,
      kunci_jawaban:
        "Murid menuliskan pemodelan/data yang diketahui, menerapkan langkah penyelesaian secara runtut, dan memperoleh solusi akhir yang akurat.",
      skor_maksimal: 35,
    },
    {
      id: `soal_${tp.kode_tp}_3`,
      nomor: 3,
      indikator_kktp: ind3,
      level_kognitif: "L3 — Penalaran (HOTS)",
      bentuk_soal: "Studi Kasus / Unjuk Kerja",
      pertanyaan: `Terdapat dua strategi berbeda yang diusulkan untuk menyelesaikan masalah ${topik}. Analisislah kelebihan dan kekeliruan masing-masing strategi, lalu simpulkan keputusan terbaik beserta alasannya!`,
      kunci_jawaban:
        "Murid membandingkan kedua strategi secara kritis, menemukan letak ketepatan/kekeliruan konseptual, serta menyimpulkan rekomendasi yang logis.",
      skor_maksimal: 40,
    },
  ];
}

export interface RubrikConversionRow {
  levelLabel: "Baru Berkembang" | "Layak" | "Cakap" | "Mahir";
  skorLevel: 1 | 2 | 3 | 4;
  rentangNilai100: string;
  pillClass: "pill--rose" | "pill--apricot" | "pill--emerald" | "pill--violet";
  statusKetuntasan: string;
}

/** Tabel konversi skor deterministik untuk Rubrik Analitik 4 Tingkat (skala 1–4 -> 0–100). */
export function getRubrik4LevelConversionTable(batasTuntas = 75): RubrikConversionRow[] {
  return [
    {
      levelLabel: "Baru Berkembang",
      skorLevel: 1,
      rentangNilai100: "25 – 49",
      pillClass: "pill--rose",
      statusKetuntasan: "Belum Tuntas (Pendampingan Penuh)",
    },
    {
      levelLabel: "Layak",
      skorLevel: 2,
      rentangNilai100: `50 – ${Math.max(51, batasTuntas - 1)}`,
      pillClass: "pill--apricot",
      statusKetuntasan: "Belum Tuntas (Penguatan Terfokus)",
    },
    {
      levelLabel: "Cakap",
      skorLevel: 3,
      rentangNilai100: `${batasTuntas} – 88`,
      pillClass: "pill--emerald",
      statusKetuntasan: "Tuntas (Memenuhi KKTP)",
    },
    {
      levelLabel: "Mahir",
      skorLevel: 4,
      rentangNilai100: "89 – 100",
      pillClass: "pill--violet",
      statusKetuntasan: "Tuntas Sangat Baik (Pengayaan)",
    },
  ];
}

/**
 * Menyelaraskan Lampiran 1 (LKPD) secara 1-on-1 dengan langkah kegiatan
 * `[Memahami]`, `[Mengaplikasi]`, dan `[Merefleksi]` pada Bagian III RPM.
 */
export function buildSyncedLkpdFromPengalaman(
  tp: TujuanPembelajaranItem,
  elemenNama: string,
  pengalaman: RpmPengalamanBelajar,
  existing?: Partial<RpmLampiranLkpd>
): RpmLampiranLkpd {
  const topik = summarizeTpTopic(tp);
  const stepMemahami = pengalaman.langkah_kegiatan.find((s) => s.sintaks === "Memahami");
  const stepMengaplikasi = pengalaman.langkah_kegiatan.find((s) => s.sintaks === "Mengaplikasi");
  const stepMerefleksi = pengalaman.langkah_kegiatan.find((s) => s.sintaks === "Merefleksi");

  return {
    judul_lkpd:
      existing?.judul_lkpd?.trim() ||
      `LKPD Eksplorasi Mendalam — ${elemenNama}: ${topik}`,
    petunjuk_penggunaan:
      existing?.petunjuk_penggunaan?.trim() ||
      "1. Amati pemantik visual bersama kelompokmu dengan penuh kesadaran.\n2. Kerjakan Zona Memahami, Zona Mengaplikasi, dan Zona Merefleksi secara berurutan.\n3. Gunakan papan interaktif kelas (PID/IFP) atau alat peraga untuk menguji dugaan kelompok sebelum menyimpulkan.",
    alat_dan_bahan:
      existing?.alat_dan_bahan?.trim() ||
      "Lembar LKPD tercetak/digital, alat tulis warna, serta simulasi interaktif pada layar sentuh PID/IFP kelas (mode kelompok).",
    zona_memahami: {
      linked_step_id: stepMemahami?.id ?? "step_memahami",
      judul_zona: "Aktivitas 1 — Zona Memahami (Konsep & Pemantik Kontekstual)",
      pemantik_kontekstual:
        stepMemahami?.deskripsi_kegiatan ||
        `Amati kasus kontekstual terkait ${topik} dan hubungkan dengan pengetahuan prasyarat yang telah kamu miliki.`,
      pertanyaan_pemahaman:
        stepMemahami && stepMemahami.aktivitas_murid.length > 0
          ? stepMemahami.aktivitas_murid.map(
              (act, idx) => `Pemantik ${idx + 1}: Berdasarkan kegiatan "${act}", apa informasi/konsep kunci yang kamu temukan?`
            )
          : [
              `Apa informasi utama yang kamu temukan dari fenomena terkait ${topik}?`,
              "Bagaimana hubungan antara informasi tersebut dengan konsep yang pernah kamu pelajari sebelumnya?",
            ],
    },
    zona_mengaplikasi: {
      linked_step_id: stepMengaplikasi?.id ?? "step_mengaplikasi",
      judul_zona: "Aktivitas 2 — Zona Mengaplikasi (Eksplorasi & Pemecahan Masalah)",
      tantangan_utama:
        stepMengaplikasi?.deskripsi_kegiatan ||
        `Selesaikan permasalahan nyata terkait ${topik} melalui eksplorasi data dan diskusi kolaboratif.`,
      langkah_eksplorasi:
        stepMengaplikasi && stepMengaplikasi.aktivitas_murid.length > 0
          ? [...stepMengaplikasi.aktivitas_murid]
          : [
              "Catat data pengamatan atau variabel masalah ke dalam tabel kerja kelompok.",
              "Uji coba strategi penyelesaian melalui diskusi kelompok dan simulasi di depan kelas.",
              "Bandingkan hasil kelompokmu dengan kriteria kebenaran konsep.",
            ],
      diferensiasi_dasar:
        existing?.zona_mengaplikasi?.diferensiasi_dasar?.trim() ||
        `Jalur Dasar (Scaffolding): Selesaikan kasus terstruktur ${topik} dengan panduan langkah berurutan dan contoh pemodelan awal.`,
      diferensiasi_tantangan:
        existing?.zona_mengaplikasi?.diferensiasi_tantangan?.trim() ||
        `Jalur Tantangan (Pengayaan): Modifikasi variabel pada masalah ${topik}, temukan pola umumnya, dan uji pada skenario terbuka baru.`,
    },
    zona_merefleksi: {
      linked_step_id: stepMerefleksi?.id ?? "step_merefleksi",
      judul_zona: "Aktivitas 3 — Zona Merefleksi (Evaluasi Diri & Tindak Lanjut)",
      panduan_kesimpulan:
        stepMerefleksi?.deskripsi_kegiatan ||
        "Evaluasi kembali proses berpikir yang telah kamu lalui hari ini secara jujur dan berkesadaran.",
      pertanyaan_refleksi: [
        "Hari ini saya menemukan bahwa konsep kunci paling penting adalah...",
        "Kesalahan atau kebingungan yang berhasil saya perbaiki selama eksplorasi adalah...",
        "Strategi tindak lanjut belajar yang akan saya lakukan berikutnya adalah...",
      ],
    },
  };
}

/**
 * Menyelaraskan Lampiran 2 (Rubrik 4 Tingkat & Instrumen) langsung dari KKTP Modul 4 (`tp.kktp`).
 */
export function syncLampiranRubrikFromKktp(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null,
  dimensiList: readonly string[],
  existing?: Partial<RpmLampiranRubrik>
): RpmLampiranRubrik {
  const normalizedKktp = normalizeKktpConfig(tp, snapshot);
  const batasTuntas = deriveBatasTuntasFromKktp(tp, snapshot);
  const rubrikAspek = (normalizedKktp.rubrik_aspek ?? []).map((row) => ({ ...row }));
  const jumlahAspek = Math.max(1, rubrikAspek.length);
  const skorMaksRubrik = jumlahAspek * 4;

  const butirSoal =
    existing?.butir_soal && existing.butir_soal.length > 0
      ? existing.butir_soal
      : createDefaultButirSoalFromKktp(tp, snapshot);

  return {
    kktp_model_sumber: normalizedKktp.model,
    batas_tuntas_konversi: batasTuntas,
    rumus_konversi: `Nilai Akhir = (Total Skor Perolehan / ${skorMaksRubrik}) × 100 (Tuntas KKTP >= ${batasTuntas})`,
    rubrik_analitik: rubrikAspek,
    butir_soal: butirSoal,
    observasi_dimensi: buildObservasiDimensi(dimensiList),
  };
}

/**
 * Membangun draf lengkap `RpmItem` secara 100% deterministik untuk satu `TujuanPembelajaranItem`,
 * menyuntikkan pemetaan `ws.bskapSnapshot`, alokasi waktu Modul 1, dan KKTP Modul 4.
 */
export function createDeterministicRpmForTp(
  tp: TujuanPembelajaranItem,
  ws: TeacherWorkspaceState
): RpmItem {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;

  const elemenDetail = snapshot?.cp.capaian_pembelajaran_fase.elemen.find(
    (el) => el.kode === tp.kode_elemen
  );
  const elemenNama = elemenDetail?.elemen ?? `Elemen ${tp.kode_elemen}`;
  const pemetaanPm =
    snapshot?.pembelajaran_mendalam.kerangka_prompt_pembelajaran_mendalam.pemetaan_pengalaman_belajar_per_elemen.find(
      (item) => item.kode_elemen === tp.kode_elemen
    );
  const pemetaanAsesmen = snapshot?.asesmen.pemetaan_asesmen_per_elemen.daftar.find(
    (item) => item.kode_elemen === tp.kode_elemen
  );

  const alloc = calculateTpMeetingAllocation(
    tp.alokasi_jp,
    profil.durasi_jp_menit,
    profil.jadwal_mingguan
  );
  const [mAwal, mMemahami, mMengaplikasi, mMerefleksi, mPenutup] = distributeStepMinutes(
    alloc.totalMenit
  );

  const topik = summarizeTpTopic(tp);
  const dimensi =
    tp.dimensi_profil_lulusan.length > 0
      ? [...tp.dimensi_profil_lulusan]
      : resolveDefaultDimensiFromSnapshot(snapshot);

  const actMemahami =
    pemetaanPm && pemetaanPm.pengalaman_belajar.memahami.length > 0
      ? [...pemetaanPm.pengalaman_belajar.memahami]
      : [
          `Mengamati fenomena kontekstual sehari-hari yang berkaitan dengan ${topik}.`,
          `Mengidentifikasi konsep esensial pada elemen ${elemenNama} melalui tanya-jawab pemantik dan visualisasi di kelas.`,
        ];

  const actMengaplikasi =
    pemetaanPm && pemetaanPm.pengalaman_belajar.mengaplikasi.length > 0
      ? [...pemetaanPm.pengalaman_belajar.mengaplikasi]
      : [
          `Mengerjakan tantangan kolaboratif pada LKPD Zona Mengaplikasi dan eksplorasi manipulatif di layar PID/IFP terkait ${topik}.`,
          "Menguji strategi pemecahan masalah, mencatat hasil eksplorasi kelompok, dan mempresentasikan argumen solusi.",
        ];

  const actMerefleksi =
    pemetaanPm && pemetaanPm.pengalaman_belajar.merefleksi.length > 0
      ? [...pemetaanPm.pengalaman_belajar.merefleksi]
      : [
          `Mengevaluasi ketepatan strategi penyelesaian ${topik} dan mengidentifikasi miskonsepsi yang berhasil diperbaiki.`,
          "Menyimpulkan generalisasi konsep dengan bahasa sendiri serta merencanakan tindak lanjut belajar mandiri.",
        ];

  const langkahKegiatan: RpmLangkahKegiatan[] = [
    {
      id: "step_awal",
      tahap: "kegiatan_awal",
      judul_tahap: "Kegiatan Awal (Orientasi, Apersepsi & Pemantik)",
      sintaks: null,
      prinsip: ["berkesadaran", "menggembirakan"],
      durasi_menit: mAwal,
      deskripsi_kegiatan: `Guru membuka kelas dengan sapaan hangat, latihan jeda sadar singkat (mindful check-in), memeriksa kesiapan belajar, serta menghadirkan pertanyaan pemantik kontekstual menuju topik ${topik}.`,
      aktivitas_murid: [
        "Menyiapkan fokus belajar secara berkesadaran dan menyepakati tujuan belajar hari ini.",
        `Merespons pemantik awal tentang pengalaman sehari-hari yang berhubungan dengan ${topik}.`,
      ],
    },
    {
      id: "step_memahami",
      tahap: "memahami",
      judul_tahap: "Kegiatan Inti 1 — Memahami Konsep Esensial",
      sintaks: "Memahami",
      prinsip: ["berkesadaran", "bermakna"],
      durasi_menit: mMemahami,
      deskripsi_kegiatan: `Murid membangun pemahaman konsep mendalam pada elemen ${elemenNama} (${topik}) dengan menghubungkan pengetahuan prasyarat terhadap representasi visual dan fenomena nyata.`,
      aktivitas_murid: actMemahami,
    },
    {
      id: "step_mengaplikasi",
      tahap: "mengaplikasi",
      judul_tahap: "Kegiatan Inti 2 — Mengaplikasi dalam Pemecahan Masalah",
      sintaks: "Mengaplikasi",
      prinsip: ["bermakna", "menggembirakan"],
      durasi_menit: mMengaplikasi,
      deskripsi_kegiatan: `Murid menerapkan konsep ${topik} secara kolaboratif melalui eksplorasi LKPD dan aktivitas interaktif di papan PID/IFP dengan suasana aktif, menantang, dan menggembirakan.`,
      aktivitas_murid: actMengaplikasi,
    },
    {
      id: "step_merefleksi",
      tahap: "merefleksi",
      judul_tahap: "Kegiatan Inti 3 — Merefleksi Proses & Makna Belajar",
      sintaks: "Merefleksi",
      prinsip: ["berkesadaran", "bermakna"],
      durasi_menit: mMerefleksi,
      deskripsi_kegiatan: `Murid mengevaluasi strategi berpikirnya, memverifikasi kesimpulan konsep ${topik}, serta merefleksikan keberhasilan dan bagian yang masih memerlukan penguatan.`,
      aktivitas_murid: actMerefleksi,
    },
    {
      id: "step_penutup",
      tahap: "penutup",
      judul_tahap: "Kegiatan Penutup (Penguatan & Tindak Lanjut)",
      sintaks: null,
      prinsip: ["berkesadaran", "menggembirakan"],
      durasi_menit: mPenutup,
      deskripsi_kegiatan:
        "Guru bersama murid meneguhkan kesimpulan utama, memberikan apresiasi atas kolaborasi kelas, melaksanakan cek pemahaman singkat, dan menyampaikan agenda pertemuan berikutnya.",
      aktivitas_murid: [
        "Menyampaikan satu kalimat simpulan kunci dan mengumpulkan hasil kerja LKPD/refleksi.",
        "Mencatat umpan balik formatif guru untuk persiapan pertemuan selanjutnya.",
      ],
    },
  ];

  const pengalamanBelajar = syncPengalamanBelajarSummary({
    memahami: [],
    mengaplikasi: [],
    merefleksi: [],
    jumlah_pertemuan: alloc.estimasiPertemuan,
    langkah_kegiatan: langkahKegiatan,
  });

  const bentukAsesmenRekomendasi =
    pemetaanAsesmen && pemetaanAsesmen.rekomendasi_bentuk_asesmen.length > 0
      ? pemetaanAsesmen.rekomendasi_bentuk_asesmen.join(", ")
      : "Unjuk kerja LKPD, tes tertulis kontekstual, dan observasi kinerja";

  const lampiranLkpd = buildSyncedLkpdFromPengalaman(tp, elemenNama, pengalamanBelajar);
  const lampiranRubrik = syncLampiranRubrikFromKktp(tp, snapshot, dimensi);

  return {
    rpm_id: buildRpmIdForTp(tp.kode_tp),
    kode_tp: tp.kode_tp,
    identifikasi: {
      kesiapan_awal_murid: `Pemetaan penguasaan konsep prasyarat sebelum mempelajari ${topik}, minat belajar kontekstual, serta kebutuhan diferensiasi bimbingan (dasar vs pengayaan).`,
      jenis_pengetahuan: "Konseptual & Prosedural",
      karakteristik_materi: `Materi pada elemen ${elemenNama} menekankan pemahaman konsep esensial, ketepatan prosedur/penalaran, dan pemodelan masalah kontekstual.`,
      relevansi_kehidupan_nyata: `Konsep ${topik} digunakan langsung untuk menganalisis situasi nyata di lingkungan sekitar murid secara logis dan terukur.`,
      tingkat_kesulitan:
        "Menengah — memerlukan jembatan representasi visual/manipulatif sebelum generalisasi abstrak.",
      dimensi_profil_lulusan: dimensi,
    },
    desain_pembelajaran: {
      topik_pembelajaran: topik,
      lintas_disiplin_ilmu:
        "Literasi informasi & komunikasi, pemecahan masalah kehidupan sehari-hari, serta pemanfaatan teknologi digital secara bijak.",
      praktik_pedagogis: PRAKTIK_PEDAGOGIS_OPTIONS[0],
      strategi_pedagogis:
        "Diskusi kelompok kolaboratif, eksplorasi terbimbing berbasis pertanyaan pemantik, dan umpan balik formatif berkesinambungan.",
      kemitraan_pembelajaran:
        "Kolaborasi antarmurid dalam kelompok heterogen serta keterlibatan orang tua/lingkungan sekitar sebagai konteks pengamatan nyata.",
      lingkungan_pembelajaran:
        "Ruang kelas fisik yang aman, inklusif, dan fleksibel untuk kerja kelompok serta diskusi pleno di depan papan interaktif.",
      pemanfaatan_digital:
        "Papan Interaktif Digital (PID / IFP) layar sentuh 16:9 untuk visualisasi konsep, lab manipulatif bersama, dan kuis cek pemahaman interaktif.",
    },
    pengalaman_belajar: pengalamanBelajar,
    asesmen: {
      awal: {
        teknik: "Tanya-Jawab Pemantik & Kuis Diagnostik Singkat",
        instrumen: "3 pertanyaan prasyarat lisan/interaktif di awal pelajaran",
        deskripsi: `Memetakan kesiapan awal murid terkait prasyarat ${topik} untuk mengelompokkan dukungan scaffolding pada LKPD.`,
      },
      proses: {
        teknik: "Observasi Kinerja Kelompok & Umpan Balik Formatif LKPD",
        instrumen: "Lembar observasi Dimensi Profil Lulusan & ceklis progres Zona Memahami–Mengaplikasi",
        deskripsi:
          "Memantau keterlibatan murid selama diskusi, mengoreksi miskonsepsi secara real-time, dan memfasilitasi refleksi diri.",
      },
      akhir: {
        teknik: bentukAsesmenRekomendasi,
        instrumen: `Soal sumatif lingkup TP (${lampiranRubrik.butir_soal.length} butir) & Rubrik Analitik 4 Tingkat terikat KKTP (${tp.kktp.model})`,
        deskripsi: `Mengukur ketercapaian TP [${tp.kode_tp}] dengan batas ketuntasan minimal ${lampiranRubrik.batas_tuntas_konversi}% sesuai KKTP Modul 4.`,
      },
    },
    lampiran_lkpd: lampiranLkpd,
    lampiran_rubrik: lampiranRubrik,
    prompt_mpi_pid: {
      target_hardware: "PID_IFP_16_9_TOUCH",
      scene_count: 5,
      prompt_text: "",
      generated_html_artifact: null,
    },
  };
}
