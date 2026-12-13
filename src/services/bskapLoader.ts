/**
 * Lazy-loader resmi untuk `/data/bskap-2025/`.
 * Mematuhi AGENT.md 1.1 (Zero Hallucination / immutable snapshot) & 3.1 (Lazy Loading & Lintas Lampiran):
 * - Startup hanya memuat `index.json`
 * - File modul mapel x fase serta file `ketentuan_*.json` dimuat on-demand dengan cache in-memory
 * - Membaca `catatan_lintas_lampiran` dan `ketentuan_umum.json` untuk Lampiran III (SMK/MAK) & Lampiran IV (Paket A/B/C)
 * - Objek hasil dibekukan (Object.freeze) agar teks CP verbatim tidak pernah termutasi
 */

import type {
  BskapFaseEntry,
  BskapIndex,
  BskapKetentuanJson,
  BskapModuleJson,
  BskapSubjectMenuItem,
} from "../domain/types";

const BASE_URL = "/data/bskap-2025";

// 16 mata pelajaran umum SMK/MAK sesuai Lampiran III I. UMUM (ketentuan_umum.json, hal. 348) yang mengacu ke Lampiran II
export const SMK_UMUM_LAMPIRAN_II_CODES = new Set([
  "I.1", // a. Pendidikan Agama Islam dan Budi Pekerti
  "I.2", // b. Pendidikan Agama Kristen dan Budi Pekerti
  "I.3", // c. Pendidikan Agama Katolik dan Budi Pekerti
  "I.4", // d. Pendidikan Agama Hindu dan Budi Pekerti
  "I.5", // e. Pendidikan Agama Buddha dan Budi Pekerti
  "I.6", // f. Pendidikan Agama Khonghucu dan Budi Pekerti
  "II", // g. Pendidikan Pancasila
  "III.1", // h. Bahasa Indonesia
  "IV.1", // i. Matematika
  "XXI", // j. Pendidikan Jasmani, Olahraga, dan Kesehatan
  "XVIII.1", // k. Seni Musik
  "XVIII.2", // l. Seni Rupa
  "XVIII.4", // m. Seni Teater
  "XVIII.3", // n. Seni Tari
  "V.1", // o. Bahasa Inggris
  "XI", // p. Informatika
]);

export interface CatalogSubjectOption {
  id: string;
  displayName: string;
  subject: BskapSubjectMenuItem;
  sourceLampiranKode: string;
  isCrossReferenced: boolean;
  groupLabel: string;
  crossRefReason: string | null;
  ketentuanFilePath: string | null;
  faseList: readonly BskapFaseEntry[];
}

export type FetchLike = (input: string) => Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  json: () => Promise<unknown>;
}>;

export interface LoadResult<T> {
  data: T;
  fromCache: boolean;
  durationMs: number;
  url: string;
}

export interface LoaderStats {
  indexLoaded: boolean;
  indexLoadDurationMs: number | null;
  loadedModulePaths: string[];
  loadedKetentuanPaths: string[];
  cacheSize: number;
}

let cachedIndex: BskapIndex | null = null;
let indexLoadDurationMs: number | null = null;
const moduleCache = new Map<string, BskapModuleJson>();
const ketentuanCache = new Map<string, BskapKetentuanJson>();

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value as Record<string, unknown>)) {
      deepFreeze((value as Record<string, unknown>)[key]);
    }
  }
  return value;
}

function defaultFetcher(url: string) {
  return fetch(url, { headers: { Accept: "application/json" } });
}

function normalizeJsonPath(filePath: string): string {
  const cleaned = filePath.trim().replace(/^\/+/, "");
  if (!cleaned || cleaned.includes("..") || !cleaned.endsWith(".json")) {
    throw new Error(`Path JSON BSKAP tidak valid: "${filePath}"`);
  }
  return cleaned;
}

