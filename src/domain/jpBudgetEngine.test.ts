import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  createTpFromElemen,
  decomposeSingleButirDeterministically,
  deriveInitialTpFromSnapshot,
  distributeJpEvenly,
  evaluateAllSemestersBudget,
  evaluateJpBudget,
  formatButirToKalimatTp,
  generateTpCode,
  moveTpItem,
  reorderTpList,
  splitTpItem,
} from "./jpBudgetEngine";
import type { BskapModuleJson, TujuanPembelajaranItem } from "./types";

function makeTp(overrides: Partial<TujuanPembelajaranItem> = {}): TujuanPembelajaranItem {
  return {
    kode_tp: "MTK.D.4.1.1",
    kode_elemen: "4.1",
    semester: 1,
    urutan_atp: 1,
    alokasi_jp: 10,
    kalimat_tp: "Murid mampu membaca dan membandingkan bilangan bulat.",
    dimensi_profil_lulusan: ["Penalaran Kritis"],
    kktp: { model: "rubrik_4_level", kriteria: [] },
    ...overrides,
  };
}

function makeMockSnapshot(): BskapModuleJson {
  return {
    metadata: {
      dokumen: "Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025",
      tanggal_penetapan: "2025-07-16",
      mencabut: "Keputusan Kepala BSKAP Nomor 32/H/KR/2024",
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
          tersebut_eksplisit: ["Penalaran Kritis", "Kreativitas", "Kemandirian"],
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
        daftar: [],
      },
    },
  };
}

