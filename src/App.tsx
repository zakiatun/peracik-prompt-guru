import { useEffect, useMemo, useState } from "react";
import {
  filterTpByPeriode,
  getActiveSemesters,
  getLingkupPeriodeShortLabel,
  resolveLingkupPeriode,
  withCalendarAnalysis,
} from "./domain/calendarEngine";
import { evaluateAllSemestersBudget } from "./domain/jpBudgetEngine";
import type {
  BskapIndex,
  PromesDistribusiItem,
  RpmItem,
  TeacherWorkspaceState,
  TujuanPembelajaranItem,
} from "./domain/types";
import {
  getCatalogSubjectsForLampiran,
  getLoaderStats,
  loadBskapIndex,
  loadBskapModule,
  type CatalogSubjectOption,
} from "./services/bskapLoader";
import {
  createDefaultWorkspaceState,
  loadSavedWorkspace,
  saveWorkspace,
} from "./services/workspaceStorage";
import {
  AppShell,
  ExportMenu,
  type QuickPresetItem,
  type StepId,
  type StepStatus,
} from "./ui/shell";
import {
  BskapCatalogModule,
  CalendarModule,
  M0TokenPreview,
  MpiStudioModule,
  ProtaPromesKktpModule,
  RpmEditorModule,
  TpAtpModule,
  type BskapCatalogSelection,
} from "./ui/modules";

const DEFAULT_SELECTION: BskapCatalogSelection = {
  lampiranKode: "Lampiran II",
  subjectOptionId: "native:Lampiran II:IV.1:matematika",
  filePath: "lampiran-2-sd-smp-sma/matematika_fase_d.json",
  isCrossReferenced: false,
  crossRefReason: null,
};

interface QuickPresetConfig extends QuickPresetItem {
  lampiranKode: string;
  matchSubject: (opt: CatalogSubjectOption) => boolean;
  preferredFase: string;
  kelasLabel: string;
}

const QUICK_PRESETS: QuickPresetConfig[] = [
  {
    id: "preset_smp_mtk_d",
    badge: "M",
    label: "Matematika • Fase D",
    meta: "Lampiran II • SMP/MTs VII-A",
    lampiranKode: "Lampiran II",
    matchSubject: (o) => !o.isCrossReferenced && o.subject.kode_mapel === "IV.1",
    preferredFase: "Fase D",
    kelasLabel: "VII-A",
  },
  {
    id: "preset_paud_fondasi",
    badge: "P",
    label: "PAUD • Fase Fondasi",
    meta: "Lampiran I • TK/RA/PAUD",
    lampiranKode: "Lampiran I",
    matchSubject: () => true,
    preferredFase: "Fase Fondasi",
    kelasLabel: "TK-B",
  },
  {
    id: "preset_smk_mtk_xref",
    badge: "S",
    label: "Matematika SMK • Fase E",
    meta: "Lampiran III",
    isCrossRef: true,
    lampiranKode: "Lampiran III",
    matchSubject: (o) => o.isCrossReferenced && o.subject.kode_mapel === "IV.1",
    preferredFase: "Fase E",
    kelasLabel: "X SMK",
  },
  {
    id: "preset_smk_kejuruan",
    badge: "K",
    label: "Praktik Kerja Lapangan • Fase F",
    meta: "Lampiran III • Kejuruan SMK/MAK",
    lampiranKode: "Lampiran III",
    matchSubject: (o) => !o.isCrossReferenced && o.subject.slug.includes("praktik_kerja_lapangan"),
    preferredFase: "Fase F",
    kelasLabel: "XII SMK",
  },
  {
    id: "preset_paket_bindo_xref",
    badge: "B",
    label: "Bahasa Indonesia Paket B • Fase D",
    meta: "Lampiran IV",
    isCrossRef: true,
    lampiranKode: "Lampiran IV",
    matchSubject: (o) => o.isCrossReferenced && o.subject.kode_mapel === "III.1",
    preferredFase: "Fase D",
    kelasLabel: "Paket B",
  },
  {
    id: "preset_slb_khusus",
    badge: "L",
    label: "Pendidikan Khusus • Fase D",
    meta: "Lampiran V • SMPLB",
    lampiranKode: "Lampiran V",
    matchSubject: (o) => !o.isCrossReferenced,
    preferredFase: "Fase D",
    kelasLabel: "VII SMPLB",
  },
];

