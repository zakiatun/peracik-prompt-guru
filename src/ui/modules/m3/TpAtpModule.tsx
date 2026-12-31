import { useEffect, useId, useMemo, useState } from "react";
import {
  getActiveSemesters,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
} from "../../../domain/calendarEngine";
import {
  createTpFromElemen,
  deriveInitialTpFromSnapshot,
  DIMENSI_PROFIL_LULUSAN_8,
  ensureUniqueTpCode,
  evaluateAllSemestersBudget,
  formatButirToKalimatTp,
  moveTpItem,
  reindexAtpOrder,
  reorderTpList,
  splitTpItem,
  type JpBudgetSummary,
} from "../../../domain/jpBudgetEngine";
import type { TeacherWorkspaceState, TujuanPembelajaranItem } from "../../../domain/types";
import { buildTpPrompt } from "../../../prompts/buildTpPrompt";
import "./TpAtpModule.css";

export interface TpAtpModuleProps {
  workspace: TeacherWorkspaceState;
  selectedElementCodes: readonly string[];
  onChangeTpAtp: (nextList: TujuanPembelajaranItem[]) => void;
  onGoToModule2?: () => void;
}

type SemesterFilter = "all" | 1 | 2;

const METER_TICKS = 40;

const KKTP_LABELS: Record<TujuanPembelajaranItem["kktp"]["model"], string> = {
  rubrik_4_level: "Rubrik 4 Tingkat",
  deskripsi_kriteria: "Deskripsi Kriteria",
  interval_nilai: "Interval Nilai",
};

