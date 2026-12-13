import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import {
  buildDemoMpiHtml,
  buildMpiPidPrompt,
  extractMpiContextSummary,
} from "./buildMpiPidPrompt";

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
          kode: "4.2",
          elemen: "Aljabar",
          halaman: [116, 117],
          // Sengaja mempertahankan ejaan asli SK ("persaman") untuk uji zero-hallucination
          deskripsi_utuh: "Menyelesaikan sistem persaman linear dua variabel melalui beberapa cara.",
          butir_kompetensi: [
            "Menyelesaikan sistem persaman linear dua variabel melalui beberapa cara.",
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
        tersebut_eksplisit: ["Penalaran Kritis", "Kolaborasi"],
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
    catatan_sumber: "Transparansi sumber asesmen Lampiran II.",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan",
      daftar: [],
    },
  },
};

function createWorkspaceWithM5(): TeacherWorkspaceState {
  const base = createDefaultWorkspaceState();
  const sem1 = base.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
  const sem2 = base.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
  const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.2"], sem1, sem2);
  const wsWithTp: TeacherWorkspaceState = {
    ...base,
    bskapSnapshot: MOCK_SNAPSHOT,
    tp_atp: tpList,
  };
  const rpm = createDeterministicRpmForTp(tpList[0], wsWithTp);
  rpm.desain_pembelajaran.topik_pembelajaran = "Sistem Persamaan Linear Dua Variabel (SPLDV)";
  rpm.lampiran_rubrik.butir_soal[0].pertanyaan =
    "Jika harga 2 buku dan 1 pensil adalah Rp14.000, tentukan model SPLDV-nya.";
  return {
    ...wsWithTp,
    rpm_list: [rpm],
  };
}

describe("Milestone M6 — buildMpiPidPrompt & Demo MPI HTML5", () => {
  it("menarik konteks otomatis dari Modul 5 (TP, materi, skenario, soal) & CP verbatim tanpa modifikasi", () => {
    const ws = createWorkspaceWithM5();
    const prompt1 = buildMpiPidPrompt(ws);
    const prompt2 = buildMpiPidPrompt(ws);

    // Deterministik 100%
    expect(prompt1).toBe(prompt2);

    // Konteks Modul 2 (CP verbatim tetap persis "persaman")
    expect(prompt1).toContain(
      "Menyelesaikan sistem persaman linear dua variabel melalui beberapa cara."
    );
    // Konteks Modul 3 & 5 (TP, topik, skenario, soal cek pemahaman)
    expect(prompt1).toContain(ws.tp_atp[0].kode_tp);
    expect(prompt1).toContain("Sistem Persamaan Linear Dua Variabel (SPLDV)");
    expect(prompt1).toContain("[Memahami]");
    expect(prompt1).toContain("[Mengaplikasi]");
    expect(prompt1).toContain("[Merefleksi]");
    expect(prompt1).toContain("Jika harga 2 buku dan 1 pensil adalah Rp14.000");
  });

  it("menanamkan seluruh batasan teknis PID/IFP (16:9, 4-5 scene, >=64px, >=24px, kontras >=7:1, zero hover, pointer events, lab manipulatif, single-file offline)", () => {
    const ws = createWorkspaceWithM5();
    const prompt = buildMpiPidPrompt(ws, { config: { sceneCount: 5 } });

    expect(prompt).toContain("16:9");
    expect(prompt).toContain("5 Scene");
    expect(prompt).toContain("overflow: hidden");
    expect(prompt).toContain("64×64 px");
    expect(prompt).toContain("24px");
    expect(prompt).toContain("44px");
    expect(prompt).toContain("7:1");
    expect(prompt).toContain("Zero Hover-Only");
    expect(prompt).toContain("pointerdown");
    expect(prompt).toContain("pointermove");
    expect(prompt).toContain("pointerup");
    expect(prompt).toContain("touch-action: none");
    expect(prompt).toContain("Lab Manipulatif Sentuh");
    expect(prompt).toContain("Anotasi Stylus");
    expect(prompt).toContain("Single-File HTML5");
    expect(prompt).toContain("Zero CDN");

    // Uji opsi 4 scene
    const prompt4 = buildMpiPidPrompt(ws, { config: { sceneCount: 4 } });
    expect(prompt4).toContain("4 Scene");
    expect(prompt4).not.toContain("Scene 5 — Refleksi Kelas");
  });

  it("mengembalikan pesan panduan jelas saat snapshot atau TP belum tersedia", () => {
    const emptyWs = createDefaultWorkspaceState();
    expect(buildMpiPidPrompt(emptyWs)).toContain("BELUM ADA SNAPSHOT BSKAP 2025");

    const withSnapOnly: TeacherWorkspaceState = {
      ...emptyWs,
      bskapSnapshot: MOCK_SNAPSHOT,
    };
    expect(buildMpiPidPrompt(withSnapOnly)).toContain("BELUM ADA TP & RPM MODUL 5");
  });

  it("buildDemoMpiHtml menghasilkan Single-File HTML5 offline-ready tanpa CDN dengan konteks Modul 5 & pointer events", () => {
    const ws = createWorkspaceWithM5();
    const html = buildDemoMpiHtml(ws);

    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain('name="viewport"');
    expect(html).not.toMatch(/<script[^>]+src=["']https?:/i);
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/i);
    expect(html).toContain("overflow: hidden");
    expect(html).toContain("min-width: 64px");
    expect(html).toContain("min-height: 64px");
    expect(html).toContain("pointerdown");
    expect(html).toContain("pointermove");
    expect(html).toContain("pointerup");
    expect(html).toContain("touch-action: none");
    expect(html).toContain("Sistem Persamaan Linear Dua Variabel (SPLDV)");
    expect(html).toContain("Jika harga 2 buku dan 1 pensil adalah Rp14.000");

    const summary = extractMpiContextSummary(ws);
    expect(summary.ready).toBe(true);
    expect(summary.hasSavedRpm).toBe(true);
    expect(summary.jumlahSoalCekPemahaman).toBeGreaterThan(0);
  });
});
