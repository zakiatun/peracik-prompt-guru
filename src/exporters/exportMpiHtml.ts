/**
 * Validator PID/IFP Pra-Unduh & eksportir Single-File HTML5 offline-ready (Milestone M7).
 *
 * Memeriksa 6 syarat wajib PID/IFP 16:9 sebelum berkas `.html` diunduh (PRD.md 4.6.B,
 * DESIGN.md 7.2, AGENT.md 4.4):
 * 1. Zero CDN (tanpa <script src>, <link href>, atau @import eksternal).
 * 2. Keberadaan <meta name="viewport">.
 * 3. Tidak ada placeholder `// TODO` (maupun `/* TODO` / `<!-- TODO`).
 * 4. Kepatuhan target sentuh >= 64×64px (+ kesiapan pointer/touch).
 * 5. Kepatuhan tipografi jarak jauh >= 24px.
 * 6. Zero vertical overflow (`100vh`/`100dvh` + `overflow: hidden`).
 */

import { downloadText } from "./download";
import { sanitizeFilenamePart } from "./exportModel";

export type PidCheckId =
  | "zero_cdn"
  | "meta_viewport"
  | "no_todo"
  | "touch_target_64px"
  | "font_min_24px"
  | "zero_vertical_overflow";

export interface PidValidationCheck {
  id: PidCheckId;
  label: string;
  passed: boolean;
  detail: string;
}

export interface PidValidationResult {
  valid: boolean;
  checks: PidValidationCheck[];
  warnings: string[];
}

export function getMpiHtmlExportFilename(mapel: string, fase: string, kodeTp: string): string {
  return `MPI_${sanitizeFilenamePart(mapel)}_${sanitizeFilenamePart(fase)}_${sanitizeFilenamePart(kodeTp)}.html`;
}

function extractStyleBlocks(html: string): string {
  const blocks: string[] = [];
  const regex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(html)) !== null) {
    blocks.push(match[1]);
  }
  return blocks.join("\n").replace(/\/\*[\s\S]*?\*\//g, "");
}

