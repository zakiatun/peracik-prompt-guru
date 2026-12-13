import { useEffect, useMemo, useState } from "react";
import {
  analyzeAcademicYear,
  filterTpByPeriode,
  getActiveSemesters,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
} from "../../../domain/calendarEngine";
import {
  autoDistributePromesSemester,
  buildPromesMatrix,
  buildProtaSummary,
  createDefaultDeskripsiItems,
  createDefaultIntervalBands,
  createDefaultRubrikAspek,
  evaluatePromesDistribution,
  KKTP_MODEL_LABELS,
  normalizeKktpConfig,
  promesSlotKey,
  RUBRIK_LEVEL_META,
  sanitizePromesDistributionForSemester,
  setPromesCellJp,
  syncKktpKriteriaSummary,
  validateIntervalBands,
  type ProtaSemesterSummary,
} from "../../../domain/protaPromesEngine";
import type {
  KktpConfig,
  KktpDeskripsiItem,
  KktpIntervalBand,
  KktpModel,
  KktpRubrikAspek,
  PromesDistribusiItem,
  TeacherWorkspaceState,
  TujuanPembelajaranItem,
} from "../../../domain/types";
import "./ProtaPromesKktpModule.css";

export type Modul4Tab = "prota" | "promes" | "kktp";

export interface ProtaPromesKktpModuleProps {
  workspace: TeacherWorkspaceState;
  onChangeTpAtp: (nextList: TujuanPembelajaranItem[]) => void;
  onChangePromesDistribusi: (nextDistribusi: PromesDistribusiItem[]) => void;
  onGoToModule1?: () => void;
  onGoToModule3?: () => void;
  initialTab?: Modul4Tab;
  initialPromesSemester?: 1 | 2;
}

function renderBudgetPill(status: "balanced" | "under" | "over", remainingJp: number) {
  if (status === "balanced") {
    return <span className="pill pill--emerald">JP Sesuai (100%)</span>;
  }
  if (status === "under") {
    return <span className="pill pill--apricot tabular-nums">Sisa {remainingJp} JP</span>;
  }
  return (
    <span className="pill pill--rose tabular-nums">
      Over-Budget +{Math.abs(remainingJp)} JP
    </span>
  );
}

