/**
 * Eksportir DOCX A4 siap pengesahan (Milestone M7) memakai library `docx` sisi-klien.
 * - Kertas A4, kop sekolah, tabel rapi, blok tanda tangan Kepala Sekolah & Guru.
 * - Promes otomatis Landscape.
 * - Peringatan lembut bila Σ JP(TP) ≠ Total JP Efektif dicetak sebagai catatan di awal dokumen.
 */

import type { Paragraph as DocxParagraph, Table as DocxTable } from "docx";
import type { TeacherWorkspaceState } from "../domain/types";
import { downloadBlob } from "./download";
import {
  buildExportDocument,
  buildExportFilename,
  type BuildExportOptions,
  type ExportBlock,
  type ExportDocument,
  type ExportScope,
  type ExportSection,
  type TableCell,
} from "./exportModel";

export function getDocxExportFilename(mapel: string, fase: string, modul: string): string {
  return buildExportFilename(mapel, fase, modul, "docx");
}

const PAGE_W = 11906; // A4 portrait (twips)
const PAGE_H = 16838;
const MARGIN = 1134; // 2 cm
const FONT = "Times New Roman";

type DocxModule = typeof import("docx");

function shadeHex(shade: string | undefined): string | undefined {
  switch (shade) {
    case "header":
      return "EAEAEA";
    case "total":
      return "F2F2F2";
    case "muted":
      return "E4E4E4";
    case "rose":
      return "FDECEC";
    default:
      return undefined;
  }
}

function textParas(
  d: DocxModule,
  text: string,
  o: { size: number; bold?: boolean; italics?: boolean; align?: "left" | "center" }
): DocxParagraph[] {
  return text.split("\n").map(
    (line) =>
      new d.Paragraph({
        alignment: o.align === "center" ? d.AlignmentType.CENTER : d.AlignmentType.LEFT,
        spacing: { after: 40, before: 0 },
        children: [new d.TextRun({ text: line, font: FONT, size: o.size, bold: o.bold, italics: o.italics })],
      })
  );
}

function makeTable(
  d: DocxModule,
  block: Extract<ExportBlock, { type: "table" }>,
  contentWidth: number,
  forceFontSize?: number
): DocxTable {
  const cols = block.headers.length;
  const rel = block.widths && block.widths.length === cols ? block.widths : Array<number>(cols).fill(1);
  const sum = rel.reduce((a, b) => a + b, 0);
  const widths = rel.map((w) => Math.max(260, Math.floor((w / sum) * contentWidth)));
  const size = forceFontSize ?? (block.compact ? 17 : 20);
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: "808080" };
  const borders = { top: border, bottom: border, left: border, right: border };

  const mkCell = (cell: TableCell, width: number, header = false, span = 1) => {
    const text = typeof cell === "string" ? cell : cell.text;
    const shade = header ? "header" : typeof cell === "string" ? undefined : cell.shade;
    const bold = header || (typeof cell !== "string" && Boolean(cell.bold));
    const fill = shadeHex(shade);
    return new d.TableCell({
      width: { size: width, type: d.WidthType.DXA },
      columnSpan: span > 1 ? span : undefined,
      borders,
      margins: { top: 40, bottom: 40, left: 70, right: 70 },
      verticalAlign: d.VerticalAlign.CENTER,
      shading: fill ? { type: d.ShadingType.CLEAR, color: "auto", fill } : undefined,
      children: textParas(d, text, {
        size,
        bold,
        align: header || text.length <= 3 ? "center" : "left",
      }),
    });
  };

  const rows: Array<InstanceType<DocxModule["TableRow"]>> = [];
  if (block.headerGroups) {
    let idx = 0;
    const cells = block.headerGroups.map((g) => {
      const w = widths.slice(idx, idx + g.span).reduce((a, b) => a + b, 0);
      idx += g.span;
      return mkCell(g.label, w, true, g.span);
    });
    rows.push(new d.TableRow({ tableHeader: true, cantSplit: true, children: cells }));
  }
  rows.push(
    new d.TableRow({
      tableHeader: true,
      cantSplit: true,
      children: block.headers.map((h, i) => mkCell(h, widths[i] ?? 400, true)),
    })
  );
  for (const r of block.rows) {
    rows.push(
      new d.TableRow({
        cantSplit: true,
        children: r.map((c, i) => mkCell(c, widths[i] ?? 400)),
      })
    );
  }

  return new d.Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: d.WidthType.DXA },
    columnWidths: widths,
    layout: d.TableLayoutType.FIXED,
    rows,
  });
}

