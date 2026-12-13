import { useEffect, useId, useMemo, useState } from "react";
import {
  filterTpByPeriode,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
} from "../../../domain/calendarEngine";
import { DIMENSI_PROFIL_LULUSAN_8 } from "../../../domain/jpBudgetEngine";
import {
  KKTP_MODEL_LABELS,
  normalizeKktpConfig,
  RUBRIK_LEVEL_META,
} from "../../../domain/protaPromesEngine";
import {
  buildObservasiDimensi,
  buildSyncedLkpdFromPengalaman,
  calculateTpMeetingAllocation,
  createDeterministicRpmForTp,
  distributeStepMinutes,
  evaluateRpmDurationBudget,
  getRubrik4LevelConversionTable,
  PRAKTIK_PEDAGOGIS_OPTIONS,
  PRINSIP_PM_META,
  SINTAKS_PM_META,
  syncLampiranRubrikFromKktp,
  syncPengalamanBelajarSummary,
} from "../../../domain/rpmEngine";
import type {
  BentukSoalRpm,
  JenisPengetahuanMateri,
  KktpRubrikAspek,
  LevelKognitifSoal,
  PrinsipPembelajaranMendalam,
  RpmAsesmenTahap,
  RpmButirSoal,
  RpmItem,
  RpmLangkahKegiatan,
  TeacherWorkspaceState,
} from "../../../domain/types";
import { copyPromptWithStats, estimatePromptStats } from "../../../exporters/copyPrompt";
import { buildRpmPrompt } from "../../../prompts/buildRpmPrompt";
import "./RpmEditorModule.css";

export type Modul5ViewMode = "all" | "inti" | "lkpd" | "rubrik" | "prompt";

export type Modul5SectionAnchor =
  | "identitas"
  | "identifikasi"
  | "desain"
  | "pengalaman"
  | "asesmen"
  | "lkpd"
  | "rubrik"
  | "prompt";

export interface RpmEditorModuleProps {
  workspace: TeacherWorkspaceState;
  onChangeRpmList: (nextRpmList: RpmItem[]) => void;
  onGoToModule2?: () => void;
  onGoToModule3?: () => void;
  onGoToModule4?: () => void;
  initialViewMode?: Modul5ViewMode;
  initialSelectedTpCode?: string;
}

const JENIS_PENGETAHUAN_OPTIONS: readonly JenisPengetahuanMateri[] = [
  "Faktual & Konseptual",
  "Konseptual & Prosedural",
  "Prosedural & Metakognitif",
  "Faktual, Konseptual, Prosedural & Metakognitif",
];

const LEVEL_KOGNITIF_OPTIONS: readonly LevelKognitifSoal[] = [
  "L1 — Pemahaman",
  "L2 — Penerapan",
  "L3 — Penalaran (HOTS)",
];

const BENTUK_SOAL_OPTIONS: readonly BentukSoalRpm[] = [
  "Uraian Kontekstual",
  "Pilihan Ganda Kompleks",
  "Studi Kasus / Unjuk Kerja",
];

const OUTLINE_ITEMS: ReadonlyArray<{
  id: Modul5SectionAnchor;
  label: string;
  requiredMode?: Exclude<Modul5ViewMode, "all">;
}> = [
  { id: "identitas", label: "Identitas & Info Umum", requiredMode: "inti" },
  { id: "identifikasi", label: "I. Identifikasi", requiredMode: "inti" },
  { id: "desain", label: "II. Desain Pembelajaran", requiredMode: "inti" },
  { id: "pengalaman", label: "III. Pengalaman Belajar", requiredMode: "inti" },
  { id: "asesmen", label: "IV. Asesmen Pembelajaran", requiredMode: "inti" },
  { id: "lkpd", label: "Lampiran 1: LKPD (1-on-1)", requiredMode: "lkpd" },
  { id: "rubrik", label: "Lampiran 2: Rubrik & Soal", requiredMode: "rubrik" },
  { id: "prompt", label: "Inspektor Prompt RPM", requiredMode: "prompt" },
];

