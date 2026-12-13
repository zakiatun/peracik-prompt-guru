/**
 * Ekspor / impor cadangan JSON `TeacherWorkspaceState` (Milestone M7, PRD.md 6.4).
 * - Tidak pernah memuat API key / kredensial (aplikasi memang tidak menyimpannya).
 * - `bskapSnapshot` tidak ikut dicadangkan; selalu dimuat ulang verbatim dari `/data/bskap-2025/`.
 */

import type { TeacherWorkspaceState } from "../domain/types";
import { normalizeWorkspace } from "../services/workspaceStorage";
import { downloadText } from "./download";
import { sanitizeFilenamePart } from "./exportModel";

export const BACKUP_FORMAT = "peracik-prompt-guru/workspace-backup";
export const BACKUP_VERSION = 1;

export interface WorkspaceBackupEnvelope {
  format: typeof BACKUP_FORMAT;
  versi: number;
  diekspor_pada: string;
  catatan: string;
  workspace: TeacherWorkspaceState;
}

export function buildBackupEnvelope(
  ws: TeacherWorkspaceState,
  now: Date = new Date()
): WorkspaceBackupEnvelope {
  return {
    format: BACKUP_FORMAT,
    versi: BACKUP_VERSION,
    diekspor_pada: now.toISOString(),
    catatan:
      "Cadangan konfigurasi & turunan perangkat ajar guru. Teks CP BSKAP tidak disertakan dan dimuat ulang verbatim dari data resmi saat dipulihkan.",
    workspace: { ...ws, bskapSnapshot: null },
  };
}

export function serializeBackup(ws: TeacherWorkspaceState, now: Date = new Date()): string {
  return JSON.stringify(buildBackupEnvelope(ws, now), null, 2);
}

export function getBackupFilename(ws: TeacherWorkspaceState, now: Date = new Date()): string {
  const stamp = now.toISOString().slice(0, 10);
  const mapel = sanitizeFilenamePart(
    ws.bskapSnapshot?.metadata.mata_pelajaran ?? ws.profil_dan_kalender.file_bskap.split("/").pop()?.replace(/\.json$/, "") ?? "workspace"
  );
  return `Cadangan_${mapel}_${sanitizeFilenamePart(ws.profil_dan_kalender.fase)}_${stamp}.json`;
}

export type ParseBackupResult =
  | { ok: true; workspace: TeacherWorkspaceState }
  | { ok: false; error: string };

/** Memvalidasi & menormalkan isi berkas cadangan (menerima amplop atau state mentah). */
export function parseBackup(text: string): ParseBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "Berkas bukan JSON yang valid." };
  }
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Isi berkas cadangan tidak dikenali." };
  }
  const obj = raw as Record<string, unknown>;
  const candidate = obj.format === BACKUP_FORMAT ? obj.workspace : obj;
  if (obj.format === BACKUP_FORMAT && typeof obj.versi === "number" && obj.versi > BACKUP_VERSION) {
    return { ok: false, error: `Versi cadangan ${obj.versi} lebih baru daripada yang didukung aplikasi.` };
  }
  const ws = normalizeWorkspace(candidate);
  if (!ws) {
    return {
      ok: false,
      error: "Struktur TeacherWorkspaceState tidak lengkap (profil_dan_kalender.file_bskap tidak ditemukan).",
    };
  }
  return { ok: true, workspace: ws };
}

export function exportWorkspaceBackup(ws: TeacherWorkspaceState): string {
  const filename = getBackupFilename(ws);
  downloadText(serializeBackup(ws), filename, "application/json");
  return filename;
}

export function readBackupFile(file: File): Promise<ParseBackupResult> {
  return file.text().then(parseBackup);
}
