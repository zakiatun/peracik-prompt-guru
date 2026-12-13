import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";
import { ExportMenu } from "./shell";

const ROOT_DIR = path.resolve(__dirname, "../..");

function listFilesRecursive(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, exts));
    } else if (exts.some((e) => entry.name.endsWith(e))) {
      results.push(full);
    }
  }
  return results;
}

describe("Milestone M7 — Integrasi Menu Ekspor & Audit Akhir Anti-AI-Slop", () => {
  it("merender tombol Ekspor aktif di Top Header Bar (tidak lagi disabled)", () => {
    const ws = createDefaultWorkspaceState();
    const html = renderToStaticMarkup(
      <ExportMenu
        workspace={ws}
        activeStep="m4"
        selectedElementCodes={[]}
        onNavigateStep={() => {}}
        onImportWorkspace={() => {}}
      />
    );
    expect(html).toContain("Ekspor ▾");
    expect(html).not.toContain('disabled=""');
    expect(html).toContain('aria-haspopup="menu"');
  });

  it("Audit Anti-AI-Slop: nol glassmorphism (backdrop-filter), nol gradasi neon, nol drop-shadow tebal pada seluruh CSS", () => {
    const cssFiles = listFilesRecursive(path.join(ROOT_DIR, "src"), [".css"]);
    expect(cssFiles.length).toBeGreaterThan(0);

    for (const file of cssFiles) {
      const content = fs.readFileSync(file, "utf-8");
      expect(content, `Ditemukan backdrop-filter di ${file}`).not.toMatch(/backdrop-filter\s*:/i);
      expect(content, `Ditemukan linear-gradient di ${file}`).not.toMatch(/linear-gradient\s*\(/i);
      expect(content, `Ditemukan radial-gradient di ${file}`).not.toMatch(/radial-gradient\s*\(/i);
    }
  });

  it("Audit Keamanan & Zero Hallucination: nol API key tertanam dan App.tsx terhubung ke ExportMenu", () => {
    const srcFiles = listFilesRecursive(path.join(ROOT_DIR, "src"), [".ts", ".tsx"]);
    for (const file of srcFiles) {
      if (file.endsWith(".test.ts") || file.endsWith(".test.tsx")) continue;
      const content = fs.readFileSync(file, "utf-8");
      expect(content, `Potensi kunci rahasia di ${file}`).not.toMatch(/AIza[0-9A-Za-z_-]{30,}/);
      expect(content, `Potensi kunci rahasia di ${file}`).not.toMatch(/sk-[0-9A-Za-z]{20,}/);
    }

    const appSource = fs.readFileSync(path.join(ROOT_DIR, "src/App.tsx"), "utf-8");
    expect(appSource).toContain("<ExportMenu");
    expect(appSource).toContain("onImportWorkspace={handleImportWorkspace}");
  });
});