export function RpmEditorModule({
  workspace,
  onChangeRpmList,
  onGoToModule2,
  onGoToModule3,
  onGoToModule4,
  initialViewMode = "all",
  initialSelectedTpCode,
}: RpmEditorModuleProps) {
  const uid = useId();
  const snapshot = workspace.bskapSnapshot;
  const profil = workspace.profil_dan_kalender;
  const lingkup = resolveLingkupPeriode(profil.lingkup_periode);
  const lingkupLabel = getLingkupPeriodeShortLabel(lingkup);

  const sortedTpList = useMemo(
    () =>
      filterTpByPeriode(workspace.tp_atp, lingkup).sort((a, b) => a.urutan_atp - b.urutan_atp),
    [workspace.tp_atp, lingkup]
  );

  const scopedRpmCount = useMemo(() => {
    const codes = new Set(sortedTpList.map((t) => t.kode_tp));
    return workspace.rpm_list.filter((r) => codes.has(r.kode_tp)).length;
  }, [workspace.rpm_list, sortedTpList]);

  const [selectedTpCode, setSelectedTpCode] = useState<string>(
    () => initialSelectedTpCode ?? sortedTpList[0]?.kode_tp ?? ""
  );
  const [viewMode, setViewMode] = useState<Modul5ViewMode>(initialViewMode);
  const [activeAnchor, setActiveAnchor] = useState<Modul5SectionAnchor>("identitas");
  const [copyFeedback, setCopyFeedback] = useState<{
    chars: number;
    tokens: number;
  } | null>(null);

  useEffect(() => {
    if (sortedTpList.length === 0) {
      if (selectedTpCode !== "") setSelectedTpCode("");
      return;
    }
    if (!sortedTpList.some((tp) => tp.kode_tp === selectedTpCode)) {
      setSelectedTpCode(sortedTpList[0].kode_tp);
    }
  }, [sortedTpList, selectedTpCode]);

  const activeTp = useMemo(
    () =>
      sortedTpList.find((tp) => tp.kode_tp === selectedTpCode) ??
      sortedTpList[0] ??
      null,
    [sortedTpList, selectedTpCode]
  );

  const existingRpm = useMemo(
    () =>
      activeTp
        ? workspace.rpm_list.find((item) => item.kode_tp === activeTp.kode_tp) ?? null
        : null,
    [workspace.rpm_list, activeTp]
  );

  const activeRpm = useMemo(() => {
    if (!activeTp) return null;
    return existingRpm ?? createDeterministicRpmForTp(activeTp, workspace);
  }, [activeTp, existingRpm, workspace]);

  // Simpan otomatis draf deterministik awal ke TeacherWorkspaceState ketika TP dipilih dan belum ada di rpm_list
  useEffect(() => {
    if (!activeTp || existingRpm) return;
    const draft = createDeterministicRpmForTp(activeTp, workspace);
    onChangeRpmList([...workspace.rpm_list, draft]);
  }, [activeTp, existingRpm, workspace, onChangeRpmList]);

  useEffect(() => {
    if (!copyFeedback) return;
    const timer = window.setTimeout(() => setCopyFeedback(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  const activeElemen = useMemo(() => {
    if (!snapshot || !activeTp) return null;
    return (
      snapshot.cp.capaian_pembelajaran_fase.elemen.find(
        (el) => el.kode === activeTp.kode_elemen
      ) ?? snapshot.cp.capaian_pembelajaran_fase.elemen[0] ?? null
    );
  }, [snapshot, activeTp]);

  const meetingAlloc = useMemo(() => {
    if (!activeTp) {
      return calculateTpMeetingAllocation(0, profil.durasi_jp_menit, profil.jadwal_mingguan);
    }
    return calculateTpMeetingAllocation(
      activeTp.alokasi_jp,
      profil.durasi_jp_menit,
      profil.jadwal_mingguan
    );
  }, [activeTp, profil.durasi_jp_menit, profil.jadwal_mingguan]);

  const durationBudget = useMemo(() => {
    if (!activeRpm) {
      return evaluateRpmDurationBudget([], 0);
    }
    return evaluateRpmDurationBudget(
      activeRpm.pengalaman_belajar.langkah_kegiatan,
      meetingAlloc.totalMenit
    );
  }, [activeRpm, meetingAlloc.totalMenit]);

  const normalizedKktp = useMemo(() => {
    if (!activeTp) return null;
    return normalizeKktpConfig(activeTp, snapshot);
  }, [activeTp, snapshot]);

  const promesWeeks = useMemo(() => {
    if (!activeTp) return [];
    return workspace.prota_promes.distribusi_mingguan.filter(
      (d) => d.kode_tp === activeTp.kode_tp && d.jp > 0
    );
  }, [workspace.prota_promes.distribusi_mingguan, activeTp]);

  const promptText = useMemo(() => {
    if (!activeTp || !activeRpm) return buildRpmPrompt(workspace);
    return buildRpmPrompt(workspace, {
      kodeTp: activeTp.kode_tp,
      rpmOverride: activeRpm,
    });
  }, [workspace, activeTp, activeRpm]);

  const promptStats = useMemo(() => estimatePromptStats(promptText), [promptText]);

  const explicitPdfDimensi = useMemo(
    () =>
      snapshot?.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan
        .tersebut_eksplisit ?? [],
    [snapshot]
  );

  if (!snapshot) {
    return (
      <section className="panel m5-empty">
        <span className="pill pill--apricot">Snapshot BSKAP Belum Dimuat</span>
        <h2 className="m5-empty__title">
          Pilih Mata Pelajaran &amp; Fase pada Modul 2 Terlebih Dahulu
        </h2>
        <p className="m5-empty__desc">
          Editor Rencana Pembelajaran Mendalam (RPM) membutuhkan snapshot Capaian Pembelajaran
          resmi KepKa BSKAP Nomor 046/H/KR/2025 pada <code>ws.bskapSnapshot</code> agar kutipan CP
          tetap verbatim dan bebas halusinasi.
        </p>
        {onGoToModule2 && (
          <div className="m5-empty__actions">
            <button type="button" className="btn-primary" onClick={onGoToModule2}>
              Buka Katalog BSKAP (Modul 2) →
            </button>
          </div>
        )}
      </section>
    );
  }

  if (!activeTp || !activeRpm) {
    return (
      <section className="panel m5-empty">
        <span className="pill pill--violet">
          {workspace.tp_atp.length === 0
            ? "Belum Ada TP di Modul 3"
            : `Belum Ada TP pada ${lingkupLabel}`}
        </span>
        <h2 className="m5-empty__title">
          Turunkan Tujuan Pembelajaran (TP–ATP) Sebelum Menyusun RPM
        </h2>
        <p className="m5-empty__desc">
          {workspace.tp_atp.length === 0
            ? "Setiap dokumen RPM, Lampiran LKPD 1-on-1, dan Lampiran Rubrik 4 Tingkat terikat secara deterministik pada satu Tujuan Pembelajaran (TP), alokasi JP Modul 1, serta kriteria KKTP Modul 4."
            : `Tidak ada TP pada lingkup periode ${lingkupLabel}. Tambahkan TP pada periode ini di Modul 3 atau ubah Lingkup Periode Penyusunan di Modul 1.`}
        </p>
        {onGoToModule3 && (
          <div className="m5-empty__actions">
            <button type="button" className="btn-primary" onClick={onGoToModule3}>
              Susun TP–ATP di Modul 3 →
            </button>
          </div>
        )}
      </section>
    );
  }

  const currentTp = activeTp;
  const currentRpm = activeRpm;

  function commitRpm(nextItem: RpmItem) {
    const exists = workspace.rpm_list.some((r) => r.kode_tp === nextItem.kode_tp);
    const nextList = exists
      ? workspace.rpm_list.map((r) => (r.kode_tp === nextItem.kode_tp ? nextItem : r))
      : [...workspace.rpm_list, nextItem];
    onChangeRpmList(nextList);
  }

  function handleRegenerateDraft() {
    const fresh = createDeterministicRpmForTp(currentTp, workspace);
    commitRpm(fresh);
  }

  async function handleCopyPrompt() {
    const stats = await copyPromptWithStats(promptText);
    setCopyFeedback({
      chars: stats.chars,
      tokens: stats.estimatedTokens,
    });
  }

  function handleJumpToSection(anchor: Modul5SectionAnchor) {
    setActiveAnchor(anchor);
    if (anchor === "prompt") {
      setViewMode("prompt");
      return;
    }
    if (
      viewMode !== "all" &&
      ((anchor === "lkpd" && viewMode !== "lkpd") ||
        (anchor === "rubrik" && viewMode !== "rubrik") ||
        (["identitas", "identifikasi", "desain", "pengalaman", "asesmen"].includes(anchor) &&
          viewMode !== "inti"))
    ) {
      setViewMode("all");
    }
    if (typeof document !== "undefined") {
      window.requestAnimationFrame(() => {
        const el = document.getElementById(`m5-sec-${anchor}`);
        el?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }

  function handleToggleDimensi(dim: string) {
    const curr = currentRpm.identifikasi.dimensi_profil_lulusan;
    const nextDim = curr.includes(dim)
      ? curr.length > 1
        ? curr.filter((d) => d !== dim)
        : curr
      : [...curr, dim];
    commitRpm({
      ...currentRpm,
      identifikasi: {
        ...currentRpm.identifikasi,
        dimensi_profil_lulusan: nextDim,
      },
      lampiran_rubrik: {
        ...currentRpm.lampiran_rubrik,
        observasi_dimensi: buildObservasiDimensi(nextDim),
      },
    });
  }

  function handleUpdateStep(stepId: string, patch: Partial<RpmLangkahKegiatan>) {
    const nextSteps = currentRpm.pengalaman_belajar.langkah_kegiatan.map((s) =>
      s.id === stepId ? { ...s, ...patch } : s
    );
    const nextPengalaman = syncPengalamanBelajarSummary({
      ...currentRpm.pengalaman_belajar,
      langkah_kegiatan: nextSteps,
    });
    commitRpm({
      ...currentRpm,
      pengalaman_belajar: nextPengalaman,
    });
  }

  function handleToggleStepPrinsip(step: RpmLangkahKegiatan, key: PrinsipPembelajaranMendalam) {
    const has = step.prinsip.includes(key);
    const nextPrinsip = has
      ? step.prinsip.length > 1
        ? step.prinsip.filter((p) => p !== key)
        : step.prinsip
      : [...step.prinsip, key];
    handleUpdateStep(step.id, { prinsip: nextPrinsip });
  }

  function handleRebalanceMinutes() {
    const [m0, m1, m2, m3, m4] = distributeStepMinutes(meetingAlloc.totalMenit);
    const targets = [m0, m1, m2, m3, m4];
    const nextSteps = currentRpm.pengalaman_belajar.langkah_kegiatan.map((s, idx) => ({
      ...s,
      durasi_menit: targets[idx] ?? s.durasi_menit,
    }));
    commitRpm({
      ...currentRpm,
      pengalaman_belajar: syncPengalamanBelajarSummary({
        ...currentRpm.pengalaman_belajar,
        langkah_kegiatan: nextSteps,
      }),
    });
  }

  function handleUpdateAsesmen(
    stage: "awal" | "proses" | "akhir",
    patch: Partial<RpmAsesmenTahap>
  ) {
    commitRpm({
      ...currentRpm,
      asesmen: {
        ...currentRpm.asesmen,
        [stage]: {
          ...currentRpm.asesmen[stage],
          ...patch,
        },
      },
    });
  }

  function handleSyncLkpdFromPengalaman() {
    const elemenNama = activeElemen?.elemen ?? `Elemen ${currentTp.kode_elemen}`;
    const synced = buildSyncedLkpdFromPengalaman(
      currentTp,
      elemenNama,
      currentRpm.pengalaman_belajar,
      currentRpm.lampiran_lkpd
    );
    commitRpm({
      ...currentRpm,
      lampiran_lkpd: synced,
    });
  }

  function handleSyncRubrikFromKktp() {
    const synced = syncLampiranRubrikFromKktp(
      currentTp,
      snapshot,
      currentRpm.identifikasi.dimensi_profil_lulusan,
      currentRpm.lampiran_rubrik
    );
    commitRpm({
      ...currentRpm,
      lampiran_rubrik: synced,
    });
  }

  function updateRubrikRows(nextRows: KktpRubrikAspek[]) {
    const maxScore = Math.max(1, nextRows.length) * 4;
    const batas = currentRpm.lampiran_rubrik.batas_tuntas_konversi;
    commitRpm({
      ...currentRpm,
      lampiran_rubrik: {
        ...currentRpm.lampiran_rubrik,
        rubrik_analitik: nextRows,
        rumus_konversi: `Nilai Akhir = (Total Skor Perolehan / ${maxScore}) × 100 (Tuntas KKTP >= ${batas})`,
      },
    });
  }

  function handleAddRubrikRow() {
    const nextIdx = currentRpm.lampiran_rubrik.rubrik_analitik.length + 1;
    const created: KktpRubrikAspek = {
      id: `rpm_rb_${currentTp.kode_tp}_${Date.now()}_${nextIdx}`,
      aspek: `Aspek Penilaian ${nextIdx}`,
      baru_berkembang: "Masih memerlukan bimbingan penuh untuk menunjukkan indikator dasar.",
      layak: "Menunjukkan pemahaman dasar dengan sedikit kekeliruan prosedur.",
      cakap: "Menunjukkan penguasaan indikator secara tepat, mandiri, dan runtut.",
      mahir: "Menunjukkan penguasaan mendalam, kritis, dan mampu menggeneralisasi solusi.",
    };
    updateRubrikRows([...currentRpm.lampiran_rubrik.rubrik_analitik, created]);
  }

  function handleUpdateButirSoal(soalId: string, patch: Partial<RpmButirSoal>) {
    const nextSoal = currentRpm.lampiran_rubrik.butir_soal.map((s) =>
      s.id === soalId ? { ...s, ...patch } : s
    );
    commitRpm({
      ...currentRpm,
      lampiran_rubrik: {
        ...currentRpm.lampiran_rubrik,
        butir_soal: nextSoal,
      },
    });
  }

  function handleAddButirSoal() {
    const existing = currentRpm.lampiran_rubrik.butir_soal;
    const nextNo = existing.length + 1;
    const defaultIndikator =
      normalizedKktp?.kriteria[0] ?? `Ketercapaian kompetensi TP ${currentTp.kode_tp}`;
    const created: RpmButirSoal = {
      id: `soal_${currentTp.kode_tp}_${Date.now()}_${nextNo}`,
      nomor: nextNo,
      indikator_kktp: defaultIndikator,
      level_kognitif: "L2 — Penerapan",
      bentuk_soal: "Uraian Kontekstual",
      pertanyaan: `Susunlah penyelesaian kontekstual terkait topik ${currentRpm.desain_pembelajaran.topik_pembelajaran}!`,
      kunci_jawaban: "Langkah penyelesaian runtut, tepat konsep, dan kesimpulan sesuai konteks.",
      skor_maksimal: 20,
    };
    commitRpm({
      ...currentRpm,
      lampiran_rubrik: {
        ...currentRpm.lampiran_rubrik,
        butir_soal: [...existing, created],
      },
    });
  }

  function handleDeleteButirSoal(soalId: string) {
    const filtered = currentRpm.lampiran_rubrik.butir_soal
      .filter((s) => s.id !== soalId)
      .map((s, idx) => ({ ...s, nomor: idx + 1 }));
    commitRpm({
      ...currentRpm,
      lampiran_rubrik: {
        ...currentRpm.lampiran_rubrik,
        butir_soal: filtered,
      },
    });
  }

  const showInti = viewMode === "all" || viewMode === "inti";
  const showLkpd = viewMode === "all" || viewMode === "lkpd";
  const showRubrik = viewMode === "all" || viewMode === "rubrik";
  const showPrompt = viewMode === "prompt";

  const stepMemahami = currentRpm.pengalaman_belajar.langkah_kegiatan.find(
    (s) => s.sintaks === "Memahami"
  );
  const stepMengaplikasi = currentRpm.pengalaman_belajar.langkah_kegiatan.find(
    (s) => s.sintaks === "Mengaplikasi"
  );
  const stepMerefleksi = currentRpm.pengalaman_belajar.langkah_kegiatan.find(
    (s) => s.sintaks === "Merefleksi"
  );

  const totalSkorSoal = currentRpm.lampiran_rubrik.butir_soal.reduce(
    (sum, s) => sum + (Number.isFinite(s.skor_maksimal) ? s.skor_maksimal : 0),
    0
  );
  const conversionRows = getRubrik4LevelConversionTable(
    currentRpm.lampiran_rubrik.batas_tuntas_konversi
  );

  return (
    <div className="m5-root">
      <div className="m5-split">
        {/* PANEL KIRI (252px Sticky Outline — DESIGN.md 5.5) */}
        <aside className="panel m5-outline" aria-label="Navigasi Dokumen RPM">
          <div className="m5-outline__cta-stack">
            <button
              type="button"
              className="btn-primary m5-outline__btn-full"
              onClick={handleCopyPrompt}
            >
              {copyFeedback ? "✓ Tersalin ke Clipboard" : "Salin Prompt RPM"}
            </button>
            <button
              type="button"
              className="btn-secondary m5-outline__btn-full"
              onClick={handleRegenerateDraft}
              title="Susun ulang draf deterministik dari CP, JP Modul 1, dan KKTP Modul 4"
            >
              Generate Draft
            </button>
            {copyFeedback && (
              <div className="m5-copy-feedback" role="status">
                <span>Prompt RPM siap ditempel ke AI</span>
                <span className="tabular-nums">
                  {copyFeedback.chars} karakter • ~{copyFeedback.tokens} token
                </span>
              </div>
            )}
          </div>

          <div className="m5-outline__group">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <label className="m5-outline__label" htmlFor={`${uid}-tp-select`}>
                Unit Tujuan Pembelajaran (TP)
              </label>
              <span className="pill pill--violet">{lingkupLabel}</span>
            </div>
            <select
              id={`${uid}-tp-select`}
              className="m5-select"
              value={currentTp.kode_tp}
              onChange={(e) => setSelectedTpCode(e.target.value)}
            >
              {sortedTpList.map((tp) => {
                const hasSaved = workspace.rpm_list.some((r) => r.kode_tp === tp.kode_tp);
                return (
                  <option key={tp.kode_tp} value={tp.kode_tp}>
                    #{tp.urutan_atp} {tp.kode_tp} ({tp.alokasi_jp} JP){hasSaved ? " • Aktif" : ""}
                  </option>
                );
              })}
            </select>
            <div className="m5-tp-meta">
              <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                <span className="tabular-nums">
                  <strong>Sem {currentTp.semester}</strong> • {meetingAlloc.alokasiJp} JP (
                  {meetingAlloc.totalMenit} mnt)
                </span>
                <span className="tabular-nums">
                  {currentRpm.pengalaman_belajar.jumlah_pertemuan} Pertemuan
                </span>
              </div>
              <span style={{ color: "var(--semantic-emerald-text)", fontWeight: 500 }}>
                ● Tersimpan otomatis ({scopedRpmCount}/{sortedTpList.length} RPM)
              </span>
            </div>
          </div>

          <div className="m5-outline__group">
            <span className="m5-outline__label">Outline Dokumen</span>
            <nav className="m5-outline__nav" aria-label="Lompat cepat bagian RPM">
              {OUTLINE_ITEMS.map((item) => {
                const isActive =
                  viewMode === "prompt"
                    ? item.id === "prompt"
                    : activeAnchor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`m5-outline__nav-btn${
                      isActive ? " m5-outline__nav-btn--active" : ""
                    }`}
                    onClick={() => handleJumpToSection(item.id)}
                  >
                    <span>{item.label}</span>
                    <span className="m5-outline__dot" />
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* KANVAS DOKUMEN KANAN (#F9F9F9, lebar baca maks 840px — DESIGN.md 5.5) */}
        <div className="m5-canvas-col">
          <div className="m5-doc-sheet">
            {/* Toolbar Filter Bagian & Badge Provenans */}
            <div className="m5-doc-topbar">
              <div className="segmented" role="tablist" aria-label="Mode tampilan dokumen RPM">
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "all"}
                  className={`segmented__item${
                    viewMode === "all" ? " segmented__item--active" : ""
                  }`}
                  onClick={() => setViewMode("all")}
                >
                  Dokumen Utuh
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "inti"}
                  className={`segmented__item${
                    viewMode === "inti" ? " segmented__item--active" : ""
                  }`}
                  onClick={() => setViewMode("inti")}
                >
                  Inti RPM (I–IV)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "lkpd"}
                  className={`segmented__item${
                    viewMode === "lkpd" ? " segmented__item--active" : ""
                  }`}
                  onClick={() => setViewMode("lkpd")}
                >
                  Lampiran 1: LKPD
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "rubrik"}
                  className={`segmented__item${
                    viewMode === "rubrik" ? " segmented__item--active" : ""
                  }`}
                  onClick={() => setViewMode("rubrik")}
                >
                  Lampiran 2: Rubrik &amp; Soal
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === "prompt"}
                  className={`segmented__item${
                    viewMode === "prompt" ? " segmented__item--active" : ""
                  }`}
                  onClick={() => setViewMode("prompt")}
                >
                  Prompt RPM
                </button>
              </div>

              <div className="m5-doc-topbar__badges">
                <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                <span className="pill pill--violet">Turunan Deterministik</span>
              </div>
            </div>

            {/* ============================================================== */}
            {/* BAGIAN 0: IDENTITAS & INFORMASI UMUM                           */}
            {/* ============================================================== */}
            {showInti && (
              <section
                id="m5-sec-identitas"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-identitas`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-identitas`} className="m5-doc-section__title">
                      Identitas &amp; Informasi Umum Rencana Pembelajaran Mendalam (RPM)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Tersinkron otomatis dari Profil Mengajar &amp; Kalender Modul 1 serta ATP
                      Modul 3
                    </p>
                  </div>
                  <span className="pill pill--neutral tabular-nums">{currentRpm.rpm_id}</span>
                </header>
                <div className="m5-doc-section__body">
                  <table className="m5-identity-table">
                    <tbody>
                      <tr>
                        <th>Satuan Pendidikan &amp; Guru</th>
                        <td>
                          <strong>{profil.nama_sekolah || "-"}</strong> • {profil.nama_guru || "-"}
                        </td>
                      </tr>
                      <tr>
                        <th>Mata Pelajaran &amp; Fase</th>
                        <td>
                          <strong>{snapshot.metadata.mata_pelajaran}</strong> •{" "}
                          {snapshot.metadata.fase} ({snapshot.metadata.target_jenjang}) • Kelas{" "}
                          <strong>{profil.kelas}</strong> • TA{" "}
                          <span className="tabular-nums">{profil.tahun_ajaran}</span>
                        </td>
                      </tr>
                      <tr>
                        <th>Elemen CP &amp; Kode TP</th>
                        <td>
                          Elemen{" "}
                          <strong className="tabular-nums">
                            {activeElemen?.kode ?? currentTp.kode_elemen}
                          </strong>{" "}
                          ({activeElemen?.elemen ?? "-"}) • Kode TP{" "}
                          <code className="mono">{currentTp.kode_tp}</code> (Urutan ATP #
                          <span className="tabular-nums">{currentTp.urutan_atp}</span> • Semester{" "}
                          <span className="tabular-nums">{currentTp.semester}</span>)
                        </td>
                      </tr>
                      <tr>
                        <th>Alokasi Waktu &amp; Pertemuan</th>
                        <td>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              flexWrap: "wrap",
                            }}
                          >
                            <span className="tabular-nums">
                              <strong>{meetingAlloc.alokasiJp} JP</strong> ×{" "}
                              {meetingAlloc.durasiJpMenit} menit ={" "}
                              <strong>{meetingAlloc.totalMenit} menit</strong>
                            </span>
                            <span>•</span>
                            <label
                              htmlFor={`${uid}-jml-pertemuan`}
                              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                            >
                              <span>Jumlah Pertemuan:</span>
                              <input
                                id={`${uid}-jml-pertemuan`}
                                type="number"
                                min={1}
                                max={24}
                                className="m5-input m5-input--compact m5-inline-number tabular-nums"
                                value={currentRpm.pengalaman_belajar.jumlah_pertemuan}
                                onChange={(e) => {
                                  const val = Math.max(1, Math.floor(Number(e.target.value) || 1));
                                  commitRpm({
                                    ...currentRpm,
                                    pengalaman_belajar: {
                                      ...currentRpm.pengalaman_belajar,
                                      jumlah_pertemuan: val,
                                    },
                                  });
                                }}
                              />
                            </label>
                            {promesWeeks.length > 0 && (
                              <span className="pill pill--emerald tabular-nums">
                                Promes:{" "}
                                {promesWeeks
                                  .map((w) => `${w.bulan} M${w.minggu_ke} (${w.jp} JP)`)
                                  .join(", ")}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* BAGIAN I: IDENTIFIKASI                                         */}
            {/* ============================================================== */}
            {showInti && (
              <section
                id="m5-sec-identifikasi"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-identifikasi`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-identifikasi`} className="m5-doc-section__title">
                      Bagian I — Identifikasi
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Pemetaan kesiapan awal murid, karakteristik materi pelajaran, dan 8 Dimensi
                      Profil Lulusan
                    </p>
                  </div>
                  <span className="pill pill--violet">Bagian Inti 1 / 4</span>
                </header>

                <div className="m5-doc-section__body">
                  <div className="m5-field">
                    <label className="m5-field__label" htmlFor={`${uid}-kesiapan-awal`}>
                      <span>Asesmen / Kesiapan Awal Murid</span>
                    </label>
                    <textarea
                      id={`${uid}-kesiapan-awal`}
                      rows={3}
                      className="m5-textarea"
                      value={currentRpm.identifikasi.kesiapan_awal_murid}
                      onChange={(e) =>
                        commitRpm({
                          ...currentRpm,
                          identifikasi: {
                            ...currentRpm.identifikasi,
                            kesiapan_awal_murid: e.target.value,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-jenis-pengetahuan`}>
                        <span>Jenis Pengetahuan Dominan</span>
                      </label>
                      <select
                        id={`${uid}-jenis-pengetahuan`}
                        className="m5-select"
                        value={currentRpm.identifikasi.jenis_pengetahuan}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            identifikasi: {
                              ...currentRpm.identifikasi,
                              jenis_pengetahuan: e.target.value as JenisPengetahuanMateri,
                            },
                          })
                        }
                      >
                        {JENIS_PENGETAHUAN_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-tingkat-kesulitan`}>
                        <span>Tingkat Kesulitan &amp; Jembatan Belajar</span>
                      </label>
                      <input
                        id={`${uid}-tingkat-kesulitan`}
                        type="text"
                        className="m5-input"
                        value={currentRpm.identifikasi.tingkat_kesulitan}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            identifikasi: {
                              ...currentRpm.identifikasi,
                              tingkat_kesulitan: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-karakteristik-materi`}>
                        <span>Karakteristik Materi Pelajaran</span>
                      </label>
                      <textarea
                        id={`${uid}-karakteristik-materi`}
                        rows={3}
                        className="m5-textarea"
                        value={currentRpm.identifikasi.karakteristik_materi}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            identifikasi: {
                              ...currentRpm.identifikasi,
                              karakteristik_materi: e.target.value,
                            },
                          })
                        }
                      />
                    </div>

                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-relevansi-nyata`}>
                        <span>Relevansi dengan Kehidupan Nyata</span>
                      </label>
                      <textarea
                        id={`${uid}-relevansi-nyata`}
                        rows={3}
                        className="m5-textarea"
                        value={currentRpm.identifikasi.relevansi_kehidupan_nyata}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            identifikasi: {
                              ...currentRpm.identifikasi,
                              relevansi_kehidupan_nyata: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="m5-field">
                    <div className="m5-field__label">
                      <span>Dimensi Profil Lulusan (Permendikdasmen No. 10/2025)</span>
                      <span className="m5-field__hint tabular-nums">
                        {currentRpm.identifikasi.dimensi_profil_lulusan.length} / 8 dipilih (sinkron
                        ke Lembar Observasi Lampiran 2)
                      </span>
                    </div>
                    <div className="m5-chip-wrap" role="group" aria-label="8 Dimensi Profil Lulusan">
                      {DIMENSI_PROFIL_LULUSAN_8.map((dim) => {
                        const active = currentRpm.identifikasi.dimensi_profil_lulusan.includes(dim);
                        const isPdfExplicit = explicitPdfDimensi.some((d) =>
                          d.toLowerCase().includes(dim.toLowerCase().split(" ")[0])
                        );
                        return (
                          <button
                            key={dim}
                            type="button"
                            aria-pressed={active}
                            className={`m5-dimensi-chip${
                              active ? " m5-dimensi-chip--active" : ""
                            }`}
                            onClick={() => handleToggleDimensi(dim)}
                          >
                            <span>{active ? "✓" : "+"}</span>
                            <span>{dim}</span>
                            {isPdfExplicit && (
                              <span
                                title="Termuat eksplisit dalam naskah PDF BSKAP mata pelajaran ini"
                                style={{
                                  fontSize: 10.5,
                                  color: "var(--semantic-emerald-text)",
                                  fontWeight: 600,
                                }}
                              >
                                • SK
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* BAGIAN II: DESAIN PEMBELAJARAN                                 */}
            {/* ============================================================== */}
            {showInti && (
              <section
                id="m5-sec-desain"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-desain`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-desain`} className="m5-doc-section__title">
                      Bagian II — Desain Pembelajaran
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Jangkar CP verbatim, TP dari ATP, praktik pedagogis, kemitraan, lingkungan,
                      dan pemanfaatan PID/IFP
                    </p>
                  </div>
                  <span className="pill pill--violet">Bagian Inti 2 / 4</span>
                </header>

                <div className="m5-doc-section__body">
                  {/* Kotak CP Verbatim Read-Only (Anti-Hallucination Guardrail AGENT.md 1.1) */}
                  {activeElemen && (
                    <div className="m5-verbatim-box" data-verbatim-cp="true">
                      <div className="m5-verbatim-box__head">
                        <strong>
                          Capaian Pembelajaran Elemen {activeElemen.kode} — {activeElemen.elemen}
                        </strong>
                        <span className="pill pill--emerald">
                          Verbatim KepKa BSKAP 046/2025 (Read-Only • hal.{" "}
                          <span className="tabular-nums">
                            {activeElemen.halaman.join("–") || "-"}
                          </span>
                          )
                        </span>
                      </div>
                      <p className="m5-verbatim-box__text">{activeElemen.deskripsi_utuh}</p>
                    </div>
                  )}

                  <div className="m5-tp-anchor-box">
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        flexWrap: "wrap",
                      }}
                    >
                      <strong style={{ fontSize: 12.5, color: "var(--accent-violet-pill-text)" }}>
                        Tujuan Pembelajaran Terikat (ATP Urutan #{currentTp.urutan_atp} •{" "}
                        {currentTp.kode_tp})
                      </strong>
                      <span className="pill pill--violet">Turunan Modul 3</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13.5, color: "var(--text-primary)" }}>
                      {currentTp.kalimat_tp}
                    </p>
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-topik`}>
                        <span>Topik Pembelajaran Spesifik</span>
                      </label>
                      <input
                        id={`${uid}-topik`}
                        type="text"
                        className="m5-input"
                        value={currentRpm.desain_pembelajaran.topik_pembelajaran}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              topik_pembelajaran: e.target.value,
                            },
                          })
                        }
                      />
                    </div>

                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-pedagogis`}>
                        <span>Model / Praktik Pedagogis</span>
                      </label>
                      <select
                        id={`${uid}-pedagogis`}
                        className="m5-select"
                        value={currentRpm.desain_pembelajaran.praktik_pedagogis}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              praktik_pedagogis: e.target.value,
                            },
                          })
                        }
                      >
                        {PRAKTIK_PEDAGOGIS_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-strategi`}>
                        <span>Strategi &amp; Metode Pembelajaran</span>
                      </label>
                      <textarea
                        id={`${uid}-strategi`}
                        rows={2}
                        className="m5-textarea"
                        value={currentRpm.desain_pembelajaran.strategi_pedagogis}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              strategi_pedagogis: e.target.value,
                            },
                          })
                        }
                      />
                    </div>

                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-lintas-disiplin`}>
                        <span>Lintas Disiplin Ilmu</span>
                      </label>
                      <textarea
                        id={`${uid}-lintas-disiplin`}
                        rows={2}
                        className="m5-textarea"
                        value={currentRpm.desain_pembelajaran.lintas_disiplin_ilmu}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              lintas_disiplin_ilmu: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-kemitraan`}>
                        <span>Kemitraan Pembelajaran</span>
                      </label>
                      <textarea
                        id={`${uid}-kemitraan`}
                        rows={2}
                        className="m5-textarea"
                        value={currentRpm.desain_pembelajaran.kemitraan_pembelajaran}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              kemitraan_pembelajaran: e.target.value,
                            },
                          })
                        }
                      />
                    </div>

                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-lingkungan`}>
                        <span>Lingkungan Pembelajaran</span>
                      </label>
                      <textarea
                        id={`${uid}-lingkungan`}
                        rows={2}
                        className="m5-textarea"
                        value={currentRpm.desain_pembelajaran.lingkungan_pembelajaran}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            desain_pembelajaran: {
                              ...currentRpm.desain_pembelajaran,
                              lingkungan_pembelajaran: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="m5-field">
                    <label className="m5-field__label" htmlFor={`${uid}-digital`}>
                      <span>Pemanfaatan Digital (Integrasi Layar Sentuh PID / IFP)</span>
                    </label>
                    <textarea
                      id={`${uid}-digital`}
                      rows={2}
                      className="m5-textarea"
                      value={currentRpm.desain_pembelajaran.pemanfaatan_digital}
                      onChange={(e) =>
                        commitRpm({
                          ...currentRpm,
                          desain_pembelajaran: {
                            ...currentRpm.desain_pembelajaran,
                            pemanfaatan_digital: e.target.value,
                          },
                        })
                      }
                    />
                  </div>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* BAGIAN III: PENGALAMAN BELAJAR (MINDFUL/MEANINGFUL/JOYFUL)     */}
            {/* ============================================================== */}
            {showInti && (
              <section
                id="m5-sec-pengalaman"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-pengalaman`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-pengalaman`} className="m5-doc-section__title">
                      Bagian III — Pengalaman Belajar (Memahami → Mengaplikasi → Merefleksi)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Setiap langkah wajib bertanda Prinsip Pembelajaran Mendalam
                      (Berkesadaran/Mindful, Bermakna/Meaningful, Menggembirakan/Joyful)
                    </p>
                  </div>
                  <span className="pill pill--violet">Bagian Inti 3 / 4</span>
                </header>

                <div className="m5-doc-section__body">
                  {/* Meteran Alokasi Menit Deterministik */}
                  <div className="m5-duration-bar">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 13 }}>Anggaran Waktu Skenario:</strong>
                      <span className="tabular-nums" style={{ fontSize: 13 }}>
                        Terpakai <strong>{durationBudget.allocatedMinutes} menit</strong> / Target{" "}
                        <strong>{durationBudget.targetMinutes} menit</strong> (
                        {meetingAlloc.alokasiJp} JP × {meetingAlloc.durasiJpMenit} mnt)
                      </span>
                      {durationBudget.status === "balanced" ? (
                        <span className="pill pill--emerald tabular-nums">Durasi Tepat (100%)</span>
                      ) : durationBudget.status === "under" ? (
                        <span className="pill pill--apricot tabular-nums">
                          Sisa {durationBudget.remainingMinutes} menit
                        </span>
                      ) : (
                        <span className="pill pill--rose tabular-nums">
                          Melebihi {Math.abs(durationBudget.remainingMinutes)} menit
                        </span>
                      )}
                    </div>
                    {durationBudget.status !== "balanced" && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 30, fontSize: 12 }}
                        onClick={handleRebalanceMinutes}
                      >
                        Selaraskan Menit Otomatis
                      </button>
                    )}
                  </div>

                  {/* Daftar Blok Aktivitas (Awal, Memahami, Mengaplikasi, Merefleksi, Penutup) */}
                  {currentRpm.pengalaman_belajar.langkah_kegiatan.map((step) => {
                    const sintaksMeta = step.sintaks ? SINTAKS_PM_META[step.sintaks] : null;
                    return (
                      <article
                        key={step.id}
                        className="m5-step-block"
                        data-sintaks={step.sintaks ?? step.tahap}
                      >
                        <div className="m5-step-block__head">
                          <div className="m5-step-block__title-row">
                            {sintaksMeta ? (
                              <span className={`pill ${sintaksMeta.pillClass}`}>
                                Sintaks: {sintaksMeta.label}
                              </span>
                            ) : (
                              <span className="pill pill--neutral">
                                {step.tahap === "kegiatan_awal" ? "Pembuka" : "Penutup"}
                              </span>
                            )}
                            <h3 className="m5-step-block__title">{step.judul_tahap}</h3>
                          </div>

                          <label className="m5-step-block__minutes">
                            <span>Alokasi:</span>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              aria-label={`Durasi menit ${step.judul_tahap}`}
                              className="m5-input m5-input--compact m5-inline-number tabular-nums"
                              value={step.durasi_menit}
                              onChange={(e) =>
                                handleUpdateStep(step.id, {
                                  durasi_menit: Math.max(
                                    0,
                                    Math.floor(Number(e.target.value) || 0)
                                  ),
                                })
                              }
                            />
                            <span>menit</span>
                          </label>
                        </div>

                        {/* Bar Penandaan Eksplisit 3 Prinsip Pembelajaran Mendalam */}
                        <div className="m5-prinsip-bar">
                          <div className="m5-prinsip-toggles" role="group" aria-label="3 Prinsip Pembelajaran Mendalam">
                            {PRINSIP_PM_META.map((pm) => {
                              const isActive = step.prinsip.includes(pm.key);
                              const activeClass = isActive
                                ? ` m5-prinsip-pill--${pm.cssModifier}-active`
                                : "";
                              return (
                                <button
                                  key={pm.key}
                                  type="button"
                                  aria-pressed={isActive}
                                  className={`m5-prinsip-pill${activeClass}`}
                                  onClick={() => handleToggleStepPrinsip(step, pm.key)}
                                  title={`Toggle prinsip ${pm.label}`}
                                >
                                  {pm.label}
                                </button>
                              );
                            })}
                          </div>

                          {sintaksMeta && (
                            <button
                              type="button"
                              className="btn-secondary"
                              style={{ height: 28, fontSize: 12, padding: "0 10px" }}
                              onClick={() => handleJumpToSection("lkpd")}
                              title="Lihat pasangan aktivitas 1-on-1 pada Lampiran 1 LKPD"
                            >
                              ↔ {sintaksMeta.zonaLkpd}
                            </button>
                          )}
                        </div>

                        <div className="m5-step-block__body">
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Deskripsi Skenario Fasilitasi Guru &amp; Kelas</span>
                            </label>
                            <textarea
                              rows={2}
                              className="m5-textarea"
                              value={step.deskripsi_kegiatan}
                              onChange={(e) =>
                                handleUpdateStep(step.id, {
                                  deskripsi_kegiatan: e.target.value,
                                })
                              }
                            />
                          </div>

                          <div className="m5-field">
                            <div className="m5-field__label">
                              <span>Rincian Aktivitas Pengalaman Belajar Murid</span>
                              <button
                                type="button"
                                className="btn-secondary"
                                style={{ height: 26, fontSize: 11.5, padding: "0 8px" }}
                                onClick={() =>
                                  handleUpdateStep(step.id, {
                                    aktivitas_murid: [
                                      ...step.aktivitas_murid,
                                      "Aktivitas eksplorasi/refleksi murid...",
                                    ],
                                  })
                                }
                              >
                                + Tambah Aktivitas
                              </button>
                            </div>
                            <div className="m5-bullet-list">
                              {step.aktivitas_murid.map((act, idx) => (
                                <div key={`${step.id}_act_${idx}`} className="m5-bullet-row">
                                  <span className="m5-bullet-num">{idx + 1}.</span>
                                  <input
                                    type="text"
                                    className="m5-input m5-input--compact"
                                    value={act}
                                    onChange={(e) => {
                                      const nextActs = step.aktivitas_murid.map((a, i) =>
                                        i === idx ? e.target.value : a
                                      );
                                      handleUpdateStep(step.id, { aktivitas_murid: nextActs });
                                    }}
                                  />
                                  <button
                                    type="button"
                                    className="m5-icon-btn"
                                    disabled={step.aktivitas_murid.length <= 1}
                                    onClick={() =>
                                      handleUpdateStep(step.id, {
                                        aktivitas_murid: step.aktivitas_murid.filter(
                                          (_, i) => i !== idx
                                        ),
                                      })
                                    }
                                    title="Hapus butir aktivitas"
                                  >
                                    Hapus
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* BAGIAN IV: ASESMEN PEMBELAJARAN (AWAL – PROSES – AKHIR)        */}
            {/* ============================================================== */}
            {showInti && (
              <section
                id="m5-sec-asesmen"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-asesmen`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-asesmen`} className="m5-doc-section__title">
                      Bagian IV — Asesmen Pembelajaran (Awal • Proses • Akhir)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Rangkaian asesmen diagnostik, formatif, dan sumatif yang terhubung langsung ke
                      Lampiran 2 &amp; KKTP
                    </p>
                  </div>
                  <span className="pill pill--violet">Bagian Inti 4 / 4</span>
                </header>

                <div className="m5-doc-section__body">
                  {(
                    [
                      {
                        key: "awal",
                        title: "1. Asesmen pada Awal Pembelajaran",
                        badge: "Assessment for Learning (Diagnostik)",
                        pill: "pill--emerald",
                      },
                      {
                        key: "proses",
                        title: "2. Asesmen pada Proses Pembelajaran",
                        badge: "Assessment as / for Learning (Formatif)",
                        pill: "pill--apricot",
                      },
                      {
                        key: "akhir",
                        title: "3. Asesmen pada Akhir Pembelajaran",
                        badge: "Assessment of Learning (Sumatif Terikat KKTP)",
                        pill: "pill--violet",
                      },
                    ] as const
                  ).map((cfg) => {
                    const data = currentRpm.asesmen[cfg.key];
                    return (
                      <div key={cfg.key} className="m5-asesmen-block">
                        <div className="m5-asesmen-block__head">
                          <strong style={{ fontSize: 13.5 }}>{cfg.title}</strong>
                          <span className={`pill ${cfg.pill}`}>{cfg.badge}</span>
                        </div>
                        <div className="m5-field-row">
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Teknik Asesmen</span>
                            </label>
                            <input
                              type="text"
                              className="m5-input m5-input--compact"
                              value={data.teknik}
                              onChange={(e) =>
                                handleUpdateAsesmen(cfg.key, { teknik: e.target.value })
                              }
                            />
                          </div>
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Instrumen Penilaian</span>
                            </label>
                            <input
                              type="text"
                              className="m5-input m5-input--compact"
                              value={data.instrumen}
                              onChange={(e) =>
                                handleUpdateAsesmen(cfg.key, { instrumen: e.target.value })
                              }
                            />
                          </div>
                        </div>
                        <div className="m5-field">
                          <label className="m5-field__label">
                            <span>Fokus Pengamatan &amp; Tindak Lanjut Pedagogis</span>
                          </label>
                          <textarea
                            rows={2}
                            className="m5-textarea"
                            value={data.deskripsi}
                            onChange={(e) =>
                              handleUpdateAsesmen(cfg.key, { deskripsi: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    );
                  })}

                  <div className="m5-source-note">
                    <strong>Catatan Transparansi Sumber BSKAP 2025:</strong>{" "}
                    {snapshot.asesmen.catatan_sumber}
                  </div>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* LAMPIRAN 1: LKPD SINKRON 1-ON-1 PER TAHAP KEGIATAN             */}
            {/* ============================================================== */}
            {showLkpd && (
              <section
                id="m5-sec-lkpd"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-lkpd`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-lkpd`} className="m5-doc-section__title">
                      Lampiran 1 — Lembar Kerja Peserta Didik (LKPD Sinkron 1-on-1)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Setiap zona aktivitas LKPD tertaut 1-on-1 dengan tahap Memahami, Mengaplikasi,
                      dan Merefleksi di Bagian III RPM
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    style={{ height: 32, fontSize: 12 }}
                    onClick={handleSyncLkpdFromPengalaman}
                  >
                    ↻ Sinkronkan 1-on-1 dari Bagian III
                  </button>
                </header>

                <div className="m5-doc-section__body">
                  <div className="m5-field">
                    <label className="m5-field__label" htmlFor={`${uid}-lkpd-judul`}>
                      <span>Judul Lembar Kerja Peserta Didik (LKPD)</span>
                    </label>
                    <input
                      id={`${uid}-lkpd-judul`}
                      type="text"
                      className="m5-input"
                      value={currentRpm.lampiran_lkpd.judul_lkpd}
                      onChange={(e) =>
                        commitRpm({
                          ...currentRpm,
                          lampiran_lkpd: {
                            ...currentRpm.lampiran_lkpd,
                            judul_lkpd: e.target.value,
                          },
                        })
                      }
                    />
                  </div>

                  <div className="m5-field-row">
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-lkpd-petunjuk`}>
                        <span>Petunjuk Penggunaan LKPD</span>
                      </label>
                      <textarea
                        id={`${uid}-lkpd-petunjuk`}
                        rows={3}
                        className="m5-textarea"
                        value={currentRpm.lampiran_lkpd.petunjuk_penggunaan}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            lampiran_lkpd: {
                              ...currentRpm.lampiran_lkpd,
                              petunjuk_penggunaan: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                    <div className="m5-field">
                      <label className="m5-field__label" htmlFor={`${uid}-lkpd-alat`}>
                        <span>Alat, Bahan &amp; Mode Kolaborasi PID/IFP</span>
                      </label>
                      <textarea
                        id={`${uid}-lkpd-alat`}
                        rows={3}
                        className="m5-textarea"
                        value={currentRpm.lampiran_lkpd.alat_dan_bahan}
                        onChange={(e) =>
                          commitRpm({
                            ...currentRpm,
                            lampiran_lkpd: {
                              ...currentRpm.lampiran_lkpd,
                              alat_dan_bahan: e.target.value,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  {/* ZONA 1: MEMAHAMI */}
                  <div className="m5-lkpd-zone" data-lkpd-zone="memahami">
                    <div className="m5-lkpd-zone__head">
                      <strong>{currentRpm.lampiran_lkpd.zona_memahami.judul_zona}</strong>
                      <span className="pill pill--emerald">
                        1-on-1 ↔ Sintaks Memahami (
                        <span className="tabular-nums">{stepMemahami?.durasi_menit ?? 0} mnt</span>)
                      </span>
                    </div>
                    {stepMemahami && (
                      <div className="m5-lkpd-sync-strip">
                        <span>
                          <strong>Tautan Bagian III ({stepMemahami.id}):</strong>{" "}
                          {stepMemahami.deskripsi_kegiatan}
                        </span>
                        <span className="tabular-nums">
                          {stepMemahami.prinsip
                            .map((p) => PRINSIP_PM_META.find((m) => m.key === p)?.shortLabel ?? p)
                            .join(" • ")}
                        </span>
                      </div>
                    )}
                    <div className="m5-lkpd-zone__body">
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Stimulus / Pemantik Visual &amp; Kontekstual</span>
                        </label>
                        <textarea
                          rows={2}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_memahami.pemantik_kontekstual}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_memahami: {
                                  ...currentRpm.lampiran_lkpd.zona_memahami,
                                  pemantik_kontekstual: e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </div>
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Pertanyaan Pemahaman Konsep (1 baris = 1 pertanyaan murid)</span>
                        </label>
                        <textarea
                          rows={3}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_memahami.pertanyaan_pemahaman.join(
                            "\n"
                          )}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_memahami: {
                                  ...currentRpm.lampiran_lkpd.zona_memahami,
                                  pertanyaan_pemahaman: e.target.value.split("\n"),
                                },
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>

                  {/* ZONA 2: MENGAPLIKASI */}
                  <div className="m5-lkpd-zone" data-lkpd-zone="mengaplikasi">
                    <div className="m5-lkpd-zone__head">
                      <strong>{currentRpm.lampiran_lkpd.zona_mengaplikasi.judul_zona}</strong>
                      <span className="pill pill--apricot">
                        1-on-1 ↔ Sintaks Mengaplikasi (
                        <span className="tabular-nums">
                          {stepMengaplikasi?.durasi_menit ?? 0} mnt
                        </span>
                        )
                      </span>
                    </div>
                    {stepMengaplikasi && (
                      <div className="m5-lkpd-sync-strip">
                        <span>
                          <strong>Tautan Bagian III ({stepMengaplikasi.id}):</strong>{" "}
                          {stepMengaplikasi.deskripsi_kegiatan}
                        </span>
                        <span className="tabular-nums">
                          {stepMengaplikasi.prinsip
                            .map((p) => PRINSIP_PM_META.find((m) => m.key === p)?.shortLabel ?? p)
                            .join(" • ")}
                        </span>
                      </div>
                    )}
                    <div className="m5-lkpd-zone__body">
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Tantangan Pemecahan Masalah Utama</span>
                        </label>
                        <textarea
                          rows={2}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_mengaplikasi.tantangan_utama}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_mengaplikasi: {
                                  ...currentRpm.lampiran_lkpd.zona_mengaplikasi,
                                  tantangan_utama: e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </div>
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Langkah Eksplorasi &amp; Tabel Kerja (1 baris = 1 instruksi)</span>
                        </label>
                        <textarea
                          rows={3}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_mengaplikasi.langkah_eksplorasi.join(
                            "\n"
                          )}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_mengaplikasi: {
                                  ...currentRpm.lampiran_lkpd.zona_mengaplikasi,
                                  langkah_eksplorasi: e.target.value.split("\n"),
                                },
                              },
                            })
                          }
                        />
                      </div>
                      <div className="m5-field-row">
                        <div className="m5-field">
                          <label className="m5-field__label">
                            <span>Diferensiasi — Jalur Dasar (Scaffolding)</span>
                          </label>
                          <textarea
                            rows={2}
                            className="m5-textarea"
                            value={currentRpm.lampiran_lkpd.zona_mengaplikasi.diferensiasi_dasar}
                            onChange={(e) =>
                              commitRpm({
                                ...currentRpm,
                                lampiran_lkpd: {
                                  ...currentRpm.lampiran_lkpd,
                                  zona_mengaplikasi: {
                                    ...currentRpm.lampiran_lkpd.zona_mengaplikasi,
                                    diferensiasi_dasar: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </div>
                        <div className="m5-field">
                          <label className="m5-field__label">
                            <span>Diferensiasi — Jalur Tantangan (Pengayaan)</span>
                          </label>
                          <textarea
                            rows={2}
                            className="m5-textarea"
                            value={
                              currentRpm.lampiran_lkpd.zona_mengaplikasi.diferensiasi_tantangan
                            }
                            onChange={(e) =>
                              commitRpm({
                                ...currentRpm,
                                lampiran_lkpd: {
                                  ...currentRpm.lampiran_lkpd,
                                  zona_mengaplikasi: {
                                    ...currentRpm.lampiran_lkpd.zona_mengaplikasi,
                                    diferensiasi_tantangan: e.target.value,
                                  },
                                },
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* ZONA 3: MEREFLEKSI */}
                  <div className="m5-lkpd-zone" data-lkpd-zone="merefleksi">
                    <div className="m5-lkpd-zone__head">
                      <strong>{currentRpm.lampiran_lkpd.zona_merefleksi.judul_zona}</strong>
                      <span className="pill pill--violet">
                        1-on-1 ↔ Sintaks Merefleksi (
                        <span className="tabular-nums">{stepMerefleksi?.durasi_menit ?? 0} mnt</span>
                        )
                      </span>
                    </div>
                    {stepMerefleksi && (
                      <div className="m5-lkpd-sync-strip">
                        <span>
                          <strong>Tautan Bagian III ({stepMerefleksi.id}):</strong>{" "}
                          {stepMerefleksi.deskripsi_kegiatan}
                        </span>
                        <span className="tabular-nums">
                          {stepMerefleksi.prinsip
                            .map((p) => PRINSIP_PM_META.find((m) => m.key === p)?.shortLabel ?? p)
                            .join(" • ")}
                        </span>
                      </div>
                    )}
                    <div className="m5-lkpd-zone__body">
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Panduan Kesimpulan Mandiri</span>
                        </label>
                        <textarea
                          rows={2}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_merefleksi.panduan_kesimpulan}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_merefleksi: {
                                  ...currentRpm.lampiran_lkpd.zona_merefleksi,
                                  panduan_kesimpulan: e.target.value,
                                },
                              },
                            })
                          }
                        />
                      </div>
                      <div className="m5-field">
                        <label className="m5-field__label">
                          <span>Kotak Refleksi Murid (1 baris = 1 kalimat pemantik refleksi)</span>
                        </label>
                        <textarea
                          rows={3}
                          className="m5-textarea"
                          value={currentRpm.lampiran_lkpd.zona_merefleksi.pertanyaan_refleksi.join(
                            "\n"
                          )}
                          onChange={(e) =>
                            commitRpm({
                              ...currentRpm,
                              lampiran_lkpd: {
                                ...currentRpm.lampiran_lkpd,
                                zona_merefleksi: {
                                  ...currentRpm.lampiran_lkpd.zona_merefleksi,
                                  pertanyaan_refleksi: e.target.value.split("\n"),
                                },
                              },
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* LAMPIRAN 2: RUBRIK 4 TINGKAT & SOAL TERIKAT KKTP MODUL 4       */}
            {/* ============================================================== */}
            {showRubrik && (
              <section
                id="m5-sec-rubrik"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-rubrik`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-rubrik`} className="m5-doc-section__title">
                      Lampiran 2 — Rubrik Penilaian 4 Tingkat &amp; Instrumen Soal (Terikat KKTP)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Tersambung dengan KKTP Modul 4 (Baru Berkembang • Layak • Cakap • Mahir),
                      butir soal kontekstual/HOTS, dan observasi profil lulusan
                    </p>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn-secondary"
                      style={{ height: 32, fontSize: 12 }}
                      onClick={handleSyncRubrikFromKktp}
                    >
                      ↻ Sinkronkan dari KKTP Modul 4
                    </button>
                    {onGoToModule4 && (
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 32, fontSize: 12 }}
                        onClick={onGoToModule4}
                      >
                        Buka KKTP (M4)
                      </button>
                    )}
                  </div>
                </header>

                <div className="m5-doc-section__body">
                  {/* Strip Keterkaitan KKTP Modul 4 */}
                  <div className="m5-kktp-link-bar">
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 12.5, color: "var(--accent-violet-pill-text)" }}>
                        <strong>Sumber KKTP Modul 4 ({currentTp.kode_tp}):</strong>{" "}
                        {normalizedKktp ? KKTP_MODEL_LABELS[normalizedKktp.model] : "-"} • Batas
                        Tuntas{" "}
                        <strong className="tabular-nums">
                          &ge; {currentRpm.lampiran_rubrik.batas_tuntas_konversi}%
                        </strong>
                      </span>
                      <span className="tabular-nums" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                        {currentRpm.lampiran_rubrik.rumus_konversi}
                      </span>
                    </div>
                    <span className="pill pill--emerald">Tersambung ke KKTP</span>
                  </div>

                  {/* 1. RUBRIK PENILAIAN ANALITIK 4 TINGKAT */}
                  <div className="m5-field">
                    <div className="m5-field__label">
                      <strong>
                        A. Rubrik Penilaian Analitik 4 Tingkat (Baru Berkembang / Layak / Cakap /
                        Mahir)
                      </strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 28, fontSize: 12 }}
                        onClick={handleAddRubrikRow}
                      >
                        + Tambah Aspek Rubrik
                      </button>
                    </div>

                    <div className="data-table-wrap">
                      <table className="data-table m5-rubrik-table">
                        <thead>
                          <tr>
                            <th>Aspek / Kriteria KKTP</th>
                            {RUBRIK_LEVEL_META.map((lvl, idx) => (
                              <th key={lvl.key}>
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <span className={`pill ${lvl.pillClass}`}>{lvl.label}</span>
                                  <span className="tabular-nums">({idx + 1})</span>
                                </div>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {currentRpm.lampiran_rubrik.rubrik_analitik.map((row) => (
                            <tr key={row.id}>
                              <td>
                                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                  <input
                                    type="text"
                                    className="m5-input m5-input--compact"
                                    value={row.aspek}
                                    aria-label="Nama aspek rubrik"
                                    onChange={(e) =>
                                      updateRubrikRows(
                                        currentRpm.lampiran_rubrik.rubrik_analitik.map((r) =>
                                          r.id === row.id ? { ...r, aspek: e.target.value } : r
                                        )
                                      )
                                    }
                                  />
                                  {currentRpm.lampiran_rubrik.rubrik_analitik.length > 1 && (
                                    <button
                                      type="button"
                                      className="m5-icon-btn"
                                      onClick={() =>
                                        updateRubrikRows(
                                          currentRpm.lampiran_rubrik.rubrik_analitik.filter(
                                            (r) => r.id !== row.id
                                          )
                                        )
                                      }
                                    >
                                      Hapus Aspek
                                    </button>
                                  )}
                                </div>
                              </td>
                              {(
                                ["baru_berkembang", "layak", "cakap", "mahir"] as const
                              ).map((colKey) => (
                                <td key={colKey}>
                                  <textarea
                                    className="m5-rubrik-cell-textarea"
                                    value={row[colKey]}
                                    onChange={(e) =>
                                      updateRubrikRows(
                                        currentRpm.lampiran_rubrik.rubrik_analitik.map((r) =>
                                          r.id === row.id
                                            ? { ...r, [colKey]: e.target.value }
                                            : r
                                        )
                                      )
                                    }
                                  />
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Tabel Konversi Skor Deterministik */}
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Tingkat Penguasaan</th>
                            <th>Skor Rubrik</th>
                            <th>Konversi Nilai (0–100)</th>
                            <th>Keputusan &amp; Tindak Lanjut KKTP</th>
                          </tr>
                        </thead>
                        <tbody>
                          {conversionRows.map((c) => (
                            <tr key={c.levelLabel}>
                              <td>
                                <span className={`pill ${c.pillClass}`}>{c.levelLabel}</span>
                              </td>
                              <td className="tabular-nums">{c.skorLevel}</td>
                              <td className="tabular-nums">{c.rentangNilai100}</td>
                              <td>{c.statusKetuntasan}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 2. KISI-KISI, BUTIR SOAL & KUNCI JAWABAN TERIKAT KKTP */}
                  <div className="m5-field">
                    <div className="m5-field__label">
                      <strong>
                        B. Kisi-Kisi, Butir Soal Kontekstual/HOTS &amp; Kunci Jawaban (Total Skor:{" "}
                        <span className="tabular-nums">{totalSkorSoal}</span>)
                      </strong>
                      <button
                        type="button"
                        className="btn-secondary"
                        style={{ height: 28, fontSize: 12 }}
                        onClick={handleAddButirSoal}
                      >
                        + Tambah Butir Soal
                      </button>
                    </div>

                    {currentRpm.lampiran_rubrik.butir_soal.map((soal) => (
                      <article key={soal.id} className="m5-soal-card">
                        <div className="m5-soal-card__head">
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span className="pill pill--violet tabular-nums">
                              Butir Soal #{soal.nomor}
                            </span>
                            <span className="pill pill--neutral">{soal.level_kognitif}</span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <label
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 6,
                                fontSize: 12.5,
                              }}
                            >
                              <span>Bobot Skor:</span>
                              <input
                                type="number"
                                min={1}
                                max={100}
                                className="m5-input m5-input--compact m5-inline-number tabular-nums"
                                value={soal.skor_maksimal}
                                onChange={(e) =>
                                  handleUpdateButirSoal(soal.id, {
                                    skor_maksimal: Math.max(
                                      1,
                                      Math.floor(Number(e.target.value) || 1)
                                    ),
                                  })
                                }
                              />
                            </label>
                            {currentRpm.lampiran_rubrik.butir_soal.length > 1 && (
                              <button
                                type="button"
                                className="m5-icon-btn"
                                onClick={() => handleDeleteButirSoal(soal.id)}
                              >
                                Hapus
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="m5-field-row">
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Level Kognitif</span>
                            </label>
                            <select
                              className="m5-select"
                              value={soal.level_kognitif}
                              onChange={(e) =>
                                handleUpdateButirSoal(soal.id, {
                                  level_kognitif: e.target.value as LevelKognitifSoal,
                                })
                              }
                            >
                              {LEVEL_KOGNITIF_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Bentuk Instrumen Soal</span>
                            </label>
                            <select
                              className="m5-select"
                              value={soal.bentuk_soal}
                              onChange={(e) =>
                                handleUpdateButirSoal(soal.id, {
                                  bentuk_soal: e.target.value as BentukSoalRpm,
                                })
                              }
                            >
                              {BENTUK_SOAL_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="m5-field">
                          <div className="m5-field__label">
                            <span>Indikator Ketercapaian / Kriteria KKTP Acuan</span>
                            {normalizedKktp && normalizedKktp.kriteria.length > 0 && (
                              <select
                                className="m5-select"
                                style={{ width: "auto", maxWidth: 280, height: 28, fontSize: 12 }}
                                value=""
                                aria-label="Pilih dari kriteria KKTP Modul 4"
                                onChange={(e) => {
                                  if (e.target.value) {
                                    handleUpdateButirSoal(soal.id, {
                                      indikator_kktp: e.target.value,
                                    });
                                  }
                                }}
                              >
                                <option value="">Salin dari Kriteria KKTP Modul 4...</option>
                                {normalizedKktp.kriteria.map((krit, kIdx) => (
                                  <option key={`${soal.id}_k_${kIdx}`} value={krit}>
                                    KKTP #{kIdx + 1}: {krit.slice(0, 60)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <input
                            type="text"
                            className="m5-input m5-input--compact"
                            value={soal.indikator_kktp}
                            onChange={(e) =>
                              handleUpdateButirSoal(soal.id, { indikator_kktp: e.target.value })
                            }
                          />
                        </div>

                        <div className="m5-field-row">
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Rumusan Stimulus &amp; Pertanyaan Soal</span>
                            </label>
                            <textarea
                              rows={3}
                              className="m5-textarea"
                              value={soal.pertanyaan}
                              onChange={(e) =>
                                handleUpdateButirSoal(soal.id, { pertanyaan: e.target.value })
                              }
                            />
                          </div>
                          <div className="m5-field">
                            <label className="m5-field__label">
                              <span>Kunci Jawaban / Kriteria Penyelesaian</span>
                            </label>
                            <textarea
                              rows={3}
                              className="m5-textarea"
                              value={soal.kunci_jawaban}
                              onChange={(e) =>
                                handleUpdateButirSoal(soal.id, { kunci_jawaban: e.target.value })
                              }
                            />
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>

                  {/* 3. LEMBAR OBSERVASI DIMENSI PROFIL LULUSAN */}
                  <div className="m5-field">
                    <div className="m5-field__label">
                      <strong>
                        C. Lembar Observasi Dimensi Profil Lulusan (Fase Mengaplikasi &amp;
                        Merefleksi)
                      </strong>
                    </div>
                    <div className="data-table-wrap">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Dimensi Profil Lulusan</th>
                            <th>Tahap Diamati</th>
                            <th>Indikator Perilaku yang Diamati Guru</th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentRpm.lampiran_rubrik.observasi_dimensi.map((obs, idx) => (
                            <tr key={`${obs.dimensi}_${idx}`}>
                              <td style={{ whiteSpace: "nowrap", fontWeight: 500 }}>
                                <span className="pill pill--violet">{obs.dimensi}</span>
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>{obs.tahap_amati}</td>
                              <td>
                                <input
                                  type="text"
                                  className="m5-input m5-input--compact"
                                  value={obs.indikator_perilaku}
                                  onChange={(e) => {
                                    const nextObs =
                                      currentRpm.lampiran_rubrik.observasi_dimensi.map((o, i) =>
                                        i === idx
                                          ? { ...o, indikator_perilaku: e.target.value }
                                          : o
                                      );
                                    commitRpm({
                                      ...currentRpm,
                                      lampiran_rubrik: {
                                        ...currentRpm.lampiran_rubrik,
                                        observasi_dimensi: nextObs,
                                      },
                                    });
                                  }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* ============================================================== */}
            {/* INSPEKTOR PROMPT RPM DETERMINISTIK                             */}
            {/* ============================================================== */}
            {showPrompt && (
              <section
                id="m5-sec-prompt"
                className="m5-doc-section"
                aria-labelledby={`${uid}-h-prompt`}
              >
                <header className="m5-doc-section__head">
                  <div className="m5-doc-section__title-wrap">
                    <h2 id={`${uid}-h-prompt`} className="m5-doc-section__title">
                      Inspektor Prompt RPM Deterministik (buildRpmPrompt.ts)
                    </h2>
                    <p className="m5-doc-section__subtitle">
                      Menyuntikkan CP verbatim ws.bskapSnapshot, alokasi JP/pertemuan Modul 1,
                      TP–ATP &amp; KKTP Modul 3–4, serta suntingan RPM/LKPD/Rubrik aktif
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="pill pill--neutral tabular-nums">
                      {promptStats.chars} kar • ~{promptStats.estimatedTokens} tok
                    </span>
                    <button type="button" className="btn-primary" onClick={handleCopyPrompt}>
                      {copyFeedback ? "✓ Tersalin ke Clipboard" : "Salin Prompt RPM"}
                    </button>
                  </div>
                </header>
                <div className="m5-doc-section__body">
                  <pre className="m5-prompt-preview">{promptText}</pre>
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
