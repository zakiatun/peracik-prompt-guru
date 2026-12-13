/**
 * Peracik prompt dekomposisi CP -> TP -> ATP berbasis data verbatim ws.bskapSnapshot
 * dan kuota JP deterministik dari Modul 1 (Milestone M3, AGENT.md 2.1).
 */

import {
  getActiveSemesters,
  getLingkupPeriodeLabel,
  resolveLingkupPeriode,
} from "../domain/calendarEngine";
import { DIMENSI_PROFIL_LULUSAN_8 } from "../domain/jpBudgetEngine";
import type { TeacherWorkspaceState } from "../domain/types";

export interface BuildTpPromptOptions {
  /** Opsional: batasi ke kode elemen tertentu; default memakai selected_element_codes di workspace */
  selectedElementCodes?: readonly string[];
  /** Opsional: fokus ke satu elemen tertentu saat meracik dari Side Drawer */
  focusElementCode?: string;
}

/**
 * Meracik prompt terstruktur untuk penurunan CP -> TP -> ATP dengan menyuntikkan
 * konteks verbatim dari `ws.bskapSnapshot` dan kuota JP aktual dari Modul 1.
 */
export function buildTpPrompt(
  ws: TeacherWorkspaceState,
  options: BuildTpPromptOptions = {}
): string {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;
  const sem1 = profil.analisis_minggu_efektif.semester_1;
  const sem2 = profil.analisis_minggu_efektif.semester_2;
  const lingkup = resolveLingkupPeriode(profil.lingkup_periode);
  const activeSemesters = getActiveSemesters(lingkup);

  if (!snapshot) {
    return [
      "# PERACIK PROMPT CP -> TP -> ATP (BELUM ADA SNAPSHOT BSKAP)",
      "Silakan pilih Mata Pelajaran dan Fase pada Modul 2 (Katalog BSKAP 2025) terlebih dahulu",
      "agar konteks CP resmi (KepKa BSKAP 046/H/KR/2025) dapat disuntikkan secara verbatim.",
    ].join("\n");
  }

  const chosenCodes = options.focusElementCode
    ? [options.focusElementCode]
    : options.selectedElementCodes && options.selectedElementCodes.length > 0
      ? options.selectedElementCodes
      : profil.selected_element_codes && profil.selected_element_codes.length > 0
        ? profil.selected_element_codes
        : snapshot.cp.capaian_pembelajaran_fase.elemen.map((e) => e.kode);

  const activeElemen = snapshot.cp.capaian_pembelajaran_fase.elemen.filter((e) =>
    chosenCodes.includes(e.kode)
  );
  const elemenList =
    activeElemen.length > 0 ? activeElemen : snapshot.cp.capaian_pembelajaran_fase.elemen;

  const elemenProses =
    snapshot.cp.karakteristik.elemen_proses ??
    snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.elemen_proses_pendukung ??
    [];

  const dimensiEksplisit =
    snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan.tersebut_eksplisit;

  const kkoPerElemen = snapshot.asesmen.pemetaan_asesmen_per_elemen.daftar.filter((item) =>
    elemenList.some((el) => el.kode === item.kode_elemen)
  );

  const lines: string[] = [
    "# PERAN & TUGAS",
    "Anda adalah Pakar Kurikulum Indonesia (KepKa BSKAP Nomor 046/H/KR/2025 & Pembelajaran Mendalam Permendikdasmen No. 10/2025).",
    "Tugas Anda adalah menurunkan Capaian Pembelajaran (CP) resmi di bawah ini menjadi Tujuan Pembelajaran (TP) dan Alur Tujuan Pembelajaran (ATP) yang operasional, terukur, dan tepat anggaran JP.",
    "",
    "# BLOK 1 — KONTEKS SATUAN PENDIDIKAN & ANGGARAN JP (MODUL 1)",
    `- Mata Pelajaran: ${snapshot.metadata.mata_pelajaran}`,
    `- Fase / Target Jenjang: ${snapshot.metadata.fase} (${snapshot.metadata.target_jenjang})`,
    `- Lampiran Sumber: ${snapshot.metadata.lampiran}`,
    `- Kelas / Rombel: ${profil.kelas} • Tahun Ajaran: ${profil.tahun_ajaran}`,
    `- Lingkup Periode Penyusunan: ${getLingkupPeriodeLabel(lingkup)}`,
    `- Durasi 1 JP: ${profil.durasi_jp_menit} menit`,
    ...(activeSemesters.includes(1)
      ? [
          `- Kuota Efektif Semester 1 (Bersih): ${sem1.total_jp_efektif} JP (${sem1.minggu_efektif} Minggu Efektif, ${sem1.pertemuan_efektif} Pertemuan)`,
        ]
      : []),
    ...(activeSemesters.includes(2)
      ? [
          `- Kuota Efektif Semester 2 (Bersih): ${sem2.total_jp_efektif} JP (${sem2.minggu_efektif} Minggu Efektif, ${sem2.pertemuan_efektif} Pertemuan)`,
        ]
      : []),
    ...(activeSemesters.length === 2
      ? [`- Total Kuota 1 Tahun: ${sem1.total_jp_efektif + sem2.total_jp_efektif} JP`]
      : []),
    "",
    "# BLOK 2 — DATA CP RESMI VERBATIM (KEPKA BSKAP 046/H/KR/2025 — DILARANG MENGUBAH/MEMARAFRASA)",
  ];

  for (const el of elemenList) {
    lines.push(`## Elemen ${el.kode}: ${el.elemen} (hal. ${el.halaman.join(", ") || "-"})`);
    lines.push(`Deskripsi Utuh Verbatim:\n"""\n${el.deskripsi_utuh}\n"""`);
    lines.push("Butir Kompetensi Verbatim:");
    el.butir_kompetensi.forEach((butir, idx) => {
      lines.push(`  ${idx + 1}. ${butir}`);
    });
    lines.push("");
  }

  lines.push("# BLOK 3 — JANGKAR PEMBELAJARAN MENDALAM & ASESMEN (BSKAP 2025)");
  lines.push(
    `- 8 Dimensi Profil Lulusan Resmi: ${DIMENSI_PROFIL_LULUSAN_8.join(", ")}`
  );
  lines.push(
    `- Dimensi Eksplisit di Naskah Mapel: ${
      dimensiEksplisit.length > 0 ? dimensiEksplisit.join(", ") : "Tidak disebut eksplisit — petakan secara relevan dari 8 dimensi di atas"
    }`
  );
  if (elemenProses.length > 0) {
    lines.push("- Elemen Proses Pendukung:");
    elemenProses.forEach((p) => {
      lines.push(`  • ${p.elemen}: ${p.deskripsi}`);
    });
  }
  if (kkoPerElemen.length > 0) {
    lines.push("- KKO & Indikator Awal Terdeteksi:");
    kkoPerElemen.forEach((k) => {
      lines.push(
        `  • [${k.kode_elemen} ${k.elemen}] KKO: ${k.kata_kerja_operasional.join(", ") || "-"}`
      );
    });
  }
  lines.push(`- Catatan Transparansi Sumber Asesmen: ${snapshot.asesmen.catatan_sumber}`);
  lines.push("");

  if (ws.tp_atp.length > 0) {
    lines.push("# BLOK 4 — DRAF ATP SAAT INI DI WORKSPACE GURU");
    ws.tp_atp.forEach((tp) => {
      lines.push(
        `- #${tp.urutan_atp} [${tp.kode_tp}] Sem ${tp.semester} (${tp.alokasi_jp} JP) | Elemen ${tp.kode_elemen}: ${tp.kalimat_tp}`
      );
    });
    lines.push("");
  }

  lines.push("# ATURAN WAJIB OUTPUT");
  lines.push("1. JANGAN mengubah, meringkas, atau memarafrasa teks CP resmi pada Blok 2 saat mengutipnya.");
  lines.push("2. Setiap TP wajib memuat: kode_tp, kode_elemen, kompetensi_kko, lingkup_materi, kalimat_tp (Kompetensi + Lingkup Materi + Konteks), dimensi_profil_lulusan (dari 8 dimensi resmi), semester (1 atau 2), dan alokasi_jp.");
  lines.push(
    `3. Pastikan jumlah alokasi_jp Semester 1 TEPAT = ${sem1.total_jp_efektif} JP dan Semester 2 TEPAT = ${sem2.total_jp_efektif} JP.`
  );
  lines.push("4. Urutkan ATP secara progresif dari konsep konkret/prasyarat menuju konsep abstrak/kompleks.");

  return lines.join("\n");
}
