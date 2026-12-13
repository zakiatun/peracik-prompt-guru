import { useId, useMemo, useState } from "react";
import {
  analyzeAcademicYear,
  getActiveSemesters,
  getLingkupPeriodeShortLabel,
  isKategoriLibur,
  resolveLingkupPeriode,
  URUTAN_HARI,
  type NamaHari,
  type SemesterAnalysis,
  type StatusMinggu,
} from "../../../domain/calendarEngine";
import type {
  AgendaNonKbm,
  HariBelajar,
  JenjangWaktu,
  KategoriAgenda,
  LingkupPeriode,
  TeacherWorkspaceState,
} from "../../../domain/types";
import "./CalendarModule.css";

type Profil = TeacherWorkspaceState["profil_dan_kalender"];

export interface CalendarModuleProps {
  profil: Profil;
  onChange: (patch: Partial<Profil>) => void;
}

const JENJANG_OPTIONS: ReadonlyArray<{ id: JenjangWaktu; label: string; menit: number | null }> = [
  { id: "paud", label: "PAUD / TK / RA — 30 menit", menit: 30 },
  { id: "sd", label: "SD / MI — 35 menit", menit: 35 },
  { id: "smp", label: "SMP / MTs — 40 menit", menit: 40 },
  { id: "sma", label: "SMA / SMK / MA — 45 menit", menit: 45 },
  { id: "lainnya", label: "SLB / Paket — atur manual", menit: null },
];

const KATEGORI_LABEL: Record<KategoriAgenda, string> = {
  libur_nasional: "Libur Nasional",
  cuti_bersama: "Cuti Bersama",
  libur_semester: "Libur Semester",
  sts: "STS",
  sas: "SAS",
  mpls: "MPLS",
  classmeeting: "Classmeeting",
  lainnya: "Lainnya",
};

const KATEGORI_ORDER: KategoriAgenda[] = [
  "libur_nasional",
  "cuti_bersama",
  "libur_semester",
  "sts",
  "sas",
  "mpls",
  "classmeeting",
  "lainnya",
];

const STATUS_LABEL: Record<StatusMinggu, string> = {
  efektif: "Efektif",
  tidak_efektif: "Tidak efektif",
  libur: "Libur",
};

const LINGKUP_OPTIONS: ReadonlyArray<{ id: LingkupPeriode; label: string }> = [
  { id: "semester_1", label: "Semester 1 (Ganjil)" },
  { id: "semester_2", label: "Semester 2 (Genap)" },
  { id: "tahunan", label: "1 Tahun Penuh" },
];

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  if (!y || !m || !d) return iso;
  const bulan = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  return `${Number(d)} ${bulan[Number(m) - 1] ?? m} ${y}`;
}

let agendaCounter = 0;
function newAgendaId(): string {
  agendaCounter += 1;
  return `agd_${Date.now().toString(36)}_${agendaCounter}`;
}

