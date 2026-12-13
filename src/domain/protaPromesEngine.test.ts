import { describe, expect, it } from "vitest";
import { analyzeAcademicYear } from "./calendarEngine";
import { deriveInitialTpFromSnapshot } from "./jpBudgetEngine";
import {
  autoDistributePromesSemester,
  buildPromesMatrix,
  buildProtaSummary,
  createDefaultIntervalBands,
  evaluatePromesDistribution,
  normalizeKktpConfig,
  sanitizePromesDistributionForSemester,
  setPromesCellJp,
  syncKktpKriteriaSummary,
  validateIntervalBands,
} from "./protaPromesEngine";
import type { BskapModuleJson, PromesDistribusiItem } from "./types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";

const MOCK_SNAPSHOT: BskapModuleJson = {
  metadata: {
    dokumen: "KepKa BSKAP 046/H/KR/2025",
    tanggal_penetapan: "2025-07-16",
    mencabut: "32/H/KR/2024",
    file_sumber: "KepKaBSKAP-046_2025-ttg-CP.pdf",
    lampiran: "Lampiran II",
    kode_mapel: "IV.1",
    mata_pelajaran: "Matematika",
    fase: "Fase D",
    target_jenjang: "SMP/MTs",
    halaman_mapel: [106, 120],
    halaman_fase: [116, 118],
    fase_tersedia_di_mapel: ["Fase D"],
    generated_at: "2026-12-13T00:00:00Z",
  },
  cp: {
    rasional: { teks_utuh: "Rasional", paragraf: ["Rasional"] },
    tujuan: { pengantar: "Tujuan", daftar: [] },
    karakteristik: { pengantar: "Karakteristik" },
    capaian_pembelajaran_fase: {
      fase: "Fase D",
      target_jenjang: "SMP/MTs",
      pengantar: "Pada akhir Fase D...",
      elemen: [
        {
          kode: "4.1",
          elemen: "Bilangan",
          halaman: [116],
          deskripsi_utuh: "Membaca, menulis, dan membandingkan bilangan bulat.",
          butir_kompetensi: [
            "Membaca, menulis, dan membandingkan bilangan bulat.",
            "Menerapkan operasi aritmatika pada bilangan real.",
          ],
        },
        {
          kode: "4.2",
          elemen: "Aljabar",
          halaman: [116, 117],
          deskripsi_utuh: "Menyelesaikan sistem persaman linear dua variabel.",
          butir_kompetensi: [
            "Menyatakan suatu situasi ke dalam bentuk aljabar.",
            "Menyelesaikan sistem persaman linear dua variabel.",
          ],
        },
      ],
    },
  },
  pembelajaran_mendalam: {
    sumber_eksplisit_pdf: {
      penyebutan_harfiah_pembelajaran_mendalam: [],
      catatan_eksplisit: "Catatan",
      dimensi_profil_lulusan: {
        tersebut_eksplisit: ["Penalaran Kritis", "Kreativitas"],
        kutipan_sumber: [],
      },
      elemen_proses_pendukung: [],
      disposisi_dan_koneksi_kontekstual: [],
    },
    kerangka_prompt_pembelajaran_mendalam: {
      sifat: "Turunan",
      prinsip_pm: {},
      pemetaan_pengalaman_belajar_per_elemen: [],
    },
  },
  asesmen: {
    catatan_sumber: "Catatan asesmen",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan",
      daftar: [
        {
          kode_elemen: "4.1",
          elemen: "Bilangan",
          kata_kerja_operasional: ["membaca", "membandingkan"],
          indikator_ketercapaian: [
            "Membandingkan bilangan bulat dan pecahan pada garis bilangan.",
            "Menyelesaikan masalah kontekstual operasi bilangan real.",
          ],
          rekomendasi_bentuk_asesmen: ["Tes tertulis", "Unjuk kerja"],
        },
      ],
    },
  },
};

