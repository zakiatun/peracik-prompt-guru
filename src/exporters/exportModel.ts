/**
 * Model dokumen ekspor netral-format (Milestone M7).
 *
 * Satu-satunya sumber isi untuk DOCX (`exportDocx.ts`) dan PDF/cetak (`exportPdf.ts`),
 * sehingga kedua format 100% konsisten. Seluruh angka (ME, JP, Prota, Promes) diambil dari
 * mesin deterministik di `domain/`; teks CP diambil verbatim dari `ws.bskapSnapshot`
 * tanpa parafrasa (AGENT.md 1.1 & 1.2).
 */

import {
  analyzeAcademicYear,
  filterTpByPeriode,
  getActiveSemesters,
  getLingkupPeriodeFilenameTag,
  getLingkupPeriodeLabel,
  resolveLingkupPeriode,
  type SemesterAnalysis,
} from "../domain/calendarEngine";
import { evaluateAllSemestersBudget } from "../domain/jpBudgetEngine";
import {
  buildPromesMatrix,
  buildProtaSummary,
  evaluatePromesDistribution,
  KKTP_MODEL_LABELS,
  normalizeKktpConfig,
  promesSlotKey,
} from "../domain/protaPromesEngine";
import { createDeterministicRpmForTp, getRubrik4LevelConversionTable } from "../domain/rpmEngine";
import type { RpmItem, TeacherWorkspaceState } from "../domain/types";

export type ExportScope = "m1" | "m3" | "m4" | "m5" | "bundle";

export const EXPORT_SCOPE_LABEL: Record<ExportScope, string> = {
  m1: "Analisis_Minggu_Efektif",
  m3: "TP-ATP",
  m4: "Prota_Promes_KKTP",
  m5: "RPM_LKPD_Rubrik",
  bundle: "Bundel_Lengkap",
};

export type CellShade = "muted" | "rose" | "header" | "total";
export type TableCell = string | { text: string; shade?: CellShade; bold?: boolean };

export type ExportBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string }
  | { type: "paragraph"; text: string; bold?: boolean; italic?: boolean }
  | { type: "kv"; rows: Array<[string, string]> }
  | {
      type: "table";
      headers: string[];
      /** Baris header gabungan opsional di atas `headers` (mis. kelompok bulan Promes) */
      headerGroups?: Array<{ label: string; span: number }>;
      rows: TableCell[][];
      /** Lebar relatif per kolom (opsional) */
      widths?: number[];
      compact?: boolean;
      caption?: string;
    }
  | { type: "note"; tone: "warning" | "info"; text: string }
  | { type: "bullets"; items: string[] };

export interface ExportSection {
  id: string;
  title: string;
  orientation: "portrait" | "landscape";
  /** `promes` memicu orientasi Landscape otomatis pada PDF/cetak maupun DOCX */
  kind?: "promes";
  blocks: ExportBlock[];
}

export interface ExportKop {
  namaSekolah: string;
  judulDokumen: string;
  tahunAjaran: string;
  lingkupPeriode: string;
  mapel: string;
  fase: string;
  kelas: string;
  guru: string;
}

export interface ExportDocument {
  scope: ExportScope;
  filenameBase: string;
  kop: ExportKop;
  sections: ExportSection[];
  /** Peringatan lembut (mis. Σ JP(TP) ≠ Total JP Efektif); dokumen tetap dapat diekspor */
  warnings: string[];
}

export interface BuildExportOptions {
  /** Kode elemen CP yang dipilih guru di Modul 2 (default: semua elemen snapshot) */
  selectedElementCodes?: readonly string[];
}

/* ------------------------------------------------------------------ */
/* Utilitas                                                           */
/* ------------------------------------------------------------------ */

export function sanitizeFilenamePart(raw: string): string {
  const cleaned = raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "Dokumen";
}

/** Penamaan sesuai DESIGN.md 7.2: `Perangkat_<Mapel>_<Fase>_<Modul>.<ext>` */
export function buildExportFilename(
  mapel: string,
  fase: string,
  modul: string,
  ext: "docx" | "pdf" | "json" | "html"
): string {
  return `Perangkat_${sanitizeFilenamePart(mapel)}_${sanitizeFilenamePart(fase)}_${sanitizeFilenamePart(modul)}.${ext}`;
}

function jpText(n: number): string {
  return String(Math.max(0, Math.round(Number.isFinite(n) ? n : 0)));
}

function listOrDash(items: readonly string[]): string {
  const clean = items.map((s) => s.trim()).filter(Boolean);
  return clean.length > 0 ? clean.join("; ") : "—";
}

function textOrDash(s: string | undefined | null): string {
  return s && s.trim() ? s.trim() : "—";
}