function blockToChildren(
  d: DocxModule,
  b: ExportBlock,
  contentWidth: number,
  promes: boolean
): Array<DocxParagraph | DocxTable> {
  switch (b.type) {
    case "heading": {
      const size = b.level === 1 ? 26 : b.level === 2 ? 23 : 21;
      return [
        new d.Paragraph({
          heading:
            b.level === 1
              ? d.HeadingLevel.HEADING_1
              : b.level === 2
                ? d.HeadingLevel.HEADING_2
                : d.HeadingLevel.HEADING_3,
          keepNext: true,
          spacing: { before: b.level === 1 ? 120 : 200, after: 80 },
          children: [new d.TextRun({ text: b.text, font: FONT, size, bold: true, color: "000000" })],
        }),
      ];
    }
    case "paragraph":
      return [
        new d.Paragraph({
          alignment: d.AlignmentType.JUSTIFIED,
          spacing: { after: 80 },
          children: [new d.TextRun({ text: b.text, font: FONT, size: 22, bold: b.bold, italics: b.italic })],
        }),
      ];
    case "bullets":
      return b.items.map(
        (it) =>
          new d.Paragraph({
            bullet: { level: 0 },
            spacing: { after: 40 },
            children: [new d.TextRun({ text: it, font: FONT, size: 22 })],
          })
      );
    case "note": {
      const fill = b.tone === "warning" ? "FFF1E0" : "EDE9F5";
      const color = b.tone === "warning" ? "8A4B00" : "3C2888";
      return [
        new d.Paragraph({
          spacing: { before: 60, after: 100 },
          shading: { type: d.ShadingType.CLEAR, color: "auto", fill },
          border: { left: { style: d.BorderStyle.SINGLE, size: 12, color, space: 4 } },
          children: [
            new d.TextRun({
              text: (b.tone === "warning" ? "Catatan: " : "Info: ") + b.text,
              font: FONT,
              size: 19,
              italics: true,
              color,
            }),
          ],
        }),
      ];
    }
    case "kv": {
      const w1 = Math.floor(contentWidth * 0.3);
      const w2 = contentWidth - w1;
      const none = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
      const nb = { top: none, bottom: none, left: none, right: none };
      return [
        new d.Table({
          width: { size: contentWidth, type: d.WidthType.DXA },
          columnWidths: [w1, w2],
          layout: d.TableLayoutType.FIXED,
          rows: b.rows.map(
            ([k, v]) =>
              new d.TableRow({
                cantSplit: true,
                children: [
                  new d.TableCell({
                    width: { size: w1, type: d.WidthType.DXA },
                    borders: nb,
                    children: textParas(d, k, { size: 21, bold: true }),
                  }),
                  new d.TableCell({
                    width: { size: w2, type: d.WidthType.DXA },
                    borders: nb,
                    children: textParas(d, `: ${v}`, { size: 21 }),
                  }),
                ],
              })
          ),
        }),
        new d.Paragraph({ spacing: { after: 60 }, children: [] }),
      ];
    }
    case "table": {
      const out: Array<DocxParagraph | DocxTable> = [];
      if (b.caption) {
        out.push(
          new d.Paragraph({
            keepNext: true,
            spacing: { before: 100, after: 40 },
            children: [new d.TextRun({ text: b.caption, font: FONT, size: 20, bold: true })],
          })
        );
      }
      out.push(makeTable(d, b, contentWidth, promes ? 13 : undefined));
      out.push(new d.Paragraph({ spacing: { after: 80 }, children: [] }));
      return out;
    }
  }
}

function signatureBlock(d: DocxModule, doc: ExportDocument, contentWidth: number): DocxTable {
  const none = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const nb = { top: none, bottom: none, left: none, right: none };
  const half = Math.floor(contentWidth / 2);
  const mk = (lines: string[]) =>
    new d.TableCell({
      width: { size: half, type: d.WidthType.DXA },
      borders: nb,
      children: lines.flatMap((l) => textParas(d, l, { size: 22, align: "center" })),
    });
  return new d.Table({
    width: { size: half * 2, type: d.WidthType.DXA },
    columnWidths: [half, half],
    layout: d.TableLayoutType.FIXED,
    rows: [
      new d.TableRow({
        cantSplit: true,
        children: [
          mk(["Mengetahui,", "Kepala Sekolah", "", "", "", "(..................................)", "NIP. ......................"]),
          mk([
            "........................, ........................",
            "Guru Mata Pelajaran",
            "",
            "",
            "",
            doc.kop.guru ? `(${doc.kop.guru})` : "(..................................)",
            "NIP. ......................",
          ]),
        ],
      }),
    ],
  });
}

