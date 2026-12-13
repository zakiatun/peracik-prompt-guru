import { useEffect, useMemo, useState } from "react";
import type {
  BskapIndex,
  BskapKetentuanJson,
  BskapModuleJson,
} from "../../../domain/types";
import {
  loadBskapKetentuan,
  type CatalogSubjectOption,
} from "../../../services/bskapLoader";
import "./BskapCatalogModule.css";

export interface BskapCatalogSelection {
  lampiranKode: string;
  subjectOptionId: string;
  filePath: string;
  isCrossReferenced: boolean;
  crossRefReason: string | null;
}

export interface BskapCatalogModuleProps {
  index: BskapIndex;
  subjectOptions: CatalogSubjectOption[];
  selection: BskapCatalogSelection;
  onChangeLampiran: (lampiranKode: string) => void;
  onChangeSubject: (subjectOptionId: string) => void;
  onChangeFase: (filePath: string) => void;
  snapshot: BskapModuleJson | null;
  loading: boolean;
  loadError: string | null;
  lastLoadMeta: { fromCache: boolean; durationMs: number } | null;
  selectedElementCodes: string[];
  onToggleElementCode: (kode: string) => void;
  onToggleAllElements: () => void;
  onKetentuanLoaded?: () => void;
}

type InspectorTab = "cp" | "pm" | "asesmen";