const LABEL_TURUNAN =
  "Turunan Deterministik / Racikan Perangkat Ajar — bukan kutipan KepKa BSKAP 046/H/KR/2025.";
const LABEL_VERBATIM = "Verbatim KepKa BSKAP 046/H/KR/2025 — tidak diubah.";

/* ------------------------------------------------------------------ */
/* Validasi Σ JP(TP) vs Total JP Efektif                              */
/* ------------------------------------------------------------------ */

export function collectJpWarnings(ws: TeacherWorkspaceState): string[] {
  const k = ws.profil_dan_kalender.analisis_minggu_efektif;
  const activeSemesters = getActiveSemesters(ws.profil_dan_kalender.lingkup_periode);
  const b = evaluateAllSemestersBudget(
    ws.tp_atp,
    k.semester_1.total_jp_efektif,
    k.semester_2.total_jp_efektif
  );
  const out: string[] = [];
  const check = (label: string, s: (typeof b)["semester1"]) => {
    if (s.status === "over") {
      out.push(
        `${label}: Σ JP(TP) = ${s.allocatedJp} JP melebihi Total JP Efektif ${s.quotaJp} JP (kelebihan ${s.allocatedJp - s.quotaJp} JP).`
      );
    } else if (s.status === "under") {
      out.push(
        `${label}: Σ JP(TP) = ${s.allocatedJp} JP kurang dari Total JP Efektif ${s.quotaJp} JP (sisa ${s.quotaJp - s.allocatedJp} JP belum teralokasi).`
      );
    }
  };
  if (activeSemesters.includes(1)) check("Semester 1", b.semester1);
  if (activeSemesters.includes(2)) check("Semester 2", b.semester2);
  return out;
}

/* ------------------------------------------------------------------ */
/* Seksi-seksi per modul                                              */
/* ------------------------------------------------------------------ */

function sectionMinggu(ws: TeacherWorkspaceState): ExportSection {
  const p = ws.profil_dan_kalender;
  const lingkup = resolveLingkupPeriode(p.lingkup_periode);
  const activeSemesters = getActiveSemesters(lingkup);
  const year = analyzeAcademicYear(p);
  const kvRows: Array<[string, string]> = [
    ["Lingkup periode", getLingkupPeriodeLabel(lingkup)],
    ["Hari belajar per minggu", `${p.hari_belajar} hari`],
    ["Durasi 1 JP", `${p.durasi_jp_menit} menit`],
    [
      "Jadwal mingguan",
      p.jadwal_mingguan.map((j) => `${j.hari} ${j.jp} JP`).join(", ") || "—",
    ],
  ];
  if (activeSemesters.includes(1)) {
    kvRows.push(["Semester 1", `${p.semester_1.mulai} s.d. ${p.semester_1.selesai}`]);
  }
  if (activeSemesters.includes(2)) {
    kvRows.push(["Semester 2", `${p.semester_2.mulai} s.d. ${p.semester_2.selesai}`]);
  }
  const blocks: ExportBlock[] = [
    { type: "heading", level: 1, text: "Analisis Minggu Efektif" },
    { type: "kv", rows: kvRows },
  ];

  const addSemester = (a: SemesterAnalysis) => {
    blocks.push({ type: "heading", level: 2, text: `Semester ${a.semester}` });
    blocks.push({
      type: "table",
      caption: `Rincian Minggu Efektif per bulan — Semester ${a.semester}`,
      headers: [
        "Bulan",
        "Jumlah Minggu",
        "Minggu Tidak Efektif",
        "Minggu Efektif",
        "Pertemuan Efektif",
        "Total JP",
        "Keterangan",
      ],
      widths: [2, 1.2, 1.4, 1.2, 1.3, 1, 3],
      rows: [
        ...a.bulan.map((b): TableCell[] => [
          b.bulan,
          jpText(b.jumlahMinggu),
          jpText(b.mingguTidakEfektif),
          jpText(b.mingguEfektif),
          jpText(b.pertemuan),
          jpText(b.totalJp),
          textOrDash(b.keterangan),
        ]),
        [
          { text: "Jumlah", shade: "total", bold: true },
          { text: jpText(a.totalMingguKalender), shade: "total", bold: true },
          { text: jpText(a.mingguTidakEfektif), shade: "total", bold: true },
          { text: jpText(a.mingguEfektif), shade: "total", bold: true },
          { text: jpText(a.pertemuanEfektif), shade: "total", bold: true },
          { text: jpText(a.jpKotor), shade: "total", bold: true },
          { text: "", shade: "total" },
        ],
      ],
    });
    blocks.push({
      type: "kv",
      rows: [
        ["Total JP Efektif kotor", `${a.jpKotor} JP`],
        ["JP cadangan / sumatif", `${a.jpCadangan} JP`],
        ["Total JP Efektif (kuota intrakurikuler)", `${a.totalJpEfektif} JP`],
      ],
    });
    for (const w of a.peringatan) {
      blocks.push({ type: "note", tone: "warning", text: w });
    }
  };
  if (activeSemesters.includes(1)) addSemester(year.semester1);
  if (activeSemesters.includes(2)) addSemester(year.semester2);

  if (p.agenda_non_kbm.length > 0) {
    blocks.push({ type: "heading", level: 2, text: "Agenda Non-KBM" });
    blocks.push({
      type: "table",
      headers: ["No", "Kegiatan", "Kategori", "Mulai", "Selesai"],
      widths: [0.6, 3, 2, 1.6, 1.6],
      rows: p.agenda_non_kbm.map((ag, i) => [
        String(i + 1),
        ag.label,
        ag.kategori.replace(/_/g, " "),
        ag.mulai,
        ag.selesai,
      ]),
    });
  }
  blocks.push({
    type: "note",
    tone: "info",
    text: "Seluruh angka dihitung deterministik oleh aplikasi dari kalender, jadwal, dan agenda non-KBM yang diisi guru. Verifikasi tanggal terhadap kalender pendidikan dinas setempat.",
  });

  return { id: "m1", title: "Analisis Minggu Efektif", orientation: "portrait", blocks };
}

