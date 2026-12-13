import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  filterTpByPeriode,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
} from "../../../domain/calendarEngine";
import { createDeterministicRpmForTp } from "../../../domain/rpmEngine";
import type { RpmItem, TeacherWorkspaceState } from "../../../domain/types";
import { copyPromptWithStats, estimatePromptStats } from "../../../exporters/copyPrompt";
import { exportMpiHtml, validateMpiHtmlForPid } from "../../../exporters/exportMpiHtml";
import {
  buildDemoMpiHtml,
  buildMpiPidPrompt,
  DEFAULT_MPI_PID_CONFIG,
  extractMpiContextSummary,
  type MpiPidConfig,
} from "../../../prompts/buildMpiPidPrompt";
import "./MpiStudioModule.css";

export type Modul6LeftTab = "prompt" | "html";
export type StageResolutionId = "hd" | "fhd" | "uhd";

interface StageResolutionPreset {
  id: StageResolutionId;
  label: string;
  width: number;
  height: number;
}

const STAGE_RESOLUTIONS: readonly StageResolutionPreset[] = [
  { id: "hd", label: "1280×720", width: 1280, height: 720 },
  { id: "fhd", label: "1920×1080 FHD", width: 1920, height: 1080 },
  { id: "uhd", label: "3840×2160 4K", width: 3840, height: 2160 },
];

interface StylusColorOption {
  id: string;
  label: string;
  hex: string;
}

const STYLUS_COLORS: readonly StylusColorOption[] = [
  { id: "ink", label: "Tinta Hitam (#1B1B1B)", hex: "#1B1B1B" },
  { id: "terracotta", label: "Terakota (#F85E06)", hex: "#F85E06" },
  { id: "violet", label: "Violet (#7B5CE0)", hex: "#7B5CE0" },
  { id: "emerald", label: "Emerald (#156148)", hex: "#156148" },
];

export interface PidTouchAuditReport {
  total: number;
  passed: number;
  failed: number;
  hasVerticalScroll: boolean;
}

export interface MpiStudioModuleProps {
  workspace: TeacherWorkspaceState;
  onChangeRpmList: (nextRpmList: RpmItem[]) => void;
  onGoToModule3?: () => void;
  onGoToModule5?: () => void;
  /** Opsional untuk pengujian/initial view */
  initialLeftTab?: Modul6LeftTab;
}

/**
 * Menyuntikkan harness inspeksi Simulasi Sentuh 64×64px ke dalam srcDoc iframe
 * yang TETAP berjalan terisolasi di dalam `<iframe sandbox="allow-scripts">`
 * (tanpa `allow-same-origin`).
 * - Menonaktifkan aturan `:hover` pada stylesheet dokumen MPI.
 * - Menampilkan overlay visual batas ukuran target sentuh (`>= 64×64px` hijau, `< 64px` rose).
 * - Mengirim ringkasan audit numerik ke parent via `postMessage`.
 */
