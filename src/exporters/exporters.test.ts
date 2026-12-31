import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { deriveInitialTpFromSnapshot } from "../domain/jpBudgetEngine";
import { autoDistributePromesSemester, buildPromesMatrix } from "../domain/protaPromesEngine";
import { analyzeAcademicYear } from "../domain/calendarEngine";
import { createDeterministicRpmForTp } from "../domain/rpmEngine";
import type { BskapModuleJson, TeacherWorkspaceState } from "../domain/types";
import { buildDemoMpiHtml } from "../prompts/buildMpiPidPrompt";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import {
  BACKUP_FORMAT,
  buildBackupEnvelope,
  getBackupFilename,
  parseBackup,
  serializeBackup,
} from "./backupJson";
import { copyPromptWithStats, estimatePromptStats, formatCopyNotice } from "./copyPrompt";
import { buildDocxBlob, getDocxExportFilename } from "./exportDocx";
import { buildExportDocument, collectJpWarnings } from "./exportModel";
import {
  exportMpiHtml,
  getMpiHtmlExportFilename,
  validateMpiHtmlForPid,
} from "./exportMpiHtml";
import { buildPdfPrintDocument, getPdfExportFilename } from "./exportPdf";

const ROOT_DIR = path.resolve(__dirname, "../..");

function createPopulatedWorkspace(): TeacherWorkspaceState {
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

  const wsWithTp: TeacherWorkspaceState = {
    ...base,
    bskapSnapshot: snapshot,
    tp_atp: tpAtp,
    prota_promes: { distribusi_mingguan: dist },
    rpm_list: [],
  };
  const firstTp = tpAtp[0];
  const rpm = createDeterministicRpmForTp(firstTp, wsWithTp);
  const wsFinal: TeacherWorkspaceState = {
    ...wsWithTp,
    rpm_list: [rpm],
  };
  const demoHtml = buildDemoMpiHtml(wsFinal, { kodeTp: firstTp.kode_tp });
  wsFinal.rpm_list[0] = {
    ...rpm,
    prompt_mpi_pid: {
      ...rpm.prompt_mpi_pid,
      generated_html_artifact: demoHtml,
    },
  };
  return wsFinal;
}

