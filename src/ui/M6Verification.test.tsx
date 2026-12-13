import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import { buildDemoMpiHtml } from "../prompts/buildMpiPidPrompt";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { injectPidTouchSimulator, MpiStudioModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const m6Css = fs.readFileSync(
  path.join(ROOT_DIR, "src/ui/modules/m6/MpiStudioModule.css"),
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

function createWorkspaceM6(withArtifact: boolean): TeacherWorkspaceState {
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
  if (withArtifact) {
    rpm.prompt_mpi_pid.generated_html_artifact = buildDemoMpiHtml(wsWithTp, {
      kodeTp: tpList[0].kode_tp,
    });
  }
  return {
    ...wsWithTp,
    rpm_list: [rpm],
  };
}

describe("Milestone M6 — Modul 6 UI (Studio MPI Layar Sentuh PID/IFP 16:9)", () => {
  it("merender panel konfigurasi, konteks Modul 5, tombol Salin Prompt MPI, Muat Contoh MPI Demo, Simulasi Sentuh 64×64px, dan Mode Anotasi Stylus", () => {
    const ws = createWorkspaceM6(false);
    const html = renderToStaticMarkup(
      <MpiStudioModule workspace={ws} onChangeRpmList={() => {}} />
    );

    expect(html).toContain("Konfigurasi Studio MPI (PID / IFP)");
    expect(html).toContain("Sinkron RPM M5");
    expect(html).toContain("Salin Prompt MPI");
    expect(html).toContain("Muat Contoh MPI Demo");
    expect(html).toContain("Prompt MPI (Siap Salin)");
    expect(html).toContain("Kode HTML5 Offline");
    expect(html).toContain("Simulasi Sentuh 64×64px");
    expect(html).toContain("Mode Anotasi Stylus");
    expect(html).toContain("Fullscreen");
    expect(html).toContain("Kanvas Anotasi Stylus di atas Stage 16:9");
  });

  it("merender iframe Stage Pratinjau 16:9 dengan sandbox='allow-scripts' TANPA allow-same-origin saat HTML5 MPI dimuat", () => {
    const ws = createWorkspaceM6(true);
    const html = renderToStaticMarkup(
      <MpiStudioModule workspace={ws} onChangeRpmList={() => {}} initialLeftTab="html" />
    );

    expect(html).toContain("<iframe");
    expect(html).toContain('sandbox="allow-scripts"');
    expect(html).not.toContain("allow-same-origin");
    expect(html).toContain("Offline-Ready (Zero CDN)");
  });

  it("injectPidTouchSimulator menyuntikkan harness nonaktif :hover dan overlay 64×64px hanya saat diaktifkan", () => {
    const sample = "<!DOCTYPE html><html><body><button>OK</button></body></html>";
    expect(injectPidTouchSimulator(sample, false)).toBe(sample);

    const injected = injectPidTouchSimulator(sample, true);
    expect(injected).toContain("pid-touch-sim");
    expect(injected).toContain(":hover");
    expect(injected).toContain("pid-touch-overlay-root");
    expect(injected).toContain("PID_TOUCH_AUDIT");
  });

  it("CSS Modul 6 mematuhi penuh Piagam Anti-AI-Slop dan mengunci rasio stage 16:9", () => {
    expect(m6Css).toContain("aspect-ratio: 16 / 9");
    expect(m6Css).not.toMatch(/linear-gradient/i);
    expect(m6Css).not.toMatch(/backdrop-filter/i);
    expect(m6Css).not.toMatch(/box-shadow\s*:\s*0\s+[1-9]/i);
  });
});
