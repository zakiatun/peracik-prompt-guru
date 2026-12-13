import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "./jpBudgetEngine";
import {
  buildSyncedLkpdFromPengalaman,
  calculateTpMeetingAllocation,
  createDeterministicRpmForTp,
  distributeStepMinutes,
  evaluateRpmDurationBudget,
  getRubrik4LevelConversionTable,
  syncLampiranRubrikFromKktp,
  syncPengalamanBelajarSummary,
} from "./rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "./types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";

const SAMPLE_SNAPSHOT: BskapModuleJson = Object.freeze<BskapModuleJson>({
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
    rasional: { teks_utuh: "Rasional Matematika", paragraf: ["Rasional Matematika"] },
    tujuan: { pengantar: "Tujuan", daftar: [] },
    karakteristik: {
      pengantar: "Karakteristik",
      elemen_proses: [
        { elemen: "Penalaran dan Pembuktian", deskripsi: "Mengembangkan argumen matematis." },
      ],
    },
    capaian_pembelajaran_fase: {
      fase: "Fase D",
      target_jenjang: "SMP/MTs",
      pengantar: "Pada akhir Fase D...",
      elemen: [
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
      catatan_eksplisit: "Catatan PM",
      dimensi_profil_lulusan: {
        tersebut_eksplisit: ["Penalaran Kritis", "Kreativitas"],
        kutipan_sumber: [],
      },
      elemen_proses_pendukung: [],
      disposisi_dan_koneksi_kontekstual: [],
    },
    kerangka_prompt_pembelajaran_mendalam: {
      sifat: "Turunan Deterministik",
      prinsip_pm: {},
      pemetaan_pengalaman_belajar_per_elemen: [
        {
          kode_elemen: "4.2",
          elemen: "Aljabar",
          pengalaman_belajar: {
            memahami: ["Mengenali variabel dari masalah kontekstual sehari-hari."],
            mengaplikasi: ["Menyusun dan menyelesaikan model SPLDV secara berkelompok."],
            merefleksi: ["Memeriksa kembali kebenaran solusi SPLDV pada konteks asal."],
          },
        },
      ],
    },
  },
  asesmen: {
    catatan_sumber: "Lampiran II tidak memuat bab Asesmen khusus; indikator diturunkan dari KKO CP.",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan Deterministik",
      daftar: [
        {
          kode_elemen: "4.2",
          elemen: "Aljabar",
          kata_kerja_operasional: ["menyatakan", "menyelesaikan"],
          indikator_ketercapaian: [
            "Murid mampu menyatakan masalah kontekstual ke dalam bentuk aljabar.",
            "Murid mampu menyelesaikan sistem persamaan linear dua variabel.",
          ],
          rekomendasi_bentuk_asesmen: ["Tes tertulis kontekstual", "Unjuk kerja LKPD"],
        },
      ],
    },
  },
});

