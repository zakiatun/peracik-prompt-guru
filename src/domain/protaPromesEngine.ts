/**
 * Mesin deterministik untuk Modul 4 — Program Tahunan (Prota),
 * Program Semester (Promes), dan Kriteria Ketercapaian Tujuan Pembelajaran (KKTP).
 *
 * Aturan inti (PRD.md 4.4, DESIGN.md 5.4, AGENT.md 1.2):
 * - Total JP Prota 100% konsisten dengan `tp_atp` Modul 3 dan dibandingkan langsung
 *   dengan kuota JP efektif Modul 1 (`analisis_minggu_efektif`).
 * - Matriks Promes bulan × minggu (1–5) diturunkan langsung dari `SemesterAnalysis`
 *   Modul 1; sel minggu libur/STS/SAS/non-KBM dikunci secara deterministik (non-editable).
 * - Editor KKTP mendukung 3 pendekatan resmi (Deskripsi Kriteria, Rubrik 4 Tingkat,
 *   Interval Nilai) dan selalu menyelaraskan ringkasan `kktp.kriteria`.
 */

import { NAMA_BULAN, type MingguInfo, type SemesterAnalysis } from "./calendarEngine";
import { evaluateJpBudget, type JpBudgetSummary } from "./jpBudgetEngine";
import type {
  BskapModuleJson,
  KktpConfig,
  KktpDeskripsiItem,
  KktpIntervalBand,
  KktpModel,
  KktpRubrikAspek,
  PromesDistribusiItem,
  TujuanPembelajaranItem,
} from "./types";

/* ------------------------------------------------------------------ */
/* 1. PROGRAM TAHUNAN (PROTA)                                         */
/* ------------------------------------------------------------------ */

export interface ProtaRow {
  no: number;
  kode_tp: string;
  kode_elemen: string;
  nama_elemen: string;
  kalimat_tp: string;
  semester: 1 | 2;
  alokasi_jp: number;
  dimensi_profil_lulusan: string[];
  kktp_model: KktpModel;
}

export interface ProtaSemesterSummary {
  semester: 1 | 2;
  rows: ProtaRow[];
  totalJpTp: number;
  quotaJpEfektif: number;
  budget: JpBudgetSummary;
}

export interface ProtaSummary {
  semester1: ProtaSemesterSummary;
  semester2: ProtaSemesterSummary;
  totalJpTahunan: number;
  quotaTahunan: number;
  totalTpCount: number;
  selisihTahunan: number;
}

function buildElementNameMap(snapshot: BskapModuleJson | null): Map<string, string> {
  const map = new Map<string, string>();
  snapshot?.cp.capaian_pembelajaran_fase.elemen.forEach((el) => {
    map.set(el.kode, el.elemen);
  });
  return map;
}

/**
 * Membangun rekap Prota Semester 1 & Semester 2 yang 100% konsisten dengan daftar TP Modul 3
 * dan terkunci ke kuota JP efektif Analisis Minggu Efektif Modul 1.
 */
export function buildProtaSummary(
  tpList: readonly TujuanPembelajaranItem[],
  sem1Quota: number,
  sem2Quota: number,
  snapshot: BskapModuleJson | null
): ProtaSummary {
  const elemenMap = buildElementNameMap(snapshot);
  const sorted = [...tpList].sort((a, b) => a.urutan_atp - b.urutan_atp);

  const makeSemester = (semester: 1 | 2, quota: number): ProtaSemesterSummary => {
    const items = sorted.filter((tp) => tp.semester === semester);
    const budget = evaluateJpBudget(tpList, quota, semester);
    const rows: ProtaRow[] = items.map((tp, idx) => ({
      no: idx + 1,
      kode_tp: tp.kode_tp,
      kode_elemen: tp.kode_elemen,
      nama_elemen: elemenMap.get(tp.kode_elemen) ?? `Elemen ${tp.kode_elemen}`,
      kalimat_tp: tp.kalimat_tp,
      semester: tp.semester,
      alokasi_jp: Math.max(0, Math.floor(Number.isFinite(tp.alokasi_jp) ? tp.alokasi_jp : 0)),
      dimensi_profil_lulusan: tp.dimensi_profil_lulusan,
      kktp_model: tp.kktp.model,
    }));

    return {
      semester,
      rows,
      totalJpTp: budget.allocatedJp,
      quotaJpEfektif: budget.quotaJp,
      budget,
    };
  };

  const semester1 = makeSemester(1, sem1Quota);
  const semester2 = makeSemester(2, sem2Quota);
  const totalJpTahunan = semester1.totalJpTp + semester2.totalJpTp;
  const quotaTahunan = semester1.quotaJpEfektif + semester2.quotaJpEfektif;

  return {
    semester1,
    semester2,
    totalJpTahunan,
    quotaTahunan,
    totalTpCount: semester1.rows.length + semester2.rows.length,
    selisihTahunan: quotaTahunan - totalJpTahunan,
  };
}