function resolveInitialSelection(
  index: BskapIndex,
  saved: TeacherWorkspaceState | null
): BskapCatalogSelection {
  if (saved?.profil_dan_kalender?.lampiran_kode && saved.profil_dan_kalender.file_bskap) {
    const opts = getCatalogSubjectsForLampiran(index, saved.profil_dan_kalender.lampiran_kode);
    const matchedOpt =
      opts.find((o) => o.id === saved.profil_dan_kalender.subject_option_id) ??
      opts.find((o) =>
        o.faseList.some((f) => f.file_path === saved.profil_dan_kalender.file_bskap) &&
        Boolean(saved.profil_dan_kalender.is_cross_referenced) === o.isCrossReferenced
      ) ??
      opts.find((o) =>
        o.faseList.some((f) => f.file_path === saved.profil_dan_kalender.file_bskap)
      );

    if (matchedOpt) {
      const matchedFase =
        matchedOpt.faseList.find((f) => f.file_path === saved.profil_dan_kalender.file_bskap) ??
        matchedOpt.faseList[0];
      if (matchedFase) {
        return {
          lampiranKode: saved.profil_dan_kalender.lampiran_kode,
          subjectOptionId: matchedOpt.id,
          filePath: matchedFase.file_path,
          isCrossReferenced: matchedOpt.isCrossReferenced,
          crossRefReason: matchedOpt.crossRefReason,
        };
      }
    }
  }

  const l2Subjects = getCatalogSubjectsForLampiran(index, "Lampiran II");
  const mathOpt = l2Subjects.find((o) => o.subject.kode_mapel === "IV.1") ?? l2Subjects[0];
  if (!mathOpt) return DEFAULT_SELECTION;
  const faseD =
    mathOpt.faseList.find((f) => f.fase === "Fase D") ?? mathOpt.faseList[0];
  return {
    lampiranKode: "Lampiran II",
    subjectOptionId: mathOpt.id,
    filePath: faseD?.file_path ?? DEFAULT_SELECTION.filePath,
    isCrossReferenced: mathOpt.isCrossReferenced,
    crossRefReason: mathOpt.crossRefReason,
  };
}