describe("rpmEngine — Kalkulasi Waktu, Pertemuan, LKPD 1-on-1 & Rubrik KKTP", () => {
  it("menghitung alokasi menit dan jumlah pertemuan secara deterministik dari jadwal mingguan Modul 1", () => {
    // Senin 3 JP + Kamis 2 JP = 5 JP/pekan -> 8 JP membutuhkan 3 pertemuan (3 + 2 + 3)
    const alloc = calculateTpMeetingAllocation(8, 40, [
      { hari: "Senin", jp: 3 },
      { hari: "Kamis", jp: 2 },
    ]);
    expect(alloc.totalMenit).toBe(320);
    expect(alloc.jpPerMinggu).toBe(5);
    expect(alloc.pertemuanPerMinggu).toBe(2);
    expect(alloc.estimasiPertemuan).toBe(3);
    expect(alloc.rincianJpPerPertemuan).toEqual([3, 2, 3]);

    // Fallback deterministik bila jadwal mingguan kosong (default 2 JP/pertemuan)
    const fallback = calculateTpMeetingAllocation(5, 45, []);
    expect(fallback.totalMenit).toBe(225);
    expect(fallback.estimasiPertemuan).toBe(3);
    expect(fallback.rincianJpPerPertemuan).toEqual([2, 2, 1]);
  });

  it("membagi total menit ke 5 blok kegiatan tanpa selisih pembulatan dan mengevaluasi anggaran durasi", () => {
    for (const total of [80, 120, 135, 320, 355]) {
      const parts = distributeStepMinutes(total);
      expect(parts).toHaveLength(5);
      expect(parts.reduce((s, v) => s + v, 0)).toBe(total);
    }

    const base = createDefaultWorkspaceState();
    const tpList = deriveInitialTpFromSnapshot(SAMPLE_SNAPSHOT, ["4.2"], 10, 10);
    const ws: TeacherWorkspaceState = { ...base, bskapSnapshot: SAMPLE_SNAPSHOT, tp_atp: tpList };
    const rpm = createDeterministicRpmForTp(tpList[0], ws);

    const targetMenit = tpList[0].alokasi_jp * ws.profil_dan_kalender.durasi_jp_menit;
    const budgetOk = evaluateRpmDurationBudget(rpm.pengalaman_belajar.langkah_kegiatan, targetMenit);
    expect(budgetOk.status).toBe("balanced");
    expect(budgetOk.remainingMinutes).toBe(0);

    const underSteps = rpm.pengalaman_belajar.langkah_kegiatan.map((s, idx) =>
      idx === 0 ? { ...s, durasi_menit: Math.max(0, s.durasi_menit - 10) } : s
    );
    expect(evaluateRpmDurationBudget(underSteps, targetMenit).status).toBe("under");

    const overSteps = rpm.pengalaman_belajar.langkah_kegiatan.map((s, idx) =>
      idx === 0 ? { ...s, durasi_menit: s.durasi_menit + 15 } : s
    );
    expect(evaluateRpmDurationBudget(overSteps, targetMenit).status).toBe("over");
  });

  it("membangun draf RPM lengkap dengan 3 prinsip Pembelajaran Mendalam, sintaks 3 tahap, LKPD 1-on-1, dan Rubrik 4 Tingkat terikat KKTP", () => {
    const base = createDefaultWorkspaceState();
    const tpList = deriveInitialTpFromSnapshot(SAMPLE_SNAPSHOT, ["4.2"], 8, 8);
    const ws: TeacherWorkspaceState = { ...base, bskapSnapshot: SAMPLE_SNAPSHOT, tp_atp: tpList };

    const rpm = createDeterministicRpmForTp(tpList[0], ws);

    // Sintaks Memahami -> Mengaplikasi -> Merefleksi berurutan dan ringkasan PRD.md 5.2 terisi
    const coreSteps = rpm.pengalaman_belajar.langkah_kegiatan.filter((s) => s.sintaks !== null);
    expect(coreSteps.map((s) => s.sintaks)).toEqual(["Memahami", "Mengaplikasi", "Merefleksi"]);
    expect(rpm.pengalaman_belajar.memahami.length).toBeGreaterThan(0);
    expect(rpm.pengalaman_belajar.mengaplikasi.length).toBeGreaterThan(0);
    expect(rpm.pengalaman_belajar.merefleksi.length).toBeGreaterThan(0);

    // Ketiga prinsip terwakili secara eksplisit
    const allPrinciples = new Set(
      rpm.pengalaman_belajar.langkah_kegiatan.flatMap((s) => s.prinsip)
    );
    expect(allPrinciples.has("berkesadaran")).toBe(true);
    expect(allPrinciples.has("bermakna")).toBe(true);
    expect(allPrinciples.has("menggembirakan")).toBe(true);

    // Lampiran 1 LKPD sinkron 1-on-1 ke ID langkah Bagian III
    expect(rpm.lampiran_lkpd.zona_memahami.linked_step_id).toBe("step_memahami");
    expect(rpm.lampiran_lkpd.zona_mengaplikasi.linked_step_id).toBe("step_mengaplikasi");
    expect(rpm.lampiran_lkpd.zona_merefleksi.linked_step_id).toBe("step_merefleksi");

    // Sinkronisasi ulang LKPD mengikuti perubahan skenario Bagian III
    const updatedPengalaman = syncPengalamanBelajarSummary({
      ...rpm.pengalaman_belajar,
      langkah_kegiatan: rpm.pengalaman_belajar.langkah_kegiatan.map((s) =>
        s.id === "step_mengaplikasi"
          ? {
              ...s,
              deskripsi_kegiatan: "Simulasi perbandingan tarif transportasi di papan PID.",
              aktivitas_murid: ["Menggeser variabel tarif pada layar sentuh PID."],
            }
          : s
      ),
    });
    const resyncedLkpd = buildSyncedLkpdFromPengalaman(
      tpList[0],
      "Aljabar",
      updatedPengalaman,
      rpm.lampiran_lkpd
    );
    expect(resyncedLkpd.zona_mengaplikasi.tantangan_utama).toContain(
      "Simulasi perbandingan tarif transportasi"
    );
    expect(resyncedLkpd.zona_mengaplikasi.langkah_eksplorasi).toContain(
      "Menggeser variabel tarif pada layar sentuh PID."
    );

    // Lampiran 2 Rubrik 4 Tingkat & Soal tersambung ke KKTP Modul 4
    expect(rpm.lampiran_rubrik.rubrik_analitik.length).toBeGreaterThanOrEqual(2);
    expect(rpm.lampiran_rubrik.butir_soal).toHaveLength(3);
    expect(getRubrik4LevelConversionTable(75).map((r) => r.levelLabel)).toEqual([
      "Baru Berkembang",
      "Layak",
      "Cakap",
      "Mahir",
    ]);

    // Jika model KKTP Modul 4 menggunakan interval_nilai dengan batas tuntas 70%, sinkronisasi memperbarui batas tuntas
    const tpInterval = {
      ...tpList[0],
      kktp: {
        model: "interval_nilai" as const,
        kriteria: [],
        interval_bands: [
          { id: "b1", min: 0, max: 69, label: "Remedial", tindak_lanjut: "Pendampingan", tuntas: false },
          { id: "b2", min: 70, max: 100, label: "Tuntas", tindak_lanjut: "Pengayaan", tuntas: true },
        ],
      },
    };
    const syncedRubrik = syncLampiranRubrikFromKktp(
      tpInterval,
      SAMPLE_SNAPSHOT,
      rpm.identifikasi.dimensi_profil_lulusan
    );
    expect(syncedRubrik.kktp_model_sumber).toBe("interval_nilai");
    expect(syncedRubrik.batas_tuntas_konversi).toBe(70);
  });
});