/* ------------------------------------------------------------------ */
/* 2. PROGRAM SEMESTER (PROMES) — MATRIKS BULAN × MINGGU (1–5)        */
/* ------------------------------------------------------------------ */

export type PromesLockVariant = "none" | "muted" | "rose";

export interface PromesWeekSlot {
  /** Kunci bulan kalender (`YYYY-MM`) */
  bulanKey: string;
  /** Nama bulan kanonik untuk penyimpanan `distribusi_mingguan` (mis. `"Juli"`) */
  bulanNama: string;
  /** Singkatan 3 huruf untuk header kompak (mis. `"Jul"`) */
  bulanSingkat: string;
  /** Minggu ke-1..5 dalam bulan tersebut */
  mingguKe: 1 | 2 | 3 | 4 | 5;
  /** False bila bulan hanya memiliki 4 pekan pada rentang semester */
  exists: boolean;
  /** True HANYA bila pekan ada dan berstatus `efektif` di Modul 1 */
  editable: boolean;
  /**
   * Pewarnaan sel terkunci sesuai DESIGN.md 5.4:
   * - `rose` (#FDECEC): Libur, Cuti Bersama, STS/PTS, SAS/PAS, Ujian
   * - `muted` (#F2F2F2): MPLS, Classmeeting, Non-KBM lain, atau slot minggu ke-5 tak terpakai
   */
  lockVariant: PromesLockVariant;
  /** Label singkat pada sel terkunci (mis. `STS`, `SAS`, `Libur`, `MPLS`, `—`) */
  shortLabel: string;
  /** Penjelasan lengkap untuk tooltip/aksesibilitas */
  tooltip: string;
  /** Kapasitas JP efektif pada pekan ini sesuai jadwal Modul 1 (0 jika terkunci) */
  kapasitasJp: number;
  /** Nomor urut pekan dalam semester (`MingguInfo.nomor`), null jika slot kosong */
  mingguNomor: number | null;
  /** Tanggal Senin pekan (`YYYY-MM-DD`), null jika slot kosong */
  senin: string | null;
}

export interface PromesMonthGroup {
  bulanKey: string;
  bulanNama: string;
  bulanSingkat: string;
  tahun: string;
  labelLengkap: string;
  slots: [PromesWeekSlot, PromesWeekSlot, PromesWeekSlot, PromesWeekSlot, PromesWeekSlot];
  mingguEfektifCount: number;
  kapasitasJpBulan: number;
}

export interface PromesMatrix {
  semester: 1 | 2;
  months: PromesMonthGroup[];
  allSlots: PromesWeekSlot[];
  editableSlotCount: number;
  lockedSlotCount: number;
  totalKapasitasJp: number;
}

const ROSE_AGENDA_PATTERN = /\b(libur|cuti|sts|pts|sas|pas|ujian|anbk|hari raya|maulid|wafat|buruh)\b/i;

