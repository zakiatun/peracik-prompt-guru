import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import {
  createDefaultWorkspaceState,
  loadSavedWorkspace,
  saveWorkspace,
} from "../services/workspaceStorage";
import { RpmEditorModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const m5Css = fs.readFileSync(
  path.join(ROOT_DIR, "src/ui/modules/m5/RpmEditorModule.css"),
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
    catatan_sumber: "Transparansi sumber asesmen Lampiran II.",
    sumber_eksplisit_pdf: [],
    pemetaan_asesmen_per_elemen: {
      sifat: "Turunan",
      daftar: [],
    },
  },
};

function createReadyM5Workspace(): TeacherWorkspaceState {
  const base = createDefaultWorkspaceState();
  const sem1Quota = base.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
  const sem2Quota = base.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
  const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.1", "4.2"], sem1Quota, sem2Quota);
  const wsWithTp: TeacherWorkspaceState = {
    ...base,
    bskapSnapshot: MOCK_SNAPSHOT,
    tp_atp: tpList,
  };
  const firstRpm = createDeterministicRpmForTp(tpList[0], wsWithTp);
  return {
    ...wsWithTp,
    rpm_list: [firstRpm],
  };
}

describe("Milestone M5 — Modul 5 UI (Editor RPM + Lampiran LKPD & Rubrik)", () => {
  it("merender Document-First Split Editor dengan 4 bagian inti RPM, 3 prinsip Mindful/Meaningful/Joyful, sintaks Memahami->Mengaplikasi->Merefleksi, dan tombol Salin Prompt RPM", () => {
    const ws = createReadyM5Workspace();
    const html = renderToStaticMarkup(
      <RpmEditorModule workspace={ws} onChangeRpmList={() => {}} initialViewMode="all" />
    );

    // Outline kiri & tombol aksi utama
    expect(html).toContain("Salin Prompt RPM");
    expect(html).toContain("Generate Draft");
    expect(html).toContain("Outline Dokumen");

    // 4 Bagian Inti RPM + CP verbatim
    expect(html).toContain("Bagian I — Identifikasi");
    expect(html).toContain("Bagian II — Desain Pembelajaran");
    expect(html).toContain("Verbatim KepKa BSKAP 046/2025");
    expect(html).toContain("Membaca, menulis, dan membandingkan bilangan bulat.");
    expect(html).toContain(
      "Bagian III — Pengalaman Belajar (Memahami → Mengaplikasi → Merefleksi)"
    );
    expect(html).toContain("Bagian IV — Asesmen Pembelajaran (Awal • Proses • Akhir)");

    // Penandaan eksplisit 3 Prinsip Pembelajaran Mendalam & Sintaks
    expect(html).toContain("Berkesadaran (Mindful)");
    expect(html).toContain("Bermakna (Meaningful)");
    expect(html).toContain("Menggembirakan (Joyful)");
    expect(html).toContain("Sintaks: Memahami");
    expect(html).toContain("Sintaks: Mengaplikasi");
    expect(html).toContain("Sintaks: Merefleksi");

    // Asesmen Awal - Proses - Akhir
    expect(html).toContain("1. Asesmen pada Awal Pembelajaran");
    expect(html).toContain("2. Asesmen pada Proses Pembelajaran");
    expect(html).toContain("3. Asesmen pada Akhir Pembelajaran");
    expect(html).toContain("Transparansi sumber asesmen Lampiran II.");
  });

  it("merender Lampiran 1 LKPD sinkron 1-on-1 per tahap kegiatan dan Lampiran 2 Rubrik 4 Tingkat & Soal terikat KKTP", () => {
    const ws = createReadyM5Workspace();

    const htmlLkpd = renderToStaticMarkup(
      <RpmEditorModule workspace={ws} onChangeRpmList={() => {}} initialViewMode="lkpd" />
    );
    expect(htmlLkpd).toContain("Lampiran 1 — Lembar Kerja Peserta Didik (LKPD Sinkron 1-on-1)");
    expect(htmlLkpd).toContain("Aktivitas 1 — Zona Memahami");
    expect(htmlLkpd).toContain("Aktivitas 2 — Zona Mengaplikasi");
    expect(htmlLkpd).toContain("Aktivitas 3 — Zona Merefleksi");
    expect(htmlLkpd).toContain("step_memahami");
    expect(htmlLkpd).toContain("step_mengaplikasi");
    expect(htmlLkpd).toContain("step_merefleksi");
    expect(htmlLkpd).toContain("Diferensiasi — Jalur Dasar (Scaffolding)");
    expect(htmlLkpd).toContain("Diferensiasi — Jalur Tantangan (Pengayaan)");

    const htmlRubrik = renderToStaticMarkup(
      <RpmEditorModule workspace={ws} onChangeRpmList={() => {}} initialViewMode="rubrik" />
    );
    expect(htmlRubrik).toContain(
      "Lampiran 2 — Rubrik Penilaian 4 Tingkat &amp; Instrumen Soal (Terikat KKTP)"
    );
    expect(htmlRubrik).toContain("Tersambung ke KKTP");
    expect(htmlRubrik).toContain("pill--rose");
    expect(htmlRubrik).toContain("Baru Berkembang");
    expect(htmlRubrik).toContain("pill--apricot");
    expect(htmlRubrik).toContain("Layak");
    expect(htmlRubrik).toContain("pill--emerald");
    expect(htmlRubrik).toContain("Cakap");
    expect(htmlRubrik).toContain("pill--violet");
    expect(htmlRubrik).toContain("Mahir");
    expect(htmlRubrik).toContain("Butir Soal #1");
    expect(htmlRubrik).toContain("L3 — Penalaran (HOTS)");
    expect(htmlRubrik).toContain("Lembar Observasi Dimensi Profil Lulusan");

    const htmlPrompt = renderToStaticMarkup(
      <RpmEditorModule workspace={ws} onChangeRpmList={() => {}} initialViewMode="prompt" />
    );
    expect(htmlPrompt).toContain("Inspektor Prompt RPM Deterministik (buildRpmPrompt.ts)");
    expect(htmlPrompt).toContain("RUJUKAN CP RESMI VERBATIM");
  });

  it("menyimpan dan memuat ulang rpm_list secara otomatis pada TeacherWorkspaceState (localStorage)", () => {
    const ws = createReadyM5Workspace();
    const store = new Map<string, string>();
    const fakeWindow = {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    };
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = fakeWindow;
    try {
      saveWorkspace(ws);
      const loaded = loadSavedWorkspace();
      expect(loaded).not.toBeNull();
      expect(loaded?.rpm_list).toHaveLength(1);
      expect(loaded?.rpm_list[0].rpm_id).toBe(ws.rpm_list[0].rpm_id);
      expect(loaded?.rpm_list[0].lampiran_lkpd.zona_memahami.linked_step_id).toBe("step_memahami");
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });

  it("mematuhi tata letak DESIGN.md 5.5 (252px outline : max-width 840px), warna pil 3 Prinsip PM, dan Piagam Anti-AI-Slop", () => {
    expect(m5Css).toContain("252px");
    expect(m5Css).toContain("840px");
    expect(m5Css).toContain("#EDE9F5");
    expect(m5Css).toContain("#3C2888");
    expect(m5Css).toContain("#CBE8DB");
    expect(m5Css).toContain("#156148");
    expect(m5Css).toContain("#F3E1D2");
    expect(m5Css).toContain("#974716");
    expect(m5Css).toContain("tabular-nums");
    expect(m5Css).not.toMatch(/linear-gradient/i);
    expect(m5Css).not.toMatch(/backdrop-filter/i);
  });
});