export function injectPidTouchSimulator(rawHtml: string, enabled: boolean): string {
  if (!enabled || !rawHtml.trim()) return rawHtml;

  const harness = `
<style data-pid-sim="true">
  html.pid-touch-sim * {
    transition: none !important;
  }
  #pid-touch-overlay-root {
    position: fixed;
    inset: 0;
    pointer-events: none;
    z-index: 2147483640;
    overflow: hidden;
  }
  .pid-hit-box {
    position: fixed;
    box-sizing: border-box;
    pointer-events: none;
    border-radius: 6px;
  }
  .pid-hit-box--ok {
    border: 2px dashed #156148;
    background: rgba(203, 232, 219, 0.22);
  }
  .pid-hit-box--fail {
    border: 2px solid #B93842;
    background: rgba(253, 236, 236, 0.35);
  }
  .pid-hit-tag {
    position: absolute;
    top: -18px;
    left: 0;
    padding: 1px 5px;
    border-radius: 4px;
    font-family: ui-monospace, monospace;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.3;
    white-space: nowrap;
  }
  .pid-hit-box--ok .pid-hit-tag {
    background: #156148;
    color: #FFFFFF;
  }
  .pid-hit-box--fail .pid-hit-tag {
    background: #B93842;
    color: #FFFFFF;
  }
</style>
<script data-pid-sim="true">
(function () {
  document.documentElement.classList.add("pid-touch-sim");

  // 1. Nonaktifkan efek :hover pada stylesheet internal agar simulasi setia ke layar sentuh PID
  try {
    for (var s = 0; s < document.styleSheets.length; s++) {
      var sheet = document.styleSheets[s];
      var rules = sheet.cssRules;
      if (!rules) continue;
      for (var r = rules.length - 1; r >= 0; r--) {
        var rule = rules[r];
        if (rule.selectorText && rule.selectorText.indexOf(":hover") !== -1) {
          sheet.deleteRule(r);
        }
      }
    }
  } catch (e) {}

  // 2. Render overlay inspeksi ukuran target sentuh >= 64x64px
  var root = document.createElement("div");
  root.id = "pid-touch-overlay-root";
  document.body.appendChild(root);

  function auditAndRender() {
    root.innerHTML = "";
    var selectors = 'button, a[href], input, select, textarea, [role="button"], .drag-token';
    var nodes = document.querySelectorAll(selectors);
    var total = 0;
    var passed = 0;
    var failed = 0;

    nodes.forEach(function (el) {
      var rect = el.getBoundingClientRect();
      var style = window.getComputedStyle(el);
      if (rect.width <= 0 || rect.height <= 0 || style.visibility === "hidden" || style.display === "none") {
        return;
      }
      total += 1;
      var w = Math.round(rect.width);
      var h = Math.round(rect.height);
      var ok = w >= 64 && h >= 64;
      if (ok) passed += 1;
      else failed += 1;

      var box = document.createElement("div");
      box.className = "pid-hit-box " + (ok ? "pid-hit-box--ok" : "pid-hit-box--fail");
      box.style.left = rect.left + "px";
      box.style.top = rect.top + "px";
      box.style.width = rect.width + "px";
      box.style.height = rect.height + "px";

      var tag = document.createElement("span");
      tag.className = "pid-hit-tag";
      tag.textContent = w + "×" + h + "px " + (ok ? "✓" : "<64px");
      box.appendChild(tag);
      root.appendChild(box);
    });

    var hasVerticalScroll = document.documentElement.scrollHeight > window.innerHeight + 2;
    try {
      window.parent.postMessage({
        type: "PID_TOUCH_AUDIT",
        total: total,
        passed: passed,
        failed: failed,
        hasVerticalScroll: hasVerticalScroll
      }, "*");
    } catch (e) {}
  }

  window.addEventListener("load", auditAndRender);
  window.addEventListener("resize", auditAndRender);
  document.addEventListener("pointerdown", function () { setTimeout(auditAndRender, 60); }, true);
  document.addEventListener("click", function () { setTimeout(auditAndRender, 60); }, true);
  setTimeout(auditAndRender, 80);
})();
</script>`;

  if (/<\/body>/i.test(rawHtml)) {
    return rawHtml.replace(/<\/body>/i, `${harness}\n</body>`);
  }
  return `${rawHtml}\n${harness}`;
}