function deriveLockedBadge(week: MingguInfo): {
  lockVariant: Exclude<PromesLockVariant, "none">;
  shortLabel: string;
} {
  const joined = week.alasan.join(" / ");
  if (week.status === "libur") {
    return { lockVariant: "rose", shortLabel: "Libur" };
  }
  if (/\b(sts|pts)\b/i.test(joined)) {
    return { lockVariant: "rose", shortLabel: "STS" };
  }
  if (/\b(sas|pas)\b/i.test(joined)) {
    return { lockVariant: "rose", shortLabel: "SAS" };
  }
  if (ROSE_AGENDA_PATTERN.test(joined)) {
    return { lockVariant: "rose", shortLabel: "Non-KBM" };
  }
  if (/\bmpls\b/i.test(joined)) {
    return { lockVariant: "muted", shortLabel: "MPLS" };
  }
  if (/\bclassmeeting\b/i.test(joined)) {
    return { lockVariant: "muted", shortLabel: "CM" };
  }
  return { lockVariant: "muted", shortLabel: "Non-KBM" };
}

function monthNameFromKey(kunci: string): { nama: string; singkat: string; tahun: string } {
  const [tahun = "", mStr = "1"] = kunci.split("-");
  const idx = Math.max(0, Math.min(11, Number(mStr) - 1));
  const nama = NAMA_BULAN[idx] ?? "Januari";
  return { nama, singkat: nama.slice(0, 3), tahun };
}

/**
 * Membangun matriks Promes bulan × minggu (1–5) secara deterministik dari hasil
 * `analyzeSemester` Modul 1. Sel minggu libur/STS/SAS/non-KBM dan minggu ke-5 tak terpakai
 * otomatis dikunci (`editable: false`).
 */
export function buildPromesMatrix(analysis: SemesterAnalysis): PromesMatrix {
  const months: PromesMonthGroup[] = analysis.bulan.map((b) => {
    const { nama, singkat, tahun } = monthNameFromKey(b.kunci);
    const weeksInMonth = analysis.minggu.filter((w) => w.bulan === b.kunci);

    const slotsTuple = ([1, 2, 3, 4, 5] as const).map((mingguKe): PromesWeekSlot => {
      const week = weeksInMonth[mingguKe - 1];
      if (!week) {
        return {
          bulanKey: b.kunci,
          bulanNama: nama,
          bulanSingkat: singkat,
          mingguKe,
          exists: false,
          editable: false,
          lockVariant: "muted",
          shortLabel: "—",
          tooltip: `${nama} ${tahun} Minggu ${mingguKe}: Tidak ada pekan kalender pada rentang semester`,
          kapasitasJp: 0,
          mingguNomor: null,
          senin: null,
        };
      }

      if (week.status === "efektif") {
        return {
          bulanKey: b.kunci,
          bulanNama: nama,
          bulanSingkat: singkat,
          mingguKe,
          exists: true,
          editable: true,
          lockVariant: "none",
          shortLabel: "",
          tooltip: `${nama} ${tahun} M${mingguKe} (Senin ${week.senin}): Minggu Efektif — kapasitas ${week.jp} JP (${week.pertemuan} pertemuan)`,
          kapasitasJp: week.jp,
          mingguNomor: week.nomor,
          senin: week.senin,
        };
      }

      const { lockVariant, shortLabel } = deriveLockedBadge(week);
      const alasanText =
        week.alasan.length > 0 ? week.alasan.join(", ") : "Tidak ada KBM terjadwal";
      return {
        bulanKey: b.kunci,
        bulanNama: nama,
        bulanSingkat: singkat,
        mingguKe,
        exists: true,
        editable: false,
        lockVariant,
        shortLabel,
        tooltip: `${nama} ${tahun} M${mingguKe} (Senin ${week.senin}): Terkunci (${alasanText})`,
        kapasitasJp: 0,
        mingguNomor: week.nomor,
        senin: week.senin,
      };
    }) as [PromesWeekSlot, PromesWeekSlot, PromesWeekSlot, PromesWeekSlot, PromesWeekSlot];

    const mingguEfektifCount = slotsTuple.filter((s) => s.editable).length;
    const kapasitasJpBulan = slotsTuple.reduce((sum, s) => sum + s.kapasitasJp, 0);

    return {
      bulanKey: b.kunci,
      bulanNama: nama,
      bulanSingkat: singkat,
      tahun,
      labelLengkap: b.bulan,
      slots: slotsTuple,
      mingguEfektifCount,
      kapasitasJpBulan,
    };
  });

  const allSlots = months.flatMap((m) => m.slots);
  const editableSlotCount = allSlots.filter((s) => s.editable).length;
  const lockedSlotCount = allSlots.filter((s) => s.exists && !s.editable).length;
  const totalKapasitasJp = allSlots.reduce((sum, s) => sum + s.kapasitasJp, 0);

  return {
    semester: analysis.semester,
    months,
    allSlots,
    editableSlotCount,
    lockedSlotCount,
    totalKapasitasJp,
  };
}

