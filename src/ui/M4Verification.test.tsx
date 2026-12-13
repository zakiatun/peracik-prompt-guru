import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { analyzeAcademicYear } from "../domain/calendarEngine";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { autoDistributePromesSemester, buildPromesMatrix } from "../domain/protaPromesEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { ProtaPromesKktpModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const m4Css = fs.readFileSync(
  path.join(ROOT_DIR, "src/ui/modules/m4/ProtaPromesKktpModule.css"),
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

function createReadyWorkspace(): TeacherWorkspaceState {
  const base = createDefaultWorkspaceState();
  const sem1Quota = base.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
  const sem2Quota = base.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
  const tpList = deriveInitialTpFromSnapshot(MOCK_SNAPSHOT, ["4.1", "4.2"], sem1Quota, sem2Quota);
  const year = analyzeAcademicYear(base.profil_dan_kalender);
  const matrix1 = buildPromesMatrix(year.semester1);
  const dist = autoDistributePromesSemester(tpList, matrix1, 1, []);
  return {
    ...base,
    bskapSnapshot: MOCK_SNAPSHOT,
    tp_atp: tpList,
    prota_promes: {
      distribusi_mingguan: dist,
    },
  };
}

describe("Milestone M4 — Modul 4 UI (Prota, Promes & KKTP)", () => {
  it("merender Segmented Switch 3 tab (Prota | Promes | KKTP) dan tabel Prota yang konsisten dengan total JP Modul 3", () => {
    const ws = createReadyWorkspace();
    const sem1Total = ws.tp_atp.filter((t) => t.semester === 1).reduce((s, t) => s + t.alokasi_jp, 0);
    const sem2Total = ws.tp_atp.filter((t) => t.semester === 2).reduce((s, t) => s + t.alokasi_jp, 0);

    const html = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={ws}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="prota"
      />
    );

    expect(html).toContain("Program Tahunan (Prota)");
    expect(html).toContain("Program Semester (Promes)");
    expect(html).toContain("KKTP");
    expect(html).toContain("Program Tahunan — Semester 1 (Ganjil)");
    expect(html).toContain("Program Tahunan — Semester 2 (Genap)");
    expect(html).toContain(`${sem1Total} JP`);
    expect(html).toContain(`${sem2Total} JP`);
    expect(html).toContain("JP Sesuai (100%)");
    expect(html).toContain("tabular-nums");
  });

  it("merender matriks Promes bulan × minggu (1–5) dengan sel libur/STS/SAS/non-KBM terkunci non-editable", () => {
    const ws = createReadyWorkspace();
    const html = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={ws}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="promes"
        initialPromesSemester={1}
      />
    );

    expect(html).toContain("Auto-Distribusi JP");
    expect(html).toContain("Jul 2025");
    expect(html).toContain("Des 2025");
    expect(html).toContain("M1");
    expect(html).toContain("M5");
    expect(html).toContain('data-locked="true"');
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain("m4-promes-cell--locked-rose");
    expect(html).toContain("m4-promes-cell--locked-muted");
    expect(html).toContain("STS");
    expect(html).toContain("SAS");
    expect(html).toContain("m4-promes-input");
  });

  it("merender editor KKTP dengan 3 pendekatan resmi dan 4 pil semantik referensi (Baru Berkembang / Layak / Cakap / Mahir)", () => {
    const ws = createReadyWorkspace();

    // 1. Default: Rubrik 4 Tingkat
    const htmlRubrik = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={ws}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="kktp"
      />
    );
    expect(htmlRubrik).toContain("Deskripsi Kriteria");
    expect(htmlRubrik).toContain("Rubrik 4 Tingkat");
    expect(htmlRubrik).toContain("Interval Nilai");
    expect(htmlRubrik).toContain("pill--rose");
    expect(htmlRubrik).toContain("Baru Berkembang");
    expect(htmlRubrik).toContain("pill--apricot");
    expect(htmlRubrik).toContain("Layak");
    expect(htmlRubrik).toContain("pill--emerald");
    expect(htmlRubrik).toContain("Cakap");
    expect(htmlRubrik).toContain("pill--violet");
    expect(htmlRubrik).toContain("Mahir");

    // 2. Deskripsi Kriteria
    const wsDeskripsi: TeacherWorkspaceState = {
      ...ws,
      tp_atp: ws.tp_atp.map((tp, idx) =>
        idx === 0 ? { ...tp, kktp: { ...tp.kktp, model: "deskripsi_kriteria" } } : tp
      ),
    };
    const htmlDeskripsi = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={wsDeskripsi}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="kktp"
      />
    );
    expect(htmlDeskripsi).toContain("Memadai");
    expect(htmlDeskripsi).toContain("Belum Memadai");
    expect(htmlDeskripsi).toContain("+ Tambah Kriteria");

    // 3. Interval Nilai
    const wsInterval: TeacherWorkspaceState = {
      ...ws,
      tp_atp: ws.tp_atp.map((tp, idx) =>
        idx === 0 ? { ...tp, kktp: { ...tp.kktp, model: "interval_nilai" } } : tp
      ),
    };
    const htmlInterval = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={wsInterval}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="kktp"
      />
    );
    expect(htmlInterval).toContain("Rentang 0–100% Kontinu");
    expect(htmlInterval).toContain("Interval Nilai (%)");
    expect(htmlInterval).toContain("+ Tambah Rentang");
  });

  it("mematuhi Piagam Anti-AI-Slop & token warna terkunci DESIGN.md (#F2F2F2 / #FDECEC)", () => {
    expect(m4Css).toContain("#F2F2F2");
    expect(m4Css).toContain("#FDECEC");
    expect(m4Css).toContain("#B93842");
    expect(m4Css).not.toMatch(/linear-gradient/i);
    expect(m4Css).not.toMatch(/backdrop-filter/i);
  });
});