function sectionTpAtp(ws: TeacherWorkspaceState, opts: BuildExportOptions): ExportSection {
  const snap = ws.bskapSnapshot;
  const k = ws.profil_dan_kalender.analisis_minggu_efektif;
  const lingkup = resolveLingkupPeriode(ws.profil_dan_kalender.lingkup_periode);
  const activeSemesters = getActiveSemesters(lingkup);
  const scopedTp = filterTpByPeriode(ws.tp_atp, lingkup);
  const budget = evaluateAllSemestersBudget(
    ws.tp_atp,
    k.semester_1.total_jp_efektif,
    k.semester_2.total_jp_efektif
  );
  const scopedAllocated = activeSemesters.reduce(
    (sum, s) => sum + (s === 1 ? budget.semester1.allocatedJp : budget.semester2.allocatedJp),
    0
  );
  const blocks: ExportBlock[] = [
    {
      type: "heading",
      level: 1,
      text: `Alur Tujuan Pembelajaran (TP–ATP) — ${getLingkupPeriodeLabel(lingkup)}`,
    },
  ];

  if (snap) {
    const chosen = opts.selectedElementCodes ? new Set(opts.selectedElementCodes) : null;
    const elems = snap.cp.capaian_pembelajaran_fase.elemen.filter(
      (e) => !chosen || chosen.size === 0 || chosen.has(e.kode)
    );
    blocks.push({ type: "heading", level: 2, text: `Capaian Pembelajaran ${snap.metadata.fase}` });
    blocks.push({ type: "note", tone: "info", text: LABEL_VERBATIM });
    blocks.push({
      type: "paragraph",
      text: snap.cp.capaian_pembelajaran_fase.pengantar,
    });
    for (const e of elems) {
      blocks.push({ type: "paragraph", text: `${e.kode} ${e.elemen}`, bold: true });
      blocks.push({ type: "paragraph", text: e.deskripsi_utuh });
    }
  } else {
    blocks.push({
      type: "note",
      tone: "warning",
      text: "Snapshot CP BSKAP belum termuat; bagian Capaian Pembelajaran tidak disertakan.",
    });
  }

  const elemenNama = new Map(
    (snap?.cp.capaian_pembelajaran_fase.elemen ?? []).map((e) => [e.kode, e.elemen] as const)
  );
  const sorted = [...scopedTp].sort((a, b) => a.urutan_atp - b.urutan_atp);
  blocks.push({ type: "heading", level: 2, text: "Tabel Tujuan Pembelajaran & Alur (ATP)" });
  blocks.push({ type: "note", tone: "info", text: LABEL_TURUNAN });
  if (sorted.length === 0) {
    blocks.push({
      type: "paragraph",
      text: `Belum ada TP yang disusun pada Modul 3 untuk ${getLingkupPeriodeLabel(lingkup)}.`,
      italic: true,
    });
  } else {
    blocks.push({
      type: "table",
      headers: ["Urutan ATP", "Kode TP", "Elemen", "Tujuan Pembelajaran", "Dimensi Profil Lulusan", "Smt", "JP"],
      widths: [0.8, 1.6, 1.8, 5, 2.4, 0.6, 0.6],
      compact: true,
      rows: [
        ...sorted.map((tp): TableCell[] => [
          String(tp.urutan_atp),
          tp.kode_tp,
          `${tp.kode_elemen} ${elemenNama.get(tp.kode_elemen) ?? ""}`.trim(),
          tp.kalimat_tp,
          listOrDash(tp.dimensi_profil_lulusan),
          String(tp.semester),
          jpText(tp.alokasi_jp),
        ]),
        [
          { text: "Σ JP(TP)", shade: "total", bold: true },
          { text: "", shade: "total" },
          { text: "", shade: "total" },
          { text: "", shade: "total" },
          { text: "", shade: "total" },
          { text: "", shade: "total" },
          { text: jpText(scopedAllocated), shade: "total", bold: true },
        ],
      ],
    });
  }
  const budgetKvRows: Array<[string, string]> = [];
  if (activeSemesters.includes(1)) {
    budgetKvRows.push([
      "Semester 1",
      `Σ JP(TP) ${budget.semester1.allocatedJp} JP / Total JP Efektif ${budget.semester1.quotaJp} JP`,
    ]);
  }
  if (activeSemesters.includes(2)) {
    budgetKvRows.push([
      "Semester 2",
      `Σ JP(TP) ${budget.semester2.allocatedJp} JP / Total JP Efektif ${budget.semester2.quotaJp} JP`,
    ]);
  }
  blocks.push({
    type: "kv",
    rows: budgetKvRows,
  });

  return { id: "m3", title: "TP–ATP", orientation: "portrait", blocks };
}

