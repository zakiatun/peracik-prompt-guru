import { useEffect, useRef, useState } from "react";
import {
  filterTpByPeriode,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
} from "../../domain/calendarEngine";
import type { TeacherWorkspaceState } from "../../domain/types";
import { exportWorkspaceBackup, readBackupFile } from "../../exporters/backupJson";
import { copyPromptWithStats, formatCopyNotice } from "../../exporters/copyPrompt";
import { exportDocx } from "../../exporters/exportDocx";
import {
  collectJpWarnings,
  type ExportScope,
} from "../../exporters/exportModel";
import {
  exportMpiHtml,
  validateMpiHtmlForPid,
  type PidValidationResult,
} from "../../exporters/exportMpiHtml";
import { exportPdf } from "../../exporters/exportPdf";
import { buildMpiPidPrompt } from "../../prompts/buildMpiPidPrompt";
import { buildRpmPrompt } from "../../prompts/buildRpmPrompt";
import { buildTpPrompt } from "../../prompts/buildTpPrompt";
import type { StepId } from "./AppShell";
import "./ExportMenu.css";

export interface ExportMenuProps {
  workspace: TeacherWorkspaceState;
  activeStep: StepId;
  selectedElementCodes: readonly string[];
  onNavigateStep: (step: StepId) => void;
  onImportWorkspace: (ws: TeacherWorkspaceState) => void;
}

interface PendingDocExport {
  format: "docx" | "pdf";
  scope: ExportScope;
  label: string;
  warnings: string[];
}

interface PendingPidExport {
  html: string;
  mapel: string;
  fase: string;
  kodeTp: string;
  validation: PidValidationResult;
}

interface ToastState {
  tone: "ok" | "warn" | "error";
  text: string;
}

const STEP_TO_EXPORT_SCOPE: Partial<Record<StepId, { scope: ExportScope; label: string }>> = {
  m1: { scope: "m1", label: "Analisis Minggu Efektif (M1)" },
  m3: { scope: "m3", label: "TP–ATP (M3)" },
  m4: { scope: "m4", label: "Prota, Promes & KKTP (M4)" },
  m5: { scope: "m5", label: "RPM, LKPD & Rubrik (M5)" },
};