describe("Milestone M7 — Ekspor Multi-Format", () => {
  it("1. DOCX Exporter menghasilkan berkas .docx valid (ZIP PK header), kop sekolah, Promes Landscape, & peringatan JP lembut", async () => {
    const ws = createPopulatedWorkspace();
    const balancedWarnings = collectJpWarnings(ws);
    expect(balancedWarnings).toHaveLength(0);

    const model = buildExportDocument(ws, "bundle");
    expect(model.kop.namaSekolah).toBe(ws.profil_dan_kalender.nama_sekolah);
    expect(model.sections.some((s) => s.kind === "promes" && s.orientation === "landscape")).toBe(
      true
    );
    expect(model.sections.some((s) => s.id === "m1")).toBe(true);
    expect(model.sections.some((s) => s.id === "m4-prota")).toBe(true);
    expect(model.sections.some((s) => s.id === "m4-kktp")).toBe(true);
    expect(model.sections.some((s) => s.id.startsWith("m5-"))).toBe(true);

    // Pastikan CP verbatim (termasuk salah ketik asli SK) tidak diubah
    const allText = JSON.stringify(model);
    expect(allText).toContain("persaman linear dua variabel");

    const res = await buildDocxBlob(ws, "bundle");
    expect(res.filename).toBe(
      getDocxExportFilename("Matematika", "Fase D", "Bundel_Lengkap")
    );
    expect(res.filename).toBe("Perangkat_Matematika_Fase_D_Bundel_Lengkap.docx");
    expect(res.blob.size).toBeGreaterThan(2000);

    // Verifikasi header ZIP (PK\x03\x04) yang menandakan OOXML .docx valid
    const bytes = new Uint8Array(await res.blob.arrayBuffer());
    expect(bytes[0]).toBe(0x50); // P
    expect(bytes[1]).toBe(0x4b); // K
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    // Peringatan lembut saat Σ JP(TP) != Total JP Efektif
    const unbalancedWs: TeacherWorkspaceState = {
      ...ws,
      tp_atp: ws.tp_atp.map((tp, i) => (i === 0 ? { ...tp, alokasi_jp: tp.alokasi_jp + 10 } : tp)),
    };
    const softWarnings = collectJpWarnings(unbalancedWs);
    expect(softWarnings.length).toBeGreaterThan(0);
    expect(softWarnings[0]).toContain("Σ JP(TP)");
    const warnDocx = await buildDocxBlob(unbalancedWs, "m4");
    expect(warnDocx.warnings.length).toBeGreaterThan(0);
    expect(warnDocx.blob.size).toBeGreaterThan(2000);
  });

  it("2. PDF Exporter menghasilkan HTML cetak bersih tanpa sidebar/navigasi dan orientasi Landscape otomatis untuk Promes", () => {
    const ws = createPopulatedWorkspace();
    const pdf = buildPdfPrintDocument(ws, "bundle");

    expect(pdf.filename).toBe(getPdfExportFilename("Matematika", "Fase D", "Bundel_Lengkap"));
    expect(pdf.filename).toBe("Perangkat_Matematika_Fase_D_Bundel_Lengkap.pdf");
    expect(pdf.hasLandscapeSection).toBe(true);

    // Orientasi Landscape otomatis khusus Promes
    expect(pdf.html).toContain("@page promes { size: A4 landscape;");
    expect(pdf.html).toContain('class="sheet sheet--promes"');
    expect(pdf.html).toContain('data-orientation="landscape"');

    // Bersih dari elemen sidebar/navigasi aplikasi
    expect(pdf.html).not.toContain("app-sidebar");
    expect(pdf.html).not.toContain("app-header");
    expect(pdf.html).not.toContain("app-banner");

    // Memakai tabular-nums dan menjaga CP verbatim
    expect(pdf.html).toContain("font-variant-numeric: tabular-nums");
    expect(pdf.html).toContain("persaman linear dua variabel");

    // Modul 1 saja tidak butuh landscape
    const pdfM1 = buildPdfPrintDocument(ws, "m1");
    expect(pdfM1.hasLandscapeSection).toBe(false);
  });

  it("3. Copy Prompt stats/notice & ekspor/impor cadangan JSON TeacherWorkspaceState", async () => {
    const sample = "Prompt RPM Pembelajaran Mendalam untuk Matematika Fase D.";
    const stats = estimatePromptStats(sample);
    expect(stats.chars).toBe(sample.length);
    expect(stats.estimatedTokens).toBe(Math.ceil(sample.length / 4));

    const copyRes = await copyPromptWithStats(sample);
    expect(copyRes.chars).toBe(sample.length);
    expect(copyRes.estimatedTokens).toBe(stats.estimatedTokens);
    const okNotice = formatCopyNotice({ ...copyRes, copied: true }, "Prompt RPM");
    expect(okNotice).toContain("Prompt RPM tersalin ke Clipboard");
    expect(okNotice).toContain("token");

    // Backup JSON roundtrip
    const ws = createPopulatedWorkspace();
    const env = buildBackupEnvelope(ws, new Date("2026-12-14T00:00:00Z"));
    expect(env.format).toBe(BACKUP_FORMAT);
    expect(env.workspace.bskapSnapshot).toBeNull();
    expect(getBackupFilename(ws, new Date("2026-12-14T00:00:00Z"))).toBe(
      "Cadangan_Matematika_Fase_D_2026-12-14.json"
    );

    const rawJson = serializeBackup(ws);
    const parsed = parseBackup(rawJson);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.workspace.bskapSnapshot).toBeNull();
      expect(parsed.workspace.tp_atp.length).toBe(ws.tp_atp.length);
      expect(parsed.workspace.rpm_list.length).toBe(ws.rpm_list.length);
      expect(parsed.workspace.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif).toBe(
        ws.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif
      );
    }

    // Tolak JSON rusak / format tidak valid
    expect(parseBackup("{bukan json").ok).toBe(false);
    expect(parseBackup('{"foo":1}').ok).toBe(false);
    expect(
      parseBackup(JSON.stringify({ format: BACKUP_FORMAT, versi: 99, workspace: {} })).ok
    ).toBe(false);
  });

  it("4. MPI HTML5 Exporter & PID Pre-Export Validator (6 syarat wajib PID/IFP)", () => {
    const ws = createPopulatedWorkspace();
    const demoHtml = ws.rpm_list[0].prompt_mpi_pid.generated_html_artifact ?? "";
    const validRes = validateMpiHtmlForPid(demoHtml);

    expect(validRes.valid).toBe(true);
    expect(validRes.checks).toHaveLength(6);
    expect(validRes.warnings).toHaveLength(0);
    expect(getMpiHtmlExportFilename("Matematika", "Fase D", "MTK.D.4.1.1")).toBe(
      "MPI_Matematika_Fase_D_MTK.D.4.1.1.html"
    );

    // Uji masing-masing pelanggaran PID
    const badCdn = demoHtml.replace(
      "</head>",
      '<script src="https://cdn.example.com/lib.js"></script></head>'
    );
    expect(validateMpiHtmlForPid(badCdn).checks.find((c) => c.id === "zero_cdn")?.passed).toBe(
      false
    );

    const noViewport = demoHtml.replace(/<meta[^>]+viewport[^>]*>/i, "");
    expect(
      validateMpiHtmlForPid(noViewport).checks.find((c) => c.id === "meta_viewport")?.passed
    ).toBe(false);

    const hasTodo = `${demoHtml}\n<!-- TODO: lengkapi -->`;
    expect(validateMpiHtmlForPid(hasTodo).checks.find((c) => c.id === "no_todo")?.passed).toBe(
      false
    );

    const smallTouch = demoHtml.replace("min-height: 64px;", "min-height: 36px;");
    expect(
      validateMpiHtmlForPid(smallTouch).checks.find((c) => c.id === "touch_target_64px")?.passed
    ).toBe(false);

    const smallFont = demoHtml.replace("font-size: 24px;", "font-size: 14px;");
    expect(
      validateMpiHtmlForPid(smallFont).checks.find((c) => c.id === "font_min_24px")?.passed
    ).toBe(false);

    const hasScroll = demoHtml.replace("overflow: hidden;", "overflow-y: scroll;");
    expect(
      validateMpiHtmlForPid(hasScroll).checks.find((c) => c.id === "zero_vertical_overflow")?.passed
    ).toBe(false);

    // exportMpiHtml menolak unduh saat tidak valid tanpa forceDownload
    const blocked = exportMpiHtml(badCdn, {
      mapel: "Matematika",
      fase: "Fase D",
      kodeTp: "MTK.D.4.1.1",
    });
    expect(blocked.downloaded).toBe(false);
    expect(blocked.validation.valid).toBe(false);
  });

  it("5. Ekspor bundel PDF/DOCX menurunkan RPM deterministik untuk seluruh TP periode aktif meski rpm_list baru menyimpan 1 TP", () => {
    const base = createPopulatedWorkspace();
    const sem1Tps = base.tp_atp.filter((t) => t.semester === 1);
    expect(sem1Tps.length).toBeGreaterThan(1);

    const wsSem1: TeacherWorkspaceState = {
      ...base,
      profil_dan_kalender: {
        ...base.profil_dan_kalender,
        lingkup_periode: "semester_1",
      },
      // Simulasi kondisi nyata: baru TP pertama yang tersimpan di rpm_list
      rpm_list: [base.rpm_list[0]],
    };

    const doc = buildExportDocument(wsSem1, "bundle");
    const rpmSections = doc.sections.filter((s) => s.id.startsWith("m5-"));
    expect(rpmSections).toHaveLength(sem1Tps.length);
    for (const tp of sem1Tps) {
      expect(rpmSections.some((s) => s.title === `RPM ${tp.kode_tp}`)).toBe(true);
    }

    const pdf = buildPdfPrintDocument(wsSem1, "bundle");
    for (const tp of sem1Tps) {
      expect(pdf.html).toContain(`Rencana Pembelajaran Mendalam — ${tp.kode_tp}`);
    }
  });
});