export function CalendarModule({ profil, onChange }: CalendarModuleProps) {
  const uid = useId();
  const year = useMemo(() => analyzeAcademicYear(profil), [profil]);
  const lingkup = resolveLingkupPeriode(profil.lingkup_periode);
  const activeSemesters = useMemo(() => getActiveSemesters(lingkup), [lingkup]);
  const [activeSemester, setActiveSemester] = useState<1 | 2>(1);

  const [draft, setDraft] = useState<{
    kategori: KategoriAgenda;
    label: string;
    mulai: string;
    selesai: string;
  }>({ kategori: "libur_nasional", label: "", mulai: "", selesai: "" });
  const [draftError, setDraftError] = useState<string | null>(null);

  const effectiveTableSemester: 1 | 2 =
    lingkup === "semester_1" ? 1 : lingkup === "semester_2" ? 2 : activeSemester;
  const activeAnalysis: SemesterAnalysis =
    effectiveTableSemester === 1 ? year.semester1 : year.semester2;
  const activeAnalyses: SemesterAnalysis[] = activeSemesters.map((s) =>
    s === 1 ? year.semester1 : year.semester2
  );
  const jpPerMinggu = profil.jadwal_mingguan.reduce((n, j) => n + j.jp, 0);
  const warnings = activeAnalyses
    .flatMap((a) => a.peringatan)
    .filter((w, i, arr) => arr.indexOf(w) === i);

  function setJenjang(id: JenjangWaktu) {
    const opt = JENJANG_OPTIONS.find((o) => o.id === id);
    onChange({
      jenjang_waktu: id,
      ...(opt?.menit ? { durasi_jp_menit: opt.menit } : {}),
    });
  }

  function setHariBelajar(h: HariBelajar) {
    onChange({ hari_belajar: h });
  }

  function toggleHari(hari: NamaHari) {
    const exists = profil.jadwal_mingguan.some((j) => j.hari === hari);
    const next = exists
      ? profil.jadwal_mingguan.filter((j) => j.hari !== hari)
      : [...profil.jadwal_mingguan, { hari, jp: 2 }];
    onChange({
      jadwal_mingguan: [...next].sort(
        (a, b) => URUTAN_HARI.indexOf(a.hari) - URUTAN_HARI.indexOf(b.hari)
      ),
    });
  }

  function setJpHari(hari: NamaHari, raw: string) {
    const jp = Math.max(1, Math.min(12, Math.floor(Number(raw) || 1)));
    onChange({
      jadwal_mingguan: profil.jadwal_mingguan.map((j) => (j.hari === hari ? { ...j, jp } : j)),
    });
  }

  function addAgenda() {
    const mulai = draft.mulai;
    const selesai = draft.selesai || draft.mulai;
    if (!mulai) {
      setDraftError("Isi tanggal mulai agenda.");
      return;
    }
    if (selesai < mulai) {
      setDraftError("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.");
      return;
    }
    const item: AgendaNonKbm = {
      id: newAgendaId(),
      kategori: draft.kategori,
      label: draft.label.trim() || KATEGORI_LABEL[draft.kategori],
      mulai,
      selesai,
    };
    setDraftError(null);
    setDraft((d) => ({ ...d, label: "", mulai: "", selesai: "" }));
    onChange({
      agenda_non_kbm: [...profil.agenda_non_kbm, item].sort((a, b) =>
        a.mulai === b.mulai ? a.selesai.localeCompare(b.selesai) : a.mulai.localeCompare(b.mulai)
      ),
    });
  }

  function removeAgenda(id: string) {
    onChange({ agenda_non_kbm: profil.agenda_non_kbm.filter((a) => a.id !== id) });
  }

  const sortedAgenda = [...profil.agenda_non_kbm].sort((a, b) => a.mulai.localeCompare(b.mulai));

  return (
    <div className="m1-root">
      {/* ===================== PANEL KIRI — INPUT HULU (42%) ===================== */}
      <section className="panel m1-input-panel" aria-label="Input kalender, jadwal & beban ajar">
        <div className="m1-section">
          <h3 className="m1-section__title">Identitas &amp; Beban Ajar</h3>
          <div className="m1-grid-2">
            <label className="m1-field m1-field--wide" htmlFor={`${uid}-sekolah`}>
              <span className="m1-label">Nama Sekolah</span>
              <input
                id={`${uid}-sekolah`}
                className="m1-input"
                value={profil.nama_sekolah ?? ""}
                onChange={(e) => onChange({ nama_sekolah: e.target.value })}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-guru`}>
              <span className="m1-label">Nama Guru</span>
              <input
                id={`${uid}-guru`}
                className="m1-input"
                value={profil.nama_guru ?? ""}
                onChange={(e) => onChange({ nama_guru: e.target.value })}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-ta`}>
              <span className="m1-label">Tahun Ajaran</span>
              <input
                id={`${uid}-ta`}
                className="m1-input tabular-nums"
                value={profil.tahun_ajaran}
                placeholder="2025/2026"
                onChange={(e) => onChange({ tahun_ajaran: e.target.value })}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-kelas`}>
              <span className="m1-label">Kelas / Rombel</span>
              <input
                id={`${uid}-kelas`}
                className="m1-input"
                value={profil.kelas}
                onChange={(e) => onChange({ kelas: e.target.value })}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-jenjang`}>
              <span className="m1-label">Jenjang (durasi 1 JP)</span>
              <select
                id={`${uid}-jenjang`}
                className="m1-input"
                value={profil.jenjang_waktu ?? "lainnya"}
                onChange={(e) => setJenjang(e.target.value as JenjangWaktu)}
              >
                {JENJANG_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="m1-field" htmlFor={`${uid}-durasi`}>
              <span className="m1-label">Durasi 1 JP (menit)</span>
              <input
                id={`${uid}-durasi`}
                type="number"
                min={20}
                max={90}
                className="m1-input tabular-nums"
                value={profil.durasi_jp_menit}
                onChange={(e) =>
                  onChange({ durasi_jp_menit: Math.max(20, Math.min(90, Number(e.target.value) || 40)) })
                }
              />
            </label>
            <div className="m1-field m1-field--wide">
              <span className="m1-label" id={`${uid}-lingkup-label`}>
                Lingkup Periode Penyusunan
              </span>
              <div
                className="segmented m1-lingkup-switch"
                role="group"
                aria-labelledby={`${uid}-lingkup-label`}
              >
                {LINGKUP_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={lingkup === opt.id}
                    className={`segmented__item ${
                      lingkup === opt.id ? "segmented__item--active" : ""
                    }`}
                    onClick={() => onChange({ lingkup_periode: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="m1-hint">
                Menentukan fokus Modul 1, 3, 4, 5, 6, dan Ekspor DOCX/PDF. Data semester lain tetap
                tersimpan aman dan tidak dihapus.
              </span>
            </div>
            <div className="m1-field">
              <span className="m1-label" id={`${uid}-hari-label`}>
                Hari Belajar per Minggu
              </span>
              <div className="segmented" role="group" aria-labelledby={`${uid}-hari-label`}>
                {([5, 6] as const).map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={profil.hari_belajar === h}
                    className={`segmented__item ${profil.hari_belajar === h ? "segmented__item--active" : ""}`}
                    onClick={() => setHariBelajar(h)}
                  >
                    {h} Hari
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="m1-section">
          <div className="m1-section__head">
            <h3 className="m1-section__title">Jadwal Mingguan Mapel</h3>
            <span className="pill pill--violet tabular-nums">{jpPerMinggu} JP / minggu</span>
          </div>
          <ul className="m1-schedule" aria-label="Jadwal tatap muka per hari">
            {URUTAN_HARI.map((hari) => {
              const entry = profil.jadwal_mingguan.find((j) => j.hari === hari);
              const dayDisabled = hari === "Sabtu" && profil.hari_belajar === 5;
              const on = Boolean(entry) && !dayDisabled;
              return (
                <li key={hari} className={`m1-schedule__row ${dayDisabled ? "is-disabled" : ""}`}>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`Ajar pada hari ${hari}`}
                    disabled={dayDisabled}
                    className={`m1-toggle ${on ? "m1-toggle--on" : ""}`}
                    onClick={() => toggleHari(hari)}
                  >
                    <span className="m1-toggle__knob" />
                  </button>
                  <span className="m1-schedule__day">{hari}</span>
                  {dayDisabled ? (
                    <span className="m1-schedule__note">Bukan hari belajar (pola 5 hari)</span>
                  ) : (
                    <span className="m1-schedule__jp">
                      <input
                        type="number"
                        min={1}
                        max={12}
                        disabled={!on}
                        aria-label={`JP pada hari ${hari}`}
                        className="m1-input m1-input--compact tabular-nums"
                        value={entry?.jp ?? ""}
                        onChange={(e) => setJpHari(hari, e.target.value)}
                      />
                      <span className="m1-unit">JP</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {profil.jadwal_mingguan.some((j) => j.hari === "Sabtu") && profil.hari_belajar === 5 && (
            <p className="m1-hint m1-hint--warn">
              Jadwal Sabtu tersimpan tetapi tidak dihitung selama pola 5 hari belajar.
            </p>
          )}
        </div>

        <div className="m1-section">
          <div className="m1-section__head">
            <h3 className="m1-section__title">Rentang Semester &amp; JP Cadangan</h3>
            <span className="pill pill--violet">{getLingkupPeriodeShortLabel(lingkup)}</span>
          </div>
          <div
            className={`m1-semester-grid ${
              activeSemesters.length === 1 ? "m1-semester-grid--single" : ""
            }`}
          >
            {activeSemesters.map((sem) => {
              const rentang = sem === 1 ? profil.semester_1 : profil.semester_2;
              const cadangan = sem === 1 ? profil.jp_cadangan.semester_1 : profil.jp_cadangan.semester_2;
              const key = sem === 1 ? "semester_1" : "semester_2";
              return (
                <fieldset key={sem} className="m1-fieldset">
                  <legend className="m1-legend">
                    Semester {sem} {sem === 1 ? "(Ganjil)" : "(Genap)"}
                  </legend>
                  <label className="m1-field" htmlFor={`${uid}-s${sem}-mulai`}>
                    <span className="m1-label">Mulai</span>
                    <input
                      id={`${uid}-s${sem}-mulai`}
                      type="date"
                      className="m1-input tabular-nums"
                      value={rentang.mulai}
                      onChange={(e) => onChange({ [key]: { ...rentang, mulai: e.target.value } })}
                    />
                  </label>
                  <label className="m1-field" htmlFor={`${uid}-s${sem}-selesai`}>
                    <span className="m1-label">Selesai</span>
                    <input
                      id={`${uid}-s${sem}-selesai`}
                      type="date"
                      className="m1-input tabular-nums"
                      value={rentang.selesai}
                      onChange={(e) => onChange({ [key]: { ...rentang, selesai: e.target.value } })}
                    />
                  </label>
                  <label className="m1-field" htmlFor={`${uid}-s${sem}-cad`}>
                    <span className="m1-label">JP cadangan / sumatif</span>
                    <input
                      id={`${uid}-s${sem}-cad`}
                      type="number"
                      min={0}
                      max={60}
                      className="m1-input tabular-nums"
                      value={cadangan}
                      onChange={(e) =>
                        onChange({
                          jp_cadangan: {
                            ...profil.jp_cadangan,
                            [key]: Math.max(0, Math.min(60, Math.floor(Number(e.target.value) || 0))),
                          },
                        })
                      }
                    />
                  </label>
                </fieldset>
              );
            })}
          </div>
          {activeSemesters.length === 1 && (
            <p className="m1-hint">
              Semester {activeSemesters[0] === 1 ? "2 (Genap)" : "1 (Ganjil)"} disembunyikan sesuai
              lingkup periode, namun tanggal &amp; JP cadangannya tetap tersimpan.
            </p>
          )}
        </div>

        <div className="m1-section m1-section--last">
          <div className="m1-section__head">
            <h3 className="m1-section__title">Agenda Non-KBM</h3>
            <span className="pill pill--neutral tabular-nums">{profil.agenda_non_kbm.length} agenda</span>
          </div>
          <p className="m1-hint">
            Agenda awal hanyalah contoh. Sesuaikan dengan kalender pendidikan dinas setempat sebelum
            dipakai.
          </p>

          {sortedAgenda.length === 0 ? (
            <p className="m1-empty">Belum ada agenda libur atau kegiatan non-KBM.</p>
          ) : (
            <div className="data-table-wrap m1-agenda-wrap">
              <table className="data-table m1-agenda-table">
                <thead>
                  <tr>
                    <th scope="col">Jenis</th>
                    <th scope="col">Nama</th>
                    <th scope="col">Tanggal</th>
                    <th scope="col">
                      <span className="m1-sr-only">Aksi</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {sortedAgenda.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <span
                          className={`pill ${isKategoriLibur(a.kategori) ? "pill--rose" : "pill--apricot"}`}
                        >
                          {KATEGORI_LABEL[a.kategori]}
                        </span>
                      </td>
                      <td>{a.label}</td>
                      <td className="tabular-nums m1-nowrap">
                        {a.mulai === a.selesai
                          ? fmtDate(a.mulai)
                          : `${fmtDate(a.mulai)} – ${fmtDate(a.selesai)}`}
                      </td>
                      <td className="m1-cell-action">
                        <button
                          type="button"
                          className="m1-icon-btn"
                          aria-label={`Hapus agenda ${a.label}`}
                          onClick={() => removeAgenda(a.id)}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="m1-agenda-form" role="group" aria-label="Tambah agenda non-KBM">
            <label className="m1-field" htmlFor={`${uid}-ag-kat`}>
              <span className="m1-label">Jenis</span>
              <select
                id={`${uid}-ag-kat`}
                className="m1-input"
                value={draft.kategori}
                onChange={(e) => setDraft((d) => ({ ...d, kategori: e.target.value as KategoriAgenda }))}
              >
                {KATEGORI_ORDER.map((k) => (
                  <option key={k} value={k}>
                    {KATEGORI_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="m1-field" htmlFor={`${uid}-ag-nama`}>
              <span className="m1-label">Nama (opsional)</span>
              <input
                id={`${uid}-ag-nama`}
                className="m1-input"
                value={draft.label}
                placeholder={KATEGORI_LABEL[draft.kategori]}
                onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-ag-mulai`}>
              <span className="m1-label">Mulai</span>
              <input
                id={`${uid}-ag-mulai`}
                type="date"
                className="m1-input tabular-nums"
                value={draft.mulai}
                onChange={(e) => setDraft((d) => ({ ...d, mulai: e.target.value }))}
              />
            </label>
            <label className="m1-field" htmlFor={`${uid}-ag-selesai`}>
              <span className="m1-label">Selesai</span>
              <input
                id={`${uid}-ag-selesai`}
                type="date"
                className="m1-input tabular-nums"
                value={draft.selesai}
                onChange={(e) => setDraft((d) => ({ ...d, selesai: e.target.value }))}
              />
            </label>
            <button type="button" className="btn-secondary m1-add-btn" onClick={addAgenda}>
              Tambah agenda
            </button>
          </div>
          {draftError && (
            <p className="m1-hint m1-hint--error" role="alert">
              {draftError}
            </p>
          )}
        </div>
      </section>

      {/* ===================== PANEL KANAN — OUTPUT DETERMINISTIK (58%) ===================== */}
      <section className="panel m1-output-panel" aria-label="Hasil analisis minggu efektif">
        <div className="m1-strip" role="group" aria-label="Ringkasan metrik">
          <Metric
            title="Minggu Efektif"
            items={activeAnalyses.map((a) => ({
              label: `Sem ${a.semester}`,
              value: a.mingguEfektif,
            }))}
            foot={
              activeAnalyses.length === 1
                ? `dari ${activeAnalyses[0].totalMingguKalender} minggu kalender`
                : `dari ${year.semester1.totalMingguKalender} & ${year.semester2.totalMingguKalender} minggu kalender`
            }
          />
          <Metric
            title="Pertemuan Efektif Mapel"
            items={activeAnalyses.map((a) => ({
              label: `Sem ${a.semester}`,
              value: a.pertemuanEfektif,
            }))}
            foot={`pada hari terjadwal, ${jpPerMinggu} JP / minggu`}
          />
          <Metric
            title="Total JP Efektif (Bersih)"
            items={activeAnalyses.map((a) => ({
              label: `Sem ${a.semester}`,
              value: a.totalJpEfektif,
            }))}
            foot={
              activeAnalyses.length === 1
                ? `setelah cadangan ${activeAnalyses[0].jpCadangan} JP`
                : `setelah cadangan ${year.semester1.jpCadangan} & ${year.semester2.jpCadangan} JP`
            }
          />
        </div>

        <div className="m1-bars">
          <div className="m1-bars__legend" aria-hidden="true">
            <span className="m1-legend-item">
              <i className="m1-swatch m1-swatch--efektif" /> Minggu Efektif
            </span>
            <span className="m1-legend-item">
              <i className="m1-swatch m1-swatch--tidak" /> Tidak Efektif
            </span>
            <span className="m1-legend-item">
              <i className="m1-swatch m1-swatch--libur" /> Libur
            </span>
          </div>
          {activeAnalyses.map((s) => (
            <SemesterBar key={s.semester} analysis={s} />
          ))}
        </div>

        {warnings.length > 0 && (
          <ul className="m1-warnings" aria-label="Peringatan perhitungan">
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}

        <div className="m1-table-head">
          <h3 className="m1-section__title">Rincian Minggu Efektif per Bulan</h3>
          {lingkup === "tahunan" ? (
            <div className="segmented" role="group" aria-label="Pilih semester">
              {([1, 2] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={activeSemester === s}
                  className={`segmented__item ${activeSemester === s ? "segmented__item--active" : ""}`}
                  onClick={() => setActiveSemester(s)}
                >
                  Semester {s}
                </button>
              ))}
            </div>
          ) : (
            <span className="pill pill--violet">{getLingkupPeriodeShortLabel(lingkup)}</span>
          )}
        </div>

        <div className="data-table-wrap">
          <table className="data-table m1-table">
            <thead>
              <tr>
                <th scope="col">Bulan</th>
                <th scope="col" className="m1-num">
                  Jml Minggu
                </th>
                <th scope="col" className="m1-num">
                  Tidak Efektif
                </th>
                <th scope="col" className="m1-num">
                  Minggu Efektif
                </th>
                <th scope="col" className="m1-num">
                  Pertemuan Mapel
                </th>
                <th scope="col" className="m1-num">
                  Total JP
                </th>
                <th scope="col">Keterangan</th>
              </tr>
            </thead>
            <tbody>
              {activeAnalysis.bulan.length === 0 ? (
                <tr>
                  <td colSpan={7} className="m1-empty-cell">
                    Rentang semester belum valid — periksa tanggal mulai dan selesai.
                  </td>
                </tr>
              ) : (
                activeAnalysis.bulan.map((b) => (
                  <tr key={b.kunci}>
                    <th scope="row" className="m1-rowhead">
                      {b.bulan}
                    </th>
                    <td className="m1-num tabular-nums">{b.jumlahMinggu}</td>
                    <td className="m1-num tabular-nums">{b.mingguTidakEfektif}</td>
                    <td className="m1-num tabular-nums">{b.mingguEfektif}</td>
                    <td className="m1-num tabular-nums">{b.pertemuan}</td>
                    <td className="m1-num tabular-nums">{b.totalJp}</td>
                    <td className="m1-note">{b.keterangan || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
            {activeAnalysis.valid && (
              <tfoot>
                <tr className="m1-total">
                  <th scope="row">Total Semester {activeAnalysis.semester}</th>
                  <td className="m1-num tabular-nums">{activeAnalysis.totalMingguKalender}</td>
                  <td className="m1-num tabular-nums">{activeAnalysis.mingguTidakEfektif}</td>
                  <td className="m1-num tabular-nums">{activeAnalysis.mingguEfektif}</td>
                  <td className="m1-num tabular-nums">{activeAnalysis.pertemuanEfektif}</td>
                  <td className="m1-num tabular-nums">{activeAnalysis.jpKotor}</td>
                  <td className="m1-note">JP efektif kotor</td>
                </tr>
                <tr className="m1-total m1-total--sub">
                  <th scope="row" colSpan={5}>
                    Dikurangi JP cadangan / sumatif
                  </th>
                  <td className="m1-num tabular-nums">−{activeAnalysis.jpCadangan}</td>
                  <td />
                </tr>
                <tr className="m1-total m1-total--net">
                  <th scope="row" colSpan={5}>
                    Total JP Efektif (kuota Modul 3 &amp; 4)
                  </th>
                  <td className="m1-num tabular-nums">{activeAnalysis.totalJpEfektif}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
        <p className="m1-hint">
          Pekan dihitung pada bulan hari belajar pertamanya dalam semester; pertemuan dan JP dihitung
          pada bulan tanggal aktualnya. Seluruh angka dihitung deterministik di aplikasi.
        </p>
      </section>
    </div>
  );
}

function Metric({
  title,
  items,
  foot,
}: {
  title: string;
  items: Array<{ label: string; value: number }>;
  foot: string;
}) {
  return (
    <div className="m1-metric">
      <span className="m1-metric__title">{title}</span>
      <div className="m1-metric__values">
        {items.map((item) => (
          <span key={item.label} className="m1-metric__value">
            <b className="tabular-nums">{item.value}</b>
            <small>{item.label}</small>
          </span>
        ))}
      </div>
      <span className="m1-metric__foot tabular-nums">{foot}</span>
    </div>
  );
}

function SemesterBar({ analysis }: { analysis: SemesterAnalysis }) {
  const count = analysis.minggu.length;
  const label = `Semester ${analysis.semester}: ${analysis.mingguEfektif} efektif, ${analysis.mingguTidakEfektifLain} tidak efektif, ${analysis.mingguLibur} libur dari ${count} minggu`;
  return (
    <div className="m1-bar-row">
      <span className="m1-bar-row__label">Sem {analysis.semester}</span>
      <div
        className="m1-bar"
        role="img"
        aria-label={label}
        style={{ gridTemplateColumns: `repeat(${Math.max(count, 1)}, minmax(0, 1fr))` }}
      >
        {count === 0 ? (
          <span className="m1-bar__tick" />
        ) : (
          analysis.minggu.map((w) => (
            <span
              key={w.nomor}
              className={`m1-bar__tick m1-bar__tick--${w.status}`}
              title={`Minggu ${w.nomor} (${fmtDate(w.senin)}): ${STATUS_LABEL[w.status]}${
                w.alasan.length ? ` — ${w.alasan.join(", ")}` : ""
              }`}
            />
          ))
        )}
      </div>
      <span className="m1-bar-row__count tabular-nums">
        {analysis.mingguEfektif}/{count}
      </span>
    </div>
  );
}
