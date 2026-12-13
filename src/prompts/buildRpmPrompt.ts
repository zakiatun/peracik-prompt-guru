/**
 * Peracik prompt deterministik Rencana Pembelajaran Mendalam (RPM) + Lampiran 1 (LKPD 1-on-1)
 * + Lampiran 2 (Rubrik 4 Tingkat & Soal terikat KKTP) — Milestone M5.
 *
 * Mematuhi penuh AGENT.md Bagian 1.1 & Bagian 2.1–2.2:
 * - Menyuntikkan teks CP verbatim dari `ws.bskapSnapshot` tanpa parafrasa/perubahan ejaan.
 * - Menyuntikkan `durasi_jp_menit`, alokasi JP, dan jumlah pertemuan deterministik dari Modul 1.
 * - Menyuntikkan kalimat TP, posisi urutan ATP, distribusi Promes, dan KKTP dari Modul 3–4.
 * - Menyuntikkan suntingan aktual guru pada `ws.rpm_list` (atau draf deterministik bila belum ada).
 */

import { DIMENSI_PROFIL_LULUSAN_8 } from "../domain/jpBudgetEngine";
import { KKTP_MODEL_LABELS, normalizeKktpConfig } from "../domain/protaPromesEngine";
import {
  calculateTpMeetingAllocation,
  createDeterministicRpmForTp,
  PRINSIP_PM_META,
} from "../domain/rpmEngine";
import type {
  PrinsipPembelajaranMendalam,
  RpmItem,
  TeacherWorkspaceState,
  TujuanPembelajaranItem,
} from "../domain/types";