export async function loadBskapIndex(
  fetcher: FetchLike = defaultFetcher
): Promise<LoadResult<BskapIndex>> {
  const url = `${BASE_URL}/index.json`;
  if (cachedIndex) {
    return {
      data: cachedIndex,
      fromCache: true,
      durationMs: 0,
      url,
    };
  }

  const startedAt = performance.now();
  const res = await fetcher(url);
  if (!res.ok) {
    throw new Error(`Gagal memuat ${url}: ${res.status} ${res.statusText}`);
  }
  const parsed = (await res.json()) as BskapIndex;
  if (!parsed || !Array.isArray(parsed.jenjang_menu) || !parsed.metadata) {
    throw new Error("Struktur index.json BSKAP 2025 tidak valid.");
  }

  const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
  indexLoadDurationMs = durationMs;
  cachedIndex = deepFreeze(parsed);

  return {
    data: cachedIndex,
    fromCache: false,
    durationMs,
    url,
  };
}

export async function loadBskapModule(
  filePath: string,
  fetcher: FetchLike = defaultFetcher
): Promise<LoadResult<BskapModuleJson>> {
  const normalized = normalizeJsonPath(filePath);
  const url = `${BASE_URL}/${normalized}`;

  const existing = moduleCache.get(normalized);
  if (existing) {
    return {
      data: existing,
      fromCache: true,
      durationMs: 0,
      url,
    };
  }

  const startedAt = performance.now();
  const res = await fetcher(url);
  if (!res.ok) {
    throw new Error(`Gagal memuat modul ${url}: ${res.status} ${res.statusText}`);
  }
  const parsed = (await res.json()) as BskapModuleJson;
  if (
    !parsed ||
    !parsed.metadata ||
    !parsed.cp?.capaian_pembelajaran_fase?.elemen
  ) {
    throw new Error(`Struktur modul BSKAP tidak valid pada ${normalized}.`);
  }

  const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
  const frozen = deepFreeze(parsed);
  moduleCache.set(normalized, frozen);

  return {
    data: frozen,
    fromCache: false,
    durationMs,
    url,
  };
}

export async function loadBskapKetentuan(
  filePath: string,
  fetcher: FetchLike = defaultFetcher
): Promise<LoadResult<BskapKetentuanJson>> {
  const normalized = normalizeJsonPath(filePath);
  const url = `${BASE_URL}/${normalized}`;

  const existing = ketentuanCache.get(normalized);
  if (existing) {
    return {
      data: existing,
      fromCache: true,
      durationMs: 0,
      url,
    };
  }

  const startedAt = performance.now();
  const res = await fetcher(url);
  if (!res.ok) {
    throw new Error(`Gagal memuat ketentuan ${url}: ${res.status} ${res.statusText}`);
  }
  const parsed = (await res.json()) as BskapKetentuanJson;
  if (!parsed || !parsed.metadata || typeof parsed.teks_utuh !== "string") {
    throw new Error(`Struktur ketentuan BSKAP tidak valid pada ${normalized}.`);
  }

  const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
  const frozen = deepFreeze(parsed);
  ketentuanCache.set(normalized, frozen);

  return {
    data: frozen,
    fromCache: false,
    durationMs,
    url,
  };
}

export function getLoaderStats(): LoaderStats {
  return {
    indexLoaded: cachedIndex !== null,
    indexLoadDurationMs,
    loadedModulePaths: Array.from(moduleCache.keys()),
    loadedKetentuanPaths: Array.from(ketentuanCache.keys()),
    cacheSize: moduleCache.size + ketentuanCache.size,
  };
}

export function clearBskapCache(): void {
  cachedIndex = null;
  indexLoadDurationMs = null;
  moduleCache.clear();
  ketentuanCache.clear();
}

export function cleanSubjectDisplayName(rawName: string): string {
  const marker = " Capaian Pembelajaran ";
  const idx = rawName.indexOf(marker);
  if (idx > 0) {
    const left = rawName.slice(0, idx).trim();
    const right = rawName.slice(idx + marker.length).trim();
    if (left.toLowerCase() === right.toLowerCase()) {
      return left;
    }
  }
  return rawName;
}