export function MpiStudioModule({
  workspace,
  onChangeRpmList,
  onGoToModule3,
  onGoToModule5,
  initialLeftTab = "prompt",
}: MpiStudioModuleProps) {
  const lingkup = resolveLingkupPeriode(workspace.profil_dan_kalender.lingkup_periode);
  const lingkupLabel = getLingkupPeriodeShortLabel(lingkup);

  const sortedTps = useMemo(
    () =>
      filterTpByPeriode(workspace.tp_atp, lingkup).sort((a, b) => a.urutan_atp - b.urutan_atp),
    [workspace.tp_atp, lingkup]
  );

  const [selectedKodeTp, setSelectedKodeTp] = useState<string>(
    () => sortedTps[0]?.kode_tp ?? ""
  );

  // Sinkronkan pilihan TP bila daftar TP berubah
  useEffect(() => {
    if (sortedTps.length === 0) {
      setSelectedKodeTp("");
      return;
    }
    if (!sortedTps.some((t) => t.kode_tp === selectedKodeTp)) {
      setSelectedKodeTp(sortedTps[0].kode_tp);
    }
  }, [sortedTps, selectedKodeTp]);

  const savedRpm = useMemo(
    () => workspace.rpm_list.find((r) => r.kode_tp === selectedKodeTp) ?? null,
    [workspace.rpm_list, selectedKodeTp]
  );

  const [config, setConfig] = useState<MpiPidConfig>(() => ({
    ...DEFAULT_MPI_PID_CONFIG,
    sceneCount: savedRpm?.prompt_mpi_pid.scene_count === 4 ? 4 : 5,
  }));

  const [leftTab, setLeftTab] = useState<Modul6LeftTab>(initialLeftTab);
  const [htmlCode, setHtmlCode] = useState<string>(
    () => savedRpm?.prompt_mpi_pid.generated_html_artifact ?? ""
  );

  // Sinkronkan kode HTML tersimpan saat guru berpindah TP
  useEffect(() => {
    setHtmlCode(savedRpm?.prompt_mpi_pid.generated_html_artifact ?? "");
  }, [selectedKodeTp, savedRpm?.rpm_id]);

  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [resolutionId, setResolutionId] = useState<StageResolutionId>("hd");
  const [touchSimActive, setTouchSimActive] = useState(false);
  const [touchAudit, setTouchAudit] = useState<PidTouchAuditReport | null>(null);
  const [reticlePos, setReticlePos] = useState<{ x: number; y: number } | null>(null);

  // Mode Anotasi Stylus
  const [stylusActive, setStylusActive] = useState(false);
  const [stylusColor, setStylusColor] = useState<string>(STYLUS_COLORS[1].hex);
  const [stylusEraser, setStylusEraser] = useState(false);
  const [hasStrokes, setHasStrokes] = useState(false);

  const stageFrameRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const [stageWidth, setStageWidth] = useState(800);

  const activeResolution = useMemo(
    () => STAGE_RESOLUTIONS.find((r) => r.id === resolutionId) ?? STAGE_RESOLUTIONS[0],
    [resolutionId]
  );

  const contextSummary = useMemo(
    () => extractMpiContextSummary(workspace, { kodeTp: selectedKodeTp || undefined }),
    [workspace, selectedKodeTp]
  );

  const promptText = useMemo(
    () =>
      buildMpiPidPrompt(workspace, {
        kodeTp: selectedKodeTp || undefined,
        config,
      }),
    [workspace, selectedKodeTp, config]
  );

  const promptStats = useMemo(() => estimatePromptStats(promptText), [promptText]);

  const htmlValidation = useMemo(
    () => (htmlCode.trim() ? validateMpiHtmlForPid(htmlCode) : null),
    [htmlCode]
  );

  const iframeSrcDoc = useMemo(
    () => injectPidTouchSimulator(htmlCode, touchSimActive),
    [htmlCode, touchSimActive]
  );

  // Simpan artefak HTML5 & prompt ke ws.rpm_list secara aman
  const persistMpiArtifact = useCallback(
    (nextHtml: string | null, nextPromptText: string, nextSceneCount: 4 | 5) => {
      const targetTp = sortedTps.find((t) => t.kode_tp === selectedKodeTp);
      if (!targetTp) return;

      const existingIdx = workspace.rpm_list.findIndex((r) => r.kode_tp === targetTp.kode_tp);
      const baseRpm =
        existingIdx >= 0
          ? workspace.rpm_list[existingIdx]
          : createDeterministicRpmForTp(targetTp, workspace);

      const updatedRpm: RpmItem = {
        ...baseRpm,
        prompt_mpi_pid: {
          target_hardware: "PID_IFP_16_9_TOUCH",
          scene_count: nextSceneCount,
          prompt_text: nextPromptText,
          generated_html_artifact: nextHtml && nextHtml.trim() ? nextHtml : null,
        },
      };

      if (existingIdx >= 0) {
        const nextList = [...workspace.rpm_list];
        nextList[existingIdx] = updatedRpm;
        onChangeRpmList(nextList);
      } else {
        onChangeRpmList([...workspace.rpm_list, updatedRpm]);
      }
    },
    [onChangeRpmList, selectedKodeTp, sortedTps, workspace]
  );

  // Pantau lebar Stage 16:9 untuk skala proporsional iframe & resolusi kanvas stylus
  useEffect(() => {
    const el = stageFrameRef.current;
    if (!el) return;

    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setStageWidth(rect.width);
      }
      const canvas = canvasRef.current;
      if (canvas && rect.width > 0 && rect.height > 0) {
        const dpr = typeof window !== "undefined" ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const targetW = Math.round(rect.width * dpr);
        const targetH = Math.round(rect.height * dpr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.scale(dpr, dpr);
          }
        }
      }
    };

    syncSize();
    if (typeof ResizeObserver !== "undefined") {
      const obs = new ResizeObserver(syncSize);
      obs.observe(el);
      return () => obs.disconnect();
    }
    return undefined;
  }, []);

  // Dengarkan laporan audit numerik dari harness Simulasi Sentuh di dalam iframe sandbox
  useEffect(() => {
    if (!touchSimActive) {
      setTouchAudit(null);
      return;
    }
    const handleMessage = (event: MessageEvent) => {
      const data = event.data as Record<string, unknown> | null;
      if (!data || data.type !== "PID_TOUCH_AUDIT") return;
      if (
        typeof data.total === "number" &&
        typeof data.passed === "number" &&
        typeof data.failed === "number" &&
        typeof data.hasVerticalScroll === "boolean"
      ) {
        setTouchAudit({
          total: data.total,
          passed: data.passed,
          failed: data.failed,
          hasVerticalScroll: data.hasVerticalScroll,
        });
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [touchSimActive]);

  const iframeScale = stageWidth / activeResolution.width;
  const scaledReticlePx = Math.max(22, Math.round(64 * iframeScale));

  async function handleCopyPrompt() {
    const res = await copyPromptWithStats(promptText);
    persistMpiArtifact(htmlCode, promptText, config.sceneCount);
    setCopyFeedback(
      res.copied
        ? `Tersalin ke Clipboard (${res.chars.toLocaleString("id-ID")} karakter • ~${res.estimatedTokens.toLocaleString("id-ID")} token)`
        : "Gagal menyalin otomatis — silakan salin manual dari kotak Prompt."
    );
    window.setTimeout(() => setCopyFeedback(null), 2400);
  }

  function handleLoadDemoMpi() {
    const demoHtml = buildDemoMpiHtml(workspace, {
      kodeTp: selectedKodeTp || undefined,
      config,
    });
    setHtmlCode(demoHtml);
    setLeftTab("html");
    persistMpiArtifact(demoHtml, promptText, config.sceneCount);
  }

  function handleHtmlEditorChange(nextVal: string) {
    setHtmlCode(nextVal);
    persistMpiArtifact(nextVal, promptText, config.sceneCount);
  }

  function handleClearHtml() {
    setHtmlCode("");
    setTouchAudit(null);
    persistMpiArtifact(null, promptText, config.sceneCount);
  }

  function handleDownloadHtml(forceDownload = false) {
    if (!htmlCode.trim()) return;
    const mapel = workspace.bskapSnapshot?.metadata.mata_pelajaran ?? "MataPelajaran";
    const fase = workspace.bskapSnapshot?.metadata.fase ?? workspace.profil_dan_kalender.fase;
    const kodeTp = selectedKodeTp || "MPI";
    const res = exportMpiHtml(htmlCode, { mapel, fase, kodeTp, forceDownload });
    if (res.downloaded) {
      setCopyFeedback(`Berkas ${res.filename} berhasil diunduh (Offline-Ready PID/IFP)`);
      window.setTimeout(() => setCopyFeedback(null), 2800);
    } else {
      setCopyFeedback(
        `PID Pre-Export Validator menemukan ${res.validation.warnings.length} peringatan — tinjau daftar cek sebelum mengunduh.`
      );
      window.setTimeout(() => setCopyFeedback(null), 3500);
    }
  }

  function handleToggleFullscreen() {
    const el = stageFrameRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  }

  // Handler Kanvas Anotasi Stylus (Pointer Events)
  function getCanvasPoint(e: React.PointerEvent<HTMLCanvasElement>): { x: number; y: number } {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  function handleCanvasPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!stylusActive) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drawingRef.current = true;
    const pt = getCanvasPoint(e);
    lastPointRef.current = pt;

    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (stylusEraser) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 20;
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = stylusColor;
      ctx.lineWidth = 3.5;
    }
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
    ctx.restore();
    setHasStrokes(true);
  }

  function handleCanvasPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!stylusActive || !drawingRef.current || !lastPointRef.current) return;
    e.preventDefault();
    const pt = getCanvasPoint(e);
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (stylusEraser) {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = 20;
    } else {
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = stylusColor;
      ctx.lineWidth = 3.5;
    }
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    ctx.restore();
    lastPointRef.current = pt;
  }

  function handleCanvasPointerEnd() {
    drawingRef.current = false;
    lastPointRef.current = null;
  }

  function handleClearStylus() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasStrokes(false);
  }

  function handleStagePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!touchSimActive || stylusActive) {
      if (reticlePos) setReticlePos(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setReticlePos({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  }

  return (
    <div className="m6-layout">
      {/* PANEL KIRI: Konfigurasi PID/IFP, Konteks Modul 5, Prompt & Editor HTML5 */}
      <section className="panel m6-left" aria-label="Panel Konfigurasi dan Prompt MPI PID">
        <div className="m6-section-head">
          <div>
            <h2 className="m6-title">Konfigurasi Studio MPI (PID / IFP)</h2>
            <p className="m6-subtitle">
              Konteks TP, skenario, &amp; soal ditarik otomatis dari Modul 5.
            </p>
          </div>
          <span className={contextSummary.hasSavedRpm ? "pill pill--emerald" : "pill pill--apricot"}>
            {contextSummary.hasSavedRpm ? "Sinkron RPM M5" : "Draf Deterministik"}
          </span>
        </div>

        {/* Pemilih TP / RPM Aktif */}
        <div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 4 }}>
            <label htmlFor="m6-tp-select" className="m6-field-label" style={{ marginBottom: 0 }}>
              Tujuan Pembelajaran (TP) &amp; RPM Sumber (Modul 5)
            </label>
            <span className="pill pill--violet">{lingkupLabel}</span>
          </div>
          {sortedTps.length > 0 ? (
            <select
              id="m6-tp-select"
              className="m6-select"
              value={selectedKodeTp}
              onChange={(e) => setSelectedKodeTp(e.target.value)}
            >
              {sortedTps.map((tp) => {
                const hasRpm = workspace.rpm_list.some((r) => r.kode_tp === tp.kode_tp);
                return (
                  <option key={tp.kode_tp} value={tp.kode_tp}>
                    [{tp.kode_tp}] Sem {tp.semester} ({tp.alokasi_jp} JP){hasRpm ? " ✓ RPM" : ""} —{" "}
                    {tp.kalimat_tp.slice(0, 62)}
                    {tp.kalimat_tp.length > 62 ? "..." : ""}
                  </option>
                );
              })}
            </select>
          ) : (
            <div className="m6-context-box">
              <p className="m6-context-tp">
                Belum ada TP pada Modul 3. Turunkan minimal 1 TP di Modul 3 dan lengkapi RPM di
                Modul 5 agar konteks MPI otomatis terisi.
              </p>
              <div className="m6-action-bar">
                {onGoToModule3 ? (
                  <button type="button" className="btn-secondary" onClick={onGoToModule3}>
                    Buka Modul 3 (TP–ATP)
                  </button>
                ) : null}
                {onGoToModule5 ? (
                  <button type="button" className="btn-secondary" onClick={onGoToModule5}>
                    Buka Modul 5 (RPM)
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </div>

        {/* Ringkasan Konteks Otomatis Modul 5 */}
        {contextSummary.ready ? (
          <div className="m6-context-box">
            <div className="m6-section-head">
              <strong style={{ fontSize: 13 }}>{contextSummary.topikPembelajaran}</strong>
              {onGoToModule5 ? (
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ height: 28, padding: "0 10px", fontSize: 12 }}
                  onClick={onGoToModule5}
                >
                  Sunting di M5
                </button>
              ) : null}
            </div>
            <p className="m6-context-tp">{contextSummary.kalimatTp}</p>
            <div className="m6-context-meta">
              <span className="pill pill--violet tabular-nums">
                {contextSummary.kodeTp} • {contextSummary.alokasiJp} JP ({contextSummary.totalMenit} mnt)
              </span>
              <span className="pill pill--emerald tabular-nums">
                {contextSummary.jumlahLangkahSkenario} Langkah RPM
              </span>
              <span className="pill pill--apricot tabular-nums">
                {contextSummary.jumlahSoalCekPemahaman} Soal Cek Pemahaman
              </span>
            </div>
          </div>
        ) : null}

        {/* Parameter Teknis Wajib PID / IFP */}
        <div className="m6-config-box">
          <div className="m6-config-row">
            <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--text-primary)" }}>
              Jumlah Scene 16:9 (Zero Scroll)
            </span>
            <div className="segmented" role="tablist" aria-label="Pilih jumlah scene MPI">
              <button
                type="button"
                role="tab"
                aria-selected={config.sceneCount === 5}
                className={`segmented__item ${config.sceneCount === 5 ? "segmented__item--active" : ""}`}
                onClick={() => setConfig((c) => ({ ...c, sceneCount: 5 }))}
              >
                5 Scene
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={config.sceneCount === 4}
                className={`segmented__item ${config.sceneCount === 4 ? "segmented__item--active" : ""}`}
                onClick={() => setConfig((c) => ({ ...c, sceneCount: 4 }))}
              >
                4 Scene
              </button>
            </div>
          </div>

          <div className="m6-check-list">
            <label className="m6-check-item">
              <span className="m6-check-item__left">
                <input type="checkbox" checked readOnly disabled />
                <span>Target Sentuh &ge; 64&times;64px, Font &ge; 24px, Kontras &ge; 7:1</span>
              </span>
              <span className="pill pill--emerald">Wajib</span>
            </label>
            <label className="m6-check-item">
              <span className="m6-check-item__left">
                <input
                  type="checkbox"
                  checked={config.enforceZeroHover}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, enforceZeroHover: e.target.checked }))
                  }
                />
                <span>Zero Hover-Only &amp; Pointer Events</span>
              </span>
            </label>
            <label className="m6-check-item">
              <span className="m6-check-item__left">
                <input
                  type="checkbox"
                  checked={config.includeStylusCanvas}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, includeStylusCanvas: e.target.checked }))
                  }
                />
                <span>Kanvas Anotasi Stylus &amp; Fullscreen</span>
              </span>
            </label>
            <label className="m6-check-item">
              <span className="m6-check-item__left">
                <input
                  type="checkbox"
                  checked={config.includeSplitScreenCollab}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, includeSplitScreenCollab: e.target.checked }))
                  }
                />
                <span>Lab Manipulatif + Mode 2 Tim Split-Screen</span>
              </span>
            </label>
            <label className="m6-check-item">
              <span className="m6-check-item__left">
                <input
                  type="checkbox"
                  checked={config.includeClassTools}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, includeClassTools: e.target.checked }))
                  }
                />
                <span>Timer Kelas &amp; Web Audio (Offline, Zero CDN)</span>
              </span>
            </label>
          </div>
        </div>

        {/* Bar Aksi Utama */}
        <div className="m6-action-bar">
          <button type="button" className="btn-primary" onClick={handleCopyPrompt}>
            Salin Prompt MPI
          </button>
          <button type="button" className="btn-secondary" onClick={handleLoadDemoMpi}>
            Muat Contoh MPI Demo
          </button>
          <button
            type="button"
            className="btn-secondary"
            disabled={!htmlCode.trim()}
            onClick={() => handleDownloadHtml(false)}
            title="Jalankan PID Pre-Export Validator lalu unduh Single-File HTML5 offline"
          >
            Unduh HTML5 (.html)
          </button>
        </div>

        {copyFeedback ? (
          <span className="pill pill--emerald tabular-nums" role="status">
            {copyFeedback}
          </span>
        ) : null}

        {/* Segmented Tab: Prompt MPI vs Kode HTML5 Offline */}
        <div className="m6-tab-row">
          <div className="segmented" role="tablist" aria-label="Tab Prompt dan Kode HTML5 MPI">
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "prompt"}
              className={`segmented__item ${leftTab === "prompt" ? "segmented__item--active" : ""}`}
              onClick={() => setLeftTab("prompt")}
            >
              Prompt MPI (Siap Salin)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={leftTab === "html"}
              className={`segmented__item ${leftTab === "html" ? "segmented__item--active" : ""}`}
              onClick={() => setLeftTab("html")}
            >
              Kode HTML5 Offline
            </button>
          </div>
          {leftTab === "html" && htmlCode.trim() ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ height: 28, padding: "0 10px", fontSize: 12 }}
              onClick={handleClearHtml}
            >
              Bersihkan
            </button>
          ) : null}
        </div>

        {leftTab === "prompt" ? (
          <>
            <textarea
              aria-label="Prompt MPI PID/IFP siap salin"
              className="m6-code-area mono"
              value={promptText}
              readOnly
            />
            <div className="m6-code-footer tabular-nums">
              <span>
                {promptStats.chars.toLocaleString("id-ID")} karakter • estimasi ~
                {promptStats.estimatedTokens.toLocaleString("id-ID")} token
              </span>
              <span className="pill pill--violet">Turunan Deterministik</span>
            </div>
          </>
        ) : (
          <>
            <textarea
              aria-label="Editor atau area tempel kode Single-File HTML5 MPI"
              className="m6-code-area mono"
              placeholder="Tempel kode Single-File HTML5 hasil LLM di sini, atau klik 'Muat Contoh MPI Demo' untuk langsung menguji Stage Pratinjau 16:9..."
              value={htmlCode}
              onChange={(e) => handleHtmlEditorChange(e.target.value)}
            />
            <div className="m6-code-footer tabular-nums">
              <span>
                {htmlCode.trim()
                  ? `${htmlCode.length.toLocaleString("id-ID")} karakter HTML5`
                  : "Belum ada kode HTML5 dimuat"}
              </span>
              {htmlValidation ? (
                <span className={htmlValidation.valid ? "pill pill--emerald" : "pill pill--rose"}>
                  {htmlValidation.valid
                    ? `Offline-Ready (Zero CDN) • ${htmlValidation.checks.length}/${htmlValidation.checks.length} PID`
                    : `${htmlValidation.warnings.length} Peringatan PID Validator`}
                </span>
              ) : null}
            </div>
            {htmlValidation && !htmlValidation.valid ? (
              <div className="m6-context-box" role="alert" style={{ marginTop: 6 }}>
                <div className="m6-section-head">
                  <strong style={{ fontSize: 12.5, color: "var(--semantic-rose-text)" }}>
                    Checklist PID Pre-Export Validator
                  </strong>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 26, padding: "0 10px", fontSize: 11.5 }}
                    onClick={() => handleDownloadHtml(true)}
                  >
                    Tetap Unduh (.html)
                  </button>
                </div>
                <ul style={{ margin: "6px 0 0 16px", padding: 0, fontSize: 12, color: "var(--text-secondary)" }}>
                  {htmlValidation.checks.map((chk) => (
                    <li key={chk.id} style={{ marginBottom: 2 }}>
                      <strong style={{ color: chk.passed ? "var(--semantic-emerald-text)" : "var(--semantic-rose-text)" }}>
                        {chk.passed ? "✓" : "✗"} {chk.label}:
                      </strong>{" "}
                      {chk.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
      </section>

      {/* PANEL KANAN: Stage Pratinjau 16:9 Ber-Sandbox + Simulasi Sentuh + Mode Anotasi Stylus */}
      <section className="panel m6-right" aria-label="Stage Pratinjau MPI Layar Sentuh 16:9">
        <div className="m6-stage-toolbar">
          <div className="m6-stage-toolbar__group">
            <div className="segmented" role="tablist" aria-label="Resolusi Simulasi PID/IFP">
              {STAGE_RESOLUTIONS.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  role="tab"
                  aria-selected={resolutionId === res.id}
                  className={`segmented__item tabular-nums ${
                    resolutionId === res.id ? "segmented__item--active" : ""
                  }`}
                  onClick={() => setResolutionId(res.id)}
                >
                  {res.label}
                </button>
              ))}
            </div>
          </div>

          <div className="m6-stage-toolbar__group">
            <button
              type="button"
              className={`m6-toggle-btn ${touchSimActive ? "m6-toggle-btn--active" : ""}`}
              aria-pressed={touchSimActive}
              onClick={() => setTouchSimActive((v) => !v)}
              title="Nonaktifkan efek :hover dan tampilkan overlay audit batas minimal target sentuh 64×64px"
            >
              Simulasi Sentuh 64&times;64px
            </button>
            <button
              type="button"
              className={`m6-toggle-btn ${stylusActive ? "m6-toggle-btn--terracotta" : ""}`}
              aria-pressed={stylusActive}
              onClick={() => setStylusActive((v) => !v)}
              title="Aktifkan kanvas coretan stylus transparan di atas Stage 16:9"
            >
              Mode Anotasi Stylus
            </button>
            <button
              type="button"
              className="m6-toggle-btn"
              onClick={handleToggleFullscreen}
              title="Uji tampilan layar penuh pada PID/IFP"
            >
              Fullscreen
            </button>
          </div>
        </div>

        {/* Sub-Toolbar Pilihan Warna & Hapus saat Mode Anotasi Stylus aktif */}
        {stylusActive ? (
          <div className="m6-stylus-bar" role="toolbar" aria-label="Alat Anotasi Stylus">
            <div className="m6-stylus-swatches">
              <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
                Tinta Stylus:
              </span>
              {STYLUS_COLORS.map((swatch) => (
                <button
                  key={swatch.id}
                  type="button"
                  aria-label={swatch.label}
                  title={swatch.label}
                  className={`m6-swatch-btn ${
                    !stylusEraser && stylusColor === swatch.hex ? "m6-swatch-btn--active" : ""
                  }`}
                  style={{ backgroundColor: swatch.hex }}
                  onClick={() => {
                    setStylusEraser(false);
                    setStylusColor(swatch.hex);
                  }}
                />
              ))}
              <button
                type="button"
                className={`m6-toggle-btn ${stylusEraser ? "m6-toggle-btn--active" : ""}`}
                aria-pressed={stylusEraser}
                onClick={() => setStylusEraser((v) => !v)}
              >
                Penghapus
              </button>
            </div>
            <div className="m6-stage-toolbar__group">
              <button
                type="button"
                className="btn-secondary"
                style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                onClick={handleClearStylus}
              >
                Hapus Coretan
              </button>
            </div>
          </div>
        ) : null}

        {/* Bingkai Stage 16:9 Terkunci */}
        <div
          ref={stageFrameRef}
          className={`m6-stage-frame ${touchSimActive && !stylusActive ? "m6-stage-frame--touch" : ""}`}
          onPointerMove={handleStagePointerMove}
          onPointerLeave={() => setReticlePos(null)}
        >
          <div className="m6-stage-viewport">
            {htmlCode.trim() ? (
              <iframe
                title="Pratinjau MPI Layar Sentuh PID/IFP 16:9"
                className="m6-stage-iframe"
                sandbox="allow-scripts"
                srcDoc={iframeSrcDoc}
                style={{
                  width: activeResolution.width,
                  height: activeResolution.height,
                  transform: `scale(${iframeScale})`,
                }}
              />
            ) : (
              <div className="m6-stage-empty">
                <span className="pill pill--violet">Stage Pratinjau 16:9 • Sandbox Aman</span>
                <h3 className="m6-stage-empty__title">Belum Ada Kode HTML5 MPI Dimuat</h3>
                <p className="m6-stage-empty__desc">
                  Salin <strong>Prompt MPI</strong> ke LLM pilihan Anda lalu tempel kode Single-File
                  HTML5 di tab <strong>Kode HTML5 Offline</strong>, atau muat contoh demo interaktif
                  yang langsung menarik TP &amp; soal dari Modul 5.
                </p>
                <div className="m6-action-bar">
                  <button type="button" className="btn-primary" onClick={handleLoadDemoMpi}>
                    Muat Contoh MPI Demo
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setLeftTab("html")}
                  >
                    Tempel Kode HTML5
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Indikator Ujung Jari 64×64px (diskalakan proporsional ke resolusi simulasi) */}
          {touchSimActive && !stylusActive && reticlePos ? (
            <div
              className="m6-finger-reticle"
              style={{
                left: reticlePos.x,
                top: reticlePos.y,
                width: scaledReticlePx,
                height: scaledReticlePx,
              }}
              aria-hidden="true"
            >
              <span className="m6-finger-reticle__label">64×64</span>
            </div>
          ) : null}

          {/* Kanvas Anotasi Stylus Transparan */}
          <canvas
            ref={canvasRef}
            aria-label="Kanvas Anotasi Stylus di atas Stage 16:9"
            className={`m6-stylus-canvas ${stylusActive ? "m6-stylus-canvas--active" : ""}`}
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onPointerUp={handleCanvasPointerEnd}
            onPointerCancel={handleCanvasPointerEnd}
          />
        </div>

        {/* Strip Status Bawah Stage */}
        <div className="m6-stage-status tabular-nums">
          <div className="m6-stage-status__group">
            <span className="pill pill--emerald">
              Isolasi: iframe sandbox=&quot;allow-scripts&quot;
            </span>
            <span className="pill pill--neutral">
              Simulasi: {activeResolution.width}×{activeResolution.height} ({Math.round(iframeScale * 100)}%)
            </span>
            {hasStrokes ? (
              <span className="pill pill--apricot">Coretan Stylus Aktif</span>
            ) : null}
          </div>

          <div className="m6-stage-status__group">
            {touchSimActive ? (
              touchAudit ? (
                <>
                  <span
                    className={
                      touchAudit.failed === 0 ? "pill pill--emerald" : "pill pill--rose"
                    }
                  >
                    Target &ge;64px: {touchAudit.passed}/{touchAudit.total} lolos
                    {touchAudit.failed > 0 ? ` (${touchAudit.failed} terlalu kecil)` : ""}
                  </span>
                  <span
                    className={
                      !touchAudit.hasVerticalScroll ? "pill pill--emerald" : "pill pill--rose"
                    }
                  >
                    {!touchAudit.hasVerticalScroll ? "Zero Vertical Scroll ✓" : "Ada Vertical Scroll"}
                  </span>
                </>
              ) : (
                <span className="pill pill--violet">
                  Simulasi Sentuh 64×64px Aktif (Hover Dinonaktifkan)
                </span>
              )
            ) : (
              <span>Aktifkan Simulasi Sentuh 64×64px untuk audit tombol &amp; hover.</span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