function sectionProta(ws: TeacherWorkspaceState): ExportSection {
  const k = ws.profil_dan_kalender.analisis_minggu_efektif;
  const lingkup = resolveLingkupPeriode(ws.profil_dan_kalender.lingkup_periode);
  const activeSemesters = getActiveSemesters(lingkup);
  const prota = buildProtaSummary(
    ws.tp_atp,
    k.semester_1.total_jp_efektif,
    k.semester_2.total_jp_efektif,
    ws.bskapSnapshot
  );
  const activeProtaSemesters = activeSemesters.map((s) =>
    s === 1 ? prota.semester1 : prota.semester2
  );
  const scopedTotalJp = activeProtaSemesters.reduce((sum, s) => sum + s.totalJpTp, 0);
  const scopedQuotaJp = activeProtaSemesters.reduce((sum, s) => sum + s.quotaJpEfektif, 0);
  const blocks: ExportBlock[] = [
    {
      type: "heading",
      level: 1,
      text: `Program Tahunan (Prota) — ${getLingkupPeriodeLabel(lingkup)}`,
    },
  ];
  blocks.push({ type: "note", tone: "info", text: LABEL_TURUNAN });
  for (const sem of activeProtaSemesters) {
    blocks.push({ type: "heading", level: 2, text: `Semester ${sem.semester}` });
    blocks.push({
      type: "table",
      headers: ["No", "Kode TP", "Elemen", "Tujuan Pembelajaran", "Alokasi JP"],
      widths: [0.6, 1.6, 2, 5.5, 1],
      compact: true,
      rows:
        sem.rows.length === 0
          ? [["—", "—", "—", "Belum ada TP pada semester ini", "0"]]
          : [
              ...sem.rows.map((r): TableCell[] => [
                String(r.no),
                r.kode_tp,
                `${r.kode_elemen} ${r.nama_elemen}`,
                r.kalimat_tp,
                jpText(r.alokasi_jp),
              ]),
              [
                { text: "Jumlah", shade: "total", bold: true },
                { text: "", shade: "total" },
                { text: "", shade: "total" },
                { text: "", shade: "total" },
                { text: jpText(sem.totalJpTp), shade: "total", bold: true },
              ],
            ],
    });
    blocks.push({
      type: "paragraph",
      text: `Total JP Efektif Semester ${sem.semester}: ${sem.quotaJpEfektif} JP • Σ JP(TP): ${sem.totalJpTp} JP`,
    });
  }
  blocks.push({
    type: "paragraph",
    bold: true,
    text:
      lingkup === "tahunan"
        ? `Total tahunan: Σ JP(TP) ${scopedTotalJp} JP dari kuota ${scopedQuotaJp} JP.`
        : `Total ${getLingkupPeriodeLabel(lingkup)}: Σ JP(TP) ${scopedTotalJp} JP dari kuota ${scopedQuotaJp} JP.`,
  });
  return { id: "m4-prota", title: "Prota", orientation: "portrait", blocks };
}