function checkZeroCdn(html: string): PidValidationCheck {
  const findings: string[] = [];
  if (/<script\b[^>]*\bsrc\s*=\s*["']\s*(?:https?:)?\/\//i.test(html)) {
    findings.push("<script src> eksternal");
  }
  if (/<link\b[^>]*\bhref\s*=\s*["']\s*(?:https?:)?\/\//i.test(html)) {
    findings.push("<link href> eksternal");
  }
  if (/@import\s+(?:url\(\s*)?["']?\s*(?:https?:)?\/\//i.test(html)) {
    findings.push("CSS @import eksternal");
  }
  const passed = findings.length === 0;
  return {
    id: "zero_cdn",
    label: "Zero CDN (Offline-Ready)",
    passed,
    detail: passed
      ? "Tidak ada skrip, stylesheet, atau @import eksternal."
      : `Ditemukan dependensi eksternal (${findings.join(", ")}) yang berisiko gagal saat offline di kelas.`,
  };
}

function checkMetaViewport(html: string): PidValidationCheck {
  const passed = /<meta\b[^>]*\bname\s*=\s*["']viewport["'][^>]*>/i.test(html);
  return {
    id: "meta_viewport",
    label: "Meta Viewport",
    passed,
    detail: passed
      ? "Tag <meta name=\"viewport\"> ditemukan."
      : "Tag <meta name=\"viewport\"> belum ditemukan.",
  };
}

function checkNoTodo(html: string): PidValidationCheck {
  const hasTodo = /(?:\/\/\s*TODO\b|\/\*\s*TODO\b|<!--\s*TODO\b)/i.test(html);
  return {
    id: "no_todo",
    label: "Bebas Placeholder // TODO",
    passed: !hasTodo,
    detail: !hasTodo
      ? "Tidak ditemukan komentar placeholder TODO di dalam kode."
      : "Ditemukan placeholder // TODO pada kode HTML/JS; lengkapi implementasi sebelum dipakai di kelas.",
  };
}

function checkTouchTarget64(html: string, css: string): PidValidationCheck {
  const sizeMatches = Array.from(
    css.matchAll(/(?:min-)?(?:width|height)\s*:\s*(\d+(?:\.\d+)?)px/gi)
  ).map((m) => Number(m[1]));

  const hasAtLeast64 = sizeMatches.some((n) => Number.isFinite(n) && n >= 64);

  // Periksa blok aturan khusus tombol interaktif (button, .touch-btn, .btn, [role="button"])
  const undersizedButtons: number[] = [];
  const ruleRegex = /([^{}]+)\{([^{}]+)\}/g;
  let rule: RegExpExecArray | null;
  while ((rule = ruleRegex.exec(css)) !== null) {
    const selector = rule[1];
    const body = rule[2];
    if (!/\b(?:button|touch-btn|quiz-opt|btn)\b|role\s*=\s*["']button["']/i.test(selector)) {
      continue;
    }
    const minW = body.match(/min-width\s*:\s*(\d+(?:\.\d+)?)px/i);
    const minH = body.match(/min-height\s*:\s*(\d+(?:\.\d+)?)px/i);
    const fixedH = body.match(/(?<!min-|max-|line-)height\s*:\s*(\d+(?:\.\d+)?)px/i);
    for (const m of [minW, minH, fixedH]) {
      if (m) {
        const val = Number(m[1]);
        if (Number.isFinite(val) && val > 0 && val < 64) {
          undersizedButtons.push(val);
        }
      }
    }
  }

  const hasPointerOrTouch =
    /\b(?:pointerdown|pointermove|pointerup|touch-action)\b/i.test(html);

  if (undersizedButtons.length > 0) {
    const smallest = Math.min(...undersizedButtons);
    return {
      id: "touch_target_64px",
      label: "Target Sentuh ≥ 64×64px",
      passed: false,
      detail: `Ditemukan aturan tombol dengan ukuran ${smallest}px (< 64px). Perbesar minimal 64×64px untuk layar sentuh PID/IFP.`,
    };
  }
  if (!hasAtLeast64) {
    return {
      id: "touch_target_64px",
      label: "Target Sentuh ≥ 64×64px",
      passed: false,
      detail: "Belum ditemukan deklarasi ukuran target sentuh minimal 64px (min-width/min-height ≥ 64px).",
    };
  }
  if (!hasPointerOrTouch) {
    return {
      id: "touch_target_64px",
      label: "Target Sentuh ≥ 64×64px",
      passed: false,
      detail: "Ukuran tombol ≥ 64px ditemukan, tetapi belum ada handler Pointer Events atau touch-action untuk layar sentuh.",
    };
  }
  return {
    id: "touch_target_64px",
    label: "Target Sentuh ≥ 64×64px",
    passed: true,
    detail: "Deklarasi target sentuh ≥ 64px dan dukungan Pointer Events/touch-action terdeteksi.",
  };
}

function checkFontMin24(css: string): PidValidationCheck {
  const foundSizes: number[] = [];
  const regex = /font-size\s*:\s*(?:clamp\(\s*(\d+(?:\.\d+)?)px|(\d+(?:\.\d+)?)px)/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(css)) !== null) {
    const raw = match[1] ?? match[2];
    const val = Number(raw);
    if (Number.isFinite(val)) foundSizes.push(val);
  }

  if (foundSizes.length === 0) {
    return {
      id: "font_min_24px",
      label: "Tipografi Jarak Jauh ≥ 24px",
      passed: false,
      detail: "Belum ditemukan deklarasi font-size ≥ 24px di stylesheet MPI.",
    };
  }

  const tooSmall = foundSizes.filter((n) => n < 24);
  if (tooSmall.length > 0) {
    const minVal = Math.min(...tooSmall);
    return {
      id: "font_min_24px",
      label: "Tipografi Jarak Jauh ≥ 24px",
      passed: false,
      detail: `Ditemukan font-size ${minVal}px (< 24px). Teks di layar PID/IFP wajib ≥ 24px agar terbaca dari bangku belakang.`,
    };
  }

  return {
    id: "font_min_24px",
    label: "Tipografi Jarak Jauh ≥ 24px",
    passed: true,
    detail: `Seluruh deklarasi font-size (${foundSizes.length} aturan) memenuhi minimal ≥ 24px.`,
  };
}

function checkZeroVerticalOverflow(css: string): PidValidationCheck {
  const hasViewportHeight = /(?:height\s*:\s*100(?:d?vh|%))/i.test(css);
  const hasOverflowHidden = /overflow(?:-y)?\s*:\s*hidden\b/i.test(css);
  const hasBodyScroll = /(?:html|body)[^{]*\{[^}]*overflow(?:-y)?\s*:\s*(?:scroll|auto)\b/i.test(css);

  if (hasBodyScroll) {
    return {
      id: "zero_vertical_overflow",
      label: "Zero Vertical Overflow (16:9)",
      passed: false,
      detail: "Terdeteksi overflow-y: scroll/auto pada html/body. Kunci ke 100vh dengan overflow: hidden.",
    };
  }
  if (!hasViewportHeight || !hasOverflowHidden) {
    return {
      id: "zero_vertical_overflow",
      label: "Zero Vertical Overflow (16:9)",
      passed: false,
      detail: "Belum ditemukan kunci layar penuh (height: 100vh dan overflow: hidden) untuk mencegah vertical scroll.",
    };
  }
  return {
    id: "zero_vertical_overflow",
    label: "Zero Vertical Overflow (16:9)",
    passed: true,
    detail: "Kontainer layar penuh 100vh dengan overflow: hidden terdeteksi (zero vertical overflow).",
  };
}

export function validateMpiHtmlForPid(html: string): PidValidationResult {
  const trimmed = html.trim();
  if (!trimmed) {
    const emptyCheck: PidValidationCheck = {
      id: "zero_cdn",
      label: "Kode HTML5 MPI",
      passed: false,
      detail: "Kode HTML5 MPI masih kosong.",
    };
    return {
      valid: false,
      checks: [emptyCheck],
      warnings: [emptyCheck.detail],
    };
  }

  const css = extractStyleBlocks(trimmed);
  const checks: PidValidationCheck[] = [
    checkZeroCdn(trimmed),
    checkMetaViewport(trimmed),
    checkNoTodo(trimmed),
    checkTouchTarget64(trimmed, css),
    checkFontMin24(css),
    checkZeroVerticalOverflow(css),
  ];

  const warnings = checks.filter((c) => !c.passed).map((c) => `${c.label}: ${c.detail}`);
  return {
    valid: warnings.length === 0,
    checks,
    warnings,
  };
}

export interface ExportMpiHtmlOptions {
  mapel: string;
  fase: string;
  kodeTp: string;
  /** Bila false (default), unduhan dibatalkan jika validator PID menemukan pelanggaran */
  forceDownload?: boolean;
}

export interface ExportMpiHtmlResult {
  filename: string;
  validation: PidValidationResult;
  downloaded: boolean;
}

/**
 * Menjalankan PID Pre-Export Validator lalu mengunduh Single-File HTML5 offline.
 */
export function exportMpiHtml(html: string, options: ExportMpiHtmlOptions): ExportMpiHtmlResult {
  const validation = validateMpiHtmlForPid(html);
  const filename = getMpiHtmlExportFilename(options.mapel, options.fase, options.kodeTp);

  if (!validation.valid && !options.forceDownload) {
    return { filename, validation, downloaded: false };
  }

  downloadText(html, filename, "text/html");
  return { filename, validation, downloaded: true };
}
