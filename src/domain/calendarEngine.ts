/**
 * Mesin kalkulasi kalender akademik & Analisis Minggu Efektif (Milestone M2).
 * Seluruh perhitungan DETERMINISTIK & murni (tanpa LLM, tanpa Date lokal/zona waktu)
 * sesuai AGENT.md 1.2 dan PRD.md 4.1.B.
 *
 * Definisi (didokumentasikan agar dapat diaudit):
 * - Minggu kalender = pekan Senin–Minggu. Sebuah pekan dihitung sebagai "Total Minggu Kalender"
 *   bila memuat ≥ 1 hari belajar (5/6 hari) yang berada di dalam rentang semester.
 * - Pekan EFEKTIF bila memuat ≥ 1 pertemuan mapel (hari terjadwal, dalam rentang semester,
 *   dan tidak bertabrakan dengan agenda non-KBM). Bila jadwal mapel kosong, pekan efektif
 *   ≡ memuat ≥ 1 hari belajar yang bebas agenda.
 * - Pekan TIDAK EFEKTIF dibagi dua jenis: `libur` (seluruh penghalang hanya berasal dari
 *   libur: nasional/cuti bersama/libur semester) dan `tidak_efektif` (selain itu: STS, SAS,
 *   MPLS, classmeeting, dst., atau tidak ada hari terjadwal di rentang semester).
 * - Pekan dihitung pada bulan tempat hari belajar pertamanya dalam rentang semester jatuh;
 *   sedangkan pertemuan & JP dihitung pada bulan tanggal aktualnya.
 */

import type {
  AgendaNonKbm,
  HariBelajar,
  JadwalHari,
  KategoriAgenda,
  LingkupPeriode,
  RingkasanSemester,
  TeacherWorkspaceState,
} from "./types";

export type NamaHari = JadwalHari["hari"];

export const URUTAN_HARI: readonly NamaHari[] = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

export const NAMA_BULAN: readonly string[] = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/* ------------------------------------------------------------------ */
/* Helper deterministik Lingkup Periode Penyusunan (PRD.md 4.1 & 5.2) */
/* ------------------------------------------------------------------ */

export function resolveLingkupPeriode(value?: LingkupPeriode | string): LingkupPeriode {
  if (value === "semester_1" || value === "semester_2" || value === "tahunan") {
    return value;
  }
  return "tahunan";
}

export function getActiveSemesters(lingkup?: LingkupPeriode): readonly (1 | 2)[] {
  const resolved = resolveLingkupPeriode(lingkup);
  if (resolved === "semester_1") return [1];
  if (resolved === "semester_2") return [2];
  return [1, 2];
}

export function isSemesterInPeriode(semester: 1 | 2, lingkup?: LingkupPeriode): boolean {
  return getActiveSemesters(lingkup).includes(semester);
}

export function filterTpByPeriode<T extends { semester: 1 | 2 }>(
  items: readonly T[],
  lingkup?: LingkupPeriode
): T[] {
  const active = getActiveSemesters(lingkup);
  if (active.length === 2) return [...items];
  const target = active[0];
  return items.filter((item) => item.semester === target);
}

export function getLingkupPeriodeLabel(lingkup?: LingkupPeriode): string {
  const resolved = resolveLingkupPeriode(lingkup);
  if (resolved === "semester_1") return "Semester 1 (Ganjil)";
  if (resolved === "semester_2") return "Semester 2 (Genap)";
  return "1 Tahun Penuh (Semester 1 & 2)";
}

export function getLingkupPeriodeShortLabel(lingkup?: LingkupPeriode): string {
  const resolved = resolveLingkupPeriode(lingkup);
  if (resolved === "semester_1") return "Semester 1 (Ganjil)";
  if (resolved === "semester_2") return "Semester 2 (Genap)";
  return "1 Tahun Penuh";
}

export function getLingkupPeriodeFilenameTag(lingkup?: LingkupPeriode): string {
  const resolved = resolveLingkupPeriode(lingkup);
  if (resolved === "semester_1") return "Semester_1";
  if (resolved === "semester_2") return "Semester_2";
  return "1_Tahun";
}