export function getCatalogSubjectsForLampiran(
  index: BskapIndex,
  lampiranKode: string
): CatalogSubjectOption[] {
  const targetJenjang = index.jenjang_menu.find(
    (j) => j.lampiran_kode === lampiranKode
  );
  if (!targetJenjang) {
    return [];
  }

  const nativeGroupLabel =
    lampiranKode === "Lampiran III"
      ? "Kejuruan & Muatan Khusus SMK/MAK (Lampiran III)"
      : lampiranKode === "Lampiran IV"
        ? "Muatan Pemberdayaan & Keterampilan Paket A/B/C (Lampiran IV)"
        : targetJenjang.label;

  const nativeOptions: CatalogSubjectOption[] = targetJenjang.mata_pelajaran.map(
    (subj, idx) => ({
      id: `native:${lampiranKode}:${subj.kode_mapel ?? idx}:${subj.slug}`,
      displayName: cleanSubjectDisplayName(subj.nama),
      subject: subj,
      sourceLampiranKode: lampiranKode,
      isCrossReferenced: false,
      groupLabel: nativeGroupLabel,
      crossRefReason: null,
      ketentuanFilePath: null,
      faseList: subj.fase_list,
    })
  );

  // Gunakan catatan_lintas_lampiran resmi dari index.json (AGENT.md 3.1.2)
  if (
    !targetJenjang.catatan_lintas_lampiran ||
    (lampiranKode !== "Lampiran III" && lampiranKode !== "Lampiran IV")
  ) {
    return nativeOptions;
  }

  const lampiranII = index.jenjang_menu.find(
    (j) => j.lampiran_kode === "Lampiran II"
  );
  if (!lampiranII) {
    return nativeOptions;
  }

  if (lampiranKode === "Lampiran III") {
    const ketentuanUmumEntry =
      targetJenjang.ketentuan_tambahan.find((k) => k.kode === "I") ??
      targetJenjang.ketentuan_tambahan[0] ??
      null;
    const smkCrossReason = `${targetJenjang.catatan_lintas_lampiran} (Rujukan resmi: Lampiran III Bagian I. UMUM hal. 348 — Fase E & Fase F dimuat langsung dari Lampiran II).`;

    const crossOptions: CatalogSubjectOption[] = [];
    for (const subj of lampiranII.mata_pelajaran) {
      if (!subj.kode_mapel || !SMK_UMUM_LAMPIRAN_II_CODES.has(subj.kode_mapel)) {
        continue;
      }
      const smkFases = subj.fase_list.filter(
        (f) => f.fase === "Fase E" || f.fase === "Fase F"
      );
      if (smkFases.length === 0) continue;
      crossOptions.push({
        id: `xref:Lampiran III->II:${subj.kode_mapel}:${subj.slug}`,
        displayName: cleanSubjectDisplayName(subj.nama),
        subject: subj,
        sourceLampiranKode: "Lampiran II",
        isCrossReferenced: true,
        groupLabel: "Mapel Umum SMK/MAK — Rujukan Lampiran II (Bagian I. UMUM)",
        crossRefReason: smkCrossReason,
        ketentuanFilePath: ketentuanUmumEntry?.file_path ?? "lampiran-3-smk-mak/ketentuan_umum.json",
        faseList: smkFases,
      });
    }
    return [...nativeOptions, ...crossOptions];
  }

  // Lampiran IV (Program Paket A/B/C) merujuk seluruh mapel umum di Lampiran II sesuai catatan_lintas_lampiran
  const paketCrossReason = `${targetJenjang.catatan_lintas_lampiran} (Halaman 1191 KepKa BSKAP 046/H/KR/2025 — dimuat langsung dari Lampiran II).`;
  const paketCrossOptions: CatalogSubjectOption[] = lampiranII.mata_pelajaran.map(
    (subj, idx) => ({
      id: `xref:Lampiran IV->II:${subj.kode_mapel ?? idx}:${subj.slug}`,
      displayName: cleanSubjectDisplayName(subj.nama),
      subject: subj,
      sourceLampiranKode: "Lampiran II",
      isCrossReferenced: true,
      groupLabel: "Mapel Kelompok Umum Paket A/B/C — Rujukan Lampiran II",
      crossRefReason: paketCrossReason,
      ketentuanFilePath: null,
      faseList: subj.fase_list,
    })
  );

  return [...nativeOptions, ...paketCrossOptions];
}