/** Normalisasi pencocokan nama bulan agar `"Juli"`, `"Juli 2025"`, atau `"2025-07"` konsisten. */
function slotMatchesBulan(slot: PromesWeekSlot, bulan: string): boolean {
  const normalized = bulan.trim().toLowerCase();
  return (
    slot.bulanNama.toLowerCase() === normalized ||
    slot.bulanKey.toLowerCase() === normalized ||
    normalized.startsWith(`${slot.bulanNama.toLowerCase()} `)
  );
}

export function findPromesSlot(
  matrix: PromesMatrix,
  bulan: string,
  mingguKe: number
): PromesWeekSlot | undefined {
  return matrix.allSlots.find(
    (s) => s.mingguKe === mingguKe && slotMatchesBulan(s, bulan)
  );
}

/**
 * Menetapkan nilai JP pada sel Promes `(kode_tp, bulan, minggu_ke)`.
 * Guardrail deterministik: menolak penulisan bila sel terkunci (`!slot.editable`)
 * sehingga JP tidak pernah bisa ditempatkan pada minggu libur/STS/SAS/non-KBM.
 */
export function setPromesCellJp(
  distribusi: readonly PromesDistribusiItem[],
  matrix: PromesMatrix,
  kodeTp: string,
  bulanNama: string,
  mingguKe: number,
  jpRaw: number
): PromesDistribusiItem[] {
  const slot = findPromesSlot(matrix, bulanNama, mingguKe);
  if (!slot || !slot.editable) {
    return [...distribusi];
  }

  const jp = Math.max(0, Math.floor(Number.isFinite(jpRaw) ? jpRaw : 0));
  const filtered = distribusi.filter(
    (item) =>
      !(
        item.kode_tp === kodeTp &&
        item.minggu_ke === slot.mingguKe &&
        slotMatchesBulan(slot, item.bulan)
      )
  );

  if (jp === 0) {
    return filtered;
  }

  return [
    ...filtered,
    {
      kode_tp: kodeTp,
      bulan: slot.bulanNama,
      minggu_ke: slot.mingguKe,
      jp,
    },
  ];
}

/**
 * Membersihkan entri distribusi semester aktif yang menunjuk ke sel terkunci
 * (misalnya jika guru mengubah kalender/libur di Modul 1 setelah mengisi Promes).
 */
export function sanitizePromesDistributionForSemester(
  distribusi: readonly PromesDistribusiItem[],
  matrix: PromesMatrix,
  semesterTpCodes: ReadonlySet<string>
): PromesDistribusiItem[] {
  return distribusi.filter((item) => {
    if (!semesterTpCodes.has(item.kode_tp)) return true;
    const slot = findPromesSlot(matrix, item.bulan, item.minggu_ke);
    return Boolean(slot && slot.editable && item.jp > 0);
  });
}

export interface PromesTpStatus {
  kode_tp: string;
  targetJp: number;
  distributedJp: number;
  remainingJp: number;
  status: "balanced" | "under" | "over";
}

export interface PromesSlotAllocation {
  slotKey: string;
  bulanNama: string;
  mingguKe: number;
  allocatedJp: number;
  kapasitasJp: number;
  overCapacity: boolean;
}

export interface PromesEvaluation {
  semester: 1 | 2;
  /** Peta `kode_tp -> (slotKey -> jp)` hanya untuk sel efektif */
  cellValues: Map<string, Map<string, number>>;
  perTp: Map<string, PromesTpStatus>;
  perSlot: Map<string, PromesSlotAllocation>;
  totalTargetJp: number;
  totalDistributedJp: number;
  totalDifferenceJp: number;
  overCapacitySlotCount: number;
  ignoredLockedEntriesCount: number;
}