export function BskapCatalogModule({
  index,
  subjectOptions,
  selection,
  onChangeLampiran,
  onChangeSubject,
  onChangeFase,
  snapshot,
  loading,
  loadError,
  lastLoadMeta,
  selectedElementCodes,
  onToggleElementCode,
  onToggleAllElements,
  onKetentuanLoaded,
}: BskapCatalogModuleProps) {
  const [subjectFilter, setSubjectFilter] = useState("");
  const [activeTab, setActiveTab] = useState<InspectorTab>("cp");
  const [activeElementCode, setActiveElementCode] = useState<string | null>(null);

  const [activeKetentuanPath, setActiveKetentuanPath] = useState<string | null>(null);
  const [ketentuanData, setKetentuanData] = useState<BskapKetentuanJson | null>(null);
  const [ketentuanLoading, setKetentuanLoading] = useState(false);

  const activeJenjang = useMemo(
    () =>
      index.jenjang_menu.find((j) => j.lampiran_kode === selection.lampiranKode) ??
      index.jenjang_menu[0],
    [index.jenjang_menu, selection.lampiranKode]
  );

  // Bila rujukan lintas lampiran aktif pada Lampiran III, muat ketentuan_umum.json secara lazy-load
  useEffect(() => {
    setActiveKetentuanPath(null);
    setKetentuanData(null);
  }, [selection.lampiranKode]);

  useEffect(() => {
    if (
      selection.lampiranKode === "Lampiran III" &&
      selection.isCrossReferenced &&
      !ketentuanData &&
      !ketentuanLoading
    ) {
      const umum = activeJenjang?.ketentuan_tambahan.find((k) => k.kode === "I");
      if (umum) {
        let mounted = true;
        setKetentuanLoading(true);
        loadBskapKetentuan(umum.file_path)
          .then((res) => {
            if (!mounted) return;
            setKetentuanData(res.data);
            setActiveKetentuanPath(umum.file_path);
            onKetentuanLoaded?.();
          })
          .catch(() => {
            // Biarkan fallback catatan_lintas_lampiran tetap tampil bila gagal
          })
          .finally(() => {
            if (mounted) setKetentuanLoading(false);
          });
        return () => {
          mounted = false;
        };
      }
    }
  }, [
    selection.lampiranKode,
    selection.isCrossReferenced,
    activeJenjang,
    ketentuanData,
    ketentuanLoading,
    onKetentuanLoaded,
  ]);

  async function handleInspectKetentuan(filePath: string) {
    if (activeKetentuanPath === filePath && ketentuanData) {
      setActiveKetentuanPath(null);
      setKetentuanData(null);
      return;
    }
    setKetentuanLoading(true);
    try {
      const res = await loadBskapKetentuan(filePath);
      setKetentuanData(res.data);
      setActiveKetentuanPath(filePath);
      onKetentuanLoaded?.();
    } finally {
      setKetentuanLoading(false);
    }
  }

  const filteredSubjects = useMemo(() => {
    const q = subjectFilter.trim().toLowerCase();
    if (!q) return subjectOptions;
    return subjectOptions.filter(
      (opt) =>
        opt.displayName.toLowerCase().includes(q) ||
        (opt.subject.kode_mapel ?? "").toLowerCase().includes(q)
    );
  }, [subjectOptions, subjectFilter]);

  // Pastikan opsi aktif tetap ada di daftar dropdown meskipun kata kunci filter berbeda
  const groupedSubjects = useMemo(() => {
    const map = new Map<string, CatalogSubjectOption[]>();
    const currentOpt = subjectOptions.find((o) => o.id === selection.subjectOptionId);
    const list =
      currentOpt && !filteredSubjects.some((o) => o.id === currentOpt.id)
        ? [currentOpt, ...filteredSubjects]
        : filteredSubjects;

    for (const opt of list) {
      const bucket = map.get(opt.groupLabel) ?? [];
      bucket.push(opt);
      map.set(opt.groupLabel, bucket);
    }
    return Array.from(map.entries());
  }, [filteredSubjects, subjectOptions, selection.subjectOptionId]);

  const currentSubjectOption = useMemo(
    () =>
      subjectOptions.find((o) => o.id === selection.subjectOptionId) ??
      subjectOptions[0] ??
      null,
    [subjectOptions, selection.subjectOptionId]
  );

  const elements = snapshot?.cp.capaian_pembelajaran_fase.elemen ?? [];
  const inspectedElement = useMemo(() => {
    if (elements.length === 0) return null;
    return elements.find((el) => el.kode === activeElementCode) ?? elements[0];
  }, [elements, activeElementCode]);

  const inspectedPm = useMemo(() => {
    if (!snapshot || !inspectedElement) return null;
    return (
      snapshot.pembelajaran_mendalam.kerangka_prompt_pembelajaran_mendalam.pemetaan_pengalaman_belajar_per_elemen.find(
        (item) => item.kode_elemen === inspectedElement.kode
      ) ?? null
    );
  }, [snapshot, inspectedElement]);

  const inspectedAsesmen = useMemo(() => {
    if (!snapshot || !inspectedElement) return null;
    return (
      snapshot.asesmen.pemetaan_asesmen_per_elemen.daftar.find(
        (item) => item.kode_elemen === inspectedElement.kode
      ) ?? null
    );
  }, [snapshot, inspectedElement]);

  const allElementsSelected =
    elements.length > 0 &&
    elements.every((el) => selectedElementCodes.includes(el.kode));

  const prinsipPm =
    snapshot?.pembelajaran_mendalam.kerangka_prompt_pembelajaran_mendalam.prinsip_pm;

  return (
    <div className="m2-root">
      {/* Top Cascading Selector Bar (#F9F9F9, 1px solid #EAEAEA, radius 12px) */}
      <section
        className="panel m2-cascade-card"
        aria-label="Filter bertingkat Katalog BSKAP 2025"
      >
        <div className="m2-cascade">
          <div className="m2-field">
            <div className="m2-field__label-row">
              <label htmlFor="bskap-lampiran" className="m2-field__label">
                1. Jenjang / Lampiran
              </label>
              <span className="m2-field__hint tabular-nums">
                hal. {activeJenjang.halaman_lampiran.join("–")}
              </span>
            </div>
            <select
              id="bskap-lampiran"
              className="m2-select"
              value={selection.lampiranKode}
              onChange={(e) => {
                setSubjectFilter("");
                setActiveElementCode(null);
                onChangeLampiran(e.target.value);
              }}
            >
              {index.jenjang_menu.map((j) => (
                <option key={j.lampiran_kode} value={j.lampiran_kode}>
                  {j.lampiran_kode} — {j.label}
                </option>
              ))}
            </select>
          </div>

          <div className="m2-field">
            <div className="m2-field__label-row">
              <label htmlFor="bskap-subject" className="m2-field__label">
                2. Mata Pelajaran
              </label>
              <div className="m2-field__badges">
                {selection.isCrossReferenced && (
                  <span className="pill pill--violet">Rujukan Lampiran II</span>
                )}
                <span className="m2-field__hint tabular-nums">
                  {filteredSubjects.length} mapel
                </span>
              </div>
            </div>
            <div className="m2-subject-combo">
              <input
                type="search"
                className="m2-search"
                placeholder="Cari nama/kode..."
                aria-label="Cari mata pelajaran"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              />
              <select
                id="bskap-subject"
                className="m2-select"
                value={selection.subjectOptionId}
                onChange={(e) => {
                  setActiveElementCode(null);
                  onChangeSubject(e.target.value);
                }}
              >
                {groupedSubjects.map(([groupLabel, opts]) => (
                  <optgroup key={groupLabel} label={groupLabel}>
                    {opts.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.subject.kode_mapel ? `${opt.subject.kode_mapel}. ` : ""}
                        {opt.displayName}
                        {opt.isCrossReferenced ? " (Rujukan Lamp. II)" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>
          </div>

          <div className="m2-field">
            <div className="m2-field__label-row">
              <label htmlFor="bskap-fase" className="m2-field__label">
                3. Fase
              </label>
              <span className="m2-field__hint tabular-nums">
                {currentSubjectOption?.faseList.length ?? 0} fase tersedia
              </span>
            </div>
            <select
              id="bskap-fase"
              className="m2-select"
              value={selection.filePath}
              onChange={(e) => {
                setActiveElementCode(null);
                onChangeFase(e.target.value);
              }}
            >
              {(currentSubjectOption?.faseList ?? []).map((f) => (
                <option key={f.file_path} value={f.file_path}>
                  {f.fase} — {f.target_jenjang}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Baris Info Ketentuan Lintas Lampiran (khusus Lampiran III SMK/MAK & Lampiran IV Paket A/B/C) */}
        {(activeJenjang.catatan_lintas_lampiran ||
          activeJenjang.ketentuan_tambahan.length > 0) && (
          <div className="m2-xref-strip">
            <div className="m2-xref-strip__row">
              <div className="m2-xref-strip__text">
                <span
                  className={`pill ${
                    selection.isCrossReferenced ? "pill--violet" : "pill--neutral"
                  }`}
                >
                  {selection.isCrossReferenced
                    ? `Dialihkan Otomatis: ${selection.lampiranKode} → Lampiran II`
                    : `Ketentuan ${selection.lampiranKode}`}
                </span>
                <span>
                  {activeJenjang.catatan_lintas_lampiran}
                  {selection.isCrossReferenced && (
                    <>
                      {" "}
                      File sumber aktif:{" "}
                      <code className="mono">/data/bskap-2025/{selection.filePath}</code>
                    </>
                  )}
                </span>
              </div>

              {activeJenjang.ketentuan_tambahan.length > 0 && (
                <div className="m2-xref-strip__actions">
                  {activeJenjang.ketentuan_tambahan.map((kt) => {
                    const isOpen = activeKetentuanPath === kt.file_path && Boolean(ketentuanData);
                    return (
                      <button
                        key={kt.file_path}
                        type="button"
                        className="m2-ketentuan-btn"
                        disabled={ketentuanLoading}
                        onClick={() => handleInspectKetentuan(kt.file_path)}
                      >
                        {isOpen ? "Tutup" : "Baca"} Ketentuan {kt.kode ? `${kt.kode}. ` : ""}
                        {kt.judul} (hal.{" "}
                        <span className="tabular-nums">{kt.halaman.join("–")}</span>)
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {ketentuanData && activeKetentuanPath && (
              <div className="m2-ketentuan-box">
                <div className="m2-subsection__head">
                  <strong style={{ fontSize: "12.5px", color: "var(--text-primary)" }}>
                    {ketentuanData.metadata.kode_bagian
                      ? `${ketentuanData.metadata.kode_bagian}. `
                      : ""}
                    {ketentuanData.metadata.judul} — {ketentuanData.metadata.lampiran} (hal.{" "}
                    <span className="tabular-nums">
                      {ketentuanData.metadata.halaman.join("–")}
                    </span>
                    )
                  </strong>
                  <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                </div>
                {ketentuanData.paragraf.map((p, idx) => (
                  <p key={idx} className="m2-ketentuan-box__p">
                    {p}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Split Master-Detail: 32% Daftar Elemen CP : 68% Inspektor 3 Tab */}
      <div className="m2-split">
        {/* Panel Kiri: Daftar Elemen CP */}
        <section className="panel m2-elements-panel" aria-labelledby="el-list-heading">
          <div className="m2-panel-head">
            <div>
              <h2 id="el-list-heading" className="m2-panel-title">
                Elemen CP (<span className="tabular-nums">{elements.length}</span>)
              </h2>
              <div className="m2-field__hint tabular-nums">
                {selectedElementCodes.length} / {elements.length} dipilih untuk semester berjalan
              </div>
            </div>
            {elements.length > 0 && (
              <button
                type="button"
                className="m2-text-btn"
                onClick={onToggleAllElements}
              >
                {allElementsSelected ? "Batal Semua" : "Pilih Semua"}
              </button>
            )}
          </div>

          {loading ? (
            <div className="m2-empty">Memuat JSON modul secara lazy-load...</div>
          ) : loadError ? (
            <div className="m2-empty">
              <span className="pill pill--rose">{loadError}</span>
            </div>
          ) : elements.length === 0 ? (
            <div className="m2-empty">Belum ada elemen pada fase terpilih.</div>
          ) : (
            <div className="m2-elements-list" role="list">
              {elements.map((el) => {
                const isInspected = inspectedElement?.kode === el.kode;
                const isChecked = selectedElementCodes.includes(el.kode);
                return (
                  <div
                    key={el.kode}
                    role="listitem"
                    tabIndex={0}
                    className={`m2-el-item ${isInspected ? "m2-el-item--active" : ""}`}
                    onClick={() => setActiveElementCode(el.kode)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setActiveElementCode(el.kode);
                      }
                    }}
                  >
                    <input
                      type="checkbox"
                      className="m2-el-checkbox"
                      checked={isChecked}
                      aria-label={`Pilih elemen ${el.kode} ${el.elemen}`}
                      onChange={() => onToggleElementCode(el.kode)}
                      onClick={(e) => e.stopPropagation()}
                    />
                    <div className="m2-el-body">
                      <div className="m2-el-title">
                        <span className="tabular-nums">{el.kode}.</span> {el.elemen}
                      </div>
                      <div className="m2-el-meta tabular-nums">
                        {el.butir_kompetensi.length} butir kompetensi • hal.{" "}
                        {el.halaman.join("–")}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {snapshot && (
            <>
              <div className="m2-meta-strip">
                <div className="m2-meta-cell">
                  <div className="m2-meta-cell__label">Kode Mapel</div>
                  <div className="m2-meta-cell__value tabular-nums">
                    {snapshot.metadata.kode_mapel ?? "—"}
                  </div>
                </div>
                <div className="m2-meta-cell">
                  <div className="m2-meta-cell__label">Hal. Mapel</div>
                  <div className="m2-meta-cell__value tabular-nums">
                    {snapshot.metadata.halaman_mapel.join("–")}
                  </div>
                </div>
                <div className="m2-meta-cell">
                  <div className="m2-meta-cell__label">Hal. Fase</div>
                  <div className="m2-meta-cell__value tabular-nums">
                    {snapshot.metadata.halaman_fase.join("–")}
                  </div>
                </div>
              </div>
              <div className="m2-filepath mono" title={selection.filePath}>
                /data/bskap-2025/{selection.filePath}
              </div>
            </>
          )}
        </section>

        {/* Panel Kanan: Inspektor 3 Tab (Segmented Control) */}
        <section className="panel m2-inspector" aria-label="Inspektor Data BSKAP 2025">
          <div className="m2-inspector-bar">
            <div className="segmented" role="tablist" aria-label="Kategori Inspektor BSKAP">
              {(
                [
                  { id: "cp", label: "CP Resmi" },
                  { id: "pm", label: "Pembelajaran Mendalam" },
                  { id: "asesmen", label: "Indikator Asesmen" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  className={`segmented__item ${
                    activeTab === tab.id ? "segmented__item--active" : ""
                  }`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="m2-chips">
              {activeTab === "cp" ? (
                <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
              ) : (
                <span className="pill pill--violet">Turunan Deterministik</span>
              )}
              {lastLoadMeta && (
                <span className="pill pill--neutral tabular-nums">
                  {lastLoadMeta.fromCache
                    ? "Cache Hit (0 ms)"
                    : `Lazy Fetch (${lastLoadMeta.durationMs} ms)`}
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <div className="m2-empty">Memuat detail dokumen resmi...</div>
          ) : !snapshot || !inspectedElement ? (
            <div className="m2-empty">Pilih mata pelajaran dan fase untuk meninjau dokumen.</div>
          ) : (
            <>
              {/* TAB 1: CP RESMI (100% VERBATIM TANPA DIUBAH) */}
              {activeTab === "cp" && (
                <div className="m2-tab-content" role="tabpanel">
                  <div className="m2-element-header">
                    <div>
                      <h3 className="m2-element-heading">
                        <span className="tabular-nums">{inspectedElement.kode}.</span>{" "}
                        {inspectedElement.elemen}
                      </h3>
                      <div className="m2-field__hint">
                        {snapshot.cp.capaian_pembelajaran_fase.target_jenjang}
                      </div>
                    </div>
                    <span className="m2-field__hint tabular-nums">
                      {snapshot.metadata.lampiran} • hal. {inspectedElement.halaman.join("–")}
                    </span>
                  </div>

                  {snapshot.cp.capaian_pembelajaran_fase.pengantar && (
                    <div className="m2-cp-intro">
                      {snapshot.cp.capaian_pembelajaran_fase.pengantar}
                    </div>
                  )}

                  <div className="m2-verbatim-box">{inspectedElement.deskripsi_utuh}</div>

                  <div className="m2-subsection">
                    <div className="m2-subsection__head">
                      <h4 className="m2-subsection__title">
                        Butir Kompetensi CP (
                        <span className="tabular-nums">
                          {inspectedElement.butir_kompetensi.length}
                        </span>
                        )
                      </h4>
                      <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                    </div>
                    <ol className="m2-clause-list">
                      {inspectedElement.butir_kompetensi.map((butir, idx) => (
                        <li key={idx} className="m2-clause-item">
                          <span className="m2-clause-num tabular-nums">{idx + 1}</span>
                          <span>{butir}</span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {/* A. Rasional, B. Tujuan, C. Karakteristik (100% Read-Only Verbatim) */}
                  <details className="m2-details">
                    <summary className="m2-details__summary">
                      <span>A. Rasional Mata Pelajaran</span>
                      <span className="m2-field__hint tabular-nums">
                        {snapshot.cp.rasional.paragraf.length} paragraf verbatim
                      </span>
                    </summary>
                    <div className="m2-details__body">
                      {snapshot.cp.rasional.paragraf.map((p, idx) => (
                        <p key={idx}>{p}</p>
                      ))}
                    </div>
                  </details>

                  <details className="m2-details">
                    <summary className="m2-details__summary">
                      <span>B. Tujuan Mata Pelajaran</span>
                      <span className="m2-field__hint tabular-nums">
                        {snapshot.cp.tujuan.daftar.length > 0
                          ? `${snapshot.cp.tujuan.daftar.length} butir verbatim`
                          : "Narasi verbatim"}
                      </span>
                    </summary>
                    <div className="m2-details__body">
                      {snapshot.cp.tujuan.pengantar && (
                        <p style={{ whiteSpace: "pre-line" }}>{snapshot.cp.tujuan.pengantar}</p>
                      )}
                      {snapshot.cp.tujuan.daftar.length > 0 && (
                        <ol className="m2-clause-list">
                          {snapshot.cp.tujuan.daftar.map((item) => (
                            <li key={item.nomor} className="m2-clause-item">
                              <span className="m2-clause-num tabular-nums">{item.nomor}</span>
                              <div style={{ flex: 1 }}>
                                <div>{item.deskripsi}</div>
                                {item.fokus_kecakapan && (
                                  <div style={{ marginTop: 6 }}>
                                    <span className="pill pill--neutral">
                                      {item.fokus_kecakapan}
                                    </span>
                                  </div>
                                )}
                              </div>
                            </li>
                          ))}
                        </ol>
                      )}
                    </div>
                  </details>

                  <details className="m2-details">
                    <summary className="m2-details__summary">
                      <span>C. Karakteristik &amp; Deskripsi Elemen</span>
                      <span className="m2-field__hint">Verbatim KepKa 046/2025</span>
                    </summary>
                    <div className="m2-details__body">
                      {snapshot.cp.karakteristik.paragraf &&
                      snapshot.cp.karakteristik.paragraf.length > 0 ? (
                        snapshot.cp.karakteristik.paragraf.map((p, idx) => <p key={idx}>{p}</p>)
                      ) : snapshot.cp.karakteristik.pengantar ? (
                        <p style={{ whiteSpace: "pre-line" }}>
                          {snapshot.cp.karakteristik.pengantar}
                        </p>
                      ) : null}

                      {snapshot.cp.karakteristik.elemen_konten &&
                        snapshot.cp.karakteristik.elemen_konten.length > 0 && (
                          <>
                            {snapshot.cp.karakteristik.pengantar_elemen_konten && (
                              <p>{snapshot.cp.karakteristik.pengantar_elemen_konten}</p>
                            )}
                            <div className="data-table-wrap">
                              <table className="data-table">
                                <thead>
                                  <tr>
                                    <th>Elemen Konten</th>
                                    <th>Deskripsi Verbatim</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {snapshot.cp.karakteristik.elemen_konten.map((row) => (
                                    <tr key={row.elemen}>
                                      <td style={{ fontWeight: 600 }}>{row.elemen}</td>
                                      <td>{row.deskripsi}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}

                      {snapshot.cp.karakteristik.elemen_proses &&
                        snapshot.cp.karakteristik.elemen_proses.length > 0 && (
                          <>
                            {snapshot.cp.karakteristik.pengantar_elemen_proses && (
                              <p>{snapshot.cp.karakteristik.pengantar_elemen_proses}</p>
                            )}
                            <div className="data-table-wrap">
                              <table className="data-table">
                                <thead>
                                  <tr>
                                    <th>Elemen Proses</th>
                                    <th>Deskripsi Verbatim</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {snapshot.cp.karakteristik.elemen_proses.map((row) => (
                                    <tr key={row.elemen}>
                                      <td style={{ fontWeight: 600 }}>{row.elemen}</td>
                                      <td>{row.deskripsi}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </>
                        )}

                      {snapshot.cp.karakteristik.elemen &&
                        snapshot.cp.karakteristik.elemen.length > 0 && (
                          <div className="data-table-wrap">
                            <table className="data-table">
                              <thead>
                                <tr>
                                  <th>Elemen</th>
                                  <th>Deskripsi Verbatim</th>
                                </tr>
                              </thead>
                              <tbody>
                                {snapshot.cp.karakteristik.elemen.map((row) => (
                                  <tr key={row.elemen}>
                                    <td style={{ fontWeight: 600 }}>{row.elemen}</td>
                                    <td>{row.deskripsi}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                    </div>
                  </details>
                </div>
              )}

              {/* TAB 2: PEMBELAJARAN MENDALAM */}
              {activeTab === "pm" && (
                <div className="m2-tab-content" role="tabpanel">
                  <div className="m2-subsection__head">
                    <h3 className="m2-element-heading">
                      Jangkar Pembelajaran Mendalam —{" "}
                      <span className="tabular-nums">{inspectedElement.kode}.</span>{" "}
                      {inspectedElement.elemen}
                    </h3>
                    <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                  </div>

                  <div className="m2-notice-box">
                    <strong>Catatan Sumber Eksplisit PDF:</strong>{" "}
                    {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.catatan_eksplisit}
                  </div>

                  {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf
                    .penyebutan_harfiah_pembelajaran_mendalam.length > 0 && (
                    <div className="m2-subsection">
                      <h4 className="m2-subsection__title">
                        Kutipan Harfiah Pembelajaran Mendalam di Dokumen SK
                      </h4>
                      {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.penyebutan_harfiah_pembelajaran_mendalam.map(
                        (kutipan, idx) => (
                          <div key={idx} className="m2-quote-box">
                            “{kutipan}”
                          </div>
                        )
                      )}
                    </div>
                  )}

                  {/* 8 Dimensi Profil Lulusan */}
                  <div className="m2-subsection">
                    <div className="m2-subsection__head">
                      <h4 className="m2-subsection__title">
                        Delapan Dimensi Profil Lulusan (Tersebut Eksplisit di PDF)
                      </h4>
                      <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                    </div>
                    <div className="m2-chips">
                      {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan
                        .tersebut_eksplisit.length > 0 ? (
                        snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan.tersebut_eksplisit.map(
                          (dim) => (
                            <span key={dim} className="pill pill--emerald">
                              {dim}
                            </span>
                          )
                        )
                      ) : (
                        <span className="pill pill--neutral">
                          Merujuk 8 Dimensi Profil Lulusan secara umum pada bab mapel ini
                        </span>
                      )}
                    </div>
                    {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan.kutipan_sumber.map(
                      (q, i) => (
                        <div key={i} className="m2-quote-box">
                          “{q}”
                        </div>
                      )
                    )}
                  </div>

                  {/* Elemen Proses Pendukung (bila ada di mapel seperti Matematika / IPA) */}
                  {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.elemen_proses_pendukung
                    .length > 0 && (
                    <div className="m2-subsection">
                      <div className="m2-subsection__head">
                        <h4 className="m2-subsection__title">
                          Elemen Proses Pendukung (
                          <span className="tabular-nums">
                            {
                              snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf
                                .elemen_proses_pendukung.length
                            }
                          </span>
                          )
                        </h4>
                        <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                      </div>
                      <div className="data-table-wrap">
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Elemen Proses</th>
                              <th>Deskripsi Resmi</th>
                            </tr>
                          </thead>
                          <tbody>
                            {snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.elemen_proses_pendukung.map(
                              (ep) => (
                                <tr key={ep.elemen}>
                                  <td style={{ fontWeight: 600 }}>{ep.elemen}</td>
                                  <td>{ep.deskripsi}</td>
                                </tr>
                              )
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* 3 Prinsip Pembelajaran Mendalam (Berkesadaran, Bermakna, Menggembirakan) */}
                  {prinsipPm && (
                    <div className="m2-subsection">
                      <div className="m2-subsection__head">
                        <h4 className="m2-subsection__title">
                          Kerangka 3 Prinsip Pembelajaran Mendalam (Mindful • Meaningful • Joyful)
                        </h4>
                        <span className="pill pill--violet">Turunan Deterministik</span>
                      </div>
                      <div className="m2-prinsip-list">
                        {prinsipPm.berkesadaran && (
                          <div className="m2-pm-block">
                            <div className="m2-subsection__head">
                              <span className="pill pill--mindful">Berkesadaran (Mindful)</span>
                            </div>
                            <div className="m2-pm-desc">{prinsipPm.berkesadaran.jangkar_pdf}</div>
                          </div>
                        )}
                        {prinsipPm.bermakna && (
                          <div className="m2-pm-block">
                            <div className="m2-subsection__head">
                              <span className="pill pill--emerald">Bermakna (Meaningful)</span>
                            </div>
                            <div className="m2-pm-desc">{prinsipPm.bermakna.jangkar_pdf}</div>
                          </div>
                        )}
                        {prinsipPm.menggembirakan && (
                          <div className="m2-pm-block">
                            <div className="m2-subsection__head">
                              <span className="pill pill--apricot">Menggembirakan (Joyful)</span>
                            </div>
                            <div className="m2-pm-desc">{prinsipPm.menggembirakan.jangkar_pdf}</div>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pemetaan Awal Pengalaman Belajar (Memahami -> Mengaplikasi -> Merefleksi) */}
                  {inspectedPm && (
                    <div className="m2-subsection">
                      <div className="m2-subsection__head">
                        <h4 className="m2-subsection__title">
                          Pemetaan Awal Pengalaman Belajar (Elemen{" "}
                          <span className="tabular-nums">{inspectedPm.kode_elemen}</span>)
                        </h4>
                        <span className="pill pill--violet">Turunan Deterministik</span>
                      </div>

                      <div className="m2-pm-grid">
                        <div className="m2-pm-block">
                          <div>
                            <span className="pill pill--emerald">Memahami</span>
                          </div>
                          {inspectedPm.pengalaman_belajar.memahami.length > 0 ? (
                            <ul>
                              {inspectedPm.pengalaman_belajar.memahami.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="m2-field__hint">
                              Tidak ada butir spesifik yang terpetakan otomatis pada tahap ini.
                            </div>
                          )}
                        </div>

                        <div className="m2-pm-block">
                          <div>
                            <span className="pill pill--apricot">Mengaplikasi</span>
                          </div>
                          {inspectedPm.pengalaman_belajar.mengaplikasi.length > 0 ? (
                            <ul>
                              {inspectedPm.pengalaman_belajar.mengaplikasi.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="m2-field__hint">
                              Tidak ada butir spesifik yang terpetakan otomatis pada tahap ini.
                            </div>
                          )}
                        </div>

                        <div className="m2-pm-block">
                          <div>
                            <span className="pill pill--violet">Merefleksi</span>
                          </div>
                          {inspectedPm.pengalaman_belajar.merefleksi.length > 0 ? (
                            <ul>
                              {inspectedPm.pengalaman_belajar.merefleksi.map((item, idx) => (
                                <li key={idx}>{item}</li>
                              ))}
                            </ul>
                          ) : (
                            <div className="m2-field__hint">
                              Tidak ada butir spesifik yang terpetakan otomatis pada tahap ini.
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: INDIKATOR ASESMEN */}
              {activeTab === "asesmen" && (
                <div className="m2-tab-content" role="tabpanel">
                  <div className="m2-subsection__head">
                    <h3 className="m2-element-heading">
                      Indikator &amp; Rekomendasi Asesmen —{" "}
                      <span className="tabular-nums">{inspectedElement.kode}.</span>{" "}
                      {inspectedElement.elemen}
                    </h3>
                    <span className="pill pill--violet">Turunan Deterministik</span>
                  </div>

                  <div className="m2-notice-box">
                    <strong>Catatan Transparansi Sumber:</strong>{" "}
                    {snapshot.asesmen.catatan_sumber}
                  </div>

                  {snapshot.asesmen.sumber_eksplisit_pdf.length > 0 && (
                    <div className="m2-subsection">
                      <div className="m2-subsection__head">
                        <h4 className="m2-subsection__title">Kutipan Asesmen Eksplisit di PDF</h4>
                        <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                      </div>
                      {snapshot.asesmen.sumber_eksplisit_pdf.map((q, idx) => (
                        <div key={idx} className="m2-quote-box">
                          “{q}”
                        </div>
                      ))}
                    </div>
                  )}

                  {inspectedAsesmen && (
                    <>
                      <div className="m2-subsection">
                        <div className="m2-subsection__head">
                          <h4 className="m2-subsection__title">
                            Kata Kerja Operasional (KKO) Terdeteksi (
                            <span className="tabular-nums">
                              {inspectedAsesmen.kata_kerja_operasional.length}
                            </span>
                            )
                          </h4>
                          <span className="pill pill--violet">Turunan Deterministik</span>
                        </div>
                        <div className="m2-chips">
                          {inspectedAsesmen.kata_kerja_operasional.length > 0 ? (
                            inspectedAsesmen.kata_kerja_operasional.map((kko) => (
                              <span key={kko} className="pill pill--violet">
                                {kko}
                              </span>
                            ))
                          ) : (
                            <span className="m2-field__hint">Belum ada KKO terdaftar.</span>
                          )}
                        </div>
                      </div>

                      <div className="m2-subsection">
                        <div className="m2-subsection__head">
                          <h4 className="m2-subsection__title">
                            Indikator Ketercapaian Awal (
                            <span className="tabular-nums">
                              {inspectedAsesmen.indikator_ketercapaian.length}
                            </span>
                            )
                          </h4>
                          <span className="pill pill--violet">Turunan Deterministik</span>
                        </div>
                        <ol className="m2-clause-list">
                          {inspectedAsesmen.indikator_ketercapaian.map((ind, idx) => (
                            <li key={idx} className="m2-clause-item">
                              <span className="m2-clause-num tabular-nums">{idx + 1}</span>
                              <span>{ind}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="m2-subsection">
                        <div className="m2-subsection__head">
                          <h4 className="m2-subsection__title">Rekomendasi Bentuk Asesmen</h4>
                          <span className="pill pill--violet">Turunan Deterministik</span>
                        </div>
                        <div className="m2-chips">
                          {inspectedAsesmen.rekomendasi_bentuk_asesmen.map((rec) => (
                            <span key={rec} className="pill pill--apricot">
                              {rec}
                            </span>
                          ))}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
