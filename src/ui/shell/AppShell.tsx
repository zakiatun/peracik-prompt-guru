import { useEffect, useRef, useState, type ReactNode } from "react";
import "./AppShell.css";

export type StepId = "m1" | "m2" | "m3" | "m4" | "m5" | "m6" | "m0";
export type StepStatus = "done" | "active" | "pending";

export interface QuickPresetItem {
  id: string;
  label: string;
  meta: string;
  badge: string;
  isCrossRef?: boolean;
}

export interface AppShellBanner {
  message: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export interface AppShellProps {
  activeStep: StepId;
  onSelectStep: (step: StepId) => void;
  stepStatuses: Record<Exclude<StepId, "m0">, StepStatus>;
  contextSummary: {
    badgeChar: string;
    title: string;
    subtitle: string;
  };
  quickPresets?: QuickPresetItem[];
  activePresetId?: string;
  onSelectQuickPreset?: (presetId: string) => void;
  pageTitle: string;
  breadcrumb: string;
  banner: AppShellBanner;
  headerRight?: ReactNode;
  children: ReactNode;
}

const WORKFLOW_STEPS: Array<{
  id: Exclude<StepId, "m0">;
  num: string;
  label: string;
  title: string;
}> = [
  {
    id: "m1",
    num: "1",
    label: "1. Kalender & Minggu Efektif",
    title: "Langkah 1 — Modul 1: Kalender Akademik, Jadwal & Analisis Minggu Efektif",
  },
  {
    id: "m2",
    num: "2",
    label: "2. Katalog BSKAP 2025",
    title: "Langkah 2 — Modul 2: Katalog Kurikulum BSKAP 2025",
  },
  {
    id: "m3",
    num: "3",
    label: "3. Penyusun CP → TP → ATP",
    title: "Langkah 3 — Modul 3: Penyusun CP → TP → ATP & Anggaran JP",
  },
  {
    id: "m4",
    num: "4",
    label: "4. Prota, Promes & KKTP",
    title: "Langkah 4 — Modul 4: Generator Prota, Promes & KKTP",
  },
  {
    id: "m5",
    num: "5",
    label: "5. Editor RPM, LKPD & Rubrik",
    title: "Langkah 5 — Modul 5: Editor RPM, Lampiran LKPD & Rubrik Asesmen",
  },
  {
    id: "m6",
    num: "6",
    label: "6. Studio MPI (PID / IFP 16:9)",
    title: "Langkah 6 — Modul 6: Studio MPI Layar Sentuh PID / IFP 16:9",
  },
];

function StepIcon({ id }: { id: StepId | "export" }) {
  // Ikon monokrom tipis 1.5px stroke sesuai Piagam Anti-AI-Slop DESIGN.md bagian 3
  const common = {
    width: 14,
    height: 14,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };

  switch (id) {
    case "m1":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
      );
    case "m2":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
        </svg>
      );
    case "m3":
      return (
        <svg {...common}>
          <line x1="8" y1="6" x2="21" y2="6" />
          <line x1="8" y1="12" x2="21" y2="12" />
          <line x1="8" y1="18" x2="21" y2="18" />
          <circle cx="4" cy="6" r="1" />
          <circle cx="4" cy="12" r="1" />
          <circle cx="4" cy="18" r="1" />
        </svg>
      );
    case "m4":
      return (
        <svg {...common}>
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="3" y1="9" x2="21" y2="9" />
          <line x1="9" y1="21" x2="9" y2="9" />
        </svg>
      );
    case "m5":
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
          <polyline points="14 2 14 8 20 8" />
          <line x1="16" y1="13" x2="8" y2="13" />
          <line x1="16" y1="17" x2="8" y2="17" />
        </svg>
      );
    case "m6":
      return (
        <svg {...common}>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      );
    case "export":
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
      );
    case "m0":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
  }
}

