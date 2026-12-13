import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  analyzeAcademicYear,
  filterTpByPeriode,
  getActiveSemesters,
  resolveLingkupPeriode,
} from "../domain/calendarEngine";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { autoDistributePromesSemester, buildPromesMatrix } from "../domain/protaPromesEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, LingkupPeriode, TeacherWorkspaceState } from "../domain/types";
import { buildDocxBlob } from "../exporters/exportDocx";
import { buildExportDocument, collectJpWarnings } from "../exporters/exportModel";
import { buildPdfPrintDocument } from "../exporters/exportPdf";
import { createDefaultWorkspaceState, normalizeWorkspace } from "../services/workspaceStorage";
import {
  CalendarModule,
  MpiStudioModule,
  ProtaPromesKktpModule,
  RpmEditorModule,
  TpAtpModule,
} from "./modules";
import { ExportMenu } from "./shell";

const ROOT_DIR = path.resolve(__dirname, "../..");

function buildWorkspaceWithPeriode(lingkup: LingkupPeriode): TeacherWorkspaceState {
  const mtkPath = path.join(ROOT_DIR, "data/bskap-2025/lampiran-2-sd-smp-sma/matematika_fase_d.json");
  const snapshot = JSON.parse(fs.readFileSync(mtkPath, "utf-8")) as BskapModuleJson;
  const base = createDefaultWorkspaceState();
  const k = base.profil_dan_kalender.analisis_minggu_efektif;
  const allElementCodes = snapshot.cp.capaian_pembelajaran_fase.elemen.map((e) => e.kode);
  const tpAtp = deriveInitialTpFromSnapshot(
    snapshot,
    allElementCodes,
    k.semester_1.total_jp_efektif,
    k.semester_2.total_jp_efektif
  );
  const year = analyzeAcademicYear(base.profil_dan_kalender);
  const m1 = buildPromesMatrix(year.semester1);
  const m2 = buildPromesMatrix(year.semester2);
  let dist = autoDistributePromesSemester(tpAtp, m1, 1, []);
  dist = autoDistributePromesSemester(tpAtp, m2, 2, dist);

  const wsPreRpm: TeacherWorkspaceState = {
    ...base,
    bskapSnapshot: snapshot,
    profil_dan_kalender: {
      ...base.profil_dan_kalender,
      lingkup_periode: lingkup,
    },
    tp_atp: tpAtp,
    prota_promes: { distribusi_mingguan: dist },
    rpm_list: [],
  };

  const firstSem1Tp = tpAtp.find((t) => t.semester === 1)!;
  const firstSem2Tp = tpAtp.find((t) => t.semester === 2)!;
  const rpmSem1 = createDeterministicRpmForTp(firstSem1Tp, wsPreRpm);
  const rpmSem2 = createDeterministicRpmForTp(firstSem2Tp, wsPreRpm);

  return {
    ...wsPreRpm,
    rpm_list: [rpmSem1, rpmSem2],
  };
}