function sectionPromes(ws: TeacherWorkspaceState, semester: 1 | 2): ExportSection {
  const year = analyzeAcademicYear(ws.profil_dan_kalender);
  const analysis = semester === 1 ? year.semester1 : year.semester2;
  const matrix = buildPromesMatrix(analysis);
  const evalRes = evaluatePromesDistribution(
    ws.tp_atp,
    ws.prota_promes.distribusi_mingguan,
    matrix,
    semester
  );
  const semTps = [...ws.tp_atp]
    .filter((tp) => tp.semester === semester)
    .sort((a, b) => a.urutan_atp - b.urutan_atp);

  const headerGroups = matrix.months.map((m) => ({ label: `${m.bulanSingkat} ${m.tahun}`, span: 5 }));
  const headers = ["No", "Kode TP", "JP"];
  for (let i = 0; i < matrix.months.length; i++) headers.push("1", "2", "3", "4", "5");
  const fixedSpan = 3;
  const groups = [{ label: "", span: fixedSpan }, ...headerGroups];

  const lockedRow: TableCell[] = [
    { text: "", shade: "header" },
    { text: "Status minggu", shade: "header", bold: true },
    { text: "", shade: "header" },
    ...matrix.months.flatMap((m) =>
      m.slots.map(
        (s): TableCell =>
          !s.exists
            ? { text: "—", shade: "muted" }
            : s.editable
              ? { text: "", shade: undefined }
              : { text: s.shortLabel, shade: s.lockVariant === "rose" ? "rose" : "muted" }
      )
    ),
  ];

  const rows: TableCell[][] = [lockedRow];
  semTps.forEach((tp, idx) => {
    const cells = evalRes.cellValues.get(tp.kode_tp);
    const row: TableCell[] = [String(idx + 1), tp.kode_tp, jpText(tp.alokasi_jp)];
    for (const m of matrix.months) {
      for (const s of m.slots) {
        if (!s.exists) {
          row.push({ text: "", shade: "muted" });
        } else if (!s.editable) {
          row.push({ text: "", shade: s.lockVariant === "rose" ? "rose" : "muted" });
        } else {
          const jp = cells?.get(promesSlotKey(s.bulanKey, s.mingguKe)) ?? 0;
          row.push(jp > 0 ? String(jp) : "");
        }
      }
    }
    rows.push(row);
  });

  const blocks: ExportBlock[] = [
    { type: "heading", level: 1, text: `Program Semester (Promes) — Semester ${semester}` },
    {
      type: "table",
      headerGroups: groups,
      headers,
      rows,
      compact: true,
      widths: [0.5, 1.6, 0.6, ...matrix.months.flatMap(() => [1, 1, 1, 1, 1])],
    },
    {
      type: "paragraph",
      text: `Σ JP(TP) terdistribusi ${evalRes.totalDistributedJp} dari target ${evalRes.totalTargetJp} JP • Kapasitas JP minggu efektif ${matrix.totalKapasitasJp} JP.`,
    },
    {
      type: "note",
      tone: "info",
      text: "Sel berarsir = minggu non-KBM (libur/STS/SAS/agenda sekolah) yang terkunci otomatis dari Modul 1; JP tidak pernah ditempatkan pada sel tersebut.",
    },
  ];
  if (evalRes.totalDifferenceJp !== 0) {
    blocks.push({
      type: "note",
      tone: "warning",
      text: `Distribusi Promes Semester ${semester} belum seimbang dengan alokasi TP (selisih ${evalRes.totalDifferenceJp} JP).`,
    });
  }
  return {
    id: `m4-promes-${semester}`,
    title: `Promes Semester ${semester}`,
    orientation: "landscape",
    kind: "promes",
    blocks,
  };
}

function sectionKktp(ws: TeacherWorkspaceState): ExportSection {
  const lingkup = resolveLingkupPeriode(ws.profil_dan_kalender.lingkup_periode);
  const blocks: ExportBlock[] = [
    {
      type: "heading",
      level: 1,
      text: `Kriteria Ketercapaian Tujuan Pembelajaran (KKTP) — ${getLingkupPeriodeLabel(lingkup)}`,
    },
  ];
  blocks.push({ type: "note", tone: "info", text: LABEL_TURUNAN });
  const sorted = filterTpByPeriode(ws.tp_atp, lingkup).sort((a, b) => a.urutan_atp - b.urutan_atp);
  if (sorted.length === 0) {
    blocks.push({
      type: "paragraph",
      text: `Belum ada TP pada ${getLingkupPeriodeLabel(lingkup)}; KKTP belum dapat disusun.`,
      italic: true,
    });
  }
  for (const tp of sorted) {
    const cfg = normalizeKktpConfig(tp, ws.bskapSnapshot);
    blocks.push({ type: "heading", level: 3, text: `${tp.kode_tp} — ${KKTP_MODEL_LABELS[cfg.model]}` });
    blocks.push({ type: "paragraph", text: tp.kalimat_tp });
    if (cfg.model === "deskripsi_kriteria") {
      blocks.push({
        type: "table",
        headers: ["No", "Kriteria (Memadai / Belum Memadai)", "Catatan Memadai"],
        widths: [0.6, 6, 3],
        compact: true,
        rows: (cfg.deskripsi_items ?? []).map((d, i) => [String(i + 1), d.kriteria, textOrDash(d.catatan_memadai)]),
      });
    } else if (cfg.model === "rubrik_4_level") {
      blocks.push({
        type: "table",
        headers: ["Aspek", "Baru Berkembang", "Layak", "Cakap", "Mahir"],
        widths: [1.6, 2, 2, 2, 2],
        compact: true,
        rows: (cfg.rubrik_aspek ?? []).map((r) => [r.aspek, r.baru_berkembang, r.layak, r.cakap, r.mahir]),
      });
    } else {
      blocks.push({
        type: "table",
        headers: ["Interval Nilai", "Kategori", "Tindak Lanjut", "Tuntas"],
        widths: [1.4, 2.4, 4, 1],
        compact: true,
        rows: (cfg.interval_bands ?? []).map((b) => [
          `${b.min}–${b.max}%`,
          b.label,
          b.tindak_lanjut,
          b.tuntas ? "Ya" : "Belum",
        ]),
      });
    }
  }
  return { id: "m4-kktp", title: "KKTP", orientation: "portrait", blocks };
}

