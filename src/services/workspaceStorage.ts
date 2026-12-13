/**
 * Persistensi lokal aman (local-first) untuk TeacherWorkspaceState (Milestone M1+).
 * - Tidak menyimpan API key atau kredensial apa pun (AGENT.md 3.3).
 * - Menyimpan konfigurasi & pilihan kurikulum guru; `bskapSnapshot` di-rehydrate
 *   secara verbatim dari `/data/bskap-2025/*.json` agar tetap 100% read-only & tidak usang.
 */

import {
  createEmptySemesterSummary,
  resolveLingkupPeriode,
  withCalendarAnalysis,
} from "../domain/calendarEngine";
import type { AgendaNonKbm, TeacherWorkspaceState } from "../domain/types";

const STORAGE_KEY = "peracik_prompt_guru_workspace_v1";

/** Agenda contoh awal TA 2025/2026 — WAJIB diverifikasi guru terhadap kalender pendidikan dinas setempat. */
export function createSampleAgenda(): AgendaNonKbm[] {
  return [
    { id: "agd_s1_mpls", kategori: "mpls", label: "MPLS", mulai: "2025-07-14", selesai: "2025-07-16" },
    { id: "agd_s1_cb", kategori: "cuti_bersama", label: "Cuti Bersama", mulai: "2025-08-18", selesai: "2025-08-18" },
    { id: "agd_s1_maulid", kategori: "libur_nasional", label: "Maulid Nabi", mulai: "2025-09-05", selesai: "2025-09-05" },
    { id: "agd_s1_sts", kategori: "sts", label: "STS", mulai: "2025-10-06", selesai: "2025-10-10" },
    { id: "agd_s1_sas", kategori: "sas", label: "SAS", mulai: "2025-12-08", selesai: "2025-12-12" },
    { id: "agd_s1_cm", kategori: "classmeeting", label: "Classmeeting", mulai: "2025-12-15", selesai: "2025-12-19" },
    { id: "agd_s2_sts", kategori: "sts", label: "STS", mulai: "2026-03-09", selesai: "2026-03-13" },
    { id: "agd_s2_jumat_agung", kategori: "libur_nasional", label: "Wafat Yesus Kristus", mulai: "2026-04-03", selesai: "2026-04-03" },
    { id: "agd_s2_buruh", kategori: "libur_nasional", label: "Hari Buruh", mulai: "2026-05-01", selesai: "2026-05-01" },
    { id: "agd_s2_sas", kategori: "sas", label: "SAS", mulai: "2026-06-08", selesai: "2026-06-12" },
    { id: "agd_s2_cm", kategori: "classmeeting", label: "Classmeeting", mulai: "2026-06-15", selesai: "2026-06-19" },
  ];
}

export function createDefaultWorkspaceState(): TeacherWorkspaceState {
  const base: TeacherWorkspaceState = {
    workspace_id: "ws_bskap2025_default",
    bskapSnapshot: null,
    profil_dan_kalender: {
      nama_sekolah: "SMP Negeri 1 Contoh",
      nama_guru: "Guru Mata Pelajaran",
      tahun_ajaran: "2025/2026",
      lingkup_periode: "tahunan",
      lampiran_kode: "Lampiran II",
      subject_option_id: "native:Lampiran II:IV.1:matematika",
      is_cross_referenced: false,
      file_bskap: "lampiran-2-sd-smp-sma/matematika_fase_d.json",
      fase: "Fase D",
      kelas: "VII-A",
      selected_element_codes: [],
      durasi_jp_menit: 40,
      jenjang_waktu: "smp",
      hari_belajar: 5,
      jadwal_mingguan: [
        { hari: "Senin", jp: 3 },
        { hari: "Kamis", jp: 2 },
      ],
      semester_1: { mulai: "2025-07-14", selesai: "2025-12-19" },
      semester_2: { mulai: "2026-01-05", selesai: "2026-06-26" },
      agenda_non_kbm: createSampleAgenda(),
      jp_cadangan: { semester_1: 4, semester_2: 4 },
      hari_non_efektif: [],
      analisis_minggu_efektif: {
        semester_1: createEmptySemesterSummary(),
        semester_2: createEmptySemesterSummary(),
      },
    },
    tp_atp: [],
    prota_promes: {
      distribusi_mingguan: [],
    },
    rpm_list: [],
  };
  return {
    ...base,
    profil_dan_kalender: withCalendarAnalysis(base.profil_dan_kalender),
  };
}

/**
 * Menormalkan objek parsial (dari localStorage atau berkas cadangan JSON) menjadi
 * `TeacherWorkspaceState` yang valid. Mengembalikan `null` bila bentuknya tidak dikenali.
 * `bskapSnapshot` SELALU dikosongkan agar di-rehydrate verbatim dari `/data/bskap-2025/`.
 */
export function normalizeWorkspace(input: unknown): TeacherWorkspaceState | null {
  try {
    const parsed = input as Partial<TeacherWorkspaceState> | null;
    if (!parsed || typeof parsed !== "object" || !parsed.profil_dan_kalender?.file_bskap) {
      return null;
    }
    const defaults = createDefaultWorkspaceState();
    const safeRpmList = Array.isArray(parsed.rpm_list)
      ? parsed.rpm_list.filter(
          (item) =>
            Boolean(
              item &&
                typeof item === "object" &&
                typeof item.kode_tp === "string" &&
                Array.isArray(item.pengalaman_belajar?.langkah_kegiatan)
            )
        )
      : [];
    return {
      ...defaults,
      ...parsed,
      tp_atp: Array.isArray(parsed.tp_atp) ? parsed.tp_atp : [],
      prota_promes: {
        distribusi_mingguan: Array.isArray(parsed.prota_promes?.distribusi_mingguan)
          ? parsed.prota_promes.distribusi_mingguan
          : [],
      },
      rpm_list: safeRpmList,
      bskapSnapshot: null,
      // Analisis Minggu Efektif selalu dihitung ulang secara deterministik dari input tersimpan
      profil_dan_kalender: withCalendarAnalysis({
        ...defaults.profil_dan_kalender,
        ...parsed.profil_dan_kalender,
        lingkup_periode: resolveLingkupPeriode(parsed.profil_dan_kalender.lingkup_periode),
        semester_1: {
          ...defaults.profil_dan_kalender.semester_1,
          ...parsed.profil_dan_kalender.semester_1,
        },
        semester_2: {
          ...defaults.profil_dan_kalender.semester_2,
          ...parsed.profil_dan_kalender.semester_2,
        },
        jp_cadangan: {
          ...defaults.profil_dan_kalender.jp_cadangan,
          ...parsed.profil_dan_kalender.jp_cadangan,
        },
      }),
    };
  } catch {
    return null;
  }
}

export function loadSavedWorkspace(): TeacherWorkspaceState | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return normalizeWorkspace(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveWorkspace(state: TeacherWorkspaceState): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return;
    }
    const serializable: TeacherWorkspaceState = {
      ...state,
      // Jangan menduplikasi isi JSON BSKAP ke localStorage; selalu muat verbatim dari /data/bskap-2025/
      bskapSnapshot: null,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
  } catch {
    // Abaikan kegagalan kuota/private mode tanpa memutus alur kerja guru
  }
}
