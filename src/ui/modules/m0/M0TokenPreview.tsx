import { useEffect, useState } from "react";
import type { BskapIndex, BskapModuleJson } from "../../../domain/types";
import {
  getLoaderStats,
  loadBskapIndex,
  loadBskapModule,
  type LoaderStats,
} from "../../../services/bskapLoader";
import "./M0TokenPreview.css";

interface TokenSample {
  token: string;
  hex: string;
  peran: string;
}

const TOKEN_AUDIT: TokenSample[] = [
  { token: "--bg-canvas", hex: "#F3F3F3", peran: "Latar kanvas workspace" },
  { token: "--bg-surface", hex: "#F9F9F9", peran: "Permukaan panel & sidebar" },
  { token: "--bg-surface-elevated", hex: "#FFFFFF", peran: "Inset aktif & popover" },
  { token: "--border-hairline", hex: "#EAEAEA", peran: "Garis batas 1px (tanpa drop-shadow)" },
  { token: "--text-primary", hex: "#1B1B1B", peran: "Judul, angka JP, teks utama" },
  { token: "--text-muted", hex: "#6C6C6C", peran: "Label tabel AA-safe" },
  { token: "--accent-violet-visual", hex: "#A888F5", peran: "Ikon step aktif & focus ring" },
  { token: "--accent-violet-cta", hex: "#7B5CE0", peran: "Tombol primer solid (rasio AA)" },
  { token: "--accent-violet-surface", hex: "#EDE9F5", peran: "Banner kontekstual inline" },
  { token: "--accent-terracotta", hex: "#F85E06", peran: "Badge Mapel/Fase aktif switcher" },
  { token: "--semantic-emerald-bg", hex: "#CBE8DB", peran: "Pil Verbatim SK & JP Sesuai" },
  { token: "--semantic-apricot-bg", hex: "#F3E1D2", peran: "Pil Mengaplikasi & Cadangan JP" },
  { token: "--semantic-rose-bg", hex: "#FDECEC", peran: "Pil Over-Budget JP & Libur" },
];

const SAMPLE_MODULES = [
  {
    label: "Matematika Fase D",
    path: "lampiran-2-sd-smp-sma/matematika_fase_d.json",
  },
  {
    label: "PAUD Fase Fondasi",
    path: "lampiran-1-paud/paud_fase_fondasi.json",
  },
  {
    label: "SMK PKL Fase F",
    path: "lampiran-3-smk-mak/praktik_kerja_lapangan_fase_f.json",
  },
];