function sectionRpm(ws: TeacherWorkspaceState, rpm: RpmItem): ExportSection {
  const snap = ws.bskapSnapshot;
  const p = ws.profil_dan_kalender;
  const tp = ws.tp_atp.find((t) => t.kode_tp === rpm.kode_tp);
  const blocks: ExportBlock[] = [
    { type: "heading", level: 1, text: `Rencana Pembelajaran Mendalam — ${rpm.kode_tp}` },
    { type: "note", tone: "info", text: LABEL_TURUNAN },
    {
      type: "kv",
      rows: [
        ["Satuan pendidikan", textOrDash(p.nama_sekolah)],
        ["Mata pelajaran", snap?.metadata.mata_pelajaran ?? "—"],
        ["Fase / Kelas", `${snap?.metadata.fase ?? p.fase} / ${p.kelas}`],
        ["Kode TP", rpm.kode_tp],
        ["Tujuan Pembelajaran", tp?.kalimat_tp ?? "—"],
        ["Alokasi waktu", tp ? `${tp.alokasi_jp} JP × ${p.durasi_jp_menit} menit` : "—"],
        ["Jumlah pertemuan", String(rpm.pengalaman_belajar.jumlah_pertemuan)],
      ],
    },
  ];

  if (snap && tp) {
    const el = snap.cp.capaian_pembelajaran_fase.elemen.find((e) => e.kode === tp.kode_elemen);
    if (el) {
      blocks.push({ type: "heading", level: 2, text: "Capaian Pembelajaran (Verbatim)" });
      blocks.push({ type: "note", tone: "info", text: LABEL_VERBATIM });
      blocks.push({ type: "paragraph", text: `${el.kode} ${el.elemen}`, bold: true });
      blocks.push({ type: "paragraph", text: el.deskripsi_utuh });
    }
  }

  const idf = rpm.identifikasi;
  blocks.push({ type: "heading", level: 2, text: "I. Identifikasi" });
  blocks.push({
    type: "kv",
    rows: [
      ["Kesiapan awal murid", textOrDash(idf.kesiapan_awal_murid)],
      ["Jenis pengetahuan", idf.jenis_pengetahuan],
      ["Karakteristik materi", textOrDash(idf.karakteristik_materi)],
      ["Relevansi kehidupan nyata", textOrDash(idf.relevansi_kehidupan_nyata)],
      ["Tingkat kesulitan", textOrDash(idf.tingkat_kesulitan)],
      ["Dimensi Profil Lulusan", listOrDash(idf.dimensi_profil_lulusan)],
    ],
  });

  const d = rpm.desain_pembelajaran;
  blocks.push({ type: "heading", level: 2, text: "II. Desain Pembelajaran" });
  blocks.push({
    type: "kv",
    rows: [
      ["Topik pembelajaran", textOrDash(d.topik_pembelajaran)],
      ["Lintas disiplin ilmu", textOrDash(d.lintas_disiplin_ilmu)],
      ["Praktik pedagogis", textOrDash(d.praktik_pedagogis)],
      ["Strategi pedagogis", textOrDash(d.strategi_pedagogis)],
      ["Kemitraan pembelajaran", textOrDash(d.kemitraan_pembelajaran)],
      ["Lingkungan pembelajaran", textOrDash(d.lingkungan_pembelajaran)],
      ["Pemanfaatan digital", textOrDash(d.pemanfaatan_digital)],
    ],
  });

  blocks.push({ type: "heading", level: 2, text: "III. Pengalaman Belajar" });
  blocks.push({
    type: "table",
    headers: ["Tahap", "Pengalaman Belajar", "Prinsip PM", "Menit", "Kegiatan"],
    widths: [1.6, 1.4, 1.8, 0.7, 6],
    compact: true,
    rows: rpm.pengalaman_belajar.langkah_kegiatan.map((l) => [
      l.judul_tahap,
      l.sintaks ?? "—",
      l.prinsip.length > 0 ? l.prinsip.join(", ") : "—",
      jpText(l.durasi_menit),
      [l.deskripsi_kegiatan, ...l.aktivitas_murid.map((a) => `• ${a}`)].join("\n"),
    ]),
  });

  blocks.push({ type: "heading", level: 2, text: "IV. Asesmen Pembelajaran" });
  blocks.push({
    type: "table",
    headers: ["Tahap", "Teknik", "Instrumen", "Deskripsi"],
    widths: [1.6, 2, 2, 5],
    compact: true,
    rows: (
      [
        ["Awal", rpm.asesmen.awal],
        ["Proses", rpm.asesmen.proses],
        ["Akhir", rpm.asesmen.akhir],
      ] as const
    ).map(([label, a]) => [label, textOrDash(a.teknik), textOrDash(a.instrumen), textOrDash(a.deskripsi)]),
  });

  const l = rpm.lampiran_lkpd;
  blocks.push({ type: "heading", level: 2, text: `Lampiran 1 — LKPD: ${l.judul_lkpd}` });
  blocks.push({
    type: "kv",
    rows: [
      ["Petunjuk penggunaan", textOrDash(l.petunjuk_penggunaan)],
      ["Alat dan bahan", textOrDash(l.alat_dan_bahan)],
      ["Nama murid / kelompok", "........................................"],
    ],
  });
  blocks.push({ type: "heading", level: 3, text: `Aktivitas 1 — ${l.zona_memahami.judul_zona}` });
  blocks.push({ type: "paragraph", text: l.zona_memahami.pemantik_kontekstual });
  blocks.push({ type: "bullets", items: l.zona_memahami.pertanyaan_pemahaman });
  blocks.push({ type: "heading", level: 3, text: `Aktivitas 2 — ${l.zona_mengaplikasi.judul_zona}` });
  blocks.push({ type: "paragraph", text: l.zona_mengaplikasi.tantangan_utama });
  blocks.push({ type: "bullets", items: l.zona_mengaplikasi.langkah_eksplorasi });
  blocks.push({
    type: "kv",
    rows: [
      ["Diferensiasi dasar", textOrDash(l.zona_mengaplikasi.diferensiasi_dasar)],
      ["Diferensiasi tantangan", textOrDash(l.zona_mengaplikasi.diferensiasi_tantangan)],
    ],
  });
  blocks.push({ type: "heading", level: 3, text: `Aktivitas 3 — ${l.zona_merefleksi.judul_zona}` });
  blocks.push({ type: "paragraph", text: l.zona_merefleksi.panduan_kesimpulan });
  blocks.push({ type: "bullets", items: l.zona_merefleksi.pertanyaan_refleksi });

  const r = rpm.lampiran_rubrik;
  blocks.push({ type: "heading", level: 2, text: "Lampiran 2 — Rubrik Asesmen & Instrumen" });
  blocks.push({
    type: "table",
    caption: "Butir soal / tugas",
    headers: ["No", "Indikator KKTP", "Level", "Bentuk", "Pertanyaan", "Kunci / Kriteria", "Skor"],
    widths: [0.5, 2, 1.3, 1.4, 3.5, 3, 0.6],
    compact: true,
    rows: r.butir_soal.map((b) => [
      String(b.nomor),
      b.indikator_kktp,
      b.level_kognitif,
      b.bentuk_soal,
      b.pertanyaan,
      b.kunci_jawaban,
      jpText(b.skor_maksimal),
    ]),
  });
  blocks.push({
    type: "table",
    caption: "Rubrik penilaian analitik 4 tingkat",
    headers: ["Aspek", "Baru Berkembang", "Layak", "Cakap", "Mahir"],
    widths: [1.6, 2, 2, 2, 2],
    compact: true,
    rows: r.rubrik_analitik.map((a) => [a.aspek, a.baru_berkembang, a.layak, a.cakap, a.mahir]),
  });
  blocks.push({
    type: "table",
    caption: `Konversi skor (batas tuntas ${r.batas_tuntas_konversi})`,
    headers: ["Level", "Skor", "Rentang Nilai", "Status"],
    widths: [2, 0.8, 2, 4],
    compact: true,
    rows: getRubrik4LevelConversionTable(r.batas_tuntas_konversi).map((c) => [
      c.levelLabel,
      String(c.skorLevel),
      c.rentangNilai100,
      c.statusKetuntasan,
    ]),
  });
  blocks.push({ type: "paragraph", text: `Rumus konversi: ${r.rumus_konversi}` });
  blocks.push({
    type: "table",
    caption: "Lembar observasi Dimensi Profil Lulusan",
    headers: ["Dimensi", "Indikator perilaku", "Tahap diamati", "Ya", "Tidak"],
    widths: [2, 5, 2, 0.6, 0.6],
    compact: true,
    rows: r.observasi_dimensi.map((o) => [o.dimensi, o.indikator_perilaku, o.tahap_amati, "", ""]),
  });

  return {
    id: `m5-${rpm.rpm_id}`,
    title: `RPM ${rpm.kode_tp}`,
    orientation: "portrait",
    blocks,
  };
}