const KATEGORI_LIBUR: readonly KategoriAgenda[] = [
  "libur_nasional",
  "cuti_bersama",
  "libur_semester",
];

export function isKategoriLibur(k: KategoriAgenda): boolean {
  return KATEGORI_LIBUR.includes(k);
}

/* ------------------------------------------------------------------ */
/* Aritmetika tanggal murni (UTC, tanpa pengaruh zona waktu perangkat) */
/* ------------------------------------------------------------------ */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Mengubah `YYYY-MM-DD` menjadi nomor hari epoch; `null` bila format/kalender tidak valid. */
export function isoToEpochDay(iso: string): number | null {
  const m = ISO_RE.exec(iso);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return Math.round(ms / MS_PER_DAY);
}

export function epochDayToIso(day: number): string {
  const dt = new Date(day * MS_PER_DAY);
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 0 = Senin … 6 = Minggu */
function weekdayIndex(epochDay: number): number {
  // 1970-01-01 adalah Kamis (indeks 3 pada skema Senin=0)
  return (((epochDay + 3) % 7) + 7) % 7;
}

function monthKeyOf(epochDay: number): string {
  return epochDayToIso(epochDay).slice(0, 7);
}

function monthLabelOf(key: string): string {
  const [y, m] = key.split("-");
  return `${NAMA_BULAN[Number(m) - 1]} ${y}`;
}

function formatShortDate(epochDay: number): string {
  const iso = epochDayToIso(epochDay);
  return `${Number(iso.slice(8, 10))} ${NAMA_BULAN[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`;
}

/* ------------------------------------------------------------------ */
/* Tipe masukan/keluaran                                              */
/* ------------------------------------------------------------------ */

export interface SemesterCalendarInput {
  semester: 1 | 2;
  mulai: string;
  selesai: string;
  hariBelajar: HariBelajar;
  jadwal: readonly JadwalHari[];
  agenda: readonly AgendaNonKbm[];
  jpCadangan: number;
}

export type StatusMinggu = "efektif" | "tidak_efektif" | "libur";

export interface MingguInfo {
  /** Nomor urut pekan dalam semester (mulai 1) */
  nomor: number;
  /** Tanggal Senin pekan tersebut */
  senin: string;
  /** Kunci bulan tempat pekan dihitung (`YYYY-MM`) */
  bulan: string;
  status: StatusMinggu;
  pertemuan: number;
  jp: number;
  /** Label agenda yang menghalangi (kosong bila efektif) */
  alasan: string[];
}

export interface PertemuanEfektif {
  tanggal: string;
  hari: NamaHari;
  jp: number;
  mingguNomor: number;
}

export interface RincianBulan {
  kunci: string;
  bulan: string;
  jumlahMinggu: number;
  mingguTidakEfektif: number;
  mingguEfektif: number;
  pertemuan: number;
  totalJp: number;
  keterangan: string;
}

export interface SemesterAnalysis {
  semester: 1 | 2;
  mulai: string;
  selesai: string;
  valid: boolean;
  totalMingguKalender: number;
  mingguTidakEfektif: number;
  /** Bagian dari mingguTidakEfektif yang murni libur */
  mingguLibur: number;
  /** Bagian dari mingguTidakEfektif karena agenda sekolah (STS/SAS/dll.) atau tak ada hari terjadwal */
  mingguTidakEfektifLain: number;
  mingguEfektif: number;
  pertemuanEfektif: number;
  jpKotor: number;
  jpCadangan: number;
  /** Total JP Efektif bersih = max(0, jpKotor − jpCadangan) */
  totalJpEfektif: number;
  minggu: MingguInfo[];
  bulan: RincianBulan[];
  /** Daftar tanggal KBM aktual siap disuntikkan ke Promes */
  pertemuanList: PertemuanEfektif[];
  peringatan: string[];
}

export interface AcademicYearAnalysis {
  semester1: SemesterAnalysis;
  semester2: SemesterAnalysis;
}

/* ------------------------------------------------------------------ */
/* Agenda → rentang tanggal                                           */
/* ------------------------------------------------------------------ */

interface AgendaRange {
  agenda: AgendaNonKbm;
  from: number;
  to: number;
}

function normalizeAgenda(agenda: readonly AgendaNonKbm[]): AgendaRange[] {
  const out: AgendaRange[] = [];
  for (const a of agenda) {
    const f = isoToEpochDay(a.mulai);
    const t = isoToEpochDay(a.selesai || a.mulai);
    if (f === null || t === null) continue;
    out.push({ agenda: a, from: Math.min(f, t), to: Math.max(f, t) });
  }
  return out;
}

function agendaOnDay(ranges: readonly AgendaRange[], day: number): AgendaNonKbm[] {
  return ranges.filter((r) => day >= r.from && day <= r.to).map((r) => r.agenda);
}

/** Serialisasi untuk `ws.profil_dan_kalender.hari_non_efektif`. */
export function serializeNonEffectiveDates(agenda: readonly AgendaNonKbm[]): string[] {
  const set = new Set<string>();
  for (const r of normalizeAgenda(agenda)) {
    set.add(
      r.from === r.to ? epochDayToIso(r.from) : `${epochDayToIso(r.from)}..${epochDayToIso(r.to)}`
    );
  }
  return [...set].sort();
}

/* ------------------------------------------------------------------ */
/* Inti kalkulasi satu semester                                       */
/* ------------------------------------------------------------------ */

function emptyAnalysis(input: SemesterCalendarInput, peringatan: string[]): SemesterAnalysis {
  return {
    semester: input.semester,
    mulai: input.mulai,
    selesai: input.selesai,
    valid: false,
    totalMingguKalender: 0,
    mingguTidakEfektif: 0,
    mingguLibur: 0,
    mingguTidakEfektifLain: 0,
    mingguEfektif: 0,
    pertemuanEfektif: 0,
    jpKotor: 0,
    jpCadangan: Math.max(0, Math.floor(Number(input.jpCadangan) || 0)),
    totalJpEfektif: 0,
    minggu: [],
    bulan: [],
    pertemuanList: [],
    peringatan,
  };
}

interface NoteSpan {
  label: string;
  from: number;
  to: number;
}

export function analyzeSemester(input: SemesterCalendarInput): SemesterAnalysis {
  const start = isoToEpochDay(input.mulai);
  const end = isoToEpochDay(input.selesai);
  const label = `Semester ${input.semester}`;

  if (start === null || end === null) {
    return emptyAnalysis(input, [`${label}: tanggal mulai/selesai belum valid.`]);
  }
  if (end < start) {
    return emptyAnalysis(input, [`${label}: tanggal selesai lebih awal dari tanggal mulai.`]);
  }

  const peringatan: string[] = [];
  const jumlahHariBelajar = input.hariBelajar === 6 ? 6 : 5;

  // Hari terjadwal (indeks 0..5) → JP. Hari di luar hari belajar diabaikan dengan peringatan.
  const jpPerWeekday = new Map<number, number>();
  for (const j of input.jadwal) {
    const idx = URUTAN_HARI.indexOf(j.hari);
    const jp = Math.floor(Number(j.jp));
    if (idx < 0 || !Number.isFinite(jp) || jp <= 0) continue;
    if (idx >= jumlahHariBelajar) {
      peringatan.push(
        `Jadwal hari ${j.hari} diabaikan karena pola ${jumlahHariBelajar} hari belajar per minggu.`
      );
      continue;
    }
    jpPerWeekday.set(idx, (jpPerWeekday.get(idx) ?? 0) + jp);
  }
  const hasSchedule = jpPerWeekday.size > 0;
  if (!hasSchedule) {
    peringatan.push("Jadwal mapel belum diisi: pertemuan efektif dan JP bernilai 0.");
  }

  const agendaRanges = normalizeAgenda(input.agenda);

  const minggu: MingguInfo[] = [];
  const pertemuanList: PertemuanEfektif[] = [];
  const jpByMonth = new Map<string, number>();
  const pertemuanByMonth = new Map<string, number>();
  const notesByMonth = new Map<string, Map<string, NoteSpan>>();

  // Iterasi per pekan (Senin–Minggu) yang beririsan dengan rentang semester.
  const firstMonday = start - weekdayIndex(start);
  for (let monday = firstMonday; monday <= end; monday += 7) {
    const learningDays: number[] = [];
    for (let i = 0; i < jumlahHariBelajar; i++) {
      const d = monday + i;
      if (d >= start && d <= end) learningDays.push(d);
    }
    if (learningDays.length === 0) continue;

    const nomor = minggu.length + 1;
    const anchorMonth = monthKeyOf(learningDays[0]);

    const candidateDays = hasSchedule
      ? learningDays.filter((d) => jpPerWeekday.has(weekdayIndex(d)))
      : learningDays;

    let pertemuanPekan = 0;
    let jpPekan = 0;
    const blockers: AgendaNonKbm[] = [];

    for (const d of candidateDays) {
      const hits = agendaOnDay(agendaRanges, d);
      if (hits.length > 0) {
        blockers.push(...hits);
        continue;
      }
      pertemuanPekan += 1;
      if (hasSchedule) {
        const jp = jpPerWeekday.get(weekdayIndex(d)) ?? 0;
        jpPekan += jp;
        const mk = monthKeyOf(d);
        pertemuanByMonth.set(mk, (pertemuanByMonth.get(mk) ?? 0) + 1);
        jpByMonth.set(mk, (jpByMonth.get(mk) ?? 0) + jp);
        pertemuanList.push({
          tanggal: epochDayToIso(d),
          hari: URUTAN_HARI[weekdayIndex(d)],
          jp,
          mingguNomor: nomor,
        });
      }
    }

    // Keterangan bulanan: agenda yang mengenai hari belajar
    for (const d of learningDays) {
      for (const a of agendaOnDay(agendaRanges, d)) {
        const mk = monthKeyOf(d);
        const perMonth = notesByMonth.get(mk) ?? new Map<string, NoteSpan>();
        const spanKey = `${a.id}|${a.label}|${a.mulai}|${a.selesai}`;
        const cur = perMonth.get(spanKey) ?? { label: a.label, from: d, to: d };
        cur.from = Math.min(cur.from, d);
        cur.to = Math.max(cur.to, d);
        perMonth.set(spanKey, cur);
        notesByMonth.set(mk, perMonth);
      }
    }

    let status: StatusMinggu;
    let alasan: string[] = [];
    if (pertemuanPekan > 0) {
      status = "efektif";
    } else if (blockers.length > 0) {
      alasan = [...new Set(blockers.map((b) => b.label))];
      status = blockers.every((b) => isKategoriLibur(b.kategori)) ? "libur" : "tidak_efektif";
    } else {
      status = "tidak_efektif";
      alasan = ["Tidak ada hari terjadwal dalam rentang semester"];
    }

    minggu.push({
      nomor,
      senin: epochDayToIso(monday),
      bulan: anchorMonth,
      status,
      pertemuan: hasSchedule ? pertemuanPekan : 0,
      jp: jpPekan,
      alasan,
    });
  }

  // Rincian bulanan untuk setiap bulan dalam rentang semester
  const monthKeys: string[] = [];
  const endKey = monthKeyOf(end);
  let cursor = monthKeyOf(start);
  for (let guard = 0; guard < 36; guard++) {
    monthKeys.push(cursor);
    if (cursor === endKey) break;
    const [y, m] = cursor.split("-").map(Number);
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    cursor = `${String(ny).padStart(4, "0")}-${String(nm).padStart(2, "0")}`;
  }

  const bulan: RincianBulan[] = monthKeys.map((key) => {
    const weeksHere = minggu.filter((w) => w.bulan === key);
    const efektif = weeksHere.filter((w) => w.status === "efektif").length;
    const notes = [...(notesByMonth.get(key)?.values() ?? [])]
      .sort((a, b) => a.from - b.from)
      .map((n) =>
        n.from === n.to
          ? `${n.label} (${formatShortDate(n.from)})`
          : `${n.label} (${formatShortDate(n.from).split(" ")[0]}–${formatShortDate(n.to)})`
      );
    return {
      kunci: key,
      bulan: monthLabelOf(key),
      jumlahMinggu: weeksHere.length,
      mingguTidakEfektif: weeksHere.length - efektif,
      mingguEfektif: efektif,
      pertemuan: pertemuanByMonth.get(key) ?? 0,
      totalJp: jpByMonth.get(key) ?? 0,
      keterangan: notes.join("; "),
    };
  });

  const mingguEfektif = minggu.filter((w) => w.status === "efektif").length;
  const mingguLibur = minggu.filter((w) => w.status === "libur").length;
  const mingguTidakEfektifLain = minggu.filter((w) => w.status === "tidak_efektif").length;
  const pertemuanEfektif = pertemuanList.length;
  const jpKotor = pertemuanList.reduce((sum, p) => sum + p.jp, 0);
  const jpCadangan = Math.max(0, Math.floor(Number(input.jpCadangan) || 0));
  if (jpCadangan > jpKotor) {
    peringatan.push(
      `${label}: JP cadangan (${jpCadangan}) melebihi JP efektif kotor (${jpKotor}); JP bersih dikunci 0.`
    );
  }

  return {
    semester: input.semester,
    mulai: input.mulai,
    selesai: input.selesai,
    valid: true,
    totalMingguKalender: minggu.length,
    mingguTidakEfektif: mingguLibur + mingguTidakEfektifLain,
    mingguLibur,
    mingguTidakEfektifLain,
    mingguEfektif,
    pertemuanEfektif,
    jpKotor,
    jpCadangan,
    totalJpEfektif: Math.max(0, jpKotor - jpCadangan),
    minggu,
    bulan,
    pertemuanList,
    peringatan,
  };
}

/* ------------------------------------------------------------------ */
/* Ringkasan & integrasi TeacherWorkspaceState                        */
/* ------------------------------------------------------------------ */

export function createEmptySemesterSummary(): RingkasanSemester {
  return {
    minggu_efektif: 0,
    pertemuan_efektif: 0,
    total_jp_efektif: 0,
    total_minggu_kalender: 0,
    minggu_tidak_efektif: 0,
    jp_kotor: 0,
    jp_cadangan: 0,
  };
}

export function toRingkasanSemester(a: SemesterAnalysis): RingkasanSemester {
  return {
    minggu_efektif: a.mingguEfektif,
    pertemuan_efektif: a.pertemuanEfektif,
    total_jp_efektif: a.totalJpEfektif,
    total_minggu_kalender: a.totalMingguKalender,
    minggu_tidak_efektif: a.mingguTidakEfektif,
    jp_kotor: a.jpKotor,
    jp_cadangan: a.jpCadangan,
  };
}

type Profil = TeacherWorkspaceState["profil_dan_kalender"];

/** Analisis lengkap Semester 1 & 2 dari profil guru (sumber tunggal untuk Modul 1, 3, 4). */
export function analyzeAcademicYear(profil: Profil): AcademicYearAnalysis {
  const common = {
    hariBelajar: profil.hari_belajar,
    jadwal: profil.jadwal_mingguan,
    agenda: profil.agenda_non_kbm,
  } as const;
  return {
    semester1: analyzeSemester({
      ...common,
      semester: 1,
      mulai: profil.semester_1.mulai,
      selesai: profil.semester_1.selesai,
      jpCadangan: profil.jp_cadangan.semester_1,
    }),
    semester2: analyzeSemester({
      ...common,
      semester: 2,
      mulai: profil.semester_2.mulai,
      selesai: profil.semester_2.selesai,
      jpCadangan: profil.jp_cadangan.semester_2,
    }),
  };
}

/** Menyelaraskan `analisis_minggu_efektif` & `hari_non_efektif` dengan input terkini. */
export function withCalendarAnalysis(profil: Profil): Profil {
  const year = analyzeAcademicYear(profil);
  return {
    ...profil,
    hari_non_efektif: serializeNonEffectiveDates(profil.agenda_non_kbm),
    analisis_minggu_efektif: {
      semester_1: toRingkasanSemester(year.semester1),
      semester_2: toRingkasanSemester(year.semester2),
    },
  };
}