function kopChildren(
  d: DocxModule,
  doc: ExportDocument,
  contentWidth: number
): Array<DocxParagraph | DocxTable> {
  const k = doc.kop;
  const none = { style: d.BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const nb = { top: none, bottom: none, left: none, right: none };
  const w1 = Math.floor(contentWidth * 0.22);
  const w2 = contentWidth - w1;
  const idRow = (label: string, val: string) =>
    new d.TableRow({
      children: [
        new d.TableCell({ width: { size: w1, type: d.WidthType.DXA }, borders: nb, children: textParas(d, label, { size: 21 }) }),
        new d.TableCell({ width: { size: w2, type: d.WidthType.DXA }, borders: nb, children: textParas(d, `: ${val}`, { size: 21 }) }),
      ],
    });

  return [
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      spacing: { after: 0 },
      children: [new d.TextRun({ text: k.namaSekolah.toUpperCase(), font: FONT, size: 30, bold: true })],
    }),
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      spacing: { after: 120 },
      border: { bottom: { style: d.BorderStyle.DOUBLE, size: 6, color: "000000", space: 4 } },
      children: [new d.TextRun({ text: `Tahun Ajaran ${k.tahunAjaran}`, font: FONT, size: 20 })],
    }),
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      spacing: { before: 120, after: 120 },
      children: [new d.TextRun({ text: k.judulDokumen, font: FONT, size: 26, bold: true })],
    }),
    new d.Table({
      width: { size: contentWidth, type: d.WidthType.DXA },
      columnWidths: [w1, w2],
      layout: d.TableLayoutType.FIXED,
      rows: [
        idRow("Mata Pelajaran", k.mapel),
        idRow("Fase / Kelas", `${k.fase} / ${k.kelas}`),
        idRow("Tahun Ajaran", k.tahunAjaran),
        idRow("Lingkup Periode", k.lingkupPeriode),
        idRow("Nama Guru", k.guru || "........................................"),
      ],
    }),
    new d.Paragraph({ spacing: { after: 80 }, children: [] }),
  ];
}

/** Menyusun objek `Document` docx dari model ekspor. */
export async function buildDocxDocument(
  doc: ExportDocument,
  extraNotes: string[] = []
): Promise<InstanceType<DocxModule["Document"]>> {
  const d: DocxModule = await import("docx");
  const notes = [...doc.warnings, ...extraNotes];

  const sections = doc.sections.map((sec: ExportSection, idx: number) => {
    const landscape = sec.orientation === "landscape";
    const contentWidth = (landscape ? PAGE_H : PAGE_W) - MARGIN * 2;
    const children: Array<DocxParagraph | DocxTable> = [];

    if (idx === 0) {
      children.push(...kopChildren(d, doc, contentWidth));
      for (const n of notes) {
        children.push(
          ...blockToChildren(d, { type: "note", tone: "warning", text: n }, contentWidth, false)
        );
      }
    }
    for (const b of sec.blocks) {
      children.push(...blockToChildren(d, b, contentWidth, sec.kind === "promes"));
    }
    if (idx === doc.sections.length - 1) {
      children.push(new d.Paragraph({ spacing: { before: 240 }, children: [] }));
      children.push(signatureBlock(d, doc, contentWidth));
    }

    return {
      properties: {
        page: {
          size: {
            width: PAGE_W,
            height: PAGE_H,
            orientation: landscape ? d.PageOrientation.LANDSCAPE : d.PageOrientation.PORTRAIT,
          },
          margin: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
        },
      },
      footers: {
        default: new d.Footer({
          children: [
            new d.Paragraph({
              alignment: d.AlignmentType.CENTER,
              children: [
                new d.TextRun({
                  text: `${doc.kop.mapel} • ${doc.kop.fase} • ${sec.title} — Halaman `,
                  font: FONT,
                  size: 16,
                  color: "545357",
                }),
                new d.TextRun({ children: [d.PageNumber.CURRENT], font: FONT, size: 16, color: "545357" }),
              ],
            }),
          ],
        }),
      },
      children,
    };
  });

  return new d.Document({
    creator: "Peracik Prompt untuk Guru",
    title: `${doc.kop.judulDokumen} — ${doc.kop.mapel} ${doc.kop.fase}`,
    description: "Perangkat ajar BSKAP 2025 (turunan deterministik dari data guru)",
    sections,
  });
}

export interface DocxExportResult {
  filename: string;
  blob: Blob;
  warnings: string[];
}

export type DocxExportOptions = BuildExportOptions & { extraNotes?: string[] };

export async function buildDocxBlob(
  ws: TeacherWorkspaceState,
  scope: ExportScope,
  options: DocxExportOptions = {}
): Promise<DocxExportResult> {
  const d: DocxModule = await import("docx");
  const model = buildExportDocument(ws, scope, options);
  const document = await buildDocxDocument(model, options.extraNotes ?? []);
  const blob = await d.Packer.toBlob(document);
  return {
    filename: getDocxExportFilename(model.kop.mapel, model.kop.fase, model.filenameBase),
    blob,
    warnings: model.warnings,
  };
}

/** Membuat DOCX lalu mengunduhnya di peramban. */
export async function exportDocx(
  ws: TeacherWorkspaceState,
  scope: ExportScope,
  options: DocxExportOptions = {}
): Promise<DocxExportResult> {
  const res = await buildDocxBlob(ws, scope, options);
  downloadBlob(res.blob, res.filename);
  return res;
}