function sectionsRpmAll(ws: TeacherWorkspaceState): ExportSection[] {
  const lingkup = resolveLingkupPeriode(ws.profil_dan_kalender.lingkup_periode);
  const scopedTps = [...filterTpByPeriode(ws.tp_atp, lingkup)].sort(
    (a, b) => a.urutan_atp - b.urutan_atp
  );
  const savedByKode = new Map(ws.rpm_list.map((r) => [r.kode_tp, r]));

  let resolvedRpms: RpmItem[];
  if (scopedTps.length > 0) {
    const scopedCodes = new Set(scopedTps.map((t) => t.kode_tp));
    resolvedRpms = scopedTps.map(
      (tp) => savedByKode.get(tp.kode_tp) ?? createDeterministicRpmForTp(tp, ws)
    );
    if (lingkup === "tahunan") {
      for (const r of ws.rpm_list) {
        if (!scopedCodes.has(r.kode_tp)) {
          resolvedRpms.push(r);
        }
      }
    }
  } else {
    resolvedRpms = [...ws.rpm_list];
  }

  if (resolvedRpms.length === 0) {
    return [
      {
        id: "m5-empty",
        title: "RPM",
        orientation: "portrait",
        blocks: [
          { type: "heading", level: 1, text: "Rencana Pembelajaran Mendalam" },
          {
            type: "paragraph",
            italic: true,
            text: `Belum ada RPM yang disimpan pada Modul 5 untuk ${getLingkupPeriodeLabel(lingkup)}.`,
          },
        ],
      },
    ];
  }

  return resolvedRpms.map((r) => sectionRpm(ws, r));
}

