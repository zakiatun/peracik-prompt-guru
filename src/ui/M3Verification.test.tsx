import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import type { BskapModuleJson } from "../domain/types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { TpAtpModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const m1Css = fs.readFileSync(
  path.join(ROOT_DIR, "src/ui/modules/m1/CalendarModule.css"),
  "utf-8"
);
const m3Css = fs.readFileSync(
  path.join(ROOT_DIR, "src/ui/modules/m3/TpAtpModule.css"),
  "utf-8"
);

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
      daftar: [],
    },
  },
};

describe("Polesan M2 — Segmented Progress Bar Modul 1", () => {
  it("memastikan .m1-bar__tick didefinisikan sebelum modifier warna #5BB98A, #FFB96F, #B93842", () => {
    const baseIdx = m1Css.indexOf(".m1-bar__tick {");
    const efektifIdx = m1Css.indexOf(".m1-bar__tick--efektif");
    const tidakIdx = m1Css.indexOf(".m1-bar__tick--tidak_efektif");
    const liburIdx = m1Css.indexOf(".m1-bar__tick--libur");

    expect(baseIdx).toBeGreaterThan(-1);
    expect(efektifIdx).toBeGreaterThan(baseIdx);
    expect(tidakIdx).toBeGreaterThan(baseIdx);
    expect(liburIdx).toBeGreaterThan(baseIdx);
    expect(m1Css).toContain("#5BB98A");
    expect(m1Css).toContain("#FFB96F");
    expect(m1Css).toContain("#B93842");
  });
});

describe("Milestone M3 — Modul 3 UI (DESIGN.md 5.3 & Piagam Anti-AI-Slop)", () => {
  it("merender Sticky JP Budget Meter dalam status balanced, under, dan over-budget", () => {
    const baseWs = {
      ...createDefaultWorkspaceState(),
      bskapSnapshot: MOCK_SNAPSHOT,
    };
    const sem1Quota = baseWs.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
    const sem2Quota = baseWs.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;

    // 1. Balanced
    const balancedList = deriveInitialTpFromSnapshot(
      MOCK_SNAPSHOT,
      ["4.1", "4.2"],
      sem1Quota,
      sem2Quota
    );
    const htmlBalanced = renderToStaticMarkup(
      <TpAtpModule
        workspace={{ ...baseWs, tp_atp: balancedList }}
        selectedElementCodes={["4.1", "4.2"]}
        onChangeTpAtp={() => {}}
      />
    );
    expect(htmlBalanced).toContain("Pas 100%");
    expect(htmlBalanced).toContain("m3-meter-tick--balanced");
    expect(htmlBalanced).not.toContain("Over-Budget JP");

    // 2. Under (kurang JP)
    const underList = balancedList.map((tp, idx) =>
      idx === 0 ? { ...tp, alokasi_jp: Math.max(0, tp.alokasi_jp - 5) } : tp
    );
    const htmlUnder = renderToStaticMarkup(
      <TpAtpModule
        workspace={{ ...baseWs, tp_atp: underList }}
        selectedElementCodes={["4.1", "4.2"]}
        onChangeTpAtp={() => {}}
      />
    );
    expect(htmlUnder).toContain("Sisa 5 JP");
    expect(htmlUnder).toContain("m3-meter-tick--under");

    // 3. Over-budget (lebih JP)
    const overList = balancedList.map((tp, idx) =>
      idx === 0 ? { ...tp, alokasi_jp: tp.alokasi_jp + 10 } : tp
    );
    const htmlOver = renderToStaticMarkup(
      <TpAtpModule
        workspace={{ ...baseWs, tp_atp: overList }}
        selectedElementCodes={["4.1", "4.2"]}
        onChangeTpAtp={() => {}}
      />
    );
    expect(htmlOver).toContain("Over-Budget JP");
    expect(htmlOver).toContain("Lebih 10 JP");
    expect(htmlOver).toContain("m3-meter-tick--over");
  });

  it("merender tabel ATP reorderable lebar penuh dengan semua kolom wajib dan tombol aksi", () => {
    const baseWs = {
      ...createDefaultWorkspaceState(),
      bskapSnapshot: MOCK_SNAPSHOT,
    };
    const sem1Quota = baseWs.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
    const sem2Quota = baseWs.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
    const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.1", "4.2"], sem1Quota, sem2Quota);

    const html = renderToStaticMarkup(
      <TpAtpModule
        workspace={{ ...baseWs, tp_atp: tpList }}
        selectedElementCodes={["4.1", "4.2"]}
        onChangeTpAtp={() => {}}
      />
    );

    expect(html).toContain("+ Turunkan TP dari Elemen CP");
    expect(html).toContain("Auto-Susun TP Awal");
    expect(html).toContain("Salin Prompt TP–ATP");
    expect(html).toContain("Urut");
    expect(html).toContain("Kode TP");
    expect(html).toContain("Elemen");
    expect(html).toContain("Kalimat Tujuan Pembelajaran (TP)");
    expect(html).toContain("Dimensi Profil");
    expect(html).toContain("Sem");
    expect(html).toContain("JP");
    expect(html).toContain("Aksi");
    expect(html).toContain("Turunan Deterministik");
    expect(html).toContain("tabular-nums");
  });

  it("mematuhi Piagam Anti-AI-Slop & menggunakan token warna terkunci DESIGN.md", () => {
    expect(m3Css).toContain("position: sticky");
    expect(m3Css).toContain("#5BB98A");
    expect(m3Css).toContain("#FFB96F");
    expect(m3Css).toContain("#B93842");
    expect(m3Css).not.toMatch(/linear-gradient/i);
    expect(m3Css).not.toMatch(/backdrop-filter/i);
  });
});