export function ExportMenu({
  workspace,
  activeStep,
  selectedElementCodes,
  onNavigateStep,
  onImportWorkspace,
}: ExportMenuProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [pendingDoc, setPendingDoc] = useState<PendingDocExport | null>(null);
  const [pendingPid, setPendingPid] = useState<PendingPidExport | null>(null);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = (tone: ToastState["tone"], text: string) => {
    setToast({ tone, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3600);
  };

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const activeScopeMeta = STEP_TO_EXPORT_SCOPE[activeStep] ?? null;
  const lingkup = resolveLingkupPeriode(workspace.profil_dan_kalender.lingkup_periode);
  const lingkupLabel = getLingkupPeriodeShortLabel(lingkup);
  const scopedTpCodes = new Set(filterTpByPeriode(workspace.tp_atp, lingkup).map((t) => t.kode_tp));
  const activeMpiRpm =
    workspace.rpm_list.find(
      (r) =>
        scopedTpCodes.has(r.kode_tp) &&
        Boolean(r.prompt_mpi_pid.generated_html_artifact?.trim())
    ) ??
    workspace.rpm_list.find((r) => Boolean(r.prompt_mpi_pid.generated_html_artifact?.trim())) ??
    null;

  async function runDocExport(format: "docx" | "pdf", scope: ExportScope, label: string) {
    setBusy(true);
    try {
      const opts = { selectedElementCodes };
      if (format === "docx") {
        const res = await exportDocx(workspace, scope, opts);
        showToast("ok", `DOCX diunduh: ${res.filename}`);
      } else {
        const res = await exportPdf(workspace, scope, opts);
        showToast(
          "ok",
          `Dialog cetak PDF dibuka (${label}${res.hasLandscapeSection ? " • Promes Landscape otomatis" : ""})`
        );
      }
    } catch (err: unknown) {
      showToast(
        "error",
        `Gagal mengekspor ${format.toUpperCase()}: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setBusy(false);
    }
  }

  function requestDocExport(format: "docx" | "pdf", scope: ExportScope, label: string) {
    setOpen(false);
    const warnings = scope === "m1" ? [] : collectJpWarnings(workspace);
    if (warnings.length > 0) {
      setPendingDoc({ format, scope, label, warnings });
      return;
    }
    void runDocExport(format, scope, label);
  }

  async function handleCopyPrompt(kind: "tp" | "rpm" | "mpi") {
    setOpen(false);
    let text = "";
    let label = "Prompt";
    if (kind === "tp") {
      text = buildTpPrompt(workspace, { selectedElementCodes: [...selectedElementCodes] });
      label = "Prompt TP–ATP";
    } else if (kind === "rpm") {
      text = buildRpmPrompt(workspace);
      label = "Prompt RPM";
    } else {
      text = buildMpiPidPrompt(workspace);
      label = "Prompt MPI PID";
    }
    const stats = await copyPromptWithStats(text);
    showToast(stats.copied ? "ok" : "warn", formatCopyNotice(stats, label));
  }

  function handleExportMpiHtml() {
    setOpen(false);
    const html = activeMpiRpm?.prompt_mpi_pid.generated_html_artifact?.trim() ?? "";
    if (!html) {
      showToast(
        "warn",
        "Belum ada kode HTML5 MPI tersimpan. Muat atau tempel kode HTML5 di Modul 6 terlebih dahulu."
      );
      onNavigateStep("m6");
      return;
    }

    const mapel = workspace.bskapSnapshot?.metadata.mata_pelajaran ?? "MataPelajaran";
    const fase = workspace.bskapSnapshot?.metadata.fase ?? workspace.profil_dan_kalender.fase;
    const kodeTp = activeMpiRpm?.kode_tp ?? "MPI";
    const validation = validateMpiHtmlForPid(html);

    if (!validation.valid) {
      setPendingPid({ html, mapel, fase, kodeTp, validation });
      return;
    }

    const res = exportMpiHtml(html, { mapel, fase, kodeTp });
    showToast(
      "ok",
      `HTML5 Offline diunduh: ${res.filename} (${validation.checks.length}/${validation.checks.length} lolos PID Validator)`
    );
  }

  function handleExportJsonBackup() {
    setOpen(false);
    const filename = exportWorkspaceBackup(workspace);
    showToast("ok", `Cadangan JSON diunduh: ${filename}`);
  }

  async function handleImportJsonChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const parsed = await readBackupFile(file);
    if (!parsed.ok) {
      showToast("error", `Impor cadangan gagal: ${parsed.error}`);
      return;
    }
    onImportWorkspace(parsed.workspace);
    showToast("ok", `Cadangan workspace berhasil dipulihkan (${parsed.workspace.tp_atp.length} TP).`);
  }

  return (
    <div className="export-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="btn-secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={busy}
        onClick={() => setOpen((v) => !v)}
        title="Pusat Ekspor Multi-Format (DOCX, PDF, Salin Prompt, HTML5 PID Offline, Cadangan JSON)"
      >
        {busy ? "Menyiapkan..." : "Ekspor ▾"}
      </button>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        style={{ display: "none" }}
        aria-label="Pilih berkas cadangan JSON TeacherWorkspaceState"
        onChange={(e) => void handleImportJsonChange(e)}
      />

      {open ? (
        <div className="export-dropdown" role="menu" aria-label="Menu Ekspor Multi-Format">
          <div className="export-dropdown__group">
            <div className="export-dropdown__label">Dokumen Resmi (A4 Kop Sekolah)</div>
            {activeScopeMeta ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="export-dropdown__item"
                  onClick={() =>
                    requestDocExport("docx", activeScopeMeta.scope, activeScopeMeta.label)
                  }
                >
                  <span className="export-dropdown__item-title">
                    <span>Ekspor DOCX — {activeScopeMeta.label}</span>
                    <span className="pill pill--neutral">.docx</span>
                  </span>
                  <span className="export-dropdown__item-sub">
                    Format A4 resmi siap tanda tangan Kepala Sekolah
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="export-dropdown__item"
                  onClick={() =>
                    requestDocExport("pdf", activeScopeMeta.scope, activeScopeMeta.label)
                  }
                >
                  <span className="export-dropdown__item-title">
                    <span>Ekspor PDF / Cetak — {activeScopeMeta.label}</span>
                    <span className="pill pill--neutral">.pdf</span>
                  </span>
                  <span className="export-dropdown__item-sub">
                    Layout cetak bersih • Promes Landscape otomatis
                  </span>
                </button>
              </>
            ) : null}

            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => requestDocExport("docx", "bundle", `Bundel Lengkap (${lingkupLabel})`)}
            >
              <span className="export-dropdown__item-title">
                <span>Ekspor Bundel Lengkap (.docx)</span>
                <span className="pill pill--violet">{lingkupLabel}</span>
              </span>
              <span className="export-dropdown__item-sub">
                ME + TP–ATP + Prota/Promes/KKTP + RPM/LKPD/Rubrik ({lingkupLabel})
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => requestDocExport("pdf", "bundle", `Bundel Lengkap (${lingkupLabel})`)}
            >
              <span className="export-dropdown__item-title">
                <span>Ekspor Bundel Lengkap (PDF / Cetak)</span>
                <span className="pill pill--neutral">{lingkupLabel} • Landscape Promes</span>
              </span>
              <span className="export-dropdown__item-sub">
                Tanpa sidebar/navigasi • otomatis mengikuti lingkup periode aktif
              </span>
            </button>
          </div>

          <div className="export-dropdown__group">
            <div className="export-dropdown__label">Salin Prompt ke Clipboard</div>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => void handleCopyPrompt("tp")}
            >
              <span className="export-dropdown__item-title">Salin Prompt TP–ATP (Modul 3)</span>
              <span className="export-dropdown__item-sub">
                Suntik CP verbatim + kuota JP efektif Modul 1
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => void handleCopyPrompt("rpm")}
            >
              <span className="export-dropdown__item-title">
                Salin Prompt RPM + LKPD + Rubrik (Modul 5)
              </span>
              <span className="export-dropdown__item-sub">
                Mindful–Meaningful–Joyful • Memahami–Mengaplikasi–Merefleksi
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => void handleCopyPrompt("mpi")}
            >
              <span className="export-dropdown__item-title">
                Salin Prompt MPI PID/IFP 16:9 (Modul 6)
              </span>
              <span className="export-dropdown__item-sub">
                Target sentuh ≥ 64px, font ≥ 24px, Zero CDN offline
              </span>
            </button>
          </div>

          <div className="export-dropdown__group">
            <div className="export-dropdown__label">Media Interaktif PID / IFP</div>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={handleExportMpiHtml}
            >
              <span className="export-dropdown__item-title">
                <span>Unduh Single-File HTML5 Offline</span>
                <span className={activeMpiRpm ? "pill pill--emerald" : "pill pill--neutral"}>
                  .html
                </span>
              </span>
              <span className="export-dropdown__item-sub">
                {activeMpiRpm
                  ? `Artefak siap (${activeMpiRpm.kode_tp}) • PID Pre-Export Validator`
                  : "Buka Modul 6 untuk memuat/menempel kode HTML5 MPI"}
              </span>
            </button>
          </div>

          <div className="export-dropdown__group">
            <div className="export-dropdown__label">Cadangan Workspace (JSON Lokal)</div>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={handleExportJsonBackup}
            >
              <span className="export-dropdown__item-title">
                <span>Ekspor Cadangan Workspace (.json)</span>
                <span className="pill pill--neutral">.json</span>
              </span>
              <span className="export-dropdown__item-sub">
                Simpan seluruh TeacherWorkspaceState untuk pindah perangkat
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="export-dropdown__item"
              onClick={() => {
                setOpen(false);
                fileInputRef.current?.click();
              }}
            >
              <span className="export-dropdown__item-title">Impor Cadangan Workspace (.json)</span>
              <span className="export-dropdown__item-sub">
                Pulihkan konfigurasi &amp; rehydrate CP verbatim BSKAP 2025
              </span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Dialog Peringatan Lembut bila Σ JP(TP) != Total JP Efektif */}
      {pendingDoc ? (
        <div
          className="export-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="jp-warn-title"
        >
          <div className="export-modal">
            <div className="export-modal__head">
              <h2 id="jp-warn-title" className="export-modal__title">
                Peringatan Anggaran JP (Σ JP(TP) ≠ Total JP Efektif)
              </h2>
              <span className="pill pill--apricot">Peringatan Lembut</span>
            </div>
            <p className="export-modal__desc">
              Alokasi JP pada daftar TP belum seimbang dengan kuota JP Efektif dari Modul 1. Anda
              tetap dapat melanjutkan ekspor {pendingDoc.format.toUpperCase()} ({pendingDoc.label})
              dengan catatan otomatis di awal dokumen, atau kembali ke Modul 3 untuk menyeimbangkan
              JP terlebih dahulu.
            </p>
            <ul className="export-modal__list tabular-nums">
              {pendingDoc.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
            <div className="export-modal__actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPendingDoc(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setPendingDoc(null);
                  onNavigateStep("m3");
                }}
              >
                Kembali ke Modul 3
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const target = pendingDoc;
                  setPendingDoc(null);
                  void runDocExport(target.format, target.scope, target.label);
                }}
              >
                Tetap Ekspor dengan Catatan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Dialog PID Pre-Export Validator untuk Single-File HTML5 */}
      {pendingPid ? (
        <div
          className="export-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pid-val-title"
        >
          <div className="export-modal">
            <div className="export-modal__head">
              <h2 id="pid-val-title" className="export-modal__title">
                PID Pre-Export Validator ({pendingPid.validation.warnings.length} Peringatan)
              </h2>
              <span className="pill pill--rose">Perlu Perhatian</span>
            </div>
            <p className="export-modal__desc">
              Validator mendeteksi ketidaksesuaian terhadap spesifikasi layar sentuh PID/IFP 16:9
              offline. Sebaiknya perbaiki di Modul 6 sebelum dipakai di kelas.
            </p>
            <ul className="export-modal__check-list">
              {pendingPid.validation.checks.map((chk) => (
                <li
                  key={chk.id}
                  className={`export-modal__check-item ${
                    chk.passed ? "export-modal__check-item--pass" : "export-modal__check-item--fail"
                  }`}
                >
                  <strong>
                    {chk.passed ? "✓" : "✗"} {chk.label}
                  </strong>
                  <span style={{ color: "var(--text-secondary)" }}>{chk.detail}</span>
                </li>
              ))}
            </ul>
            <div className="export-modal__actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setPendingPid(null)}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setPendingPid(null);
                  onNavigateStep("m6");
                }}
              >
                Perbaiki di Modul 6
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  const target = pendingPid;
                  setPendingPid(null);
                  const res = exportMpiHtml(target.html, {
                    mapel: target.mapel,
                    fase: target.fase,
                    kodeTp: target.kodeTp,
                    forceDownload: true,
                  });
                  showToast("warn", `HTML5 diunduh dengan catatan validator: ${res.filename}`);
                }}
              >
                Tetap Unduh (.html)
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div
          className={`export-toast export-toast--${toast.tone} tabular-nums`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.text}</span>
        </div>
      ) : null}
    </div>
  );
}
