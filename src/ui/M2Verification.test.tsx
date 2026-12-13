import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { withCalendarAnalysis } from "../domain/calendarEngine";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { CalendarModule } from "./modules";

const ROOT_DIR = path.resolve(__dirname, "../..");
const m1Css = fs.readFileSync(path.join(ROOT_DIR, "src/ui/modules/m1/CalendarModule.css"), "utf-8");
const tokensCss = fs.readFileSync(path.join(ROOT_DIR, "src/ui/tokens.css"), "utf-8");

describe("Milestone M2 — Modul 1 UI (DESIGN.md 5.1 & Piagam Anti-AI-Slop)", () => {
  const profil = createDefaultWorkspaceState().profil_dan_kalender;
  const html = renderToStaticMarkup(<CalendarModule profil={profil} onChange={() => {}} />);

  it("tata letak asimetris 42% : 58% dengan jarak 12px", () => {
    expect(m1Css).toMatch(/grid-template-columns:\s*minmax\(0,\s*42fr\)\s*minmax\(0,\s*58fr\)/);
    expect(m1Css).toMatch(/\.m1-root\s*\{[^}]*gap:\s*12px/);
  });

  it("merender seluruh kontrol panel kiri: identitas, 5/6 hari, jadwal Senin–Sabtu, semester, agenda", () => {
    expect(html).toContain("Nama Sekolah");
    expect(html).toContain("5 Hari");
    expect(html).toContain("6 Hari");
    for (const hari of ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"]) {
      expect(html).toContain(`Ajar pada hari ${hari}`);
    }
    expect(html).toContain("Semester 1 (Ganjil)");
    expect(html).toContain("Semester 2 (Genap)");
    expect(html).toContain("Agenda Non-KBM");
    expect(html).toContain("pill--rose"); // libur
    expect(html).toContain("pill--apricot"); // STS/SAS/dll.
  });

  it("pola 5 hari mengunci baris Sabtu; pola 6 hari membukanya", () => {
    const toggleAttrs = (markup: string) =>
      markup.split("Ajar pada hari Sabtu")[1].split('class="m1-toggle')[0];
    expect(toggleAttrs(html)).toContain("disabled");
    const html6 = renderToStaticMarkup(
      <CalendarModule profil={{ ...profil, hari_belajar: 6 }} onChange={() => {}} />
    );
    expect(toggleAttrs(html6)).not.toContain("disabled");
  });

  it("panel kanan: strip 3 metrik, progress bar tersegmen & tabel 7 kolom ber-tabular-nums", () => {
    expect(html).toContain("Minggu Efektif");
    expect(html).toContain("Pertemuan Efektif Mapel");
    expect(html).toContain("Total JP Efektif (Bersih)");
    expect(html.match(/class="m1-metric"/g)).toHaveLength(3);
    expect(html).toContain("m1-bar__tick--efektif");
    expect(html).toContain("m1-bar__tick--tidak_efektif");
    for (const kolom of [
      "Bulan",
      "Jml Minggu",
      "Tidak Efektif",
      "Minggu Efektif",
      "Pertemuan Mapel",
      "Total JP",
      "Keterangan",
    ]) {
      expect(html).toContain(kolom);
    }
    expect(html).toContain("Juli 2025");
    expect(html).toContain("tabular-nums");
    const s1 = profil.analisis_minggu_efektif.semester_1;
    expect(html).toContain(`<b class="tabular-nums">${s1.minggu_efektif}</b>`);
    expect(html).toContain(`<b class="tabular-nums">${s1.total_jp_efektif}</b>`);
  });

  it("angka UI sama persis dengan state hasil withCalendarAnalysis (sumber tunggal Modul 3 & 4)", () => {
    const ubah = withCalendarAnalysis({
      ...profil,
      jadwal_mingguan: [{ hari: "Selasa", jp: 4 }],
    });
    const out = renderToStaticMarkup(<CalendarModule profil={ubah} onChange={() => {}} />);
    expect(out).toContain(
      `<b class="tabular-nums">${ubah.analisis_minggu_efektif.semester_1.total_jp_efektif}</b>`
    );
    expect(ubah.analisis_minggu_efektif.semester_1.total_jp_efektif).not.toBe(
      profil.analisis_minggu_efektif.semester_1.total_jp_efektif
    );
  });

  it("CSS Modul 1 bebas gradasi, glow, glassmorphism, & bayangan tebal", () => {
    expect(m1Css).not.toMatch(/gradient/i);
    expect(m1Css).not.toMatch(/backdrop-filter|filter:\s*blur|text-shadow/i);
    expect(m1Css).not.toMatch(/box-shadow:\s*(?!none)/i);
  });

  it("seluruh warna HEX di CSS Modul 1 berasal dari tokens.css / DESIGN.md", () => {
    const allowed = new Set(
      (tokensCss.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((h) => h.toUpperCase())
    );
    allowed.add("#FFFFFF");
    const used = (m1Css.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).map((h) => h.toUpperCase());
    for (const hex of used) {
      expect(allowed.has(hex === "#FFF" ? "#FFFFFF" : hex)).toBe(true);
    }
  });
});