export function promesSlotKey(bulanKey: string, mingguKe: number): string {
  return `${bulanKey}#M${mingguKe}`;
}

/**
 * Mengevaluasi distribusi Promes untuk satu semester terhadap target JP Modul 3
 * dan kapasitas mingguan Modul 1.
 */
export function evaluatePromesDistribution(
  tpList: readonly TujuanPembelajaranItem[],
  distribusi: readonly PromesDistribusiItem[],
  matrix: PromesMatrix,
  semester: 1 | 2
): PromesEvaluation {
  const semTps = tpList.filter((tp) => tp.semester === semester);
  const semTpSet = new Set(semTps.map((tp) => tp.kode_tp));

  const cellValues = new Map<string, Map<string, number>>();
  const slotTotals = new Map<string, number>();
  let ignoredLockedEntriesCount = 0;

  for (const tp of semTps) {
    cellValues.set(tp.kode_tp, new Map<string, number>());
  }

  for (const item of distribusi) {
    if (!semTpSet.has(item.kode_tp)) continue;
    const jp = Math.max(0, Math.floor(Number.isFinite(item.jp) ? item.jp : 0));
    if (jp === 0) continue;
    const slot = findPromesSlot(matrix, item.bulan, item.minggu_ke);
    if (!slot || !slot.editable) {
      ignoredLockedEntriesCount += 1;
      continue;
    }
    const key = promesSlotKey(slot.bulanKey, slot.mingguKe);
    const tpMap = cellValues.get(item.kode_tp)!;
    tpMap.set(key, (tpMap.get(key) ?? 0) + jp);
    slotTotals.set(key, (slotTotals.get(key) ?? 0) + jp);
  }

  const perTp = new Map<string, PromesTpStatus>();
  let totalTargetJp = 0;
  let totalDistributedJp = 0;

  for (const tp of semTps) {
    const targetJp = Math.max(0, Math.floor(Number.isFinite(tp.alokasi_jp) ? tp.alokasi_jp : 0));
    const tpMap = cellValues.get(tp.kode_tp)!;
    let distributedJp = 0;
    for (const v of tpMap.values()) distributedJp += v;

    const remainingJp = targetJp - distributedJp;
    const status: PromesTpStatus["status"] =
      remainingJp === 0 ? "balanced" : remainingJp > 0 ? "under" : "over";

    perTp.set(tp.kode_tp, {
      kode_tp: tp.kode_tp,
      targetJp,
      distributedJp,
      remainingJp,
      status,
    });
    totalTargetJp += targetJp;
    totalDistributedJp += distributedJp;
  }

  const perSlot = new Map<string, PromesSlotAllocation>();
  let overCapacitySlotCount = 0;

  for (const slot of matrix.allSlots) {
    const key = promesSlotKey(slot.bulanKey, slot.mingguKe);
    const allocatedJp = slotTotals.get(key) ?? 0;
    const overCapacity = slot.editable && allocatedJp > slot.kapasitasJp;
    if (overCapacity) overCapacitySlotCount += 1;
    perSlot.set(key, {
      slotKey: key,
      bulanNama: slot.bulanNama,
      mingguKe: slot.mingguKe,
      allocatedJp,
      kapasitasJp: slot.kapasitasJp,
      overCapacity,
    });
  }

  return {
    semester,
    cellValues,
    perTp,
    perSlot,
    totalTargetJp,
    totalDistributedJp,
    totalDifferenceJp: totalTargetJp - totalDistributedJp,
    overCapacitySlotCount,
    ignoredLockedEntriesCount,
  };
}

/**
 * Mendistribusikan JP tiap TP di semester terpilih secara deterministik dan berurutan
 * hanya ke minggu efektif (`editable: true`), menghormati kapasitas JP mingguan dari Modul 1.
 * Distribusi semester lain dipertahankan utuh.
 */