describe("protaPromesEngine — Prota, Promes & KKTP deterministik (Milestone M4)", () => {
  it("buildProtaSummary menghasilkan total JP Semester 1, 2, dan tahunan 100% konsisten dengan Modul 3 & Modul 1", () => {
    const ws = createDefaultWorkspaceState();
    const sem1Quota = ws.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
    const sem2Quota = ws.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
    const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.1", "4.2"], sem1Quota, sem2Quota);

    const prota = buildProtaSummary(tpList, sem1Quota, sem2Quota, MOCK_SNAPSHOT);
    const sumM3Sem1 = tpList.filter((t) => t.semester === 1).reduce((s, t) => s + t.alokasi_jp, 0);
    const sumM3Sem2 = tpList.filter((t) => t.semester === 2).reduce((s, t) => s + t.alokasi_jp, 0);

    expect(prota.semester1.totalJpTp).toBe(sumM3Sem1);
    expect(prota.semester2.totalJpTp).toBe(sumM3Sem2);
    expect(prota.totalJpTahunan).toBe(sumM3Sem1 + sumM3Sem2);
    expect(prota.semester1.budget.status).toBe("balanced");
    expect(prota.semester2.budget.status).toBe("balanced");
    expect(prota.selisihTahunan).toBe(0);
    expect(prota.semester1.rows[0]?.nama_elemen).toBe("Bilangan");
  });

  it("buildPromesMatrix mengunci sel minggu STS, SAS, Classmeeting, dan slot M5 kosong sebagai non-editable", () => {
    const ws = createDefaultWorkspaceState();
    const year = analyzeAcademicYear(ws.profil_dan_kalender);
    const matrix1 = buildPromesMatrix(year.semester1);

    // Setiap bulan memiliki tepat 5 slot (M1..M5)
    expect(matrix1.months.length).toBe(6); // Jul..Des 2025
    for (const m of matrix1.months) {
      expect(m.slots).toHaveLength(5);
    }

    // Minggu STS (Oktober 2025, pekan 6–10 Okt) harus terkunci rose
    const oktSlots = matrix1.months.find((m) => m.bulanNama === "Oktober")?.slots ?? [];
    const stsSlot = oktSlots.find((s) => s.shortLabel === "STS");
    expect(stsSlot).toBeDefined();
    expect(stsSlot?.editable).toBe(false);
    expect(stsSlot?.lockVariant).toBe("rose");
    expect(stsSlot?.kapasitasJp).toBe(0);

    // Minggu SAS & Classmeeting (Desember 2025) harus terkunci
    const desSlots = matrix1.months.find((m) => m.bulanNama === "Desember")?.slots ?? [];
    const sasSlot = desSlots.find((s) => s.shortLabel === "SAS");
    const cmSlot = desSlots.find((s) => s.shortLabel === "CM");
    expect(sasSlot?.editable).toBe(false);
    expect(sasSlot?.lockVariant).toBe("rose");
    expect(cmSlot?.editable).toBe(false);
    expect(cmSlot?.lockVariant).toBe("muted");

    // Jumlah minggu efektif pada matriks harus 100% sama dengan analisis Modul 1
    expect(matrix1.editableSlotCount).toBe(year.semester1.mingguEfektif);
  });

  it("setPromesCellJp menolak penulisan JP ke sel terkunci (STS/SAS/non-KBM) dan menerima sel efektif", () => {
    const ws = createDefaultWorkspaceState();
    const year = analyzeAcademicYear(ws.profil_dan_kalender);
    const matrix1 = buildPromesMatrix(year.semester1);

    const lockedSlot = matrix1.allSlots.find((s) => !s.editable);
    const editableSlot = matrix1.allSlots.find((s) => s.editable);
    expect(lockedSlot).toBeDefined();
    expect(editableSlot).toBeDefined();

    // Mencoba menulis ke sel terkunci harus ditolak
    const afterLocked = setPromesCellJp(
      [],
      matrix1,
      "MAT.D.4.1.1",
      lockedSlot!.bulanNama,
      lockedSlot!.mingguKe,
      5
    );
    expect(afterLocked).toHaveLength(0);

    // Menulis ke sel efektif harus tersimpan
    const afterEditable = setPromesCellJp(
      afterLocked,
      matrix1,
      "MAT.D.4.1.1",
      editableSlot!.bulanNama,
      editableSlot!.mingguKe,
      5
    );
    expect(afterEditable).toEqual([
      {
        kode_tp: "MAT.D.4.1.1",
        bulan: editableSlot!.bulanNama,
        minggu_ke: editableSlot!.mingguKe,
        jp: 5,
      },
    ]);

    // Mengubah ke 0 harus menghapus entri
    const afterZero = setPromesCellJp(
      afterEditable,
      matrix1,
      "MAT.D.4.1.1",
      editableSlot!.bulanNama,
      editableSlot!.mingguKe,
      0
    );
    expect(afterZero).toHaveLength(0);
  });

  it("autoDistributePromesSemester membagi 100% JP TP ke minggu efektif tanpa melanggar kapasitas atau menyentuh minggu terkunci", () => {
    const ws = createDefaultWorkspaceState();
    const year = analyzeAcademicYear(ws.profil_dan_kalender);
    const matrix1 = buildPromesMatrix(year.semester1);
    const tpList = deriveInitialTpFromSnapshot(
      MOCK_SNAPSHOT,
      ["4.1", "4.2"],
      year.semester1.totalJpEfektif,
      year.semester2.totalJpEfektif
    );

    const sem2Existing: PromesDistribusiItem[] = [
      { kode_tp: tpList[tpList.length - 1].kode_tp, bulan: "Januari", minggu_ke: 1, jp: 5 },
    ];

    const dist = autoDistributePromesSemester(tpList, matrix1, 1, sem2Existing);
    const evalSem1 = evaluatePromesDistribution(tpList, dist, matrix1, 1);

    expect(evalSem1.totalDistributedJp).toBe(evalSem1.totalTargetJp);
    expect(evalSem1.totalDifferenceJp).toBe(0);
    expect(evalSem1.overCapacitySlotCount).toBe(0);
    expect(evalSem1.ignoredLockedEntriesCount).toBe(0);

    // Entri Semester 2 tetap utuh
    expect(dist.some((d) => d.bulan === "Januari" && d.jp === 5)).toBe(true);
  });

  it("evaluatePromesDistribution & sanitizePromesDistributionForSemester mendeteksi dan membersihkan entri pada minggu yang berubah menjadi terkunci", () => {
    const ws = createDefaultWorkspaceState();
    const year = analyzeAcademicYear(ws.profil_dan_kalender);
    const matrix1 = buildPromesMatrix(year.semester1);
    const tpList = deriveInitialTpFromSnapshot(
      MOCK_SNAPSHOT,
      ["4.1", "4.2"],
      year.semester1.totalJpEfektif,
      year.semester2.totalJpEfektif
    );

    const sem1Tp = tpList.find((t) => t.semester === 1)!;
    const stsSlot = matrix1.allSlots.find((s) => s.shortLabel === "STS")!;

    const dirtyDist: PromesDistribusiItem[] = [
      { kode_tp: sem1Tp.kode_tp, bulan: stsSlot.bulanNama, minggu_ke: stsSlot.mingguKe, jp: 5 },
    ];

    const evalRes = evaluatePromesDistribution(tpList, dirtyDist, matrix1, 1);
    expect(evalRes.ignoredLockedEntriesCount).toBe(1);
    expect(evalRes.totalDistributedJp).toBe(0);

    const cleaned = sanitizePromesDistributionForSemester(
      dirtyDist,
      matrix1,
      new Set([sem1Tp.kode_tp])
    );
    expect(cleaned).toHaveLength(0);
  });

  it("normalizeKktpConfig & syncKktpKriteriaSummary melengkapi 3 pendekatan KKTP dan menyinkronkan kriteria", () => {
    const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.1"], 20, 20);
    const tp = tpList[0];

    const normalized = normalizeKktpConfig(tp, MOCK_SNAPSHOT);
    expect(normalized.model).toBe("rubrik_4_level");
    expect(normalized.deskripsi_items?.length).toBeGreaterThan(0);
    expect(normalized.rubrik_aspek?.length).toBeGreaterThan(0);
    expect(normalized.interval_bands?.length).toBe(4);
    expect(normalized.kriteria.length).toBeGreaterThan(0);

    const asDeskripsi = syncKktpKriteriaSummary({
      ...normalized,
      model: "deskripsi_kriteria",
    });
    expect(asDeskripsi.kriteria[0]).toContain("Membandingkan bilangan bulat");

    const asInterval = syncKktpKriteriaSummary({
      ...normalized,
      model: "interval_nilai",
    });
    expect(asInterval.kriteria).toHaveLength(4);
    expect(asInterval.kriteria[0]).toContain("0–40%");
  });

  it("validateIntervalBands memvalidasi rentang standar 0–100% dan menangkap celah atau tumpang tindih", () => {
    const validBands = createDefaultIntervalBands();
    expect(validateIntervalBands(validBands).valid).toBe(true);

    const overlapBands = validBands.map((b, idx) => (idx === 1 ? { ...b, min: 35 } : b));
    const overlapRes = validateIntervalBands(overlapBands);
    expect(overlapRes.valid).toBe(false);
    expect(overlapRes.warnings.some((w) => w.includes("bertumpuk"))).toBe(true);

    const gapBands = validBands.map((b, idx) => (idx === 1 ? { ...b, min: 45 } : b));
    const gapRes = validateIntervalBands(gapBands);
    expect(gapRes.valid).toBe(false);
    expect(gapRes.warnings.some((w) => w.includes("celah"))).toBe(true);
  });
});
