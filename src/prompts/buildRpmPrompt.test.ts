import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { buildRpmPrompt } from "./buildRpmPrompt";

const VERBATIM_TYPO_CP =
  "Murid dapat menyatakan suatu situasi ke dalam bentuk aljabar dan menyelesaikan sistem persaman linear dua variabel.";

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
      elemen_proses: [
        { elemen: "Pemecahan Masalah Matematis", deskripsi: "Merumuskan solusi masalah nyata." },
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
          deskripsi_utuh: VERBATIM_TYPO_CP,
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
        tersebut_eksplisit: ["Penalaran Kritis", "Kemandirian"],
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
    catatan_sumber: "Catatan transparansi asesmen Lampiran II BSKAP 2025.",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan",
      daftar: [
        {
          kode_elemen: "4.2",
          elemen: "Aljabar",
          kata_kerja_operasional: ["menyatakan", "menyelesaikan"],
          indikator_ketercapaian: ["Menyelesaikan masalah SPLDV kontekstual."],
          rekomendasi_bentuk_asesmen: ["Unjuk kerja LKPD"],
        },
      ],
    },
  },
};

describe("buildRpmPrompt — Determinisme & Injeksi Konteks Hulu-ke-Hilir (AGENT.md 2.1–2.2)", () => {
  it("mengembalikan pesan panduan terstruktur bila snapshot BSKAP atau daftar TP belum tersedia", () => {
    const emptyWs = createDefaultWorkspaceState();
    expect(buildRpmPrompt(emptyWs)).toContain("BELUM ADA SNAPSHOT BSKAP 2025");

    const noTpWs: TeacherWorkspaceState = { ...emptyWs, bskapSnapshot: MOCK_SNAPSHOT, tp_atp: [] };
    expect(buildRpmPrompt(noTpWs)).toContain("BELUM ADA TUJUAN PEMBELAJARAN (TP)");
  });

  it("menyuntikkan CP verbatim (termasuk ejaan asli SK), alokasi JP/pertemuan Modul 1, TP/ATP & KKTP Modul 3–4, serta kontrak 4 bagian RPM + LKPD 1-on-1 + Rubrik 4 Tingkat", () => {
    const base = createDefaultWorkspaceState();
    const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.2"], 10, 10);
    const ws: TeacherWorkspaceState = {
      ...base,
      bskapSnapshot: MOCK_SNAPSHOT,
      tp_atp: tpList,
      prota_promes: {
        distribusi_mingguan: [
          { kode_tp: tpList[0].kode_tp, bulan: "Agustus", minggu_ke: 1, jp: 5 },
          { kode_tp: tpList[0].kode_tp, bulan: "Agustus", minggu_ke: 2, jp: 5 },
        ],
      },
    };
    const draftRpm = createDeterministicRpmForTp(tpList[0], ws);
    ws.rpm_list = [draftRpm];

    const promptA = buildRpmPrompt(ws, { kodeTp: tpList[0].kode_tp });
    const promptB = buildRpmPrompt(ws, { kodeTp: tpList[0].kode_tp });

    // 100% deterministik (pemanggilan berulang menghasilkan output identik)
    expect(promptA).toBe(promptB);

    // 1. Konteks verbatim ws.bskapSnapshot (tanpa mengubah salah ketik asli SK "persaman")
    expect(promptA).toContain("Matematika");
    expect(promptA).toContain("Fase D (SMP/MTs)");
    expect(promptA).toContain("4.2 — Aljabar");
    expect(promptA).toContain(VERBATIM_TYPO_CP);
    expect(promptA).toContain("Pemecahan Masalah Matematis");
    expect(promptA).toContain("Catatan transparansi asesmen Lampiran II BSKAP 2025.");

    // 2. Konteks waktu & pertemuan Modul 1 + jadwal Promes Modul 4
    expect(promptA).toContain("Durasi 1 JP: 40 menit");
    expect(promptA).toContain("Alokasi Waktu TP Ini: 10 JP (400 menit total)");
    expect(promptA).toContain("4 pertemuan");
    expect(promptA).toContain("Agustus Minggu ke-1 (5 JP)");

    // 3. Konteks TP/ATP & KKTP Modul 3–4
    expect(promptA).toContain(tpList[0].kode_tp);
    expect(promptA).toContain(tpList[0].kalimat_tp);
    expect(promptA).toContain("Urutan ke-1 dari 2 TP");
    expect(promptA).toContain("Rubrik 4 Tingkat (rubrik_4_level)");

    // 4. Penandaan eksplisit 3 Prinsip PM, sintaks 3 tahap, 4 Bagian Inti, LKPD 1-on-1 & Rubrik 4 Tingkat
    expect(promptA).toContain("[Berkesadaran / Mindful]");
    expect(promptA).toContain("[Bermakna / Meaningful]");
    expect(promptA).toContain("[Menggembirakan / Joyful]");
    expect(promptA).toContain("[Memahami]");
    expect(promptA).toContain("[Mengaplikasi]");
    expect(promptA).toContain("[Merefleksi]");
    expect(promptA).toContain("step_memahami");
    expect(promptA).toContain("step_mengaplikasi");
    expect(promptA).toContain("step_merefleksi");
    expect(promptA).toContain("Baru Berkembang");
    expect(promptA).toContain("Layak");
    expect(promptA).toContain("Cakap");
    expect(promptA).toContain("Mahir");
  });
});