export function autoDistributePromesSemester(
  tpList: readonly TujuanPembelajaranItem[],
  matrix: PromesMatrix,
  semester: 1 | 2,
  existingDistribusi: readonly PromesDistribusiItem[]
): PromesDistribusiItem[] {
  const semTps = [...tpList]
    .filter((tp) => tp.semester === semester)
    .sort((a, b) => a.urutan_atp - b.urutan_atp);
  const semTpCodes = new Set(semTps.map((tp) => tp.kode_tp));

  // Pertahankan entri milik semester lain
  const keptOtherSemester = existingDistribusi.filter((item) => !semTpCodes.has(item.kode_tp));

  const editableSlots = matrix.allSlots.filter((s) => s.editable && s.kapasitasJp > 0);
  if (editableSlots.length === 0 || semTps.length === 0) {
    return keptOtherSemester;
  }

  const remainingCapacity = editableSlots.map((s) => s.kapasitasJp);
  const generated: PromesDistribusiItem[] = [];
  let slotIdx = 0;

  for (const tp of semTps) {
    let needed = Math.max(0, Math.floor(Number.isFinite(tp.alokasi_jp) ? tp.alokasi_jp : 0));
    while (needed > 0 && slotIdx < editableSlots.length) {
      const cap = remainingCapacity[slotIdx];
      if (cap <= 0) {
        slotIdx += 1;
        continue;
      }
      const take = Math.min(needed, cap);
      const slot = editableSlots[slotIdx];
      generated.push({
        kode_tp: tp.kode_tp,
        bulan: slot.bulanNama,
        minggu_ke: slot.mingguKe,
        jp: take,
      });
      remainingCapacity[slotIdx] -= take;
      needed -= take;
      if (remainingCapacity[slotIdx] === 0) {
        slotIdx += 1;
      }
    }
  }

  return [...keptOtherSemester, ...generated];
}

/* ------------------------------------------------------------------ */
/* 3. KKTP — 3 PENDEKATAN RESMI                                       */
/* ------------------------------------------------------------------ */

export const KKTP_MODEL_LABELS: Record<KktpModel, string> = {
  deskripsi_kriteria: "Deskripsi Kriteria",
  rubrik_4_level: "Rubrik 4 Tingkat",
  interval_nilai: "Interval Nilai",
};

/** 4 Tingkat Rubrik Resmi beserta kelas pil semantik DESIGN.md 5.4 */
export const RUBRIK_LEVEL_META = [
  {
    key: "baru_berkembang",
    label: "Baru Berkembang",
    pillClass: "pill--rose",
    hexBg: "#FDECEC",
    hexText: "#B93842",
  },
  {
    key: "layak",
    label: "Layak",
    pillClass: "pill--apricot",
    hexBg: "#F3E1D2",
    hexText: "#974716",
  },
  {
    key: "cakap",
    label: "Cakap",
    pillClass: "pill--emerald",
    hexBg: "#CBE8DB",
    hexText: "#156148",
  },
  {
    key: "mahir",
    label: "Mahir",
    pillClass: "pill--violet",
    hexBg: "#DCD8ED",
    hexText: "#3C2888",
  },
] as const;

function extractAssesmenIndicatorsForTp(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): string[] {
  const entry = snapshot?.asesmen.pemetaan_asesmen_per_elemen.daftar.find(
    (item) => item.kode_elemen === tp.kode_elemen
  );
  if (entry && entry.indikator_ketercapaian.length > 0) {
    return entry.indikator_ketercapaian.slice(0, 3);
  }
  return [];
}