export function App() {
  const [savedInitial] = useState<TeacherWorkspaceState | null>(() => loadSavedWorkspace());
  const [workspace, setWorkspace] = useState<TeacherWorkspaceState>(
    () => savedInitial ?? createDefaultWorkspaceState()
  );

  const [activeStep, setActiveStep] = useState<StepId>("m1");
  const [indexData, setIndexData] = useState<BskapIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [selection, setSelection] = useState<BskapCatalogSelection>(DEFAULT_SELECTION);

  const [moduleLoading, setModuleLoading] = useState(false);
  const [moduleError, setModuleError] = useState<string | null>(null);
  const [lastLoadMeta, setLastLoadMeta] = useState<{
    fromCache: boolean;
    durationMs: number;
  } | null>(null);

  const [selectedElementCodes, setSelectedElementCodes] = useState<string[]>(
    () => savedInitial?.profil_dan_kalender.selected_element_codes ?? []
  );
  const [cacheCount, setCacheCount] = useState(0);

  const bskapSnapshot = workspace.bskapSnapshot;

  // 1. Startup: HANYA muat /data/bskap-2025/index.json (Lazy Loading AGENT.md 3.1)
  useEffect(() => {
    let active = true;
    loadBskapIndex()
      .then((res) => {
        if (!active) return;
        setIndexData(res.data);
        setSelection(resolveInitialSelection(res.data, savedInitial));
        setCacheCount(getLoaderStats().cacheSize);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setIndexError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [savedInitial]);

  // 2. Muat modul JSON mapel x fase secara on-demand & kunci sebagai ws.bskapSnapshot (Read-Only)
  useEffect(() => {
    if (!indexData || !selection.filePath) return;
    let active = true;
    setModuleLoading(true);
    setModuleError(null);

    loadBskapModule(selection.filePath)
      .then((res) => {
        if (!active) return;
        const allElementCodes = res.data.cp.capaian_pembelajaran_fase.elemen.map(
          (el) => el.kode
        );

        setSelectedElementCodes((prev) => {
          const validPrev = prev.filter((code) => allElementCodes.includes(code));
          return validPrev.length > 0 ? validPrev : allElementCodes;
        });

        setWorkspace((prev) => ({
          ...prev,
          bskapSnapshot: res.data,
          profil_dan_kalender: {
            ...prev.profil_dan_kalender,
            lampiran_kode: selection.lampiranKode,
            subject_option_id: selection.subjectOptionId,
            is_cross_referenced: selection.isCrossReferenced,
            file_bskap: selection.filePath,
            fase: res.data.metadata.fase,
          },
        }));

        setLastLoadMeta({ fromCache: res.fromCache, durationMs: res.durationMs });
        setCacheCount(getLoaderStats().cacheSize);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setModuleError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (active) setModuleLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    indexData,
    selection.filePath,
    selection.lampiranKode,
    selection.subjectOptionId,
    selection.isCrossReferenced,
  ]);

  // 3. Simpan perubahan konfigurasi ke localStorage secara aman (local-first)
  useEffect(() => {
    if (!bskapSnapshot) return;
    saveWorkspace({
      ...workspace,
      profil_dan_kalender: {
        ...workspace.profil_dan_kalender,
        selected_element_codes: selectedElementCodes,
      },
    });
  }, [workspace, bskapSnapshot, selectedElementCodes]);

  const subjectOptions: CatalogSubjectOption[] = useMemo(() => {
    if (!indexData) return [];
    return getCatalogSubjectsForLampiran(indexData, selection.lampiranKode);
  }, [indexData, selection.lampiranKode]);

  function handleCalendarChange(patch: Partial<TeacherWorkspaceState["profil_dan_kalender"]>) {
    setWorkspace((prev) => ({
      ...prev,
      profil_dan_kalender: withCalendarAnalysis({ ...prev.profil_dan_kalender, ...patch }),
    }));
  }

  function handleChangeTpAtp(nextList: TujuanPembelajaranItem[]) {
    setWorkspace((prev) => ({
      ...prev,
      tp_atp: nextList,
    }));
  }

  function handleChangePromesDistribusi(nextDistribusi: PromesDistribusiItem[]) {
    setWorkspace((prev) => ({
      ...prev,
      prota_promes: {
        ...prev.prota_promes,
        distribusi_mingguan: nextDistribusi,
      },
    }));
  }

  function handleChangeRpmList(nextRpmList: RpmItem[]) {
    setWorkspace((prev) => ({
      ...prev,
      rpm_list: nextRpmList,
    }));
  }

  function handleImportWorkspace(imported: TeacherWorkspaceState) {
    setWorkspace(imported);
    setSelectedElementCodes(imported.profil_dan_kalender.selected_element_codes ?? []);
    if (indexData) {
      setSelection(resolveInitialSelection(indexData, imported));
    }
  }

  function handleChangeLampiran(lampiranKode: string) {
    if (!indexData) return;
    const opts = getCatalogSubjectsForLampiran(indexData, lampiranKode);
    const firstOpt = opts[0];
    if (!firstOpt) return;
    const firstFase = firstOpt.faseList[0];
    setSelectedElementCodes([]);
    setSelection({
      lampiranKode,
      subjectOptionId: firstOpt.id,
      filePath: firstFase?.file_path ?? "",
      isCrossReferenced: firstOpt.isCrossReferenced,
      crossRefReason: firstOpt.crossRefReason,
    });
  }

  function handleChangeSubject(subjectOptionId: string) {
    const opt = subjectOptions.find((o) => o.id === subjectOptionId);
    if (!opt) return;
    const preferredFase =
      opt.faseList.find((f) => f.fase === bskapSnapshot?.metadata.fase) ?? opt.faseList[0];
    setSelectedElementCodes([]);
    setSelection({
      lampiranKode: selection.lampiranKode,
      subjectOptionId: opt.id,
      filePath: preferredFase?.file_path ?? "",
      isCrossReferenced: opt.isCrossReferenced,
      crossRefReason: opt.crossRefReason,
    });
  }

  function handleChangeFase(filePath: string) {
    setSelectedElementCodes([]);
    setSelection((prev) => ({ ...prev, filePath }));
  }

  function handleSelectQuickPreset(presetId: string) {
    if (!indexData) return;
    const preset = QUICK_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const opts = getCatalogSubjectsForLampiran(indexData, preset.lampiranKode);
    const targetOpt = opts.find(preset.matchSubject) ?? opts[0];
    if (!targetOpt) return;
    const targetFase =
      targetOpt.faseList.find((f) => f.fase === preset.preferredFase) ??
      targetOpt.faseList[0];
    if (!targetFase) return;

    setSelectedElementCodes([]);
    setWorkspace((prev) => ({
      ...prev,
      profil_dan_kalender: {
        ...prev.profil_dan_kalender,
        kelas: preset.kelasLabel,
      },
    }));
    setSelection({
      lampiranKode: preset.lampiranKode,
      subjectOptionId: targetOpt.id,
      filePath: targetFase.file_path,
      isCrossReferenced: targetOpt.isCrossReferenced,
      crossRefReason: targetOpt.crossRefReason,
    });
    setActiveStep("m2");
  }

  const activePresetId = useMemo(() => {
    const found = QUICK_PRESETS.find(
      (p) =>
        p.lampiranKode === selection.lampiranKode &&
        Boolean(p.isCrossRef) === selection.isCrossReferenced &&
        bskapSnapshot?.metadata.fase === p.preferredFase &&
        selection.filePath.includes(
          p.id === "preset_smk_kejuruan"
            ? "praktik_kerja_lapangan"
            : p.id === "preset_paket_bindo_xref"
              ? "bahasa_indonesia"
              : p.id === "preset_paud_fondasi"
                ? "paud"
                : p.id === "preset_slb_khusus"
                  ? "lampiran-5"
                  : "matematika"
        )
    );
    return found?.id;
  }, [selection, bskapSnapshot]);

  function handleToggleElementCode(kode: string) {
    setSelectedElementCodes((prev) =>
      prev.includes(kode) ? prev.filter((k) => k !== kode) : [...prev, kode]
    );
  }

  function handleToggleAllElements() {
    if (!bskapSnapshot) return;
    const allCodes = bskapSnapshot.cp.capaian_pembelajaran_fase.elemen.map((e) => e.kode);
    const allSelected = allCodes.every((c) => selectedElementCodes.includes(c));
    setSelectedElementCodes(allSelected ? [] : allCodes);
  }

  const kalenderRingkas = workspace.profil_dan_kalender.analisis_minggu_efektif;
  const lingkupPeriode = resolveLingkupPeriode(workspace.profil_dan_kalender.lingkup_periode);
  const activeSemesters = useMemo(() => getActiveSemesters(lingkupPeriode), [lingkupPeriode]);
  const lingkupLabel = getLingkupPeriodeShortLabel(lingkupPeriode);
  const scopedTpAtp = useMemo(
    () => filterTpByPeriode(workspace.tp_atp, lingkupPeriode),
    [workspace.tp_atp, lingkupPeriode]
  );
  const scopedTpCodes = useMemo(() => new Set(scopedTpAtp.map((t) => t.kode_tp)), [scopedTpAtp]);
  const scopedRpmList = useMemo(
    () => workspace.rpm_list.filter((r) => scopedTpCodes.has(r.kode_tp)),
    [workspace.rpm_list, scopedTpCodes]
  );
  const m3Budget = useMemo(
    () =>
      evaluateAllSemestersBudget(
        workspace.tp_atp,
        kalenderRingkas.semester_1.total_jp_efektif,
        kalenderRingkas.semester_2.total_jp_efektif
      ),
    [
      workspace.tp_atp,
      kalenderRingkas.semester_1.total_jp_efektif,
      kalenderRingkas.semester_2.total_jp_efektif,
    ]
  );
  const activeQuotaTotal = activeSemesters.reduce(
    (sum, s) =>
      sum +
      (s === 1
        ? kalenderRingkas.semester_1.total_jp_efektif
        : kalenderRingkas.semester_2.total_jp_efektif),
    0
  );
  const activeAllocatedTotal = activeSemesters.reduce(
    (sum, s) => sum + (s === 1 ? m3Budget.semester1.allocatedJp : m3Budget.semester2.allocatedJp),
    0
  );
  const m1Ready = activeSemesters.every((s) =>
    s === 1
      ? kalenderRingkas.semester_1.total_jp_efektif > 0
      : kalenderRingkas.semester_2.total_jp_efektif > 0
  );
  const m3Balanced = activeSemesters.every((s) =>
    s === 1 ? m3Budget.semester1.status === "balanced" : m3Budget.semester2.status === "balanced"
  );

  const stepStatuses: Record<Exclude<StepId, "m0">, StepStatus> = {
    m1: m1Ready ? "done" : "active",
    m2: bskapSnapshot && selectedElementCodes.length > 0 ? "done" : "active",
    m3:
      scopedTpAtp.length > 0 && m3Balanced
        ? "done"
        : scopedTpAtp.length > 0 || activeStep === "m3"
          ? "active"
          : "pending",
    m4:
      scopedTpAtp.length > 0 &&
      workspace.prota_promes.distribusi_mingguan.some((d) => scopedTpCodes.has(d.kode_tp))
        ? "done"
        : activeStep === "m4"
          ? "active"
          : "pending",
    m5:
      scopedRpmList.length > 0
        ? "done"
        : activeStep === "m5"
          ? "active"
          : "pending",
    m6: scopedRpmList.some((r) => Boolean(r.prompt_mpi_pid.generated_html_artifact))
      ? "done"
      : activeStep === "m6"
        ? "active"
        : "pending",
  };

  const contextSummary = useMemo(() => {
    if (!bskapSnapshot) {
      return {
        badgeChar: "B",
        title: "Memuat BSKAP 2025...",
        subtitle: "KepKa 046/H/KR/2025",
      };
    }
    const cleanMapel = bskapSnapshot.metadata.mata_pelajaran;
    return {
      badgeChar: cleanMapel.charAt(0).toUpperCase(),
      title: `${cleanMapel} • ${bskapSnapshot.metadata.fase}`,
      subtitle: `${selection.lampiranKode}${
        selection.isCrossReferenced ? " → Lamp. II" : ""
      } • ${workspace.profil_dan_kalender.kelas} • ${workspace.profil_dan_kalender.tahun_ajaran}`,
    };
  }, [
    bskapSnapshot,
    selection.lampiranKode,
    selection.isCrossReferenced,
    workspace.profil_dan_kalender.kelas,
    workspace.profil_dan_kalender.tahun_ajaran,
  ]);

  const pageHeader = useMemo(() => {
    if (activeStep === "m1") {
      return {
        breadcrumb: `Langkah 1 dari 6 • Tahun Ajaran ${workspace.profil_dan_kalender.tahun_ajaran} • ${lingkupLabel}`,
        title: "Kalender Akademik, Jadwal & Minggu Efektif",
      };
    }
    if (activeStep === "m2") {
      const mapelCrumb = bskapSnapshot
        ? `${selection.lampiranKode} • ${bskapSnapshot.metadata.mata_pelajaran} (${bskapSnapshot.metadata.fase})`
        : "KepKa BSKAP 046/H/KR/2025";
      return {
        breadcrumb: `Langkah 2 dari 6 • ${mapelCrumb}`,
        title: "Katalog Kurikulum BSKAP 2025",
      };
    }
    if (activeStep === "m3") {
      const mapelCrumb = bskapSnapshot
        ? `${bskapSnapshot.metadata.mata_pelajaran} (${bskapSnapshot.metadata.fase})`
        : "CP BSKAP 2025";
      return {
        breadcrumb: `Langkah 3 dari 6 • ${mapelCrumb} • ${lingkupLabel} • ${scopedTpAtp.length} TP`,
        title: "Penyusun CP → TP → ATP & Anggaran JP",
      };
    }
    if (activeStep === "m4") {
      const mapelCrumb = bskapSnapshot
        ? `${bskapSnapshot.metadata.mata_pelajaran} (${bskapSnapshot.metadata.fase})`
        : "Perangkat Ajar BSKAP 2025";
      return {
        breadcrumb: `Langkah 4 dari 6 • ${mapelCrumb} • ${lingkupLabel} • ${scopedTpAtp.length} TP`,
        title: "Program Tahunan (Prota), Promes & KKTP",
      };
    }
    if (activeStep === "m5") {
      const mapelCrumb = bskapSnapshot
        ? `${bskapSnapshot.metadata.mata_pelajaran} (${bskapSnapshot.metadata.fase})`
        : "Perangkat Ajar BSKAP 2025";
      return {
        breadcrumb: `Langkah 5 dari 6 • ${mapelCrumb} • ${lingkupLabel} • ${scopedRpmList.length}/${scopedTpAtp.length} RPM`,
        title: "Editor RPM, Lampiran LKPD & Rubrik Asesmen",
      };
    }
    if (activeStep === "m6") {
      const mapelCrumb = bskapSnapshot
        ? `${bskapSnapshot.metadata.mata_pelajaran} (${bskapSnapshot.metadata.fase})`
        : "PID / IFP 16:9";
      const mpiReadyCount = scopedRpmList.filter((r) =>
        Boolean(r.prompt_mpi_pid.generated_html_artifact)
      ).length;
      return {
        breadcrumb: `Langkah 6 dari 6 • ${mapelCrumb} • ${lingkupLabel} • ${mpiReadyCount} MPI HTML5`,
        title: "Studio MPI Layar Sentuh PID / IFP 16:9",
      };
    }
    return {
      breadcrumb: `Fondasi Sistem Desain • Audit Milestone M0`,
      title: "Audit Design Tokens & Lazy-Load BSKAP",
    };
  }, [
    activeStep,
    bskapSnapshot,
    selection.lampiranKode,
    workspace.profil_dan_kalender.tahun_ajaran,
    lingkupLabel,
    scopedTpAtp.length,
    scopedRpmList,
  ]);

  const banner = useMemo(() => {
    if (activeStep === "m1") {
      return {
        message: (
          <>
            <strong>Lingkup {lingkupLabel}:</strong>{" "}
            {activeSemesters.includes(1) && (
              <>
                <strong>Semester 1</strong>{" "}
                <span className="tabular-nums">
                  {kalenderRingkas.semester_1.total_jp_efektif} JP ({kalenderRingkas.semester_1.minggu_efektif} Minggu
                  Efektif)
                </span>
              </>
            )}
            {activeSemesters.length === 2 && " • "}
            {activeSemesters.includes(2) && (
              <>
                <strong>Semester 2</strong>{" "}
                <span className="tabular-nums">
                  {kalenderRingkas.semester_2.total_jp_efektif} JP ({kalenderRingkas.semester_2.minggu_efektif} Minggu
                  Efektif)
                </span>
              </>
            )}{" "}
            — dihitung otomatis dari Modul 1.
          </>
        ),
        actionLabel: "Lanjut ke Katalog BSKAP",
        onAction: () => setActiveStep("m2"),
      };
    }
    if (activeStep === "m3") {
      return {
        message: (
          <>
            <strong>Anggaran JP Tersinkron ({lingkupLabel}):</strong>{" "}
            <span className="tabular-nums">
              {activeSemesters
                .map((s) =>
                  s === 1
                    ? `Sem 1 = ${kalenderRingkas.semester_1.total_jp_efektif} JP`
                    : `Sem 2 = ${kalenderRingkas.semester_2.total_jp_efektif} JP`
                )
                .join(" • ")}
            </span>{" "}
            — referensi CP diambil verbatim dari <code>ws.bskapSnapshot</code>.
          </>
        ),
        actionLabel: "Sesuaikan Jadwal (M1)",
        onAction: () => setActiveStep("m1"),
      };
    }
    if (activeStep === "m4") {
      return {
        message: (
          <>
            <strong>Sinkron Hulu-ke-Hilir ({lingkupLabel}):</strong>{" "}
            <span className="tabular-nums">
              {scopedTpAtp.length} TP ({activeAllocatedTotal} JP Modul 3)
            </span>{" "}
            •{" "}
            <span className="tabular-nums">
              Kuota M1: {activeQuotaTotal} JP (
              {activeSemesters
                .map((s) =>
                  s === 1
                    ? `Sem 1: ${kalenderRingkas.semester_1.minggu_efektif} ME`
                    : `Sem 2: ${kalenderRingkas.semester_2.minggu_efektif} ME`
                )
                .join(", ")}
              )
            </span>{" "}
            — sel libur/STS/SAS Promes terkunci otomatis.
          </>
        ),
        actionLabel: "Sesuaikan TP–ATP (M3)",
        onAction: () => setActiveStep("m3"),
      };
    }
    if (activeStep === "m5") {
      return {
        message: (
          <>
            <strong>Orkestrasi RPM + LKPD 1-on-1 + Rubrik ({lingkupLabel}):</strong>{" "}
            <span className="tabular-nums">
              {scopedRpmList.length} dari {scopedTpAtp.length} TP memiliki RPM tersimpan
            </span>{" "}
            • Durasi 1 JP ={" "}
            <span className="tabular-nums">
              {workspace.profil_dan_kalender.durasi_jp_menit} menit
            </span>{" "}
            — CP diambil verbatim dari <code>ws.bskapSnapshot</code>.
          </>
        ),
        actionLabel: "Tinjau KKTP (M4)",
        onAction: () => setActiveStep("m4"),
      };
    }
    if (activeStep === "m6") {
      const mpiCount = scopedRpmList.filter((r) =>
        Boolean(r.prompt_mpi_pid.generated_html_artifact)
      ).length;
      return {
        message: (
          <>
            <strong>Studio MPI Layar Sentuh PID/IFP 16:9 ({lingkupLabel}):</strong> Konteks TP,
            skenario, &amp; soal otomatis ditarik dari Modul 5 •{" "}
            <span className="tabular-nums">
              {mpiCount} artefak HTML5 tersimpan
            </span>{" "}
            • Stage terisolasi <code>sandbox=&quot;allow-scripts&quot;</code> (tanpa{" "}
            <code>allow-same-origin</code>).
          </>
        ),
        actionLabel: "Sunting RPM & Soal (M5)",
        onAction: () => setActiveStep("m5"),
      };
    }
    if (selection.isCrossReferenced && selection.crossRefReason) {
      return {
        message: (
          <>
            <strong>
              Rujukan Lintas Lampiran Aktif ({selection.lampiranKode} → Lampiran II):
            </strong>{" "}
            {selection.crossRefReason}
          </>
        ),
        actionLabel: activeStep !== "m2" ? "Buka Katalog CP" : "Kembali ke Lampiran II",
        onAction: () => {
          if (activeStep !== "m2") {
            setActiveStep("m2");
          } else {
            handleChangeLampiran("Lampiran II");
          }
        },
      };
    }
    if (bskapSnapshot) {
      return {
        message: (
          <>
            <strong>Snapshot Verbatim Terkunci:</strong> {bskapSnapshot.metadata.mata_pelajaran} (
            {bskapSnapshot.metadata.fase}) —{" "}
            <span className="tabular-nums">
              {selectedElementCodes.length} /{" "}
              {bskapSnapshot.cp.capaian_pembelajaran_fase.elemen.length}
            </span>{" "}
            elemen CP dipilih pada <code>ws.bskapSnapshot</code> (<em>read-only</em>).
          </>
        ),
        actionLabel: activeStep !== "m2" ? "Buka Modul 2" : "Pratinjau Langkah 1 (M2)",
        onAction: () => setActiveStep(activeStep !== "m2" ? "m2" : "m1"),
      };
    }
    return {
      message: "Memuat indeks katalog /data/bskap-2025/index.json secara lazy-load...",
    };
  }, [
    selection,
    bskapSnapshot,
    selectedElementCodes.length,
    activeStep,
    kalenderRingkas,
    lingkupLabel,
    activeSemesters,
    scopedTpAtp.length,
    scopedRpmList,
    workspace.profil_dan_kalender.durasi_jp_menit,
    activeAllocatedTotal,
    activeQuotaTotal,
  ]);

  const headerActions = (
    <>
      <span className="pill pill--emerald" title="Tersimpan otomatis di penyimpanan lokal peramban">
        Tersimpan Lokal
      </span>
      <span className="pill pill--neutral tabular-nums" title="Jumlah file JSON di cache memori">
        Cache JSON: {cacheCount} / {indexData?.metadata.total_file_json_dihasilkan ?? 578}
      </span>
      <ExportMenu
        workspace={workspace}
        activeStep={activeStep}
        selectedElementCodes={selectedElementCodes}
        onNavigateStep={setActiveStep}
        onImportWorkspace={handleImportWorkspace}
      />
      {activeStep === "m1" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m2")}
          title="Menuju Modul 2 (Katalog BSKAP 2025)"
        >
          Katalog BSKAP →
        </button>
      ) : activeStep === "m2" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m3")}
          title="Menuju Modul 3 (Penyusun CP → TP → ATP)"
        >
          Susun TP–ATP →
        </button>
      ) : activeStep === "m3" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m4")}
          title="Menuju Modul 4 (Prota, Promes & KKTP)"
        >
          Prota, Promes &amp; KKTP →
        </button>
      ) : activeStep === "m4" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m5")}
          title="Menuju Modul 5 (Editor RPM, Lampiran LKPD & Rubrik)"
        >
          Editor RPM &amp; LKPD →
        </button>
      ) : activeStep === "m5" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m6")}
          title="Menuju Modul 6 (Studio MPI Layar Sentuh PID / IFP 16:9)"
        >
          Studio MPI 16:9 →
        </button>
      ) : activeStep === "m6" ? (
        <button
          type="button"
          className="btn-primary"
          onClick={() => setActiveStep("m5")}
          title="Kembali ke Modul 5 (Editor RPM, LKPD & Rubrik)"
        >
          Tinjau RPM &amp; Soal (M5)
        </button>
      ) : (
        <button type="button" className="btn-primary" onClick={() => setActiveStep("m2")}>
          Kembali ke Modul 2
        </button>
      )}
    </>
  );

  if (activeStep === "m0") {
    return (
      <AppShell
        activeStep={activeStep}
        onSelectStep={setActiveStep}
        stepStatuses={stepStatuses}
        contextSummary={contextSummary}
        quickPresets={QUICK_PRESETS}
        activePresetId={activePresetId}
        onSelectQuickPreset={handleSelectQuickPreset}
        pageTitle={pageHeader.title}
        breadcrumb={pageHeader.breadcrumb}
        banner={banner}
        headerRight={headerActions}
      >
        <M0TokenPreview />
      </AppShell>
    );
  }

  return (
    <AppShell
      activeStep={activeStep}
      onSelectStep={setActiveStep}
      stepStatuses={stepStatuses}
      contextSummary={contextSummary}
      quickPresets={QUICK_PRESETS}
      activePresetId={activePresetId}
      onSelectQuickPreset={handleSelectQuickPreset}
      pageTitle={pageHeader.title}
      breadcrumb={pageHeader.breadcrumb}
      banner={banner}
      headerRight={headerActions}
    >
      {activeStep === "m1" ? (
        <CalendarModule
          profil={workspace.profil_dan_kalender}
          onChange={handleCalendarChange}
        />
      ) : activeStep === "m2" ? (
        indexError ? (
          <section className="panel" style={{ padding: 20 }}>
            <span className="pill pill--rose">Gagal memuat index.json: {indexError}</span>
          </section>
        ) : !indexData ? (
          <section className="panel" style={{ padding: 24, color: "var(--text-muted)" }}>
            Memuat katalog /data/bskap-2025/index.json secara asinkron...
          </section>
        ) : (
          <BskapCatalogModule
            index={indexData}
            subjectOptions={subjectOptions}
            selection={selection}
            onChangeLampiran={handleChangeLampiran}
            onChangeSubject={handleChangeSubject}
            onChangeFase={handleChangeFase}
            snapshot={bskapSnapshot}
            loading={moduleLoading}
            loadError={moduleError}
            lastLoadMeta={lastLoadMeta}
            selectedElementCodes={selectedElementCodes}
            onToggleElementCode={handleToggleElementCode}
            onToggleAllElements={handleToggleAllElements}
            onKetentuanLoaded={() => setCacheCount(getLoaderStats().cacheSize)}
          />
        )
      ) : activeStep === "m3" ? (
        <TpAtpModule
          workspace={workspace}
          selectedElementCodes={selectedElementCodes}
          onChangeTpAtp={handleChangeTpAtp}
          onGoToModule2={() => setActiveStep("m2")}
        />
      ) : activeStep === "m4" ? (
        <ProtaPromesKktpModule
          workspace={workspace}
          onChangeTpAtp={handleChangeTpAtp}
          onChangePromesDistribusi={handleChangePromesDistribusi}
          onGoToModule1={() => setActiveStep("m1")}
          onGoToModule3={() => setActiveStep("m3")}
        />
      ) : activeStep === "m5" ? (
        <RpmEditorModule
          workspace={workspace}
          onChangeRpmList={handleChangeRpmList}
          onGoToModule2={() => setActiveStep("m2")}
          onGoToModule3={() => setActiveStep("m3")}
          onGoToModule4={() => setActiveStep("m4")}
        />
      ) : (
        <MpiStudioModule
          workspace={workspace}
          onChangeRpmList={handleChangeRpmList}
          onGoToModule3={() => setActiveStep("m3")}
          onGoToModule5={() => setActiveStep("m5")}
        />
      )}
    </AppShell>
  );
}

export default App;