export interface BuildRpmPromptOptions {
  /** Kode TP target yang akan diracik prompt RPM-nya (default: TP pertama di `ws.tp_atp`) */
  kodeTp?: string;
  /** Opsional: override objek RpmItem langsung dari editor */
  rpmOverride?: RpmItem;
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

/**
 * Meracik prompt lengkap Rencana Pembelajaran Mendalam (RPM), Lampiran 1 LKPD,
 * dan Lampiran 2 Rubrik 4 Tingkat & Soal secara 100% deterministik.
 */
export function buildRpmPrompt(
  ws: TeacherWorkspaceState,
  options: BuildRpmPromptOptions = {}
): string {
  const snapshot = ws.bskapSnapshot;
  const profil = ws.profil_dan_kalender;

  if (!snapshot) {
    return [
      "# PERACIK PROMPT RPM — BELUM ADA SNAPSHOT BSKAP 2025",
      "Silakan pilih Mata Pelajaran dan Fase pada Modul 2 (Katalog BSKAP 2025) terlebih dahulu",
      "agar konteks CP resmi (KepKa BSKAP Nomor 046/H/KR/2025) dapat disuntikkan secara verbatim.",
    ].join("\n");
  }

  const targetTp = resolveTargetTp(ws, options.kodeTp ?? options.rpmOverride?.kode_tp);
  if (!targetTp) {
    return [
      "# PERACIK PROMPT RPM — BELUM ADA TUJUAN PEMBELAJARAN (TP)",
      `Mata Pelajaran Aktif: ${snapshot.metadata.mata_pelajaran} (${snapshot.metadata.fase})`,
      "Silakan turunkan minimal 1 Tujuan Pembelajaran (TP) pada Modul 3 (Penyusun CP -> TP -> ATP)",
      "sebelum meracik Prompt RPM, LKPD, dan Rubrik Asesmen.",
    ].join("\n");
  }

  const elemen =
    snapshot.cp.capaian_pembelajaran_fase.elemen.find(
      (el) => el.kode === targetTp.kode_elemen
    ) ?? snapshot.cp.capaian_pembelajaran_fase.elemen[0];

  const elemenProses =
    snapshot.cp.karakteristik.elemen_proses ??
    snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.elemen_proses_pendukung ??
    [];

  const dimensiEksplisitPdf =
    snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan.tersebut_eksplisit;

  const asesmenElemen = snapshot.asesmen.pemetaan_asesmen_per_elemen.daftar.find(
    (a) => a.kode_elemen === (elemen?.kode ?? targetTp.kode_elemen)
  );

  const meetingAlloc = calculateTpMeetingAllocation(
    targetTp.alokasi_jp,
    profil.durasi_jp_menit,
    profil.jadwal_mingguan
  );

  const activeRpm =
    options.rpmOverride ??
    ws.rpm_list.find((r) => r.kode_tp === targetTp.kode_tp) ??
    createDeterministicRpmForTp(targetTp, ws);

  const jumlahPertemuan = Math.max(
    1,
    activeRpm.pengalaman_belajar.jumlah_pertemuan || meetingAlloc.estimasiPertemuan
  );

  const sortedAtp = [...ws.tp_atp].sort((a, b) => a.urutan_atp - b.urutan_atp);
  const atpIdx = sortedAtp.findIndex((t) => t.kode_tp === targetTp.kode_tp);
  const prevTp = atpIdx > 0 ? sortedAtp[atpIdx - 1] : null;
  const nextTp = atpIdx >= 0 && atpIdx < sortedAtp.length - 1 ? sortedAtp[atpIdx + 1] : null;

  const promesWeeks = ws.prota_promes.distribusi_mingguan.filter(
    (d) => d.kode_tp === targetTp.kode_tp && d.jp > 0
  );

  const normalizedKktp = normalizeKktpConfig(targetTp, snapshot);
  const jadwalText =
    profil.jadwal_mingguan
      .filter((h) => h.jp > 0)
      .map((h) => `${h.hari} (${h.jp} JP)`)
      .join(", ") || "Belum ditetapkan";

  const lines: string[] = [
    "# PERAN & TUGAS UTAMA",
    "Anda adalah Pakar Perancang Pembelajaran Mendalam (Deep Learning) Kurikulum Nasional Indonesia sesuai:",
    "- Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025 tentang Capaian Pembelajaran;",
    "- Permendikdasmen Nomor 10 Tahun 2025 tentang Standar Kompetensi Lulusan (8 Dimensi Profil Lulusan).",
    "Susunlah dokumen Rencana Pembelajaran Mendalam (RPM) yang utuh, operasional, dan siap pakai di kelas beserta Lampiran 1 (LKPD sinkron 1-on-1) dan Lampiran 2 (Rubrik Penilaian Analitik 4 Tingkat & Instrumen Soal terikat KKTP).",
    "",
    "# BLOK 1 — IDENTITAS & ALOKASI WAKTU DETERMINISTIK (MODUL 1)",
    `- Satuan Pendidikan: ${profil.nama_sekolah || "-"}`,
    `- Guru Pengampu: ${profil.nama_guru || "-"}`,
    `- Tahun Ajaran: ${profil.tahun_ajaran}`,
    `- Mata Pelajaran: ${snapshot.metadata.mata_pelajaran}`,
    `- Lampiran Sumber CP: ${snapshot.metadata.lampiran}`,
    `- Fase / Target Jenjang: ${snapshot.metadata.fase} (${snapshot.metadata.target_jenjang})`,
    `- Kelas / Rombel: ${profil.kelas} • Semester: ${targetTp.semester} (${targetTp.semester === 1 ? "Ganjil" : "Genap"})`,
    `- Jadwal Tatap Muka Mingguan: ${jadwalText}`,
    `- Durasi 1 JP: ${meetingAlloc.durasiJpMenit} menit`,
    `- Alokasi Waktu TP Ini: ${meetingAlloc.alokasiJp} JP (${meetingAlloc.totalMenit} menit total)`,
    `- Jumlah Pertemuan: ${jumlahPertemuan} pertemuan (estimasi distribusi jadwal: ${meetingAlloc.rincianJpPerPertemuan.map((jp, i) => `P${i + 1}=${jp} JP`).join(", ")})`,
  ];

  if (promesWeeks.length > 0) {
    lines.push(
      `- Penjadwalan Minggu Efektif (Promes Modul 4): ${promesWeeks
        .map((w) => `${w.bulan} Minggu ke-${w.minggu_ke} (${w.jp} JP)`)
        .join("; ")}`
    );
  }
  lines.push("");

  lines.push(
    "# BLOK 2 — RUJUKAN CP RESMI VERBATIM (KEPKA BSKAP 046/H/KR/2025 — DILARANG MENGUBAH / MEMARAFRASA)"
  );
  if (elemen) {
    lines.push(
      `- Kode & Nama Elemen CP: ${elemen.kode} — ${elemen.elemen} (hal. ${elemen.halaman.join(", ") || "-"})`
    );
    lines.push(`- Deskripsi Utuh CP Verbatim:\n"""\n${elemen.deskripsi_utuh}\n"""`);
    lines.push("- Butir Kompetensi Elemen Verbatim:");
    elemen.butir_kompetensi.forEach((b, idx) => {
      lines.push(`  ${idx + 1}. ${b}`);
    });
  }
  lines.push(
    `- 8 Dimensi Profil Lulusan Resmi: ${DIMENSI_PROFIL_LULUSAN_8.join(", ")}`
  );
  lines.push(
    `- Dimensi Profil Lulusan Eksplisit di Naskah Mapel: ${
      dimensiEksplisitPdf.length > 0
        ? dimensiEksplisitPdf.join(", ")
        : "Tidak disebut eksplisit — gunakan dimensi terpilih pada TP"
    }`
  );
  if (elemenProses.length > 0) {
    lines.push("- Elemen Proses Mapel:");
    elemenProses.forEach((ep) => {
      lines.push(`  • ${ep.elemen}: ${ep.deskripsi}`);
    });
  }
  if (asesmenElemen) {
    lines.push(
      `- KKO Terdeteksi pada Elemen: ${asesmenElemen.kata_kerja_operasional.join(", ") || "-"}`
    );
  }
  lines.push(`- Catatan Transparansi Sumber Asesmen: ${snapshot.asesmen.catatan_sumber}`);
  lines.push("");

  lines.push("# BLOK 3 — KONTEKS TP, POSISI ATP & KKTP (MODUL 3 & MODUL 4)");
  lines.push(`- Kode TP: ${targetTp.kode_tp}`);
  lines.push(
    `- Urutan dalam ATP: Urutan ke-${targetTp.urutan_atp} dari ${ws.tp_atp.length} TP`
  );
  lines.push(`- Kalimat Tujuan Pembelajaran (TP): ${targetTp.kalimat_tp}`);
  lines.push(
    `- Dimensi Profil Lulusan Fokus TP: ${activeRpm.identifikasi.dimensi_profil_lulusan.join(", ")}`
  );
  if (prevTp) {
    lines.push(`- Prasyarat ATP Sebelumnya: [${prevTp.kode_tp}] ${prevTp.kalimat_tp}`);
  }
  if (nextTp) {
    lines.push(`- Kelanjutan ATP Berikutnya: [${nextTp.kode_tp}] ${nextTp.kalimat_tp}`);
  }
  lines.push(
    `- Model KKTP Terpilih (Modul 4): ${KKTP_MODEL_LABELS[normalizedKktp.model]} (${normalizedKktp.model})`
  );
  lines.push(
    `- Batas Ketuntasan Konversi: >= ${activeRpm.lampiran_rubrik.batas_tuntas_konversi}%`
  );
  if (normalizedKktp.kriteria.length > 0) {
    lines.push("- Ringkasan Kriteria KKTP:");
    normalizedKktp.kriteria.forEach((k, idx) => {
      lines.push(`  ${idx + 1}. ${k}`);
    });
  }
  if (activeRpm.lampiran_rubrik.rubrik_analitik.length > 0) {
    lines.push("- Matriks Rubrik 4 Tingkat (Baru Berkembang / Layak / Cakap / Mahir):");
    activeRpm.lampiran_rubrik.rubrik_analitik.forEach((r, idx) => {
      lines.push(`  Aspek ${idx + 1}: ${r.aspek}`);
      lines.push(`    • Baru Berkembang (1): ${r.baru_berkembang}`);
      lines.push(`    • Layak (2): ${r.layak}`);
      lines.push(`    • Cakap (3): ${r.cakap}`);
      lines.push(`    • Mahir (4): ${r.mahir}`);
    });
  }
  lines.push("");

  lines.push("# BLOK 4 — RANCANGAN KERANGKA RPM GURU SAAT INI (MODUL 5)");
  lines.push(`- ID Dokumen RPM: ${activeRpm.rpm_id}`);
  lines.push("## I. Identifikasi");
  lines.push(`- Kesiapan Awal Murid: ${activeRpm.identifikasi.kesiapan_awal_murid}`);
  lines.push(`- Jenis Pengetahuan: ${activeRpm.identifikasi.jenis_pengetahuan}`);
  lines.push(`- Karakteristik Materi: ${activeRpm.identifikasi.karakteristik_materi}`);
  lines.push(`- Relevansi Kehidupan Nyata: ${activeRpm.identifikasi.relevansi_kehidupan_nyata}`);
  lines.push(`- Tingkat Kesulitan: ${activeRpm.identifikasi.tingkat_kesulitan}`);
  lines.push("");

  lines.push("## II. Desain Pembelajaran");
  lines.push(`- Topik Pembelajaran: ${activeRpm.desain_pembelajaran.topik_pembelajaran}`);
  lines.push(`- Lintas Disiplin Ilmu: ${activeRpm.desain_pembelajaran.lintas_disiplin_ilmu}`);
  lines.push(`- Praktik Pedagogis: ${activeRpm.desain_pembelajaran.praktik_pedagogis}`);
  lines.push(`- Strategi Pembelajaran: ${activeRpm.desain_pembelajaran.strategi_pedagogis}`);
  lines.push(`- Kemitraan Pembelajaran: ${activeRpm.desain_pembelajaran.kemitraan_pembelajaran}`);
  lines.push(`- Lingkungan Pembelajaran: ${activeRpm.desain_pembelajaran.lingkungan_pembelajaran}`);
  lines.push(`- Pemanfaatan Digital (PID/IFP): ${activeRpm.desain_pembelajaran.pemanfaatan_digital}`);
  lines.push("");

  lines.push("## III. Skenario Pengalaman Belajar");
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

  lines.push("## IV. Rencana Asesmen");
  lines.push(
    `- Asesmen Awal: ${activeRpm.asesmen.awal.teknik} | Instrumen: ${activeRpm.asesmen.awal.instrumen} — ${activeRpm.asesmen.awal.deskripsi}`
  );
  lines.push(
    `- Asesmen Proses: ${activeRpm.asesmen.proses.teknik} | Instrumen: ${activeRpm.asesmen.proses.instrumen} — ${activeRpm.asesmen.proses.deskripsi}`
  );
  lines.push(
    `- Asesmen Akhir: ${activeRpm.asesmen.akhir.teknik} | Instrumen: ${activeRpm.asesmen.akhir.instrumen} — ${activeRpm.asesmen.akhir.deskripsi}`
  );
  lines.push("");

  lines.push("## Lampiran 1 (LKPD 1-on-1) & Lampiran 2 (Soal & Rubrik)");
  lines.push(`- Judul LKPD: ${activeRpm.lampiran_lkpd.judul_lkpd}`);
  lines.push(
    `- Zona Memahami (terikat ke ${activeRpm.lampiran_lkpd.zona_memahami.linked_step_id}): ${activeRpm.lampiran_lkpd.zona_memahami.pemantik_kontekstual}`
  );
  lines.push(
    `- Zona Mengaplikasi (terikat ke ${activeRpm.lampiran_lkpd.zona_mengaplikasi.linked_step_id}): ${activeRpm.lampiran_lkpd.zona_mengaplikasi.tantangan_utama}`
  );
  lines.push(
    `- Zona Merefleksi (terikat ke ${activeRpm.lampiran_lkpd.zona_merefleksi.linked_step_id}): ${activeRpm.lampiran_lkpd.zona_merefleksi.panduan_kesimpulan}`
  );
  lines.push(`- Rumus Konversi Rubrik: ${activeRpm.lampiran_rubrik.rumus_konversi}`);
  if (activeRpm.lampiran_rubrik.butir_soal.length > 0) {
    lines.push("- Kisi-Kisi Butir Soal Saat Ini:");
    activeRpm.lampiran_rubrik.butir_soal.forEach((soal) => {
      lines.push(
        `  • Soal #${soal.nomor} [${soal.level_kognitif} | ${soal.bentuk_soal} | Skor ${soal.skor_maksimal}] Indikator: ${soal.indikator_kktp} -> ${soal.pertanyaan}`
      );
    });
  }
  lines.push("");

  lines.push("# KONTRAK WAJIB OUTPUT DOKUMEN RPM + LAMPIRAN");
  lines.push(
    "1. INTEGRITAS REGULASI (ZERO HALLUCINATION): Kutip teks Capaian Pembelajaran (CP) pada Bagian II persis verbatim seperti Blok 2 tanpa mengubah satu kata atau ejaan pun."
  );
  lines.push(
    "2. STRUKTUR 4 BAGIAN INTI RPM: Sajikan secara lengkap Identitas Umum, Bagian I (Identifikasi), Bagian II (Desain Pembelajaran), Bagian III (Pengalaman Belajar), dan Bagian IV (Asesmen Awal, Asesmen Proses, Asesmen Akhir)."
  );
  lines.push(
    "3. PENANDAAN EKSPLISIT PRINSIP & SINTAKS: Pada Bagian III (Pengalaman Belajar), setiap langkah kegiatan inti WAJIB mencantumkan alokasi menit yang jumlahnya tepat = " +
      `${meetingAlloc.totalMenit} menit (${meetingAlloc.alokasiJp} JP × ${meetingAlloc.durasiJpMenit} menit), label sintaks berurutan [Memahami] -> [Mengaplikasi] -> [Merefleksi], serta label prinsip Pembelajaran Mendalam [Berkesadaran / Mindful], [Bermakna / Meaningful], dan [Menggembirakan / Joyful].`
  );
  lines.push(
    "4. LAMPIRAN 1 — LKPD SINKRON 1-ON-1: Susun lembar kerja murid siap cetak/pakai yang setiap aktivitasnya berpasangan 1-on-1 dengan Bagian III (Aktivitas 1: Zona Memahami, Aktivitas 2: Zona Mengaplikasi berdiferensiasi Jalur Dasar & Jalur Tantangan, Aktivitas 3: Zona Merefleksi)."
  );
  lines.push(
    "5. LAMPIRAN 2 — RUBRIK 4 TINGKAT & INSTRUMEN SOAL TERIKAT KKTP: Sajikan kisi-kisi soal kontekstual/HOTS, butir soal lengkap, kunci jawaban, Rubrik Penilaian Analitik 4 Tingkat (Baru Berkembang, Layak, Cakap, Mahir) yang tersambung ke KKTP Blok 3 beserta rumus konversi nilai 0–100, serta Lembar Observasi Dimensi Profil Lulusan."
  );

  return lines.join("\n");
}