describe("Fitur Lingkup Periode Penyusunan (Semester 1 | Semester 2 | 1 Tahun Penuh)", () => {
  it("1. Helper deterministik & normalisasi workspace bersifat backward-compatible", () => {
    expect(resolveLingkupPeriode(undefined)).toBe("tahunan");
    expect(resolveLingkupPeriode("semester_1")).toBe("semester_1");
    expect(resolveLingkupPeriode("semester_2")).toBe("semester_2");
    expect(getActiveSemesters("semester_1")).toEqual([1]);
    expect(getActiveSemesters("semester_2")).toEqual([2]);
    expect(getActiveSemesters("tahunan")).toEqual([1, 2]);

    const legacy = createDefaultWorkspaceState();
    delete legacy.profil_dan_kalender.lingkup_periode;
    const normalized = normalizeWorkspace(legacy);
    expect(normalized?.profil_dan_kalender.lingkup_periode).toBe("tahunan");
  });

  it("2. Modul 1 hanya menampilkan input rentang, progress bar, & rincian bulanan untuk periode terpilih tanpa menghapus data semester lain", () => {
    const wsSem1 = buildWorkspaceWithPeriode("semester_1");
    // Data Semester 2 tetap tersimpan utuh di state
    expect(wsSem1.profil_dan_kalender.semester_2.mulai).toBe("2026-01-05");
    expect(wsSem1.profil_dan_kalender.jp_cadangan.semester_2).toBe(4);

    const htmlSem1 = renderToStaticMarkup(
      <CalendarModule profil={wsSem1.profil_dan_kalender} onChange={() => {}} />
    );
    expect(htmlSem1).toContain("Lingkup Periode Penyusunan");
    expect(htmlSem1).toContain("<legend class=\"m1-legend\">Semester 1 (Ganjil)</legend>");
    expect(htmlSem1).not.toContain("<legend class=\"m1-legend\">Semester 2 (Genap)</legend>");
    expect(htmlSem1).toContain("Total Semester 1");
    expect(htmlSem1).not.toContain("Total Semester 2");
    expect(htmlSem1).toContain("Sem 1");
    expect(htmlSem1).not.toContain(">Sem 2<");

    const wsSem2 = buildWorkspaceWithPeriode("semester_2");
    const htmlSem2 = renderToStaticMarkup(
      <CalendarModule profil={wsSem2.profil_dan_kalender} onChange={() => {}} />
    );
    expect(htmlSem2).toContain("<legend class=\"m1-legend\">Semester 2 (Genap)</legend>");
    expect(htmlSem2).not.toContain("<legend class=\"m1-legend\">Semester 1 (Ganjil)</legend>");
    expect(htmlSem2).toContain("Total Semester 2");
    expect(htmlSem2).toContain("Januari 2026");
    expect(htmlSem2).not.toContain("Juli 2025");
  });

  it("3. Modul 3 Sticky JP Budget Meter & daftar TP fokus ke periode terpilih", () => {
    const wsSem1 = buildWorkspaceWithPeriode("semester_1");
    const sem1Tps = filterTpByPeriode(wsSem1.tp_atp, "semester_1");
    const sem2Tps = filterTpByPeriode(wsSem1.tp_atp, "semester_2");
    expect(sem1Tps.length).toBeGreaterThan(0);
    expect(sem2Tps.length).toBeGreaterThan(0);

    const html = renderToStaticMarkup(
      <TpAtpModule
        workspace={wsSem1}
        selectedElementCodes={[]}
        onChangeTpAtp={() => {}}
      />
    );
    expect(html).toContain("Semester 1 (Ganjil)");
    expect(html).not.toContain("Semester 2 (Genap)");
    expect(html).toContain("Fokus: Semester 1 (Ganjil)");
    expect(html).toContain(sem1Tps[0].kode_tp);
    expect(html).not.toContain(sem2Tps[0].kode_tp);
  });

  it("4. Modul 4 Prota, Promes & KKTP menyesuaikan semester aktif", () => {
    const wsSem2 = buildWorkspaceWithPeriode("semester_2");
    const htmlProta = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={wsSem2}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="prota"
      />
    );
    expect(htmlProta).toContain("Program Tahunan — Semester 2 (Genap)");
    expect(htmlProta).not.toContain("Program Tahunan — Semester 1 (Ganjil)");

    const htmlPromes = renderToStaticMarkup(
      <ProtaPromesKktpModule
        workspace={wsSem2}
        onChangeTpAtp={() => {}}
        onChangePromesDistribusi={() => {}}
        initialTab="promes"
      />
    );
    expect(htmlPromes).toContain("Jan 2026");
    expect(htmlPromes).not.toContain("Jul 2025");
  });

  it("5. Modul 5 & Modul 6 memfilter pemilih TP otomatis mengikuti periode aktif dengan label jelas", () => {
    const wsSem1 = buildWorkspaceWithPeriode("semester_1");
    const sem1Tp = wsSem1.tp_atp.find((t) => t.semester === 1)!;
    const sem2Tp = wsSem1.tp_atp.find((t) => t.semester === 2)!;

    const htmlM5 = renderToStaticMarkup(
      <RpmEditorModule workspace={wsSem1} onChangeRpmList={() => {}} />
    );
    expect(htmlM5).toContain("Semester 1 (Ganjil)");
    expect(htmlM5).toContain(sem1Tp.kode_tp);
    expect(htmlM5).not.toContain(sem2Tp.kode_tp);

    const htmlM6 = renderToStaticMarkup(
      <MpiStudioModule workspace={wsSem1} onChangeRpmList={() => {}} />
    );
    expect(htmlM6).toContain("Semester 1 (Ganjil)");
    expect(htmlM6).toContain(sem1Tp.kode_tp);
    expect(htmlM6).not.toContain(sem2Tp.kode_tp);
  });

  it("6. Ekspor M7 (DOCX, PDF, validasi JP, & ExportMenu) mengikuti periode aktif", async () => {
    const wsSem1 = buildWorkspaceWithPeriode("semester_1");
    const sem1Tp = wsSem1.tp_atp.find((t) => t.semester === 1)!;
    const sem2Tp = wsSem1.tp_atp.find((t) => t.semester === 2)!;

    // Buat Semester 2 over-budget; karena lingkup = semester_1, peringatan JP harus tetap kosong
    const wsSem2Over: TeacherWorkspaceState = {
      ...wsSem1,
      tp_atp: wsSem1.tp_atp.map((tp) =>
        tp.kode_tp === sem2Tp.kode_tp ? { ...tp, alokasi_jp: tp.alokasi_jp + 25 } : tp
      ),
    };
    expect(collectJpWarnings(wsSem2Over)).toHaveLength(0);

    const doc = buildExportDocument(wsSem1, "bundle");
    expect(doc.kop.lingkupPeriode).toBe("Semester 1 (Ganjil)");
    expect(doc.sections.some((s) => s.id === "m4-promes-1")).toBe(true);
    expect(doc.sections.some((s) => s.id === "m4-promes-2")).toBe(false);
    expect(doc.sections.some((s) => s.id === `m5-rpm_${sem1Tp.kode_tp.toLowerCase().replace(/[^a-z0-9]+/g, "_")}` || s.title === `RPM ${sem1Tp.kode_tp}`)).toBe(true);
    expect(doc.sections.some((s) => s.title === `RPM ${sem2Tp.kode_tp}`)).toBe(false);

    const docx = await buildDocxBlob(wsSem1, "bundle");
    expect(docx.filename).toBe("Perangkat_Matematika_Fase_D_Bundel_Lengkap_Semester_1.docx");
    expect(docx.warnings).toHaveLength(0);

    const pdf = buildPdfPrintDocument(wsSem1, "bundle");
    expect(pdf.filename).toBe("Perangkat_Matematika_Fase_D_Bundel_Lengkap_Semester_1.pdf");
    expect(pdf.html).toContain("Semester 1 (Ganjil)");
    expect(pdf.html).toContain("m4-promes-1");
    expect(pdf.html).not.toContain("m4-promes-2");

    const menuHtml = renderToStaticMarkup(
      <ExportMenu
        workspace={wsSem1}
        activeStep="m4"
        selectedElementCodes={[]}
        onNavigateStep={() => {}}
        onImportWorkspace={() => {}}
      />
    );
    expect(menuHtml).toContain("Ekspor ▾");
  });
});