/* ------------------------------------------------------------------ */
/* Perakit dokumen                                                    */
/* ------------------------------------------------------------------ */

export function buildExportDocument(
  ws: TeacherWorkspaceState,
  scope: ExportScope,
  options: BuildExportOptions = {}
): ExportDocument {
  const p = ws.profil_dan_kalender;
  const lingkup = resolveLingkupPeriode(p.lingkup_periode);
  const activeSemesters = getActiveSemesters(lingkup);
  const mapel = ws.bskapSnapshot?.metadata.mata_pelajaran ?? "Mata Pelajaran";
  const fase = ws.bskapSnapshot?.metadata.fase ?? p.fase;

  const sections: ExportSection[] = [];
  if (scope === "m1" || scope === "bundle") sections.push(sectionMinggu(ws));
  if (scope === "m3" || scope === "bundle") sections.push(sectionTpAtp(ws, options));
  if (scope === "m4" || scope === "bundle") {
    sections.push(
      sectionProta(ws),
      ...activeSemesters.map((s) => sectionPromes(ws, s)),
      sectionKktp(ws)
    );
  }
  if (scope === "m5" || scope === "bundle") sections.push(...sectionsRpmAll(ws));

  const judul: Record<ExportScope, string> = {
    m1: "ANALISIS MINGGU EFEKTIF",
    m3: "TUJUAN PEMBELAJARAN & ALUR TUJUAN PEMBELAJARAN",
    m4: "PROGRAM TAHUNAN, PROGRAM SEMESTER & KKTP",
    m5: "RENCANA PEMBELAJARAN MENDALAM, LKPD & RUBRIK",
    bundle: "PERANGKAT PEMBELAJARAN",
  };

  const warnings = scope === "m1" ? [] : collectJpWarnings(ws);
  const filenameBase =
    lingkup === "tahunan"
      ? EXPORT_SCOPE_LABEL[scope]
      : `${EXPORT_SCOPE_LABEL[scope]}_${getLingkupPeriodeFilenameTag(lingkup)}`;

  return {
    scope,
    filenameBase,
    kop: {
      namaSekolah: p.nama_sekolah?.trim() || "Nama Satuan Pendidikan",
      judulDokumen: judul[scope],
      tahunAjaran: p.tahun_ajaran,
      lingkupPeriode: getLingkupPeriodeLabel(lingkup),
      mapel,
      fase,
      kelas: p.kelas,
      guru: p.nama_guru?.trim() || "",
    },
    sections,
    warnings,
  };
}