describe("jpBudgetEngine", () => {
  it("mengevaluasi status balanced, under, dan over secara deterministik", () => {
    const list = [
      makeTp({ kode_tp: "T1", semester: 1, alokasi_jp: 40 }),
      makeTp({ kode_tp: "T2", semester: 1, alokasi_jp: 45 }),
      makeTp({ kode_tp: "T3", semester: 2, alokasi_jp: 30 }),
    ];

    const balanced = evaluateJpBudget(list, 85, 1);
    expect(balanced).toEqual({
      allocatedJp: 85,
      quotaJp: 85,
      remainingJp: 0,
      status: "balanced",
      utilizationPercent: 100,
    });

    const under = evaluateJpBudget(list, 90, 1);
    expect(under.status).toBe("under");
    expect(under.remainingJp).toBe(5);

    const over = evaluateJpBudget(list, 80, 1);
    expect(over.status).toBe("over");
    expect(over.remainingJp).toBe(-5);
    expect(over.utilizationPercent).toBe(106);
  });

  it("menangani nilai negatif atau NaN pada JP tanpa error", () => {
    const list = [
      makeTp({ kode_tp: "T1", semester: 1, alokasi_jp: -5 }),
      makeTp({ kode_tp: "T2", semester: 1, alokasi_jp: Number.NaN }),
      makeTp({ kode_tp: "T3", semester: 1, alokasi_jp: 12 }),
    ];
    const summary = evaluateJpBudget(list, 20, 1);
    expect(summary.allocatedJp).toBe(12);
    expect(summary.remainingJp).toBe(8);
    expect(summary.status).toBe("under");
  });

  it("mengevaluasi Semester 1 & Semester 2 sekaligus melalui evaluateAllSemestersBudget", () => {
    const list = [
      makeTp({ kode_tp: "T1", semester: 1, alokasi_jp: 85 }),
      makeTp({ kode_tp: "T2", semester: 2, alokasi_jp: 70 }),
    ];
    const all = evaluateAllSemestersBudget(list, 85, 80);
    expect(all.semester1.status).toBe("balanced");
    expect(all.semester2.status).toBe("under");
    expect(all.semester2.remainingJp).toBe(10);
    expect(all.totalAllocated).toBe(155);
    expect(all.totalQuota).toBe(165);
  });

  it("membagi JP secara deterministik dan tepat jumlahnya dengan distributeJpEvenly", () => {
    expect(distributeJpEvenly(4, 85)).toEqual([22, 21, 21, 21]);
    expect(distributeJpEvenly(4, 85).reduce((a, b) => a + b, 0)).toBe(85);
    expect(distributeJpEvenly(0, 85)).toEqual([]);
  });

  it("menghasilkan kode TP deterministik & kalimat TP awal tanpa mengubah snapshot", () => {
    expect(generateTpCode("Matematika", "Fase D", "4.1", 1)).toBe("MAT.D.4.1.1");
    expect(generateTpCode("Bahasa Indonesia", "Fase E", "2.1", 3)).toBe("BI.E.2.1.3");
    expect(formatButirToKalimatTp("Menyelesaikan persaman linear dua variabel.")).toBe(
      "Murid mampu menyelesaikan persaman linear dua variabel."
    );
    expect(formatButirToKalimatTp("Murid dapat menggunakan rasio dalam masalah.")).toBe(
      "Murid dapat menggunakan rasio dalam masalah."
    );
  });

  it("menurunkan TP awal dari butir_kompetensi dengan total JP persis sama kuota Modul 1", () => {
    const snapshot = makeMockSnapshot();
    const derived = deriveInitialTpFromSnapshot(snapshot, ["4.1", "4.2"], 85, 80);

    expect(derived).toHaveLength(4);
    expect(derived.map((t) => t.urutan_atp)).toEqual([1, 2, 3, 4]);
    expect(new Set(derived.map((t) => t.kode_tp)).size).toBe(4);

    const budget = evaluateAllSemestersBudget(derived, 85, 80);
    expect(budget.semester1.status).toBe("balanced");
    expect(budget.semester2.status).toBe("balanced");
    // Pastikan ejaan asli CP tidak diubah (termasuk typo asli "persaman")
    expect(derived[3].kalimat_tp).toContain("persaman linear dua variabel");
  });

  it("menghormati filter selectedElementCodes saat menurunkan TP", () => {
    const snapshot = makeMockSnapshot();
    const derived = deriveInitialTpFromSnapshot(snapshot, ["4.1"], 60, 0);
    expect(derived).toHaveLength(2);
    expect(derived.every((t) => t.kode_elemen === "4.1")).toBe(true);
    expect(evaluateJpBudget(derived, 60, 1).status).toBe("balanced");
  });

  it("mengurutkan ulang ATP dan mengindeks ulang urutan_atp secara deterministik", () => {
    const list = [
      makeTp({ kode_tp: "T1", urutan_atp: 1 }),
      makeTp({ kode_tp: "T2", urutan_atp: 2 }),
      makeTp({ kode_tp: "T3", urutan_atp: 3 }),
    ];

    const reordered = reorderTpList(list, 0, 2);
    expect(reordered.map((t) => t.kode_tp)).toEqual(["T2", "T3", "T1"]);
    expect(reordered.map((t) => t.urutan_atp)).toEqual([1, 2, 3]);

    const movedUp = moveTpItem(reordered, "T1", "up");
    expect(movedUp.map((t) => t.kode_tp)).toEqual(["T2", "T1", "T3"]);
    expect(movedUp.map((t) => t.urutan_atp)).toEqual([1, 2, 3]);
  });

  it("membuat TP baru dari elemen CP dengan kode unik", () => {
    const snapshot = makeMockSnapshot();
    const existing = [makeTp({ kode_tp: "MAT.D.4.1.1", kode_elemen: "4.1" })];
    const created = createTpFromElemen(snapshot, "4.1", existing, 2, 6, 1);
    expect(created.kode_tp).toBe("MAT.D.4.1.2");
    expect(created.semester).toBe(2);
    expect(created.alokasi_jp).toBe(6);
    expect(created.kalimat_tp).toContain("operasi aritmatika");
  });

  it("mendekomposisi otomatis elemen dengan 1 butir_kompetensi (Lampiran III RPL Pemrograman web) secara deterministik", () => {
    const rplPath = path.resolve(
      __dirname,
      "../../data/bskap-2025/lampiran-3-smk-mak/rekayasa_perangkat_lunak_fase_f.json"
    );
    const rplSnapshot = JSON.parse(fs.readFileSync(rplPath, "utf-8")) as BskapModuleJson;

    const derived = deriveInitialTpFromSnapshot(rplSnapshot, ["3"], 0, 72);
    expect(derived).toHaveLength(3);
    expect(derived.every((t) => t.semester === 2)).toBe(true);
    expect(derived.every((t) => t.kode_elemen === "3")).toBe(true);
    expect(evaluateJpBudget(derived, 72, 2).status).toBe("balanced");
    expect(derived[0].kalimat_tp).toContain("bahasa pemrograman server-side");
    expect(derived[1].kalimat_tp).toContain("framework");
    expect(derived[2].kalimat_tp).toContain("pendokumentasian");

    // Klausa ganda dengan dua KKO (mis. Akuntansi) juga terpecah tanpa mengabaikan kurung
    const multiVerb = decomposeSingleButirDeterministically(
      "Menganalisis dokumen sumber (PKP dan non-PKP), serta menerapkan proses pencatatan."
    );
    expect(multiVerb).toHaveLength(2);
    expect(multiVerb[0]).toContain("Menganalisis dokumen sumber (PKP dan non-PKP)");
    expect(multiVerb[1]).toContain("menerapkan proses pencatatan");
  });

  it("memecah satu TP menjadi 2 sub-TP sambil menjaga total JP tetap seimbang", () => {
    const list = [
      makeTp({ kode_tp: "RPL.F.3.1", alokasi_jp: 15, urutan_atp: 1 }),
      makeTp({ kode_tp: "RPL.F.3.2", alokasi_jp: 10, urutan_atp: 2 }),
    ];
    const split = splitTpItem(list, "RPL.F.3.1", 2);
    expect(split).toHaveLength(3);
    expect(split[0].alokasi_jp).toBe(8);
    expect(split[1].alokasi_jp).toBe(7);
    expect(split[0].alokasi_jp + split[1].alokasi_jp).toBe(15);
    expect(split.map((t) => t.urutan_atp)).toEqual([1, 2, 3]);
  });
});
