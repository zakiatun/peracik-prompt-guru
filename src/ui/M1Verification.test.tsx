import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BskapIndex, BskapModuleJson } from "../domain/types";
import { getCatalogSubjectsForLampiran } from "../services/bskapLoader";
import { AppShell } from "./shell";
import { BskapCatalogModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const DATA_DIR = path.join(ROOT_DIR, "data/bskap-2025");

function readJson<T>(relPath: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, relPath), "utf-8")) as T;
}

describe("Milestone M1 — AppShell, Tokens CSS & Modul 2 Katalog BSKAP 2025", () => {
  const indexData = readJson<BskapIndex>("index.json");
  const mtkFaseD = readJson<BskapModuleJson>("lampiran-2-sd-smp-sma/matematika_fase_d.json");
  const mtkFaseE = readJson<BskapModuleJson>("lampiran-2-sd-smp-sma/matematika_fase_e.json");

  it("mematuhi penuh tokens.css dan ukuran komponen DESIGN.md (248px/64px, #F85E06, 56px, #EDE9F5)", () => {
    const tokensCss = fs.readFileSync(path.join(ROOT_DIR, "src/ui/tokens.css"), "utf-8");
    const shellCss = fs.readFileSync(path.join(ROOT_DIR, "src/ui/shell/AppShell.css"), "utf-8");

    expect(tokensCss).toContain("--bg-canvas: #F3F3F3;");
    expect(tokensCss).toContain("--bg-surface: #F9F9F9;");
    expect(tokensCss).toContain("--border-hairline: #EAEAEA;");
    expect(tokensCss).toContain("--accent-terracotta: #F85E06;");
    expect(tokensCss).toContain("--accent-violet-cta: #7B5CE0;");
    expect(tokensCss).toContain("--accent-violet-surface: #EDE9F5;");
    expect(tokensCss).toContain("--semantic-emerald-bg: #CBE8DB;");
    expect(tokensCss).toContain("--semantic-emerald-text: #156148;");
    expect(tokensCss).toContain("--accent-violet-pill-bg: #DCD8ED;");
    expect(tokensCss).toContain("--accent-violet-pill-text: #3C2888;");
    expect(tokensCss).toContain("font-variant-numeric: tabular-nums;");

    expect(shellCss).toContain("width: 248px;");
    expect(shellCss).toContain("width: 64px;");
    expect(shellCss).toContain("min-height: 56px;");
    expect(shellCss).toContain("min-height: 40px;");
  });

  it("merender AppShell lengkap dengan Context Switcher, langkah 1–6 ber-status, Header, dan Inline Banner", () => {
    const l2Options = getCatalogSubjectsForLampiran(indexData, "Lampiran II");
    const mathOpt = l2Options.find((o) => o.subject.kode_mapel === "IV.1")!;

    const html = renderToStaticMarkup(
      <AppShell
        activeStep="m2"
        onSelectStep={() => {}}
        stepStatuses={{
          m1: "pending",
          m2: "done",
          m3: "pending",
          m4: "pending",
          m5: "pending",
          m6: "pending",
        }}
        contextSummary={{
          badgeChar: "M",
          title: "Matematika • Fase D",
          subtitle: "Lampiran II • VII-A • 2025/2026",
        }}
        pageTitle="Katalog Kurikulum BSKAP 2025"
        breadcrumb="Langkah 2 dari 6 • Lampiran II • Matematika (Fase D)"
        banner={{
          message: "Snapshot Verbatim Terkunci: Matematika (Fase D)",
          actionLabel: "Pratinjau Langkah 1 (M2)",
          onAction: () => {},
        }}
      >
        <BskapCatalogModule
          index={indexData}
          subjectOptions={l2Options}
          selection={{
            lampiranKode: "Lampiran II",
            subjectOptionId: mathOpt.id,
            filePath: "lampiran-2-sd-smp-sma/matematika_fase_d.json",
            isCrossReferenced: false,
            crossRefReason: null,
          }}
          onChangeLampiran={() => {}}
          onChangeSubject={() => {}}
          onChangeFase={() => {}}
          snapshot={mtkFaseD}
          loading={false}
          loadError={null}
          lastLoadMeta={{ fromCache: false, durationMs: 12.4 }}
          selectedElementCodes={["4.1", "4.2", "4.3", "4.4", "4.5"]}
          onToggleElementCode={() => {}}
          onToggleAllElements={() => {}}
        />
      </AppShell>
    );

    // AppShell structure checks
    expect(html).toContain("Matematika • Fase D");
    expect(html).toContain("1. Kalender &amp; Minggu Efektif");
    expect(html).toContain("2. Katalog BSKAP 2025");
    expect(html).toContain("3. Penyusun CP → TP → ATP");
    expect(html).toContain("4. Prota, Promes &amp; KKTP");
    expect(html).toContain("5. Editor RPM, LKPD &amp; Rubrik");
    expect(html).toContain("6. Studio MPI (PID / IFP 16:9)");
    expect(html).toContain("Snapshot Verbatim Terkunci: Matematika (Fase D)");

    // Modul 2 Split Master-Detail & 3-Tab Segmented Control checks
    expect(html).toContain("1. Jenjang / Lampiran");
    expect(html).toContain("2. Mata Pelajaran");
    expect(html).toContain("3. Fase");
    expect(html).toContain("4.1.");
    expect(html).toContain("Bilangan");
    expect(html).toContain("4.2.");
    expect(html).toContain("Aljabar");
    expect(html).toContain("CP Resmi");
    expect(html).toContain("Pembelajaran Mendalam");
    expect(html).toContain("Indikator Asesmen");
    expect(html).toContain("Verbatim KepKa BSKAP 046/2025");
    // Verbatim element 4.1 Bilangan text
    expect(html).toContain("termasuk berkaitan dengan literasi finansial");
  });

  it("merender indikator Rujukan Lintas Lampiran (Lampiran III -> Lampiran II) secara transparan", () => {
    const l3Options = getCatalogSubjectsForLampiran(indexData, "Lampiran III");
    const smkMathXref = l3Options.find(
      (o) => o.isCrossReferenced && o.subject.kode_mapel === "IV.1"
    )!;

    const html = renderToStaticMarkup(
      <BskapCatalogModule
        index={indexData}
        subjectOptions={l3Options}
        selection={{
          lampiranKode: "Lampiran III",
          subjectOptionId: smkMathXref.id,
          filePath: "lampiran-2-sd-smp-sma/matematika_fase_e.json",
          isCrossReferenced: true,
          crossRefReason: smkMathXref.crossRefReason,
        }}
        onChangeLampiran={() => {}}
        onChangeSubject={() => {}}
        onChangeFase={() => {}}
        snapshot={mtkFaseE}
        loading={false}
        loadError={null}
        lastLoadMeta={{ fromCache: true, durationMs: 0 }}
        selectedElementCodes={mtkFaseE.cp.capaian_pembelajaran_fase.elemen.map((e) => e.kode)}
        onToggleElementCode={() => {}}
        onToggleAllElements={() => {}}
      />
    );

    expect(html).toContain("Rujukan Lampiran II");
    expect(html).toContain("Dialihkan Otomatis: Lampiran III → Lampiran II");
    expect(html).toContain("/data/bskap-2025/lampiran-2-sd-smp-sma/matematika_fase_e.json");
    expect(html).toContain("Baca Ketentuan I. UMUM");
  });
});