/** Membuat draf awal Pendekatan 1 (Deskripsi Kriteria) secara deterministik. */
export function createDefaultDeskripsiItems(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): KktpDeskripsiItem[] {
  const indicators = extractAssesmenIndicatorsForTp(tp, snapshot);
  if (indicators.length > 0) {
    return indicators.map((ind, idx) => ({
      id: `dk_${tp.kode_tp}_${idx + 1}`,
      kriteria: ind,
      catatan_memadai: "Ditunjukkan secara tepat dan konsisten dalam tugas atau unjuk kerja.",
    }));
  }
  const ringkas = tp.kalimat_tp.replace(/^Murid mampu\s+/i, "").replace(/\.+$/, "");
  return [
    {
      id: `dk_${tp.kode_tp}_1`,
      kriteria: `Menjelaskan konsep inti terkait ${ringkas}.`,
      catatan_memadai: "Konsep utama dijelaskan secara runtut dengan bahasa sendiri.",
    },
    {
      id: `dk_${tp.kode_tp}_2`,
      kriteria: `Menerapkan prosedur atau strategi untuk ${ringkas} pada konteks nyata.`,
      catatan_memadai: "Langkah penyelesaian tepat dan relevan dengan konteks masalah.",
    },
    {
      id: `dk_${tp.kode_tp}_3`,
      kriteria: "Merefleksikan hasil pengerjaan dan memperbaiki kekeliruan secara mandiri.",
      catatan_memadai: "Mampu menyimpulkan temuan belajar dan mengevaluasi ketepatan jawaban.",
    },
  ];
}

/** Membuat draf awal Pendekatan 2 (Rubrik 4 Tingkat) secara deterministik. */
export function createDefaultRubrikAspek(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): KktpRubrikAspek[] {
  const indicators = extractAssesmenIndicatorsForTp(tp, snapshot);
  const aspekUtama = indicators[0]
    ? `Penguasaan konsep (${tp.kode_elemen})`
    : "Pemahaman Konsep & Ketepatan Prosedur";

  return [
    {
      id: `rb_${tp.kode_tp}_1`,
      aspek: aspekUtama,
      baru_berkembang:
        "Belum mampu mengidentifikasi konsep inti dan masih memerlukan bimbingan penuh pada setiap langkah.",
      layak:
        "Mampu mengenali konsep dasar dan menyelesaikan contoh sederhana, namun masih terdapat kekeliruan kecil.",
      cakap:
        "Mampu menerapkan konsep dan prosedur secara tepat, runtut, dan mandiri pada permasalahan kontekstual.",
      mahir:
        "Mampu menganalisis masalah kompleks secara mendalam, memilih strategi paling efektif, dan menjelaskan alasannya.",
    },
    {
      id: `rb_${tp.kode_tp}_2`,
      aspek: "Komunikasi, Penalaran & Refleksi Belajar",
      baru_berkembang:
        "Menyajikan jawaban tanpa alasan atau langkah pendukung yang dapat ditelusuri.",
      layak:
        "Menyajikan sebagian langkah penyelesaian secara tertulis/lisan dengan arahan pemantik guru.",
      cakap:
        "Menyajikan argumen, representasi, dan kesimpulan belajar secara jelas serta akurat.",
      mahir:
        "Mengomunikasikan penalaran secara sistematis, mengaitkan dengan konteks lain, dan mengevaluasi alternatif solusi.",
    },
  ];
}

/** Membuat draf resmi Pendekatan 3 (Interval Nilai) sesuai PRD.md 4.4. */
export function createDefaultIntervalBands(): KktpIntervalBand[] {
  return [
    {
      id: "iv_1",
      min: 0,
      max: 40,
      label: "Belum Mencapai Ketuntasan",
      tindak_lanjut: "Remedial di seluruh bagian materi inti dengan pendampingan terstruktur.",
      tuntas: false,
    },
    {
      id: "iv_2",
      min: 41,
      max: 65,
      label: "Belum Mencapai (Remedial Sebagian)",
      tindak_lanjut: "Remedial terfokus pada indikator/bagian yang belum dikuasai.",
      tuntas: false,
    },
    {
      id: "iv_3",
      min: 66,
      max: 85,
      label: "Sudah Mencapai Ketuntasan",
      tindak_lanjut: "Tidak perlu remedial; lanjutkan penguatan pada aktivitas berikutnya.",
      tuntas: true,
    },
    {
      id: "iv_4",
      min: 86,
      max: 100,
      label: "Mencapai Ketuntasan Sangat Baik",
      tindak_lanjut: "Perlu pengayaan atau tantangan pemecahan masalah tingkat lanjut.",
      tuntas: true,
    },
  ];
}

/**
 * Menyelaraskan array ringkas `kktp.kriteria: string[]` dari pendekatan aktif
 * agar kontrak `TeacherWorkspaceState` (PRD.md 5.2) selalu terisi lengkap.
 */