export function ProtaPromesKktpModule({
  workspace,
  onChangeTpAtp,
  onChangePromesDistribusi,
  onGoToModule1,
  onGoToModule3,
  initialTab = "prota",
  initialPromesSemester = 1,
}: ProtaPromesKktpModuleProps) {
  const [activeTab, setActiveTab] = useState<Modul4Tab>(initialTab);
  const [promesSemester, setPromesSemester] = useState<1 | 2>(initialPromesSemester);
  const [selectedKktpKode, setSelectedKktpKode] = useState<string>(
    () => workspace.tp_atp[0]?.kode_tp ?? ""
  );

  const snapshot = workspace.bskapSnapshot;
  const tpList = workspace.tp_atp;
  const distribusi = workspace.prota_promes.distribusi_mingguan;
  const lingkup = resolveLingkupPeriode(workspace.profil_dan_kalender.lingkup_periode);
  const activeSemesters = useMemo(() => getActiveSemesters(lingkup), [lingkup]);
  const scopedTpList = useMemo(() => filterTpByPeriode(tpList, lingkup), [tpList, lingkup]);

  const effectivePromesSemester: 1 | 2 =
    lingkup === "semester_1" ? 1 : lingkup === "semester_2" ? 2 : promesSemester;

  // Hitung analisis kalender penuh secara deterministik dari Modul 1
  const yearAnalysis = useMemo(
    () => analyzeAcademicYear(workspace.profil_dan_kalender),
    [workspace.profil_dan_kalender]
  );

  const sem1Quota = yearAnalysis.semester1.totalJpEfektif;
  const sem2Quota = yearAnalysis.semester2.totalJpEfektif;

  // 1. Prota Summary (100% sinkron dengan Modul 3 & Modul 1)
  const prota = useMemo(
    () => buildProtaSummary(tpList, sem1Quota, sem2Quota, snapshot),
    [tpList, sem1Quota, sem2Quota, snapshot]
  );

  const scopedTotalJp = activeSemesters.reduce(
    (sum, s) => sum + (s === 1 ? prota.semester1.totalJpTp : prota.semester2.totalJpTp),
    0
  );
  const scopedQuotaJp = activeSemesters.reduce(
    (sum, s) => sum + (s === 1 ? prota.semester1.quotaJpEfektif : prota.semester2.quotaJpEfektif),
    0
  );

  // 2. Promes Matrices (Semester 1 & Semester 2)
  const promesMatrix1 = useMemo(
    () => buildPromesMatrix(yearAnalysis.semester1),
    [yearAnalysis.semester1]
  );
  const promesMatrix2 = useMemo(
    () => buildPromesMatrix(yearAnalysis.semester2),
    [yearAnalysis.semester2]
  );
  const activePromesMatrix = effectivePromesSemester === 1 ? promesMatrix1 : promesMatrix2;
  const activePromesAnalysis =
    effectivePromesSemester === 1 ? yearAnalysis.semester1 : yearAnalysis.semester2;

  const activeSemesterTps = useMemo(
    () =>
      [...tpList]
        .filter((tp) => tp.semester === effectivePromesSemester)
        .sort((a, b) => a.urutan_atp - b.urutan_atp),
    [tpList, effectivePromesSemester]
  );

  const promesEval = useMemo(
    () =>
      evaluatePromesDistribution(tpList, distribusi, activePromesMatrix, effectivePromesSemester),
    [tpList, distribusi, activePromesMatrix, effectivePromesSemester]
  );

  // 3. KKTP Active TP (mengikuti periode aktif)
  useEffect(() => {
    if (scopedTpList.length === 0) {
      if (selectedKktpKode !== "") setSelectedKktpKode("");
      return;
    }
    if (!scopedTpList.some((tp) => tp.kode_tp === selectedKktpKode)) {
      setSelectedKktpKode(scopedTpList[0].kode_tp);
    }
  }, [scopedTpList, selectedKktpKode]);

  const activeKktpTp = useMemo(
    () => scopedTpList.find((tp) => tp.kode_tp === selectedKktpKode) ?? scopedTpList[0] ?? null,
    [scopedTpList, selectedKktpKode]
  );

  const activeKktpConfig = useMemo(
    () => (activeKktpTp ? normalizeKktpConfig(activeKktpTp, snapshot) : null),
    [activeKktpTp, snapshot]
  );

  const intervalValidation = useMemo(
    () => validateIntervalBands(activeKktpConfig?.interval_bands ?? []),
    [activeKktpConfig?.interval_bands]
  );

  const elemenNameMap = useMemo(() => {
    const map = new Map<string, string>();
    snapshot?.cp.capaian_pembelajaran_fase.elemen.forEach((el) => {
      map.set(el.kode, el.elemen);
    });
    return map;
  }, [snapshot]);

  /* ---------------- Handlers Promes ---------------- */

  function handlePromesCellChange(
    kodeTp: string,
    bulanNama: string,
    mingguKe: number,
    rawValue: string
  ) {
    const parsed = rawValue.trim() === "" ? 0 : Number(rawValue);
    const next = setPromesCellJp(
      distribusi,
      activePromesMatrix,
      kodeTp,
      bulanNama,
      mingguKe,
      parsed
    );
    onChangePromesDistribusi(next);
  }

  function handleAutoDistributePromes() {
    const next = autoDistributePromesSemester(
      tpList,
      activePromesMatrix,
      effectivePromesSemester,
      distribusi
    );
    onChangePromesDistribusi(next);
  }

  function handleClearPromesSemester() {
    const semCodes = new Set(activeSemesterTps.map((tp) => tp.kode_tp));
    onChangePromesDistribusi(distribusi.filter((item) => !semCodes.has(item.kode_tp)));
  }

  function handleSanitizeLockedEntries() {
    const semCodes = new Set(activeSemesterTps.map((tp) => tp.kode_tp));
    onChangePromesDistribusi(
      sanitizePromesDistributionForSemester(distribusi, activePromesMatrix, semCodes)
    );
  }

  /* ---------------- Handlers KKTP ---------------- */

  function updateActiveKktp(updater: (current: KktpConfig) => KktpConfig) {
    if (!activeKktpTp || !activeKktpConfig) return;
    const updated = syncKktpKriteriaSummary(updater(activeKktpConfig));
    const nextList = tpList.map((tp) =>
      tp.kode_tp === activeKktpTp.kode_tp ? { ...tp, kktp: updated } : tp
    );
    onChangeTpAtp(nextList);
  }

  function handleChangeKktpModel(model: KktpModel) {
    updateActiveKktp((cur) => ({ ...cur, model }));
  }

  function handleResetActiveKktpModel() {
    if (!activeKktpTp || !activeKktpConfig) return;
    if (activeKktpConfig.model === "deskripsi_kriteria") {
      const items = createDefaultDeskripsiItems(activeKktpTp, snapshot);
      updateActiveKktp((cur) => ({
        ...cur,
        deskripsi_items: items,
        minimal_memadai: Math.max(1, items.length - 1),
      }));
    } else if (activeKktpConfig.model === "rubrik_4_level") {
      const rows = createDefaultRubrikAspek(activeKktpTp, snapshot);
      updateActiveKktp((cur) => ({ ...cur, rubrik_aspek: rows }));
    } else {
      updateActiveKktp((cur) => ({ ...cur, interval_bands: createDefaultIntervalBands() }));
    }
  }

  function handleUpdateDeskripsiItem(id: string, patch: Partial<KktpDeskripsiItem>) {
    updateActiveKktp((cur) => ({
      ...cur,
      deskripsi_items: (cur.deskripsi_items ?? []).map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  }

  function handleAddDeskripsiItem() {
    if (!activeKktpTp) return;
    updateActiveKktp((cur) => {
      const list = cur.deskripsi_items ?? [];
      return {
        ...cur,
        deskripsi_items: [
          ...list,
          {
            id: `dk_${activeKktpTp.kode_tp}_${Date.now()}`,
            kriteria: "Menunjukkan pemahaman dan penerapan konsep secara mandiri.",
            catatan_memadai: "Teramati konsisten pada asesmen proses/akhir.",
          },
        ],
      };
    });
  }

  function handleDeleteDeskripsiItem(id: string) {
    updateActiveKktp((cur) => {
      const remaining = (cur.deskripsi_items ?? []).filter((i) => i.id !== id);
      return {
        ...cur,
        deskripsi_items: remaining,
        minimal_memadai: Math.max(1, Math.min(remaining.length || 1, cur.minimal_memadai ?? 1)),
      };
    });
  }

  function handleUpdateRubrikRow(id: string, patch: Partial<KktpRubrikAspek>) {
    updateActiveKktp((cur) => ({
      ...cur,
      rubrik_aspek: (cur.rubrik_aspek ?? []).map((row) =>
        row.id === id ? { ...row, ...patch } : row
      ),
    }));
  }

  function handleAddRubrikRow() {
    if (!activeKktpTp) return;
    updateActiveKktp((cur) => ({
      ...cur,
      rubrik_aspek: [
        ...(cur.rubrik_aspek ?? []),
        {
          id: `rb_${activeKktpTp.kode_tp}_${Date.now()}`,
          aspek: "Aspek Penilaian Baru",
          baru_berkembang: "Belum menunjukkan capaian indikator utama; perlu bimbingan intensif.",
          layak: "Menunjukkan sebagian capaian indikator dengan sedikit bantuan.",
          cakap: "Menunjukkan capaian indikator secara tepat, lengkap, dan mandiri.",
          mahir: "Menunjukkan penguasaan mendalam serta mampu mengaplikasikan pada konteks baru.",
        },
      ],
    }));
  }

  function handleDeleteRubrikRow(id: string) {
    updateActiveKktp((cur) => ({
      ...cur,
      rubrik_aspek: (cur.rubrik_aspek ?? []).filter((row) => row.id !== id),
    }));
  }

  function handleUpdateIntervalBand(id: string, patch: Partial<KktpIntervalBand>) {
    updateActiveKktp((cur) => ({
      ...cur,
      interval_bands: (cur.interval_bands ?? []).map((band) =>
        band.id === id ? { ...band, ...patch } : band
      ),
    }));
  }

  function handleAddIntervalBand() {
    updateActiveKktp((cur) => ({
      ...cur,
      interval_bands: [
        ...(cur.interval_bands ?? []),
        {
          id: `iv_${Date.now()}`,
          min: 0,
          max: 100,
          label: "Rentang Baru",
          tindak_lanjut: "Sesuaikan tindak lanjut remedial/pengayaan.",
          tuntas: false,
        },
      ],
    }));
  }

  function handleDeleteIntervalBand(id: string) {
    updateActiveKktp((cur) => ({
      ...cur,
      interval_bands: (cur.interval_bands ?? []).filter((b) => b.id !== id),
    }));
  }

  /* ---------------- Render Helpers ---------------- */

  function renderProtaSemesterSection(sem: ProtaSemesterSummary, title: string, subLabel: string) {
    const semAnalysis = sem.semester === 1 ? yearAnalysis.semester1 : yearAnalysis.semester2;
    return (
      <section className="panel m4-section">
        <div className="m4-section__header">
          <div>
            <h2 className="m4-section__title">{title}</h2>
            <p className="m4-section__subtitle tabular-nums">
              {subLabel} • {semAnalysis.mingguEfektif} Minggu Efektif •{" "}
              {semAnalysis.pertemuanEfektif} Pertemuan • Kuota Efektif {sem.quotaJpEfektif} JP
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {renderBudgetPill(sem.budget.status, sem.budget.remainingJp)}
            {sem.budget.status !== "balanced" && onGoToModule3 && (
              <button type="button" className="btn-secondary" onClick={onGoToModule3}>
                Sesuaikan JP (M3)
              </button>
            )}
          </div>
        </div>

        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ width: 48 }}>No</th>
                <th style={{ width: 130 }}>Kode TP</th>
                <th style={{ width: 150 }}>Elemen</th>
                <th>TP / Lingkup Materi</th>
                <th style={{ width: 148 }}>Pendekatan KKTP</th>
                <th style={{ width: 104, textAlign: "right" }}>Alokasi JP</th>
              </tr>
            </thead>
            <tbody>
              {sem.rows.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ color: "var(--text-muted)", textAlign: "center" }}>
                    Belum ada Tujuan Pembelajaran pada Semester {sem.semester}.
                  </td>
                </tr>
              ) : (
                sem.rows.map((row) => (
                  <tr key={row.kode_tp}>
                    <td className="tabular-nums">{row.no}</td>
                    <td>
                      <span className="m4-code-tag">{row.kode_tp}</span>
                    </td>
                    <td>
                      <span style={{ fontWeight: 500 }}>{row.kode_elemen}</span>{" "}
                      <span style={{ color: "var(--text-secondary)" }}>{row.nama_elemen}</span>
                    </td>
                    <td>{row.kalimat_tp}</td>
                    <td>
                      <span className="pill pill--neutral">
                        {KKTP_MODEL_LABELS[row.kktp_model]}
                      </span>
                    </td>
                    <td className="tabular-nums" style={{ textAlign: "right", fontWeight: 600 }}>
                      {row.alokasi_jp} JP
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="m4-prota-tfoot">
              <tr>
                <td colSpan={4}>
                  Total Alokasi Semester {sem.semester} (Sinkron Modul 3 • Kuota Efektif Modul 1:{" "}
                  <span className="tabular-nums">{sem.quotaJpEfektif} JP</span>)
                </td>
                <td>{renderBudgetPill(sem.budget.status, sem.budget.remainingJp)}</td>
                <td className="tabular-nums" style={{ textAlign: "right" }}>
                  {sem.totalJpTp} JP
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    );
  }

  return (
    <div className="m4-root">
      {/* Toolbar Utama: Segmented Switch 3 Tab (Prota | Promes | KKTP) */}
      <section className="panel m4-toolbar" aria-label="Navigasi Sub-Modul Prota, Promes & KKTP">
        <div className="segmented" role="tablist" aria-label="Pilih tampilan Modul 4">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "prota"}
            className={`segmented__item ${
              activeTab === "prota" ? "segmented__item--active" : ""
            }`}
            onClick={() => setActiveTab("prota")}
          >
            Program Tahunan (Prota)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "promes"}
            className={`segmented__item ${
              activeTab === "promes" ? "segmented__item--active" : ""
            }`}
            onClick={() => setActiveTab("promes")}
          >
            Program Semester (Promes)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "kktp"}
            className={`segmented__item ${
              activeTab === "kktp" ? "segmented__item--active" : ""
            }`}
            onClick={() => setActiveTab("kktp")}
          >
            KKTP
          </button>
        </div>

        <div className="m4-toolbar__right">
          <span className="pill pill--violet">{getLingkupPeriodeShortLabel(lingkup)}</span>
          <span className="pill pill--neutral tabular-nums">
            Total Modul 3: {scopedTotalJp} JP / Kuota M1: {scopedQuotaJp} JP
          </span>
        </div>
      </section>

      {scopedTpList.length === 0 ? (
        <section className="panel m4-empty">
          <span className="pill pill--apricot">
            Menunggu Daftar TP–ATP ({getLingkupPeriodeShortLabel(lingkup)})
          </span>
          <h2 className="m4-empty__title">Belum Ada Tujuan Pembelajaran untuk Disusun</h2>
          <p className="m4-empty__desc">
            {tpList.length === 0
              ? "Seluruh data Prota, matriks Promes, dan editor KKTP mengalir otomatis dari daftar TP & alokasi JP di Modul 3 serta Analisis Minggu Efektif di Modul 1. Silakan turunkan TP terlebih dahulu di Modul 3."
              : `Tidak ada TP pada lingkup periode ${getLingkupPeriodeShortLabel(lingkup)}. Silakan tambahkan TP untuk periode ini di Modul 3 atau ubah Lingkup Periode Penyusunan di Modul 1.`}
          </p>
          {onGoToModule3 && (
            <button type="button" className="btn-primary" onClick={onGoToModule3}>
              Buka Modul 3 (Susun TP–ATP) →
            </button>
          )}
        </section>
      ) : activeTab === "prota" ? (
        /* ==================== TAB 1: PROTA ==================== */
        <>
          <section
            className={`panel m4-summary-strip ${
              activeSemesters.length === 1 ? "m4-summary-strip--two" : ""
            }`}
            aria-label="Ringkasan Alokasi JP Prota"
          >
            {activeSemesters.includes(1) && (
              <div className="m4-summary-cell">
                <span className="m4-summary-cell__label">Semester 1 (Ganjil)</span>
                <div className="m4-summary-cell__value-row">
                  <span className="m4-summary-cell__kpi tabular-nums">
                    {prota.semester1.totalJpTp} / {prota.semester1.quotaJpEfektif} JP
                  </span>
                  {renderBudgetPill(prota.semester1.budget.status, prota.semester1.budget.remainingJp)}
                </div>
                <span className="m4-summary-cell__meta tabular-nums">
                  {prota.semester1.rows.length} TP • {yearAnalysis.semester1.mingguEfektif} Minggu
                  Efektif
                </span>
              </div>
            )}

            {activeSemesters.includes(2) && (
              <div className="m4-summary-cell">
                <span className="m4-summary-cell__label">Semester 2 (Genap)</span>
                <div className="m4-summary-cell__value-row">
                  <span className="m4-summary-cell__kpi tabular-nums">
                    {prota.semester2.totalJpTp} / {prota.semester2.quotaJpEfektif} JP
                  </span>
                  {renderBudgetPill(prota.semester2.budget.status, prota.semester2.budget.remainingJp)}
                </div>
                <span className="m4-summary-cell__meta tabular-nums">
                  {prota.semester2.rows.length} TP • {yearAnalysis.semester2.mingguEfektif} Minggu
                  Efektif
                </span>
              </div>
            )}

            <div className="m4-summary-cell">
              <span className="m4-summary-cell__label">
                {lingkup === "tahunan"
                  ? "Total Tahunan (Konsisten Modul 3)"
                  : `Total Periode Aktif (${getLingkupPeriodeShortLabel(lingkup)})`}
              </span>
              <div className="m4-summary-cell__value-row">
                <span className="m4-summary-cell__kpi tabular-nums">
                  {scopedTotalJp} / {scopedQuotaJp} JP
                </span>
                {renderBudgetPill(
                  scopedQuotaJp - scopedTotalJp === 0
                    ? "balanced"
                    : scopedQuotaJp - scopedTotalJp > 0
                      ? "under"
                      : "over",
                  scopedQuotaJp - scopedTotalJp
                )}
              </div>
              <span className="m4-summary-cell__meta tabular-nums">
                {scopedTpList.length} TP Aktif • Durasi {workspace.profil_dan_kalender.durasi_jp_menit}{" "}
                mnt/JP
              </span>
            </div>
          </section>

          {activeSemesters.includes(1) &&
            renderProtaSemesterSection(
              prota.semester1,
              "Program Tahunan — Semester 1 (Ganjil)",
              `${yearAnalysis.semester1.mulai} s.d. ${yearAnalysis.semester1.selesai}`
            )}
          {activeSemesters.includes(2) &&
            renderProtaSemesterSection(
              prota.semester2,
              "Program Tahunan — Semester 2 (Genap)",
              `${yearAnalysis.semester2.mulai} s.d. ${yearAnalysis.semester2.selesai}`
            )}
        </>
      ) : activeTab === "promes" ? (
        /* ==================== TAB 2: PROMES ==================== */
        <section className="panel m4-section">
          <div className="m4-promes-controls">
            <div className="m4-promes-controls__left">
              {lingkup === "tahunan" ? (
                <div className="segmented" role="group" aria-label="Pilih Semester Promes">
                  <button
                    type="button"
                    className={`segmented__item ${
                      effectivePromesSemester === 1 ? "segmented__item--active" : ""
                    }`}
                    onClick={() => setPromesSemester(1)}
                  >
                    Semester 1 (Ganjil)
                  </button>
                  <button
                    type="button"
                    className={`segmented__item ${
                      effectivePromesSemester === 2 ? "segmented__item--active" : ""
                    }`}
                    onClick={() => setPromesSemester(2)}
                  >
                    Semester 2 (Genap)
                  </button>
                </div>
              ) : (
                <span className="pill pill--violet">{getLingkupPeriodeShortLabel(lingkup)}</span>
              )}

              <span className="pill pill--neutral tabular-nums">
                Terdistribusi: {promesEval.totalDistributedJp} / {promesEval.totalTargetJp} JP
              </span>
              <span className="pill pill--emerald tabular-nums">
                {activePromesMatrix.editableSlotCount} Minggu Efektif
              </span>
              <span className="pill pill--rose tabular-nums">
                {activePromesMatrix.lockedSlotCount} Minggu Terkunci
              </span>
            </div>

            <div className="m4-promes-controls__right">
              {onGoToModule1 && (
                <button type="button" className="btn-secondary" onClick={onGoToModule1}>
                  Ubah Kalender (M1)
                </button>
              )}
              <button
                type="button"
                className="btn-secondary"
                onClick={handleClearPromesSemester}
              >
                Bersihkan Semester
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={handleAutoDistributePromes}
              >
                Auto-Distribusi JP
              </button>
            </div>
          </div>

          <div className="m4-promes-legend">
            <span className="m4-legend-item">
              <span className="m4-legend-swatch m4-legend-swatch--active" />
              Minggu Efektif (Dapat diisi JP)
            </span>
            <span className="m4-legend-item">
              <span className="m4-legend-swatch m4-legend-swatch--rose" />
              Libur / STS / SAS — Terkunci (<code>#FDECEC</code>)
            </span>
            <span className="m4-legend-item">
              <span className="m4-legend-swatch m4-legend-swatch--muted" />
              MPLS / Classmeeting / Non-KBM — Terkunci (<code>#F2F2F2</code>)
            </span>
            <span className="tabular-nums" style={{ marginLeft: "auto", color: "var(--text-muted)" }}>
              Kapasitas Kotor M1: {activePromesMatrix.totalKapasitasJp} JP • Cadangan:{" "}
              {activePromesAnalysis.jpCadangan} JP • Kuota Bersih:{" "}
              {activePromesAnalysis.totalJpEfektif} JP
            </span>
          </div>

          {promesEval.ignoredLockedEntriesCount > 0 && (
            <div className="m4-promes-warning">
              <span>
                Terdapat <strong className="tabular-nums">{promesEval.ignoredLockedEntriesCount}</strong>{" "}
                entri distribusi lama yang kini berada pada minggu terkunci (libur/STS/SAS) setelah
                perubahan kalender Modul 1 dan otomatis dinonaktifkan.
              </span>
              <button type="button" className="btn-secondary" onClick={handleSanitizeLockedEntries}>
                Bersihkan Entri Terkunci
              </button>
            </div>
          )}

          {promesEval.overCapacitySlotCount > 0 && (
            <div className="m4-promes-warning">
              <span>
                Peringatan kapasitas: <strong className="tabular-nums">{promesEval.overCapacitySlotCount}</strong>{" "}
                pekan melebihi kapasitas jadwal JP mingguan dari Modul 1 (ditandai rose pada baris
                total bawah).
              </span>
            </div>
          )}

          <div className="m4-promes-wrap">
            <table className="m4-promes-table" aria-label="Matriks Program Semester Bulan kali Minggu">
              <thead>
                <tr>
                  <th rowSpan={2} className="m4-promes-sticky-tp">
                    Tujuan Pembelajaran (TP)
                  </th>
                  <th rowSpan={2} className="m4-promes-sticky-jp">
                    JP (M3)
                  </th>
                  <th rowSpan={2} className="m4-promes-sticky-dist">
                    Terbagi
                  </th>
                  {activePromesMatrix.months.map((m) => (
                    <th key={m.bulanKey} colSpan={5} className="m4-promes-month-th">
                      {m.bulanSingkat} {m.tahun}
                    </th>
                  ))}
                </tr>
                <tr>
                  {activePromesMatrix.allSlots.map((slot) => {
                    const thClass =
                      slot.lockVariant === "rose"
                        ? "m4-promes-week-th m4-promes-week-th--rose"
                        : slot.lockVariant === "muted"
                          ? "m4-promes-week-th m4-promes-week-th--muted"
                          : "m4-promes-week-th";
                    return (
                      <th
                        key={promesSlotKey(slot.bulanKey, slot.mingguKe)}
                        className={thClass}
                        title={slot.tooltip}
                      >
                        <div>M{slot.mingguKe}</div>
                        <div className="tabular-nums" style={{ fontSize: 10, fontWeight: 500 }}>
                          {slot.editable ? `${slot.kapasitasJp}JP` : slot.shortLabel}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {activeSemesterTps.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3 + activePromesMatrix.allSlots.length}
                      style={{ padding: 20, color: "var(--text-muted)" }}
                    >
                      Tidak ada TP pada Semester {effectivePromesSemester}. Atur semester TP pada Modul 3.
                    </td>
                  </tr>
                ) : (
                  activeSemesterTps.map((tp) => {
                    const tpStat = promesEval.perTp.get(tp.kode_tp);
                    const tpCells = promesEval.cellValues.get(tp.kode_tp);
                    const distClass =
                      tpStat?.status === "balanced"
                        ? "m4-dist-badge--balanced"
                        : tpStat?.status === "over"
                          ? "m4-dist-badge--over"
                          : "m4-dist-badge--under";

                    return (
                      <tr key={tp.kode_tp}>
                        <td className="m4-promes-sticky-tp" title={tp.kalimat_tp}>
                          <span className="m4-code-tag">{tp.kode_tp}</span>
                          <div className="m4-promes-tp-desc">{tp.kalimat_tp}</div>
                        </td>
                        <td className="m4-promes-sticky-jp tabular-nums" style={{ fontWeight: 600 }}>
                          {tp.alokasi_jp}
                        </td>
                        <td className={`m4-promes-sticky-dist tabular-nums ${distClass}`}>
                          {tpStat?.distributedJp ?? 0} / {tp.alokasi_jp}
                        </td>
                        {activePromesMatrix.allSlots.map((slot) => {
                          const sKey = promesSlotKey(slot.bulanKey, slot.mingguKe);
                          if (!slot.editable) {
                            const lockedClass =
                              slot.lockVariant === "rose"
                                ? "m4-promes-cell--locked-rose"
                                : "m4-promes-cell--locked-muted";
                            return (
                              <td
                                key={sKey}
                                className={lockedClass}
                                aria-disabled="true"
                                data-locked="true"
                                title={slot.tooltip}
                              >
                                {slot.shortLabel}
                              </td>
                            );
                          }

                          const val = tpCells?.get(sKey) ?? 0;
                          return (
                            <td
                              key={sKey}
                              className={`m4-promes-cell--editable ${
                                val > 0 ? "m4-promes-cell--filled" : ""
                              }`}
                              title={slot.tooltip}
                            >
                              <input
                                type="number"
                                min={0}
                                max={99}
                                step={1}
                                className="m4-promes-input tabular-nums"
                                aria-label={`JP ${tp.kode_tp} ${slot.bulanNama} Minggu ${slot.mingguKe}`}
                                value={val === 0 ? "" : val}
                                placeholder="·"
                                onChange={(e) =>
                                  handlePromesCellChange(
                                    tp.kode_tp,
                                    slot.bulanNama,
                                    slot.mingguKe,
                                    e.target.value
                                  )
                                }
                              />
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="m4-promes-tfoot">
                <tr>
                  <td className="m4-promes-sticky-tp" style={{ textAlign: "left" }}>
                    Total JP Terdistribusi / Kapasitas Pekan
                  </td>
                  <td className="m4-promes-sticky-jp tabular-nums">{promesEval.totalTargetJp}</td>
                  <td className="m4-promes-sticky-dist tabular-nums">
                    {promesEval.totalDistributedJp}
                  </td>
                  {activePromesMatrix.allSlots.map((slot) => {
                    const sKey = promesSlotKey(slot.bulanKey, slot.mingguKe);
                    const alloc = promesEval.perSlot.get(sKey);
                    if (!slot.editable) {
                      return (
                        <td
                          key={sKey}
                          className={
                            slot.lockVariant === "rose"
                              ? "m4-promes-cell--locked-rose"
                              : "m4-promes-cell--locked-muted"
                          }
                        >
                          {slot.shortLabel}
                        </td>
                      );
                    }
                    return (
                      <td
                        key={sKey}
                        className={`tabular-nums ${
                          alloc?.overCapacity ? "m4-promes-cell--over-cap" : ""
                        }`}
                        title={
                          alloc?.overCapacity
                            ? `Melebihi kapasitas ${slot.kapasitasJp} JP pada ${slot.bulanNama} M${slot.mingguKe}`
                            : `${alloc?.allocatedJp ?? 0} dari ${slot.kapasitasJp} JP`
                        }
                      >
                        {alloc?.allocatedJp ?? 0}/{slot.kapasitasJp}
                      </td>
                    );
                  })}
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      ) : (
        /* ==================== TAB 3: KKTP ==================== */
        <div className="m4-kktp-layout">
          <aside className="panel m4-kktp-sidebar" aria-label="Daftar Tujuan Pembelajaran KKTP">
            <h2 className="m4-kktp-sidebar__title">
              Pilih TP ({scopedTpList.length})
            </h2>
            <div className="m4-kktp-tp-list">
              {scopedTpList.map((tp) => {
                const isSelected = activeKktpTp?.kode_tp === tp.kode_tp;
                return (
                  <button
                    key={tp.kode_tp}
                    type="button"
                    className={`m4-kktp-tp-btn ${isSelected ? "m4-kktp-tp-btn--active" : ""}`}
                    onClick={() => setSelectedKktpKode(tp.kode_tp)}
                  >
                    <div className="m4-kktp-tp-btn__top">
                      <span className="m4-code-tag">{tp.kode_tp}</span>
                      <span className="pill pill--neutral tabular-nums">
                        Sem {tp.semester} • {tp.alokasi_jp} JP
                      </span>
                    </div>
                    <span className="m4-kktp-tp-btn__text">{tp.kalimat_tp}</span>
                    <div>
                      <span className="pill pill--violet">{KKTP_MODEL_LABELS[tp.kktp.model]}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {activeKktpTp && activeKktpConfig && (
            <section className="panel m4-kktp-editor" aria-label="Editor KKTP 3 Pendekatan Resmi">
              <div className="m4-kktp-tp-header">
                <div className="m4-kktp-tp-header__meta">
                  <span className="m4-code-tag">{activeKktpTp.kode_tp}</span>
                  <span className="pill pill--neutral">
                    Elemen {activeKktpTp.kode_elemen}{" "}
                    {elemenNameMap.get(activeKktpTp.kode_elemen)
                      ? `• ${elemenNameMap.get(activeKktpTp.kode_elemen)}`
                      : ""}
                  </span>
                  <span className="pill pill--neutral tabular-nums">
                    Semester {activeKktpTp.semester} • {activeKktpTp.alokasi_jp} JP
                  </span>
                  <span className="pill pill--emerald">Tersimpan ke State</span>
                </div>
                <p className="m4-kktp-tp-header__kalimat">{activeKktpTp.kalimat_tp}</p>
              </div>

              <div className="m4-kktp-approach-bar">
                <div className="segmented" role="tablist" aria-label="Pilih Pendekatan KKTP Resmi">
                  {(
                    ["deskripsi_kriteria", "rubrik_4_level", "interval_nilai"] as const
                  ).map((model) => (
                    <button
                      key={model}
                      type="button"
                      role="tab"
                      aria-selected={activeKktpConfig.model === model}
                      className={`segmented__item ${
                        activeKktpConfig.model === model ? "segmented__item--active" : ""
                      }`}
                      onClick={() => handleChangeKktpModel(model)}
                    >
                      {KKTP_MODEL_LABELS[model]}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleResetActiveKktpModel}
                >
                  Isi Ulang Draf Standar
                </button>
              </div>

              {/* --- Pendekatan 1: Deskripsi Kriteria --- */}
              {activeKktpConfig.model === "deskripsi_kriteria" && (
                <>
                  <div className="m4-rule-bar">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span>Kesimpulan Ketercapaian: Murid dianggap tuntas bila minimal</span>
                      <input
                        type="number"
                        min={1}
                        max={Math.max(1, activeKktpConfig.deskripsi_items?.length ?? 1)}
                        className="m4-input m4-input--num tabular-nums"
                        aria-label="Minimal kriteria memadai"
                        value={activeKktpConfig.minimal_memadai ?? 1}
                        onChange={(e) =>
                          updateActiveKktp((cur) => ({
                            ...cur,
                            minimal_memadai: Math.max(
                              1,
                              Math.min(
                                Math.max(1, cur.deskripsi_items?.length ?? 1),
                                Math.floor(Number(e.target.value) || 1)
                              )
                            ),
                          }))
                        }
                      />
                      <span className="tabular-nums">
                        dari {activeKktpConfig.deskripsi_items?.length ?? 0} kriteria berstatus{" "}
                      </span>
                      <span className="pill pill--emerald">Memadai</span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleAddDeskripsiItem}
                    >
                      + Tambah Kriteria
                    </button>
                  </div>

                  <div className="data-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th style={{ width: 44 }}>No</th>
                          <th>Deskripsi Kriteria Ketercapaian</th>
                          <th style={{ width: 260 }}>Catatan Bukti Memadai</th>
                          <th style={{ width: 190 }}>Skala Status</th>
                          <th style={{ width: 82 }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeKktpConfig.deskripsi_items ?? []).map((item, idx) => (
                          <tr key={item.id}>
                            <td className="tabular-nums">{idx + 1}</td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Kriteria ${idx + 1}`}
                                value={item.kriteria}
                                onChange={(e) =>
                                  handleUpdateDeskripsiItem(item.id, {
                                    kriteria: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Catatan memadai kriteria ${idx + 1}`}
                                value={item.catatan_memadai ?? ""}
                                onChange={(e) =>
                                  handleUpdateDeskripsiItem(item.id, {
                                    catatan_memadai: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                <span className="pill pill--emerald">Memadai</span>
                                <span className="pill pill--rose">Belum Memadai</span>
                              </div>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="m4-icon-btn"
                                disabled={(activeKktpConfig.deskripsi_items?.length ?? 0) <= 1}
                                onClick={() => handleDeleteDeskripsiItem(item.id)}
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* --- Pendekatan 2: Rubrik 4 Tingkat --- */}
              {activeKktpConfig.model === "rubrik_4_level" && (
                <>
                  <div className="m4-rule-bar">
                    <div className="m4-kktp-pills-row">
                      <span style={{ fontWeight: 500, color: "var(--text-primary)" }}>
                        4 Tingkat Referensi:
                      </span>
                      {RUBRIK_LEVEL_META.map((lvl) => (
                        <span key={lvl.key} className={`pill ${lvl.pillClass}`}>
                          {lvl.label}
                        </span>
                      ))}
                    </div>
                    <button type="button" className="btn-primary" onClick={handleAddRubrikRow}>
                      + Tambah Aspek
                    </button>
                  </div>

                  <div className="data-table-wrap">
                    <table className="data-table m4-rubrik-table">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 160 }}>Aspek / Indikator</th>
                          {RUBRIK_LEVEL_META.map((lvl) => (
                            <th key={lvl.key} style={{ minWidth: 170 }}>
                              <span className={`pill ${lvl.pillClass}`}>{lvl.label}</span>
                            </th>
                          ))}
                          <th style={{ width: 76 }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeKktpConfig.rubrik_aspek ?? []).map((row, idx) => (
                          <tr key={row.id}>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Aspek rubrik ${idx + 1}`}
                                value={row.aspek}
                                onChange={(e) =>
                                  handleUpdateRubrikRow(row.id, { aspek: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Baru Berkembang aspek ${idx + 1}`}
                                value={row.baru_berkembang}
                                onChange={(e) =>
                                  handleUpdateRubrikRow(row.id, {
                                    baru_berkembang: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Layak aspek ${idx + 1}`}
                                value={row.layak}
                                onChange={(e) =>
                                  handleUpdateRubrikRow(row.id, { layak: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Cakap aspek ${idx + 1}`}
                                value={row.cakap}
                                onChange={(e) =>
                                  handleUpdateRubrikRow(row.id, { cakap: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <textarea
                                className="m4-textarea"
                                aria-label={`Mahir aspek ${idx + 1}`}
                                value={row.mahir}
                                onChange={(e) =>
                                  handleUpdateRubrikRow(row.id, { mahir: e.target.value })
                                }
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="m4-icon-btn"
                                disabled={(activeKktpConfig.rubrik_aspek?.length ?? 0) <= 1}
                                onClick={() => handleDeleteRubrikRow(row.id)}
                              >
                                Hapus
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {/* --- Pendekatan 3: Interval Nilai --- */}
              {activeKktpConfig.model === "interval_nilai" && (
                <>
                  <div className="m4-rule-bar">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {intervalValidation.valid ? (
                        <span className="pill pill--emerald">
                          Rentang 0–100% Kontinu &amp; Valid
                        </span>
                      ) : (
                        <span className="pill pill--rose">
                          {intervalValidation.warnings[0]}
                        </span>
                      )}
                      <span>Standar rujukan BSKAP: 0–40%, 41–65%, 66–85%, 86–100%.</span>
                    </div>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={handleAddIntervalBand}
                    >
                      + Tambah Rentang
                    </button>
                  </div>

                  <div className="data-table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th style={{ width: 170 }}>Interval Nilai (%)</th>
                          <th style={{ width: 220 }}>Kategori Ketuntasan</th>
                          <th style={{ width: 138 }}>Status</th>
                          <th>Tindak Lanjut Pedagogis</th>
                          <th style={{ width: 76 }}>Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(activeKktpConfig.interval_bands ?? []).map((band, idx) => {
                          const pillClass = band.tuntas
                            ? band.max >= 86
                              ? "pill--violet"
                              : "pill--emerald"
                            : band.min === 0
                              ? "pill--rose"
                              : "pill--apricot";
                          return (
                            <tr key={band.id}>
                              <td>
                                <div className="m4-interval-range tabular-nums">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    className="m4-input m4-input--num tabular-nums"
                                    aria-label={`Batas bawah interval ${idx + 1}`}
                                    value={band.min}
                                    onChange={(e) =>
                                      handleUpdateIntervalBand(band.id, {
                                        min: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                      })
                                    }
                                  />
                                  <span>–</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    className="m4-input m4-input--num tabular-nums"
                                    aria-label={`Batas atas interval ${idx + 1}`}
                                    value={band.max}
                                    onChange={(e) =>
                                      handleUpdateIntervalBand(band.id, {
                                        max: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                                      })
                                    }
                                  />
                                  <span>%</span>
                                </div>
                              </td>
                              <td>
                                <input
                                  type="text"
                                  className="m4-input"
                                  aria-label={`Label interval ${idx + 1}`}
                                  value={band.label}
                                  onChange={(e) =>
                                    handleUpdateIntervalBand(band.id, { label: e.target.value })
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ height: 30, padding: "0 10px" }}
                                  onClick={() =>
                                    handleUpdateIntervalBand(band.id, { tuntas: !band.tuntas })
                                  }
                                >
                                  <span className={`pill ${pillClass}`}>
                                    {band.tuntas ? "Tuntas" : "Remedial"}
                                  </span>
                                </button>
                              </td>
                              <td>
                                <textarea
                                  className="m4-textarea"
                                  aria-label={`Tindak lanjut interval ${idx + 1}`}
                                  value={band.tindak_lanjut}
                                  onChange={(e) =>
                                    handleUpdateIntervalBand(band.id, {
                                      tindak_lanjut: e.target.value,
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="m4-icon-btn"
                                  disabled={(activeKktpConfig.interval_bands?.length ?? 0) <= 1}
                                  onClick={() => handleDeleteIntervalBand(band.id)}
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