export function TpAtpModule({
  workspace,
  selectedElementCodes,
  onChangeTpAtp,
  onGoToModule2,
}: TpAtpModuleProps) {
  const uid = useId();
  const snapshot = workspace.bskapSnapshot;
  const tpList = workspace.tp_atp;
  const sem1Quota = workspace.profil_dan_kalender.analisis_minggu_efektif.semester_1.total_jp_efektif;
  const sem2Quota = workspace.profil_dan_kalender.analisis_minggu_efektif.semester_2.total_jp_efektif;
  const durasiJp = workspace.profil_dan_kalender.durasi_jp_menit;
  const lingkup = resolveLingkupPeriode(workspace.profil_dan_kalender.lingkup_periode);
  const activeSemesters = useMemo(() => getActiveSemesters(lingkup), [lingkup]);

  const [semesterFilter, setSemesterFilter] = useState<SemesterFilter>("all");
  const effectiveSemesterFilter: SemesterFilter =
    lingkup === "semester_1" ? 1 : lingkup === "semester_2" ? 2 : semesterFilter;
  const [editingKode, setEditingKode] = useState<string | null>(null);
  const [draggedKode, setDraggedKode] = useState<string | null>(null);
  const [dragOverKode, setDragOverKode] = useState<string | null>(null);
  const [showElementPicker, setShowElementPicker] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<{
    chars: number;
    tokens: number;
  } | null>(null);

  const budgets = useMemo(
    () => evaluateAllSemestersBudget(tpList, sem1Quota, sem2Quota),
    [tpList, sem1Quota, sem2Quota]
  );

  const elemenMap = useMemo(() => {
    const map = new Map<string, string>();
    snapshot?.cp.capaian_pembelajaran_fase.elemen.forEach((el) => {
      map.set(el.kode, el.elemen);
    });
    return map;
  }, [snapshot]);

  const availableElements = useMemo(() => {
    if (!snapshot) return [];
    const all = snapshot.cp.capaian_pembelajaran_fase.elemen;
    if (selectedElementCodes.length === 0) return all;
    const filtered = all.filter((e) => selectedElementCodes.includes(e.kode));
    return filtered.length > 0 ? filtered : all;
  }, [snapshot, selectedElementCodes]);

  const visibleTpList = useMemo(() => {
    if (effectiveSemesterFilter === "all") return tpList;
    return tpList.filter((tp) => tp.semester === effectiveSemesterFilter);
  }, [tpList, effectiveSemesterFilter]);

  const editingTp = useMemo(
    () => tpList.find((t) => t.kode_tp === editingKode) ?? null,
    [tpList, editingKode]
  );

  useEffect(() => {
    if (editingKode && !tpList.some((t) => t.kode_tp === editingKode)) {
      setEditingKode(null);
    }
  }, [editingKode, tpList]);

  useEffect(() => {
    if (!copyFeedback) return;
    const timer = window.setTimeout(() => setCopyFeedback(null), 2000);
    return () => window.clearTimeout(timer);
  }, [copyFeedback]);

  function handleAutoDerive() {
    if (!snapshot) return;
    if (lingkup === "semester_1" || lingkup === "semester_2") {
      const targetSem: 1 | 2 = lingkup === "semester_1" ? 1 : 2;
      const derived = deriveInitialTpFromSnapshot(
        snapshot,
        selectedElementCodes,
        targetSem === 1 ? sem1Quota : 0,
        targetSem === 2 ? sem2Quota : 0
      );
      // Pertahankan TP milik semester lain secara non-destruktif
      const keptOther = tpList.filter((t) => t.semester !== targetSem);
      const merged: TujuanPembelajaranItem[] = [...keptOther];
      for (const item of derived) {
        merged.push({
          ...item,
          kode_tp: ensureUniqueTpCode(item.kode_tp, merged),
        });
      }
      onChangeTpAtp(reindexAtpOrder(merged));
      setEditingKode(null);
      return;
    }
    const derived = deriveInitialTpFromSnapshot(
      snapshot,
      selectedElementCodes,
      sem1Quota,
      sem2Quota
    );
    onChangeTpAtp(derived);
    if (derived[0]) {
      setEditingKode(null);
    }
  }

  function handleAddFromElement(kodeElemen: string, butirIndex = 0) {
    const defaultSem: 1 | 2 =
      effectiveSemesterFilter === 1
        ? 1
        : effectiveSemesterFilter === 2
          ? 2
          : budgets.semester1.remainingJp > 0 || sem2Quota === 0
            ? 1
            : 2;
    const suggestedJp = Math.max(
      2,
      Math.min(
        12,
        defaultSem === 1
          ? budgets.semester1.remainingJp > 0
            ? budgets.semester1.remainingJp
            : 4
          : budgets.semester2.remainingJp > 0
            ? budgets.semester2.remainingJp
            : 4
      )
    );
    const created = createTpFromElemen(
      snapshot,
      kodeElemen,
      tpList,
      defaultSem,
      suggestedJp,
      butirIndex
    );
    const next = reindexAtpOrder([...tpList, created]);
    onChangeTpAtp(next);
    setShowElementPicker(false);
    setEditingKode(created.kode_tp);
  }

  function handleUpdateTp(targetKode: string, patch: Partial<TujuanPembelajaranItem>) {
    const next = tpList.map((item) => {
      if (item.kode_tp !== targetKode) return item;
      return { ...item, ...patch };
    });
    if (patch.kode_tp && patch.kode_tp !== targetKode && editingKode === targetKode) {
      setEditingKode(patch.kode_tp);
    }
    onChangeTpAtp(next);
  }

  function handleDeleteTp(targetKode: string) {
    const next = reindexAtpOrder(tpList.filter((item) => item.kode_tp !== targetKode));
    onChangeTpAtp(next);
    if (editingKode === targetKode) {
      setEditingKode(null);
    }
  }

  function handleSplitTp(targetKode: string) {
    onChangeTpAtp(splitTpItem(tpList, targetKode, 2));
  }

  function handleMove(kodeTp: string, direction: "up" | "down") {
    onChangeTpAtp(moveTpItem(tpList, kodeTp, direction));
  }

  function handleDropOnRow(targetKode: string) {
    if (!draggedKode || draggedKode === targetKode) {
      setDraggedKode(null);
      setDragOverKode(null);
      return;
    }
    const fromIdx = tpList.findIndex((t) => t.kode_tp === draggedKode);
    const toIdx = tpList.findIndex((t) => t.kode_tp === targetKode);
    if (fromIdx !== -1 && toIdx !== -1) {
      onChangeTpAtp(reorderTpList(tpList, fromIdx, toIdx));
    }
    setDraggedKode(null);
    setDragOverKode(null);
  }

  async function handleCopyPrompt() {
    const prompt = buildTpPrompt(workspace, { selectedElementCodes });
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(prompt);
      } else {
        const area = document.createElement("textarea");
        area.value = prompt;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        document.execCommand("copy");
        document.body.removeChild(area);
      }
      setCopyFeedback({
        chars: prompt.length,
        tokens: Math.ceil(prompt.length / 4),
      });
    } catch {
      setCopyFeedback({
        chars: prompt.length,
        tokens: Math.ceil(prompt.length / 4),
      });
    }
  }

  const hasOverBudget = activeSemesters.some((s) =>
    s === 1 ? budgets.semester1.status === "over" : budgets.semester2.status === "over"
  );

  return (
    <div className="m3-root">
      {/* Sticky JP Budget Meter (DESIGN.md 5.3) */}
      <section className="panel m3-sticky-meter" aria-label="Meteran Anggaran JP Real-Time">
        <div
          className={`m3-meter-grid ${
            activeSemesters.length === 1 ? "m3-meter-grid--single" : ""
          }`}
        >
          {activeSemesters.includes(1) && (
            <BudgetMeterBlock
              label="Semester 1 (Ganjil)"
              summary={budgets.semester1}
              highlighted={effectiveSemesterFilter === 1}
            />
          )}
          {activeSemesters.includes(2) && (
            <BudgetMeterBlock
              label="Semester 2 (Genap)"
              summary={budgets.semester2}
              highlighted={effectiveSemesterFilter === 2}
            />
          )}
        </div>

        {hasOverBudget && (
          <div className="m3-over-banner" role="alert">
            <span className="pill pill--rose">Over-Budget JP</span>
            <p className="m3-over-banner__text">
              {activeSemesters.includes(1) && budgets.semester1.status === "over" && (
                <span>
                  Semester 1 melebihi kuota sebesar{" "}
                  <strong className="tabular-nums">
                    {Math.abs(budgets.semester1.remainingJp)} JP
                  </strong>
                  .{" "}
                </span>
              )}
              {activeSemesters.includes(2) && budgets.semester2.status === "over" && (
                <span>
                  Semester 2 melebihi kuota sebesar{" "}
                  <strong className="tabular-nums">
                    {Math.abs(budgets.semester2.remainingJp)} JP
                  </strong>
                  .{" "}
                </span>
              )}
              Sesuaikan alokasi JP di tabel agar sinkron dengan Analisis Minggu Efektif Modul 1.
            </p>
          </div>
        )}
      </section>

      {/* Toolbar Aksi Modul 3 */}
      <section className="panel m3-workspace">
        <div className="m3-toolbar">
          <div className="m3-toolbar__left">
            <div className="m3-dropdown-anchor">
              <button
                type="button"
                className="btn-primary"
                disabled={!snapshot || availableElements.length === 0}
                onClick={() => setShowElementPicker((prev) => !prev)}
              >
                + Turunkan TP dari Elemen CP
              </button>
              {showElementPicker && snapshot && (
                <div className="m3-element-popover" role="dialog" aria-label="Pilih Elemen CP">
                  <div className="m3-element-popover__head">
                    <span>Pilih Elemen CP BSKAP 2025</span>
                    <button
                      type="button"
                      className="m3-close-link"
                      onClick={() => setShowElementPicker(false)}
                    >
                      Tutup
                    </button>
                  </div>
                  <ul className="m3-element-popover__list">
                    {availableElements.map((el) => (
                      <li key={el.kode}>
                        <button
                          type="button"
                          className="m3-element-popover__item"
                          onClick={() => handleAddFromElement(el.kode)}
                        >
                          <span className="pill pill--emerald tabular-nums">{el.kode}</span>
                          <span className="m3-element-popover__name">{el.elemen}</span>
                          <span className="m3-element-popover__count tabular-nums">
                            {el.butir_kompetensi.length} butir
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn-secondary"
              disabled={!snapshot || availableElements.length === 0}
              onClick={handleAutoDerive}
              title="Turunkan draf TP awal secara deterministik dari butir_kompetensi CP terpilih"
            >
              Auto-Susun TP Awal
            </button>

            <button
              type="button"
              className="btn-secondary"
              disabled={!snapshot}
              onClick={handleCopyPrompt}
              title="Salin prompt CP → TP → ATP lengkap dengan teks verbatim ws.bskapSnapshot"
            >
              {copyFeedback ? "Tersalin ke Clipboard ✓" : "Salin Prompt TP–ATP"}
            </button>

            {copyFeedback && (
              <span className="pill pill--emerald tabular-nums">
                {copyFeedback.chars.toLocaleString("id-ID")} kar (~{copyFeedback.tokens} token)
              </span>
            )}
          </div>

          <div className="m3-toolbar__right">
            <span className="m3-filter-label tabular-nums">{visibleTpList.length} TP</span>
            {lingkup === "tahunan" ? (
              <div className="segmented" role="group" aria-label="Filter semester ATP">
                {(
                  [
                    { id: "all", label: "Semua" },
                    { id: 1, label: "Sem 1" },
                    { id: 2, label: "Sem 2" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={String(tab.id)}
                    type="button"
                    aria-pressed={semesterFilter === tab.id}
                    className={`segmented__item ${
                      semesterFilter === tab.id ? "segmented__item--active" : ""
                    }`}
                    onClick={() => setSemesterFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="pill pill--violet" title="Lingkup periode aktif dari Modul 1">
                Fokus: {getLingkupPeriodeShortLabel(lingkup)}
              </span>
            )}
          </div>
        </div>

        {/* Full-Width Reorderable ATP Table (DESIGN.md 5.3) */}
        {!snapshot ? (
          <div className="m3-empty">
            <p>
              Data CP BSKAP 2025 belum termuat. Pilih mata pelajaran &amp; fase di Modul 2 terlebih
              dahulu.
            </p>
            {onGoToModule2 && (
              <button type="button" className="btn-primary" onClick={onGoToModule2}>
                Buka Modul 2 (Katalog BSKAP)
              </button>
            )}
          </div>
        ) : visibleTpList.length === 0 ? (
          <div className="m3-empty">
            <p>
              {tpList.length === 0
                ? "Belum ada Tujuan Pembelajaran (TP). Klik 'Auto-Susun TP Awal' untuk menurunkan butir kompetensi CP secara otomatis, atau '+ Turunkan TP dari Elemen CP'."
                : `Tidak ada TP pada Semester ${effectiveSemesterFilter}.`}
            </p>
            {(tpList.length === 0 || lingkup !== "tahunan") && (
              <div className="m3-empty__actions">
                <button type="button" className="btn-primary" onClick={handleAutoDerive}>
                  Auto-Susun TP Awal dari Butir CP
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="data-table-wrap">
            <table className="data-table m3-atp-table">
              <thead>
                <tr>
                  <th scope="col" className="m3-col-handle">
                    Urut
                  </th>
                  <th scope="col" className="m3-col-code">
                    Kode TP
                  </th>
                  <th scope="col" className="m3-col-elem">
                    Elemen
                  </th>
                  <th scope="col">Kalimat Tujuan Pembelajaran (TP)</th>
                  <th scope="col" className="m3-col-dim">
                    Dimensi Profil
                  </th>
                  <th scope="col" className="m3-col-sem">
                    Sem
                  </th>
                  <th scope="col" className="m3-col-jp">
                    JP
                  </th>
                  <th scope="col" className="m3-col-act">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleTpList.map((tp) => {
                  const globalIdx = tpList.findIndex((t) => t.kode_tp === tp.kode_tp);
                  const isFirst = globalIdx === 0;
                  const isLast = globalIdx === tpList.length - 1;
                  const isSelected = editingKode === tp.kode_tp;
                  const isDragOver = dragOverKode === tp.kode_tp && draggedKode !== tp.kode_tp;
                  const elemName = elemenMap.get(tp.kode_elemen) ?? tp.kode_elemen;

                  return (
                    <tr
                      key={tp.kode_tp}
                      draggable
                      onDragStart={() => setDraggedKode(tp.kode_tp)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverKode !== tp.kode_tp) setDragOverKode(tp.kode_tp);
                      }}
                      onDragLeave={() => {
                        if (dragOverKode === tp.kode_tp) setDragOverKode(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleDropOnRow(tp.kode_tp);
                      }}
                      onDragEnd={() => {
                        setDraggedKode(null);
                        setDragOverKode(null);
                      }}
                      className={`${isSelected ? "m3-row--selected" : ""} ${
                        isDragOver ? "m3-row--dragover" : ""
                      }`}
                    >
                      <td className="m3-col-handle">
                        <div className="m3-handle-cell">
                          <span
                            className="m3-drag-grip"
                            title="Seret untuk mengubah urutan ATP"
                            aria-hidden="true"
                          >
                            ⋮⋮
                          </span>
                          <div className="m3-move-btns">
                            <button
                              type="button"
                              className="m3-mini-btn"
                              disabled={isFirst}
                              aria-label={`Naikkan ${tp.kode_tp}`}
                              title="Naikkan urutan"
                              onClick={() => handleMove(tp.kode_tp, "up")}
                            >
                              ↑
                            </button>
                            <button
                              type="button"
                              className="m3-mini-btn"
                              disabled={isLast}
                              aria-label={`Turunkan ${tp.kode_tp}`}
                              title="Turunkan urutan"
                              onClick={() => handleMove(tp.kode_tp, "down")}
                            >
                              ↓
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="m3-col-code">
                        <div className="m3-code-cell">
                          <span className="m3-order-num tabular-nums">#{tp.urutan_atp}</span>
                          <span className="mono m3-tp-code">{tp.kode_tp}</span>
                        </div>
                      </td>

                      <td className="m3-col-elem">
                        <span className="pill pill--neutral">{tp.kode_elemen}</span>
                        <div className="m3-elem-name">{elemName}</div>
                      </td>

                      <td>
                        <button
                          type="button"
                          className="m3-tp-text-btn"
                          onClick={() => setEditingKode(tp.kode_tp)}
                          title="Klik untuk menyunting di Side Drawer"
                        >
                          {tp.kalimat_tp}
                        </button>
                        <div className="m3-tp-meta">
                          <span className="pill pill--violet">Turunan Deterministik</span>
                          <span className="m3-kktp-hint">{KKTP_LABELS[tp.kktp.model]}</span>
                        </div>
                      </td>

                      <td className="m3-col-dim">
                        <div className="m3-dim-list">
                          {tp.dimensi_profil_lulusan.length === 0 ? (
                            <span className="m3-dim-empty">Belum dipilih</span>
                          ) : (
                            tp.dimensi_profil_lulusan.slice(0, 3).map((d) => (
                              <span key={d} className="m3-dim-chip">
                                {d}
                              </span>
                            ))
                          )}
                          {tp.dimensi_profil_lulusan.length > 3 && (
                            <span className="m3-dim-chip tabular-nums">
                              +{tp.dimensi_profil_lulusan.length - 3}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="m3-col-sem">
                        <select
                          aria-label={`Semester untuk ${tp.kode_tp}`}
                          className="m3-sem-select tabular-nums"
                          value={tp.semester}
                          onChange={(e) =>
                            handleUpdateTp(tp.kode_tp, {
                              semester: Number(e.target.value) === 2 ? 2 : 1,
                            })
                          }
                        >
                          <option value={1}>1</option>
                          <option value={2}>2</option>
                        </select>
                      </td>

                      <td className="m3-col-jp">
                        <div className="m3-jp-wrap">
                          <input
                            type="number"
                            min={0}
                            max={200}
                            aria-label={`Alokasi JP untuk ${tp.kode_tp}`}
                            className="m3-jp-input tabular-nums"
                            value={tp.alokasi_jp}
                            onChange={(e) => {
                              const raw = Number(e.target.value);
                              const safeJp = Number.isFinite(raw)
                                ? Math.max(0, Math.min(200, Math.floor(raw)))
                                : 0;
                              handleUpdateTp(tp.kode_tp, { alokasi_jp: safeJp });
                            }}
                          />
                          <span className="m3-jp-unit">JP</span>
                        </div>
                      </td>

                      <td className="m3-col-act">
                        <div className="m3-act-btns">
                          <button
                            type="button"
                            className="btn-secondary m3-act-btn"
                            onClick={() => setEditingKode(tp.kode_tp)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn-secondary m3-act-btn"
                            title="Pecah TP ini menjadi 2 bagian dengan pembagian JP otomatis"
                            onClick={() => handleSplitTp(tp.kode_tp)}
                          >
                            Pecah
                          </button>
                          <button
                            type="button"
                            className="m3-del-btn"
                            aria-label={`Hapus ${tp.kode_tp}`}
                            title="Hapus TP"
                            onClick={() => handleDeleteTp(tp.kode_tp)}
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Side Drawer Editor TP (muncul hanya saat menyunting agar tabel tetap lega) */}
      {editingTp && snapshot && (
        <aside className="m3-drawer" role="dialog" aria-label={`Editor TP ${editingTp.kode_tp}`}>
          <div className="m3-drawer__head">
            <div>
              <span className="pill pill--violet tabular-nums">
                Urutan ATP #{editingTp.urutan_atp}
              </span>
              <h3 className="m3-drawer__title">Editor Tujuan Pembelajaran</h3>
            </div>
            <button
              type="button"
              className="btn-secondary m3-drawer__close"
              onClick={() => setEditingKode(null)}
            >
              Tutup
            </button>
          </div>

          <div className="m3-drawer__body">
            <div className="m3-drawer__row2">
              <label className="m3-field" htmlFor={`${uid}-kode`}>
                <span className="m3-label">Kode TP</span>
                <input
                  id={`${uid}-kode`}
                  type="text"
                  className="m3-input mono"
                  value={editingTp.kode_tp}
                  onChange={(e) => {
                    const nextKode = e.target.value.trim() || editingTp.kode_tp;
                    handleUpdateTp(editingTp.kode_tp, { kode_tp: nextKode });
                  }}
                />
              </label>

              <label className="m3-field" htmlFor={`${uid}-elem`}>
                <span className="m3-label">Elemen CP Asal</span>
                <select
                  id={`${uid}-elem`}
                  className="m3-input"
                  value={editingTp.kode_elemen}
                  onChange={(e) =>
                    handleUpdateTp(editingTp.kode_tp, { kode_elemen: e.target.value })
                  }
                >
                  {snapshot.cp.capaian_pembelajaran_fase.elemen.map((el) => (
                    <option key={el.kode} value={el.kode}>
                      {el.kode} — {el.elemen}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Rujukan Verbatim CP dari ws.bskapSnapshot */}
            {(() => {
              const sourceEl = snapshot.cp.capaian_pembelajaran_fase.elemen.find(
                (el) => el.kode === editingTp.kode_elemen
              );
              if (!sourceEl) return null;
              return (
                <div className="m3-cp-ref">
                  <div className="m3-cp-ref__head">
                    <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                    <span className="m3-cp-ref__pages tabular-nums">
                      hal. {sourceEl.halaman.join(", ") || "-"}
                    </span>
                  </div>
                  <p className="m3-cp-ref__text">{sourceEl.deskripsi_utuh}</p>
                  {sourceEl.butir_kompetensi.length > 0 && (
                    <div className="m3-butir-chips">
                      <span className="m3-label">Klik butir kompetensi untuk mengisi TP:</span>
                      <div className="m3-butir-chips__list">
                        {sourceEl.butir_kompetensi.map((butir, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="m3-butir-chip"
                            onClick={() =>
                              handleUpdateTp(editingTp.kode_tp, {
                                kalimat_tp: formatButirToKalimatTp(butir),
                              })
                            }
                          >
                            {butir}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <label className="m3-field" htmlFor={`${uid}-kalimat`}>
              <span className="m3-label">Kalimat Tujuan Pembelajaran (TP)</span>
              <textarea
                id={`${uid}-kalimat`}
                rows={4}
                className="m3-textarea"
                value={editingTp.kalimat_tp}
                onChange={(e) =>
                  handleUpdateTp(editingTp.kode_tp, { kalimat_tp: e.target.value })
                }
              />
            </label>

            <div className="m3-drawer__row2">
              <div className="m3-field">
                <span className="m3-label">Semester</span>
                <div className="segmented" role="group" aria-label="Pilih semester TP">
                  {([1, 2] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={editingTp.semester === s}
                      className={`segmented__item ${
                        editingTp.semester === s ? "segmented__item--active" : ""
                      }`}
                      onClick={() => handleUpdateTp(editingTp.kode_tp, { semester: s })}
                    >
                      Semester {s}
                    </button>
                  ))}
                </div>
              </div>

              <label className="m3-field" htmlFor={`${uid}-jp`}>
                <span className="m3-label">Alokasi JP</span>
                <div className="m3-jp-drawer-row">
                  <input
                    id={`${uid}-jp`}
                    type="number"
                    min={0}
                    max={200}
                    className="m3-input tabular-nums"
                    value={editingTp.alokasi_jp}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const safeJp = Number.isFinite(raw)
                        ? Math.max(0, Math.min(200, Math.floor(raw)))
                        : 0;
                      handleUpdateTp(editingTp.kode_tp, { alokasi_jp: safeJp });
                    }}
                  />
                  <span className="m3-jp-minutes tabular-nums">
                    = {editingTp.alokasi_jp * durasiJp} mnt
                  </span>
                </div>
              </label>
            </div>

            <div className="m3-field">
              <span className="m3-label">8 Dimensi Profil Lulusan (Permendikdasmen 10/2025)</span>
              <div className="m3-dim-grid">
                {DIMENSI_PROFIL_LULUSAN_8.map((dim) => {
                  const active = editingTp.dimensi_profil_lulusan.includes(dim);
                  return (
                    <button
                      key={dim}
                      type="button"
                      aria-pressed={active}
                      className={`m3-dim-toggle ${active ? "m3-dim-toggle--active" : ""}`}
                      onClick={() => {
                        const nextDims = active
                          ? editingTp.dimensi_profil_lulusan.filter((d) => d !== dim)
                          : [...editingTp.dimensi_profil_lulusan, dim];
                        handleUpdateTp(editingTp.kode_tp, {
                          dimensi_profil_lulusan: nextDims,
                        });
                      }}
                    >
                      {dim}
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="m3-field" htmlFor={`${uid}-kktp`}>
              <span className="m3-label">Pendekatan KKTP Awal (Modul 4)</span>
              <select
                id={`${uid}-kktp`}
                className="m3-input"
                value={editingTp.kktp.model}
                onChange={(e) =>
                  handleUpdateTp(editingTp.kode_tp, {
                    kktp: {
                      ...editingTp.kktp,
                      model: e.target.value as TujuanPembelajaranItem["kktp"]["model"],
                    },
                  })
                }
              >
                <option value="rubrik_4_level">Rubrik 4 Tingkat (Baru Berkembang–Mahir)</option>
                <option value="deskripsi_kriteria">Deskripsi Kriteria</option>
                <option value="interval_nilai">Interval Nilai</option>
              </select>
            </label>
          </div>

          <div className="m3-drawer__foot">
            <button
              type="button"
              className="m3-del-btn"
              onClick={() => handleDeleteTp(editingTp.kode_tp)}
            >
              Hapus TP Ini
            </button>
            <span className="m3-autosave-note">Tersimpan otomatis</span>
          </div>
        </aside>
      )}
    </div>
  );
}

function BudgetMeterBlock({
  label,
  summary,
  highlighted,
}: {
  label: string;
  summary: JpBudgetSummary;
  highlighted: boolean;
}) {
  const filledTicks =
    summary.quotaJp > 0
      ? Math.min(METER_TICKS, Math.round((summary.allocatedJp / summary.quotaJp) * METER_TICKS))
      : summary.allocatedJp > 0
        ? METER_TICKS
        : 0;

  const tickModifier =
    summary.status === "balanced"
      ? "m3-meter-tick--balanced"
      : summary.status === "over"
        ? "m3-meter-tick--over"
        : "m3-meter-tick--under";

  const pillClass =
    summary.status === "balanced"
      ? "pill--emerald"
      : summary.status === "over"
        ? "pill--rose"
        : "pill--apricot";

  const statusText =
    summary.status === "balanced"
      ? "Pas 100%"
      : summary.status === "under"
        ? `Sisa ${summary.remainingJp} JP`
        : `Lebih ${Math.abs(summary.remainingJp)} JP`;

  return (
    <div className={`m3-meter-block ${highlighted ? "m3-meter-block--highlighted" : ""}`}>
      <div className="m3-meter-block__head">
        <span className="m3-meter-block__label">{label}</span>
        <span className={`pill ${pillClass} tabular-nums`}>{statusText}</span>
      </div>
      <div className="m3-meter-block__numbers tabular-nums">
        Terpakai: <strong>{summary.allocatedJp} JP</strong> / Kuota Efektif:{" "}
        <strong>{summary.quotaJp} JP</strong>
      </div>
      <div
        className="m3-meter-bar"
        role="img"
        aria-label={`${label}: Terpakai ${summary.allocatedJp} JP dari ${summary.quotaJp} JP (${statusText})`}
      >
        {Array.from({ length: METER_TICKS }, (_, idx) => (
          <span
            key={idx}
            className={`m3-meter-tick ${idx < filledTicks ? tickModifier : ""}`}
          />
        ))}
      </div>
    </div>
  );
}