export function AppShell({
  activeStep,
  onSelectStep,
  stepStatuses,
  contextSummary,
  quickPresets,
  activePresetId,
  onSelectQuickPreset,
  pageTitle,
  breadcrumb,
  banner,
  headerRight,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!switcherOpen) return;
    function handleOutsideClick(e: MouseEvent) {
      if (switcherWrapRef.current && !switcherWrapRef.current.contains(e.target as Node)) {
        setSwitcherOpen(false);
      }
    }
    function handleEscape(e: KeyboardEvent) {
      if (e.key === "Escape") setSwitcherOpen(false);
    }
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [switcherOpen]);

  const statusLabel: Record<StepStatus, string> = {
    done: "Selesai",
    active: "Sedang dikerjakan",
    pending: "Belum diisi",
  };

  return (
    <div className="app-shell">
      <aside
        className={`app-sidebar ${collapsed ? "app-sidebar--collapsed" : ""}`}
        aria-label="Navigasi Alur Kerja Guru"
      >
        <div className="app-sidebar__top">
          <div className="app-brand">
            <div className="app-brand__left">
              <span className="app-brand__logo" aria-hidden="true">
                PG
              </span>
              {!collapsed && <span className="app-brand__title">Peracik Prompt Guru</span>}
            </div>
            <button
              type="button"
              className="app-collapse-btn"
              onClick={() => {
                setSwitcherOpen(false);
                setCollapsed((prev) => !prev);
              }}
              title={collapsed ? "Perluas sidebar (248px)" : "Ciutkan sidebar (64px)"}
              aria-label={collapsed ? "Perluas sidebar ke 248px" : "Ciutkan sidebar ke 64px"}
              aria-expanded={!collapsed}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
              </svg>
            </button>
          </div>

          {/* Workspace Context Switcher (Terakota #F85E06 badge 32x32px + Quick-Switcher Popover) */}
          <div className="context-switcher-wrap" ref={switcherWrapRef}>
            <button
              type="button"
              className="context-switcher"
              onClick={() => {
                if (quickPresets && quickPresets.length > 0) {
                  setSwitcherOpen((prev) => !prev);
                } else {
                  onSelectStep("m2");
                }
              }}
              aria-haspopup={quickPresets && quickPresets.length > 0 ? "dialog" : undefined}
              aria-expanded={quickPresets && quickPresets.length > 0 ? switcherOpen : undefined}
              title={`Pengalih Konteks: ${contextSummary.title} — ${contextSummary.subtitle}`}
            >
              <div className="context-switcher__left">
                <span className="context-switcher__badge">{contextSummary.badgeChar}</span>
                {!collapsed && (
                  <span className="context-switcher__text">
                    <span className="context-switcher__title">{contextSummary.title}</span>
                    <span className="context-switcher__meta">{contextSummary.subtitle}</span>
                  </span>
                )}
              </div>
              {!collapsed && (
                <span className="context-switcher__chevron" aria-hidden="true">
                  ▾
                </span>
              )}
            </button>

            {switcherOpen && quickPresets && quickPresets.length > 0 && (
              <div
                className="context-popover"
                role="dialog"
                aria-label="Pengalih cepat konteks mata pelajaran & jenjang"
              >
                <div className="context-popover__head">
                  <span className="context-popover__title">Peralihan Cepat Konteks Ajar</span>
                  <span className="context-popover__sub">Tanpa kehilangan progres</span>
                </div>
                <div className="context-popover__list">
                  {quickPresets.map((preset) => {
                    const isCurrent = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`context-popover__item ${
                          isCurrent ? "context-popover__item--active" : ""
                        }`}
                        onClick={() => {
                          onSelectQuickPreset?.(preset.id);
                          setSwitcherOpen(false);
                        }}
                      >
                        <span className="context-popover__item-badge">{preset.badge}</span>
                        <span className="context-popover__item-body">
                          <span className="context-popover__item-label">{preset.label}</span>
                          <span className="context-popover__item-meta">
                            {preset.meta}
                            {preset.isCrossRef ? " • Rujukan Lamp. II" : ""}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="context-popover__foot">
                  <button
                    type="button"
                    className="btn-secondary context-popover__cta"
                    onClick={() => {
                      onSelectStep("m2");
                      setSwitcherOpen(false);
                    }}
                  >
                    Buka Katalog Lengkap BSKAP 2025
                  </button>
                </div>
              </div>
            )}
          </div>

          {!collapsed && <div className="nav-section-label">ALUR KERJA HULU KE HILIR</div>}

          <nav className="nav-steps" aria-label="Langkah perangkat ajar 1 sampai 6">
            {WORKFLOW_STEPS.map((step) => {
              const isActive = activeStep === step.id;
              const rawStatus = stepStatuses[step.id];
              const visualStatus: StepStatus = isActive ? "active" : rawStatus;
              return (
                <button
                  key={step.id}
                  type="button"
                  className={`nav-step ${isActive ? "nav-step--active" : ""}`}
                  onClick={() => onSelectStep(step.id)}
                  aria-current={isActive ? "step" : undefined}
                  title={`${step.title} (${statusLabel[visualStatus]})`}
                >
                  <span className="nav-step__left">
                    <span className="nav-step__icon">
                      <StepIcon id={step.id} />
                      {collapsed && (
                        <span
                          className={`nav-step__mini-dot nav-step__dot--${visualStatus}`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    {!collapsed && <span className="nav-step__label">{step.label}</span>}
                  </span>
                  {!collapsed && (
                    <span
                      className={`nav-step__dot nav-step__dot--${visualStatus}`}
                      title={statusLabel[visualStatus]}
                      aria-label={statusLabel[visualStatus]}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="app-sidebar__bottom">
          <button
            type="button"
            className={`nav-step ${activeStep === "m1" ? "nav-step--active" : ""}`}
            onClick={() => onSelectStep("m1")}
            title="Preferensi Sekolah & Durasi JP (Modul 1)"
          >
            <span className="nav-step__left">
              <span className="nav-step__icon">
                <StepIcon id="m1" />
              </span>
              {!collapsed && <span className="nav-step__label">Preferensi &amp; Durasi JP</span>}
            </span>
          </button>

          <button
            type="button"
            className={`nav-step ${activeStep === "m0" ? "nav-step--active" : ""}`}
            onClick={() => onSelectStep("m0")}
            title="Audit Design Tokens & Lazy-Load M0"
          >
            <span className="nav-step__left">
              <span className="nav-step__icon">
                <StepIcon id="m0" />
              </span>
              {!collapsed && <span className="nav-step__label">Audit Design Tokens M0</span>}
            </span>
          </button>

          <div className="app-profile-card" title="Profil Guru • Workspace Lokal BSKAP 2025">
            <span className="app-profile-avatar">GR</span>
            {!collapsed && (
              <div className="app-profile-meta">
                <div className="app-profile-name">Ruang Kerja Guru</div>
                <div className="app-profile-role">Local-First • BSKAP 046/2025</div>
              </div>
            )}
          </div>
        </div>
      </aside>

      <div className="app-main">
        {/* Top Header Bar: 56px, #F9F9F9, border 1px #EAEAEA */}
        <header className="app-header">
          <div className="app-header__left">
            <div className="app-header__breadcrumb">{breadcrumb}</div>
            <h1 className="app-header__title">{pageTitle}</h1>
          </div>
          {headerRight && <div className="app-header__right">{headerRight}</div>}
        </header>

        {/* Inline Contextual Banner: 40px, #EDE9F5, border 1px #DCD6F2 */}
        <section className="app-banner" aria-label="Informasi kontekstual lintas modul">
          <div className="app-banner__left">
            <span className="app-banner__icon" aria-hidden="true">
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="8" x2="12.01" y2="8" />
              </svg>
            </span>
            <span className="app-banner__message">{banner.message}</span>
          </div>
          {banner.actionLabel && banner.onAction && (
            <button type="button" className="app-banner__action" onClick={banner.onAction}>
              {banner.actionLabel}
            </button>
          )}
        </section>

        <main className="app-workspace-slot">{children}</main>
      </div>
    </div>
  );
}
