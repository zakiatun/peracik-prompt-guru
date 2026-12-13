/**
 * Eksportir PDF/cetak bersih (Milestone M7).
 *
 * - Dokumen cetak dirakit sebagai HTML mandiri terpisah dari shell aplikasi, sehingga tidak ada
 *   sidebar, header, banner, maupun elemen navigasi di hasil cetak.
 * - Orientasi Landscape otomatis HANYA untuk seksi Promes melalui halaman bernama CSS
 *   (`@page promes { size: A4 landscape }` + `page: promes`); seksi lain tetap A4 Portrait.
 * - Pengguna menyimpan sebagai PDF lewat dialog cetak peramban (tanpa dependensi/CDN tambahan).
 */

import type { TeacherWorkspaceState } from "../domain/types";
import {
  buildExportDocument,
  buildExportFilename,
  type BuildExportOptions,
  type ExportBlock,
  type ExportDocument,
  type ExportScope,
  type TableCell,
} from "./exportModel";

export function getPdfExportFilename(mapel: string, fase: string, modul: string): string {
  return buildExportFilename(mapel, fase, modul, "pdf");
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function nl2br(s: string): string {
  return esc(s).replace(/\n/g, "<br>");
}

function cellHtml(cell: TableCell, tag: "td" | "th" = "td", span?: number): string {
  const text = typeof cell === "string" ? cell : cell.text;
  const shade = tag === "th" ? "header" : typeof cell === "string" ? "" : (cell.shade ?? "");
  const bold = typeof cell !== "string" && cell.bold ? " b" : "";
  const cls = `${shade ? `s-${shade}` : ""}${bold}`.trim();
  const colspan = span && span > 1 ? ` colspan="${span}"` : "";
  return `<${tag}${colspan}${cls ? ` class="${cls}"` : ""}>${nl2br(text)}</${tag}>`;
}

function blockHtml(b: ExportBlock): string {
  switch (b.type) {
    case "heading":
      return `<h${b.level + 1} class="h${b.level}">${esc(b.text)}</h${b.level + 1}>`;
    case "paragraph":
      return `<p${b.bold ? ' class="b"' : ""}${b.italic ? ' style="font-style:italic"' : ""}>${nl2br(b.text)}</p>`;
    case "bullets":
      return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
    case "note":
      return `<div class="note note--${b.tone}"><strong>${b.tone === "warning" ? "Catatan:" : "Info:"}</strong> ${esc(b.text)}</div>`;
    case "kv":
      return `<table class="kv">${b.rows
        .map(([k, v]) => `<tr><th>${esc(k)}</th><td>: ${nl2br(v)}</td></tr>`)
        .join("")}</table>`;
    case "table": {
      const rel = b.widths && b.widths.length === b.headers.length ? b.widths : null;
      const sum = rel ? rel.reduce((a, c) => a + c, 0) : 0;
      const colgroup = rel
        ? `<colgroup>${rel.map((w) => `<col style="width:${((w / sum) * 100).toFixed(2)}%">`).join("")}</colgroup>`
        : "";
      const groups = b.headerGroups
        ? `<tr>${b.headerGroups.map((g) => cellHtml(g.label, "th", g.span)).join("")}</tr>`
        : "";
      return `${b.caption ? `<p class="cap">${esc(b.caption)}</p>` : ""}<table class="grid${b.compact ? " compact" : ""}">${colgroup}<thead>${groups}<tr>${b.headers
        .map((h) => cellHtml(h, "th"))
        .join("")}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => cellHtml(c)).join("")}</tr>`)
        .join("")}</tbody></table>`;
    }
  }
}

const PRINT_CSS = `
  @page { size: A4 portrait; margin: 18mm 16mm; }
  @page promes { size: A4 landscape; margin: 12mm 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #FFFFFF; color: #000000; }
  body { font-family: "Times New Roman", Times, serif; font-size: 11pt; line-height: 1.35; font-variant-numeric: tabular-nums; }
  .sheet { page-break-before: always; break-before: page; }
  .sheet:first-of-type { page-break-before: auto; break-before: auto; }
  .sheet--promes { page: promes; }
  .kop { text-align: center; border-bottom: 3px double #000000; padding-bottom: 6px; margin-bottom: 10px; }
  .kop .sekolah { font-size: 16pt; font-weight: bold; text-transform: uppercase; }
  .kop .ta { font-size: 10pt; }
  .judul { text-align: center; font-size: 13pt; font-weight: bold; margin: 10px 0; }
  h2.h1 { font-size: 13pt; margin: 8px 0 6px; }
  h3.h2 { font-size: 11.5pt; margin: 12px 0 4px; }
  h4.h3 { font-size: 10.5pt; margin: 10px 0 3px; }
  p { margin: 0 0 5px; text-align: justify; }
  p.cap, .b { font-weight: bold; }
  ul { margin: 0 0 6px 18px; padding: 0; }
  table { border-collapse: collapse; width: 100%; }
  table.kv th { text-align: left; width: 28%; font-weight: bold; vertical-align: top; padding: 1px 4px 1px 0; }
  table.kv td { vertical-align: top; padding: 1px 0; }
  table.grid { table-layout: fixed; margin: 3px 0 8px; }
  table.grid th, table.grid td { border: 0.6pt solid #666666; padding: 2px 4px; vertical-align: middle; font-size: 9.5pt; overflow-wrap: anywhere; }
  table.grid.compact th, table.grid.compact td { font-size: 8.5pt; padding: 1.5px 3px; }
  .sheet--promes table.grid th, .sheet--promes table.grid td { font-size: 6.5pt; padding: 1px 1px; text-align: center; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  th, .s-header { background: #EAEAEA; font-weight: bold; text-align: center; }
  .s-total { background: #F2F2F2; font-weight: bold; }
  .s-muted { background: #E4E4E4; }
  .s-rose { background: #FDECEC; }
  td.b { font-weight: bold; }
  .note { border-left: 3px solid #3C2888; background: #EDE9F5; color: #3C2888; font-size: 9.5pt; font-style: italic; padding: 3px 6px; margin: 4px 0 6px; }
  .note--warning { border-left-color: #8A4B00; background: #FFF1E0; color: #8A4B00; }
  .ttd { width: 100%; margin-top: 22px; page-break-inside: avoid; break-inside: avoid; }
  .ttd td { width: 50%; text-align: center; vertical-align: top; padding: 0 8px; }
  .ttd .space { height: 60px; }
  .foot { font-size: 8pt; color: #545357; text-align: center; margin-top: 10px; }
`;

/** Menyusun HTML cetak mandiri (tanpa sidebar/navigasi, tanpa sumber eksternal). */
export function buildPrintHtml(doc: ExportDocument, extraNotes: string[] = []): string {
  const k = doc.kop;
  const notes = [...doc.warnings, ...extraNotes];

  const kop = `<div class="kop"><div class="sekolah">${esc(k.namaSekolah)}</div><div class="ta">Tahun Ajaran ${esc(k.tahunAjaran)} • ${esc(k.lingkupPeriode)}</div></div>
<div class="judul">${esc(k.judulDokumen)}</div>
<table class="kv">
<tr><th>Mata Pelajaran</th><td>: ${esc(k.mapel)}</td></tr>
<tr><th>Fase / Kelas</th><td>: ${esc(k.fase)} / ${esc(k.kelas)}</td></tr>
<tr><th>Lingkup Periode</th><td>: ${esc(k.lingkupPeriode)}</td></tr>
<tr><th>Nama Guru</th><td>: ${esc(k.guru || "........................................")}</td></tr>
</table>
${notes.map((n) => blockHtml({ type: "note", tone: "warning", text: n })).join("")}`;

  const ttd = `<table class="ttd"><tr>
<td>Mengetahui,<br>Kepala Sekolah<div class="space"></div>(..................................)<br>NIP. ......................</td>
<td>........................, ........................<br>Guru Mata Pelajaran<div class="space"></div>${
    k.guru ? `(${esc(k.guru)})` : "(..................................)"
  }<br>NIP. ......................</td></tr></table>`;

  const sheets = doc.sections
    .map((sec, idx) => {
      const cls = `sheet${sec.kind === "promes" ? " sheet--promes" : ""}`;
      return `<section class="${cls}" data-orientation="${sec.orientation}" data-section="${esc(sec.id)}">
${idx === 0 ? kop : ""}${sec.blocks.map(blockHtml).join("\n")}
${idx === doc.sections.length - 1 ? ttd : ""}
</section>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(`${k.judulDokumen} — ${k.mapel} ${k.fase}`)}</title>
<style>${PRINT_CSS}</style>
</head>
<body>
${sheets}
<div class="foot">Dihasilkan oleh Peracik Prompt untuk Guru • Turunan deterministik dari data guru dan KepKa BSKAP 046/H/KR/2025</div>
</body>
</html>`;
}

export interface PdfExportResult {
  filename: string;
  html: string;
  warnings: string[];
  hasLandscapeSection: boolean;
}

export function buildPdfPrintDocument(
  ws: TeacherWorkspaceState,
  scope: ExportScope,
  options: BuildExportOptions & { extraNotes?: string[] } = {}
): PdfExportResult {
  const model = buildExportDocument(ws, scope, options);
  return {
    filename: getPdfExportFilename(model.kop.mapel, model.kop.fase, model.filenameBase),
    html: buildPrintHtml(model, options.extraNotes ?? []),
    warnings: model.warnings,
    hasLandscapeSection: model.sections.some((s) => s.orientation === "landscape"),
  };
}

/**
 * Membuka dialog cetak (Simpan sebagai PDF) pada iframe tersembunyi sehingga hanya
 * dokumen cetak yang dicetak — bukan antarmuka aplikasi.
 */
export function printHtmlInHiddenFrame(html: string, filename: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof document === "undefined") {
      reject(new Error("Lingkungan tanpa DOM tidak mendukung dialog cetak."));
      return;
    }
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    const cleanup = () => {
      window.setTimeout(() => frame.remove(), 1000);
    };
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) {
        cleanup();
        reject(new Error("Frame cetak tidak tersedia."));
        return;
      }
      const prevTitle = document.title;
      try {
        // Judul dokumen menjadi nama berkas default pada dialog "Simpan sebagai PDF"
        if (frame.contentDocument) frame.contentDocument.title = filename.replace(/\.pdf$/i, "");
        win.addEventListener("afterprint", cleanup, { once: true });
        win.focus();
        win.print();
        resolve();
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error(String(err)));
      } finally {
        document.title = prevTitle;
      }
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

export async function exportPdf(
  ws: TeacherWorkspaceState,
  scope: ExportScope,
  options: BuildExportOptions & { extraNotes?: string[] } = {}
): Promise<PdfExportResult> {
  const res = buildPdfPrintDocument(ws, scope, options);
  await printHtmlInHiddenFrame(res.html, res.filename);
  return res;
}