export function syncKktpKriteriaSummary(kktp: KktpConfig): KktpConfig {
  let summary: string[] = [];
  if (kktp.model === "deskripsi_kriteria") {
    summary = (kktp.deskripsi_items ?? [])
      .map((item) => item.kriteria.trim())
      .filter(Boolean);
  } else if (kktp.model === "rubrik_4_level") {
    summary = (kktp.rubrik_aspek ?? [])
      .map((row) => `${row.aspek.trim()}: Cakap = ${row.cakap.trim()}`)
      .filter((s) => s !== ": Cakap =");
  } else {
    summary = (kktp.interval_bands ?? []).map(
      (b) => `${b.min}–${b.max}% (${b.label}): ${b.tindak_lanjut}`
    );
  }

  return {
    ...kktp,
    kriteria: summary,
  };
}

/**
 * Menormalkan `tp.kktp` agar ketiga pendekatan selalu siap disunting tanpa merusak
 * data tersimpan dari Modul 3.
 */
export function normalizeKktpConfig(
  tp: TujuanPembelajaranItem,
  snapshot: BskapModuleJson | null
): KktpConfig {
  const existing = tp.kktp;
  const deskripsiItems =
    existing.deskripsi_items && existing.deskripsi_items.length > 0
      ? existing.deskripsi_items
      : existing.model === "deskripsi_kriteria" && existing.kriteria.length > 0
        ? existing.kriteria.map((k, idx) => ({
            id: `dk_${tp.kode_tp}_${idx + 1}`,
            kriteria: k,
          }))
        : createDefaultDeskripsiItems(tp, snapshot);

  const rubrikAspek =
    existing.rubrik_aspek && existing.rubrik_aspek.length > 0
      ? existing.rubrik_aspek
      : createDefaultRubrikAspek(tp, snapshot);

  const intervalBands =
    existing.interval_bands && existing.interval_bands.length > 0
      ? existing.interval_bands
      : createDefaultIntervalBands();

  const minimalMemadai = Math.max(
    1,
    Math.min(
      deskripsiItems.length,
      existing.minimal_memadai ?? Math.max(1, deskripsiItems.length - 1)
    )
  );

  return syncKktpKriteriaSummary({
    model: existing.model,
    kriteria: existing.kriteria,
    minimal_memadai: minimalMemadai,
    deskripsi_items: deskripsiItems,
    rubrik_aspek: rubrikAspek,
    interval_bands: intervalBands,
  });
}

export interface IntervalValidationResult {
  valid: boolean;
  warnings: string[];
}

/** Validasi deterministik rentang 0–100% pada pendekatan Interval Nilai. */
export function validateIntervalBands(
  bands: readonly KktpIntervalBand[]
): IntervalValidationResult {
  const warnings: string[] = [];
  if (bands.length === 0) {
    return { valid: false, warnings: ["Minimal harus terdapat 1 rentang interval nilai."] };
  }

  const sorted = [...bands].sort((a, b) => a.min - b.min);
  if (sorted[0].min !== 0) {
    warnings.push(`Rentang terendah dimulai dari ${sorted[0].min}%, idealnya 0%.`);
  }
  if (sorted[sorted.length - 1].max !== 100) {
    warnings.push(`Rentang tertinggi berakhir di ${sorted[sorted.length - 1].max}%, idealnya 100%.`);
  }

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur.min < 0 || cur.max > 100 || cur.min > cur.max) {
      warnings.push(`Rentang "${cur.label}" (${cur.min}–${cur.max}%) tidak valid.`);
    }
    if (i > 0) {
      const prev = sorted[i - 1];
      if (cur.min <= prev.max) {
        warnings.push(
          `Rentang "${prev.label}" (${prev.min}–${prev.max}%) bertumpuk dengan "${cur.label}" (${cur.min}–${cur.max}%).`
        );
      } else if (cur.min > prev.max + 1) {
        warnings.push(
          `Terdapat celah nilai antara ${prev.max}% dan ${cur.min}% yang belum tercakup.`
        );
      }
    }
  }

  return { valid: warnings.length === 0, warnings };
}