export function M0TokenPreview() {
  const [indexData, setIndexData] = useState<BskapIndex | null>(null);
  const [indexMeta, setIndexMeta] = useState<{ durationMs: number; fromCache: boolean } | null>(
    null
  );
  const [indexError, setIndexError] = useState<string | null>(null);

  const [selectedModule, setSelectedModule] = useState<{
    data: BskapModuleJson;
    durationMs: number;
    fromCache: boolean;
    url: string;
  } | null>(null);
  const [moduleLoading, setModuleLoading] = useState(false);
  const [moduleError, setModuleError] = useState<string | null>(null);
  const [loaderStats, setLoaderStats] = useState<LoaderStats>(getLoaderStats());
  const [segmentTab, setSegmentTab] = useState<"Prota" | "Promes" | "KKTP">("Promes");

  useEffect(() => {
    let active = true;
    loadBskapIndex()
      .then((res) => {
        if (!active) return;
        setIndexData(res.data);
        setIndexMeta({ durationMs: res.durationMs, fromCache: res.fromCache });
        setLoaderStats(getLoaderStats());
      })
      .catch((err: unknown) => {
        if (!active) return;
        setIndexError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleLazyLoadModule(filePath: string) {
    setModuleLoading(true);
    setModuleError(null);
    try {
      const res = await loadBskapModule(filePath);
      setSelectedModule(res);
      setLoaderStats(getLoaderStats());
    } catch (err: unknown) {
      setModuleError(err instanceof Error ? err.message : String(err));
    } finally {
      setModuleLoading(false);
    }
  }

  return (
    <div className="m0-shell">
      {/* Top Header Bar (56px, #F9F9F9) */}
      <header className="panel m0-header">
        <div className="m0-header__title-group">
          <h1 className="m0-header__title">
            Milestone M0 — Fondasi Proyek, Design Tokens &amp; Lazy-Load BSKAP 2025
          </h1>
          <p className="m0-header__sub">
            Pratinjau verifikasi pra-M1 • Terkunci pada DESIGN.md &amp; AGENT.md (Mode Terang
            Alabaster, Anti-AI-Slop)
          </p>
        </div>
        <div className="m0-header__badges">
          <span className="pill pill--emerald">Anti-AI-Slop Terkunci</span>
          <span className="pill pill--violet">KepKa BSKAP 046/H/KR/2025</span>
        </div>
      </header>

      {/* Inline Contextual Banner (#EDE9F5) */}
      <section className="m0-banner" aria-label="Status pemuatan BSKAP">
        <div className="m0-banner__text">
          {indexData ? (
            <>
              <strong>Lazy-Load Startup Terbukti:</strong> Hanya{" "}
              <code className="mono">/data/bskap-2025/index.json</code> dimuat saat boot (
              <span className="tabular-nums">{indexData.metadata.total_mapel_cp}</span> mapel CP •{" "}
              <span className="tabular-nums">
                {indexData.metadata.total_kombinasi_mapel_fase}
              </span>{" "}
              kombinasi mapel × fase •{" "}
              <span className="tabular-nums">{indexMeta?.durationMs ?? 0} ms</span>).
            </>
          ) : indexError ? (
            <strong>Gagal memuat index.json: {indexError}</strong>
          ) : (
            <span>Memuat /data/bskap-2025/index.json secara asinkron...</span>
          )}
        </div>
        <div className="m0-banner__meta tabular-nums">
          Modul JSON di cache memori: {loaderStats.cacheSize} /{" "}
          {indexData?.metadata.total_file_json_dihasilkan ?? 578}
        </div>
      </section>

      {/* Workspace Asimetris (44% kiri : 56% kanan) */}
      <main className="m0-workspace">
        {/* Kolom Kiri: Audit Design Tokens & Komponen Referensi */}
        <section className="panel m0-panel" aria-labelledby="tokens-heading">
          <div className="m0-section-head">
            <h2 id="tokens-heading" className="m0-section-title">
              1. Audit Design Tokens &amp; Komponen (DESIGN.md)
            </h2>
            <span className="m0-section-caption">100% Referensi EduCore</span>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Swatch</th>
                  <th>Token CSS</th>
                  <th>HEX</th>
                  <th>Peran</th>
                </tr>
              </thead>
              <tbody>
                {TOKEN_AUDIT.map((row) => (
                  <tr key={row.token}>
                    <td>
                      <span
                        className="m0-swatch"
                        style={{ backgroundColor: row.hex }}
                        title={row.hex}
                      />
                    </td>
                    <td className="mono">{row.token}</td>
                    <td className="mono tabular-nums">{row.hex}</td>
                    <td>{row.peran}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Hierarki Tipografi */}
          <div className="subpanel m0-type-list">
            <div className="m0-type-row">
              <span className="m0-kpi-sample tabular-nums">85 JP / 18 ME</span>
              <span className="m0-section-caption mono">Plus Jakarta Sans 26px • tabular-nums</span>
            </div>
            <div className="m0-type-row">
              <span style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 600 }}>
                Judul Bagian Kerja (15px Semibold)
              </span>
              <span className="m0-section-caption mono">var(--font-display)</span>
            </div>
            <div className="m0-type-row">
              <span style={{ color: "var(--text-secondary)" }}>
                Teks isi perangkat ajar &amp; deskripsi CP resmi (14px Inter)
              </span>
              <span className="m0-section-caption mono">#545357</span>
            </div>
          </div>

          {/* Spesimen Komponen Inti */}
          <div className="subpanel m0-component-stack">
            <div className="m0-switcher">
              <div className="m0-switcher__left">
                <span className="m0-switcher__badge">M</span>
                <div>
                  <div className="m0-switcher__name">Matematika • Fase D</div>
                  <div className="m0-switcher__meta">SMP/MTs • VII-A • 2025/2026</div>
                </div>
              </div>
              <span className="m0-section-caption">▾</span>
            </div>

            <div className="m0-inline-row">
              <button type="button" className="btn-primary">
                Aksi Primer (#7B5CE0)
              </button>
              <button type="button" className="btn-secondary">
                Ekspor DOCX / PDF
              </button>
              <div className="segmented" role="tablist" aria-label="Contoh segmented control">
                {(["Prota", "Promes", "KKTP"] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={segmentTab === tab}
                    className={`segmented__item ${
                      segmentTab === tab ? "segmented__item--active" : ""
                    }`}
                    onClick={() => setSegmentTab(tab)}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="m0-inline-row">
              <span className="pill pill--emerald">Verbatim SK 046/2025</span>
              <span className="pill pill--violet">Turunan Deterministik</span>
              <span className="pill pill--violet">Berkesadaran (Mindful)</span>
              <span className="pill pill--emerald">Bermakna (Meaningful)</span>
              <span className="pill pill--apricot">Menggembirakan (Joyful)</span>
              <span className="pill pill--rose">Over-Budget JP</span>
            </div>

            <div>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 12.5,
                  marginBottom: 6,
                }}
              >
                <span style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                  Contoh Meteran Anggaran JP (Course Progress style)
                </span>
                <span className="tabular-nums" style={{ fontWeight: 600 }}>
                  80 / 85 JP (Cadangan 5 JP)
                </span>
              </div>
              <div className="jp-meter" aria-hidden="true">
                {Array.from({ length: 40 }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`jp-meter__tick ${
                      idx < 34 ? "jp-meter__tick--used" : idx < 38 ? "jp-meter__tick--reserve" : ""
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Kolom Kanan: Pembuktian Live Lazy-Load /data/bskap-2025/index.json */}
        <section className="panel m0-panel" aria-labelledby="lazy-heading">
          <div className="m0-section-head">
            <h2 id="lazy-heading" className="m0-section-title">
              2. Pembuktian Live Lazy-Load `/data/bskap-2025/index.json`
            </h2>
            <span className="pill pill--emerald">Zero Bundle Bloat</span>
          </div>

          {indexData && (
            <>
              {/* Strip Metrik Ringkas (1 kontainer horizontal, bukan grid kartu) */}
              <div className="m0-kpi-strip">
                <div className="m0-kpi-cell">
                  <div className="m0-kpi-cell__label">Total Mapel CP</div>
                  <div className="m0-kpi-cell__value tabular-nums">
                    {indexData.metadata.total_mapel_cp}
                  </div>
                </div>
                <div className="m0-kpi-cell">
                  <div className="m0-kpi-cell__label">Mapel × Fase</div>
                  <div className="m0-kpi-cell__value tabular-nums">
                    {indexData.metadata.total_kombinasi_mapel_fase}
                  </div>
                </div>
                <div className="m0-kpi-cell">
                  <div className="m0-kpi-cell__label">File JSON Modular</div>
                  <div className="m0-kpi-cell__value tabular-nums">
                    {indexData.metadata.total_file_json_dihasilkan}
                  </div>
                </div>
              </div>

              {/* Tabel 5 Lampiran dari index.json */}
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Lampiran</th>
                      <th>Cakupan Jenjang</th>
                      <th>Mapel</th>
                      <th>Kombinasi</th>
                      <th>Fase</th>
                    </tr>
                  </thead>
                  <tbody>
                    {indexData.jenjang_menu.map((j) => (
                      <tr key={j.lampiran_kode}>
                        <td style={{ fontWeight: 600 }}>{j.lampiran_kode}</td>
                        <td>{j.label}</td>
                        <td className="tabular-nums">{j.jumlah_mapel_cp}</td>
                        <td className="tabular-nums">{j.jumlah_kombinasi_mapel_fase}</td>
                        <td className="tabular-nums">{j.fase_tersedia.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* Uji Fetch On-Demand */}
          <div className="subpanel m0-lazy-box">
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                  Uji Pemuatan On-Demand (Klik untuk fetch 1 file modul)
                </div>
                <div className="m0-section-caption">
                  Klik kedua kali pada tombol yang sama akan dilayani dari cache memori (0 ms).
                </div>
              </div>
            </div>

            <div className="m0-inline-row">
              {SAMPLE_MODULES.map((item) => (
                <button
                  key={item.path}
                  type="button"
                  className="btn-secondary"
                  disabled={moduleLoading}
                  onClick={() => handleLazyLoadModule(item.path)}
                >
                  Muat: {item.label}
                </button>
              ))}
            </div>

            {moduleError && <span className="pill pill--rose">{moduleError}</span>}

            <div>
              <div className="m0-section-caption" style={{ marginBottom: 4 }}>
                Jejak file di cache memori ({loaderStats.cacheSize}):
              </div>
              {loaderStats.loadedModulePaths.length === 0 ? (
                <span className="mono" style={{ color: "var(--text-muted)" }}>
                  (Belum ada modul dimuat — startup hanya mengambil index.json)
                </span>
              ) : (
                <ul className="m0-log-list">
                  {loaderStats.loadedModulePaths.map((p) => (
                    <li key={p}>/data/bskap-2025/{p}</li>
                  ))}
                </ul>
              )}
            </div>

            {selectedModule && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="m0-inline-row">
                  <span className="pill pill--emerald">Verbatim KepKa BSKAP 046/2025</span>
                  <span className="pill pill--neutral tabular-nums">
                    {selectedModule.fromCache
                      ? "Cache Hit (0 ms)"
                      : `Network Fetch (${selectedModule.durationMs} ms)`}
                  </span>
                  <span className="m0-section-caption mono">
                    {selectedModule.data.metadata.mata_pelajaran} •{" "}
                    {selectedModule.data.metadata.fase} • hal.{" "}
                    {selectedModule.data.metadata.halaman_fase.join("–")}
                  </span>
                </div>

                <div className="m0-cp-quote">
                  <strong>
                    {selectedModule.data.cp.capaian_pembelajaran_fase.elemen[0].kode}.{" "}
                    {selectedModule.data.cp.capaian_pembelajaran_fase.elemen[0].elemen}:
                  </strong>{" "}
                  {selectedModule.data.cp.capaian_pembelajaran_fase.elemen[0].deskripsi_utuh}
                </div>

                <div className="m0-note-box">
                  <strong>Transparansi Sumber Asesmen:</strong>{" "}
                  {selectedModule.data.asesmen.catatan_sumber}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
