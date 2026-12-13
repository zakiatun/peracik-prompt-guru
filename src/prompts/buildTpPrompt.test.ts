import { describe, expect, it } from "vitest";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import type { BskapModuleJson } from "../domain/types";
import { buildTpPrompt } from "./buildTpPrompt";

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
    karakteristik: {
      pengantar: "Karakteristik",
      elemen_proses: [{ elemen: "Penalaran", deskripsi: "Bernalar logis." }],
    },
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
          butir_kompetensi: ["Membaca, menulis, dan membandingkan bilangan bulat."],
        },
        {
          kode: "4.2",
          elemen: "Aljabar",
          halaman: [116, 117],
          deskripsi_utuh: "Menyelesaikan sistem persaman linear dua variabel.",
          butir_kompetensi: ["Menyelesaikan sistem persaman linear dua variabel."],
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
    catatan_sumber: "Transparan dari PDF.",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan",
      daftar: [
        {
          kode_elemen: "4.2",
          elemen: "Aljabar",
          kata_kerja_operasional: ["Menyelesaikan"],
          indikator_ketercapaian: ["Menyelesaikan SPLDV"],
          rekomendasi_bentuk_asesmen: ["Tes tertulis"],
        },
      ],
    },
  },
};

describe("buildTpPrompt", () => {
  it("mengembalikan pesan informatif bila bskapSnapshot belum dimuat", () => {
    const ws = createDefaultWorkspaceState();
    const out = buildTpPrompt(ws);
    expect(out).toContain("BELUM ADA SNAPSHOT BSKAP");
  });

  it("menyuntikkan konteks verbatim dari ws.bskapSnapshot dan kuota JP Modul 1", () => {
    const ws = {
      ...createDefaultWorkspaceState(),
      bskapSnapshot: MOCK_SNAPSHOT,
    };
    ws.profil_dan_kalender.selected_element_codes = ["4.2"];

    const prompt = buildTpPrompt(ws);

    expect(prompt).toContain("Mata Pelajaran: Matematika");
    expect(prompt).toContain("Fase D");
    expect(prompt).toContain("Durasi 1 JP: 40 menit");
    expect(prompt).toContain(
      `Kuota Efektif Semester 1 (Bersih): ${ws.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif} JP`
    );
    // Verbatim teks termasuk ejaan asli "persaman"
    expect(prompt).toContain("Menyelesaikan sistem persaman linear dua variabel.");
    expect(prompt).toContain("Penalaran Kritis, Kreativitas");
    expect(prompt).toContain("Transparan dari PDF.");
    // Elemen 4.1 tidak masuk karena selected_element_codes hanya ["4.2"]
    expect(prompt).not.toContain("Elemen 4.1: Bilangan");
  });
});
