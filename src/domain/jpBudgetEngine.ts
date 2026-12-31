/**
 * Mesin deterministik untuk anggaran JP, dekomposisi awal CP -> TP dari butir_kompetensi,
 * dan pengurutan Alur Tujuan Pembelajaran (ATP) (Milestone M3).
 *
 * Seluruh kalkulasi JP bersifat deterministik murni tanpa mengandalkan LLM (AGENT.md 1.2).
 */

import type {
  BskapCpElemenDetail,
  BskapModuleJson,
  TujuanPembelajaranItem,
} from "./types";

/** 8 Dimensi Profil Lulusan resmi sesuai Permendikdasmen No. 10 Tahun 2025 (PRD.md 4.5). */
export const DIMENSI_PROFIL_LULUSAN_8 = [
  "Keimanan & Ketakwaan",
  "Kewargaan",
  "Penalaran Kritis",
  "Kreativitas",
  "Kolaborasi",
  "Kemandirian",
  "Kesehatan",
  "Komunikasi",
] as const;

export type DimensiProfilLulusan = (typeof DIMENSI_PROFIL_LULUSAN_8)[number];

export interface JpBudgetSummary {
  allocatedJp: number;
  quotaJp: number;
  remainingJp: number;
  status: "balanced" | "under" | "over";
  /** Persentase keterisian terhadap kuota (0..100+); 0 bila kuota 0 dan terpakai 0 */
  utilizationPercent: number;
}

export interface AllSemestersJpBudget {
  semester1: JpBudgetSummary;
  semester2: JpBudgetSummary;
  totalAllocated: number;
  totalQuota: number;
}

/**
 * Mengevaluasi kesesuaian Σ alokasi_jp terhadap kuota JP efektif Modul 1.
 * Status:
 * - "balanced": terpakai === kuota
 * - "under": terpakai < kuota (masih ada sisa JP)
 * - "over": terpakai > kuota (melebihi anggaran JP)
 */
export function evaluateJpBudget(
  tpList: readonly TujuanPembelajaranItem[],
  quotaJp: number,
  semester?: 1 | 2
): JpBudgetSummary {
  const safeQuota = Math.max(0, Math.floor(Number.isFinite(quotaJp) ? quotaJp : 0));
  const filtered = semester ? tpList.filter((tp) => tp.semester === semester) : tpList;
  const allocatedJp = filtered.reduce((sum, tp) => {
    const jp = Number.isFinite(tp.alokasi_jp) ? Math.max(0, Math.floor(tp.alokasi_jp)) : 0;
    return sum + jp;
  }, 0);
  const remainingJp = safeQuota - allocatedJp;
  const status: JpBudgetSummary["status"] =
    remainingJp === 0 ? "balanced" : remainingJp > 0 ? "under" : "over";
  const utilizationPercent =
    safeQuota > 0 ? Math.round((allocatedJp / safeQuota) * 100) : allocatedJp > 0 ? 100 : 0;

  return {
    allocatedJp,
    quotaJp: safeQuota,
    remainingJp,
    status,
    utilizationPercent,
  };
}

/** Evaluasi anggaran JP untuk Semester 1, Semester 2, dan total tahunan. */
export function evaluateAllSemestersBudget(
  tpList: readonly TujuanPembelajaranItem[],
  semester1Quota: number,
  semester2Quota: number
): AllSemestersJpBudget {
  const semester1 = evaluateJpBudget(tpList, semester1Quota, 1);
  const semester2 = evaluateJpBudget(tpList, semester2Quota, 2);
  return {
    semester1,
    semester2,
    totalAllocated: semester1.allocatedJp + semester2.allocatedJp,
    totalQuota: semester1.quotaJp + semester2.quotaJp,
  };
}

function abbreviateMapel(mataPelajaran: string): string {
  const words = mataPelajaran
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "MP";
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase())
    .join("");
}

function abbreviateFase(fase: string): string {
  const cleaned = fase.replace(/^Fase\s+/i, "").trim();
  if (!cleaned) return "X";
  if (cleaned.toLowerCase().startsWith("fondasi")) return "FND";
  return cleaned.replace(/\s+/g, "").toUpperCase();
}

/** Menghasilkan kode TP deterministik, misalnya `MTK.D.4.1.1`. */
export function generateTpCode(
  mataPelajaran: string,
  fase: string,
  kodeElemen: string,
  sequenceNumber: number
): string {
  const mapelCode = abbreviateMapel(mataPelajaran);
  const faseCode = abbreviateFase(fase);
  const elemCode = kodeElemen.trim() || "1";
  const seq = Math.max(1, Math.floor(sequenceNumber));
  return `${mapelCode}.${faseCode}.${elemCode}.${seq}`;
}

/** Memastikan kode TP unik terhadap daftar TP yang sudah ada. */
export function ensureUniqueTpCode(
  baseKode: string,
  existingList: readonly TujuanPembelajaranItem[]
): string {
  const existing = new Set(existingList.map((t) => t.kode_tp));
  if (!existing.has(baseKode)) return baseKode;
  let suffix = 2;
  while (existing.has(`${baseKode}.${suffix}`)) {
    suffix += 1;
  }
  return `${baseKode}.${suffix}`;
}

/** Mengubah satu butir_kompetensi CP menjadi kalimat TP awal tanpa mengubah snapshot resmi. */
export function formatButirToKalimatTp(butirKompetensi: string): string {
  const trimmed = butirKompetensi.trim().replace(/\.+$/, "");
  if (!trimmed) return "Murid mampu memahami dan menerapkan konsep utama sesuai elemen CP.";
  if (/^murid\s+(dapat|mampu)\s+/i.test(trimmed)) {
    return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
  }
  const loweredFirst = `${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`;
  return `Murid mampu ${loweredFirst}.`;
}

/**
 * Memecah string berdasarkan pemisah (koma / "dan" / "serta") di luar tanda kurung `(...)`.
 */
function splitTopLevelItems(text: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let current = "";

  const pushCurrent = () => {
    const cleaned = current
      .trim()
      .replace(/^(dan|serta|atau)\s+/i, "")
      .replace(/[,;]+$/, "")
      .trim();
    if (cleaned) items.push(cleaned);
    current = "";
  };

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "(") {
      depth += 1;
      current += ch;
      continue;
    }
    if (ch === ")") {
      depth = Math.max(0, depth - 1);
      current += ch;
      continue;
    }
    if (depth === 0 && (ch === "," || ch === ";")) {
      pushCurrent();
      continue;
    }
    if (depth === 0) {
      const rest = text.slice(i);
      const conjMatch = rest.match(/^\s+(dan|serta)\s+/i);
      if (conjMatch) {
        pushCurrent();
        i += conjMatch[0].length - 1;
        continue;
      }
    }
    current += ch;
  }
  pushCurrent();
  return items;
}

/**
 * Mendekomposisi satu `butir_kompetensi` tunggal (umumnya pada Lampiran III SMK/MAK
 * & Pendidikan Khusus yang hanya memiliki 1 kalimat per elemen) menjadi beberapa
 * sub-kompetensi secara 100% deterministik tanpa menambah istilah di luar teks CP resmi.
 */
export function decomposeSingleButirDeterministically(butir: string): string[] {
  const cleaned = butir.trim().replace(/\.+$/, "");
  if (!cleaned) return [];

  // 1. Pisahkan klausa ganda dengan pola ", serta <KKO>" atau "; serta <KKO>" di luar tanda kurung
  const rawClauses: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === "," || ch === ";")) {
      const rest = cleaned.slice(i + 1);
      const multiVerb = rest.match(
        /^\s*(?:serta|dan)\s+(me[a-z]+|ber[a-z]+|men[a-z]+|mem[a-z]+|meng[a-z]+|meny[a-z]+)\b/i
      );
      if (multiVerb) {
        const part = cleaned.slice(start, i).trim();
        if (part) rawClauses.push(part);
        start = i + 1 + (rest.match(/^\s*(?:serta|dan)\s+/i)?.[0].length ?? 0);
      }
    }
  }
  const tailClause = cleaned.slice(start).trim();
  if (tailClause) rawClauses.push(tailClause);

  const results: string[] = [];

  for (const clause of rawClauses) {
    const verbMatch = clause.match(
      /^((?:mampu\s+)?(?:me[a-z]+|meng[a-z]+|meny[a-z]+|mem[a-z]+|men[a-z]+|ber[a-z]+))\s+(.+)$/i
    );
    if (!verbMatch) {
      results.push(clause);
      continue;
    }

    const kko = verbMatch[1].trim();
    const body = verbMatch[2].trim();

    // Cari frasa konteks di akhir kalimat di luar tanda kurung: "pada ...", "untuk ...", "dalam ...", "sesuai ...", "dengan ..."
    let contextSuffix = "";
    let bodyWithoutContext = body;
    let cDepth = 0;
    for (let i = 0; i < body.length; i += 1) {
      const ch = body[i];
      if (ch === "(") cDepth += 1;
      else if (ch === ")") cDepth = Math.max(0, cDepth - 1);
      else if (cDepth === 0) {
        const sub = body.slice(i);
        const ctxMatch = sub.match(
          /^\s+((?:pada|untuk|dalam|sesuai|berdasarkan)\s+.+)$/i
        );
        if (ctxMatch && i >= 12) {
          bodyWithoutContext = body.slice(0, i).trim();
          contextSuffix = ` ${ctxMatch[1].trim()}`;
          break;
        }
      }
    }

    const topItems = splitTopLevelItems(bodyWithoutContext);
    if (topItems.length >= 2 && topItems.every((item) => item.length >= 4)) {
      for (const item of topItems) {
        results.push(`${kko} ${item}${contextSuffix}`);
      }
    } else {
      results.push(clause);
    }
  }

  return results.length > 0 ? results : [cleaned];
}

/**
 * Mencocokkan dimensi profil lulusan dari snapshot BSKAP ke 8 dimensi resmi.
 * Fallback ke ["Penalaran Kritis", "Kemandirian"] bila tidak ada kecocokan eksplisit.
 */
export function resolveDefaultDimensiFromSnapshot(snapshot: BskapModuleJson | null): string[] {
  if (!snapshot) return ["Penalaran Kritis", "Kemandirian"];
  const explicit = snapshot.pembelajaran_mendalam.sumber_eksplisit_pdf.dimensi_profil_lulusan.tersebut_eksplisit;
  const matched = DIMENSI_PROFIL_LULUSAN_8.filter((dim) =>
    explicit.some((item) => item.toLowerCase().includes(dim.toLowerCase().split(" ")[0]))
  );
  if (matched.length > 0) return matched.slice(0, 3);
  return ["Penalaran Kritis", "Kemandirian"];
}

/**
 * Membagi kuota JP secara deterministik ke `count` TP sehingga jumlahnya persis sama
 * dengan `quotaJp` (sisa pembagian didistribusikan 1 JP ke item awal).
 */
export function distributeJpEvenly(count: number, quotaJp: number): number[] {
  if (count <= 0) return [];
  const safeQuota = Math.max(0, Math.floor(Number.isFinite(quotaJp) ? quotaJp : 0));
  const base = Math.floor(safeQuota / count);
  const remainder = safeQuota % count;
  return Array.from({ length: count }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

/**
 * Menurunkan daftar TP–ATP awal secara deterministik dari `butir_kompetensi` elemen CP
 * yang dipilih pada `ws.bskapSnapshot`, lalu menyelaraskan alokasi JP dengan kuota Modul 1.
 */
export function deriveInitialTpFromSnapshot(
  snapshot: BskapModuleJson,
  selectedElementCodes: readonly string[],
  quotaSem1: number,
  quotaSem2: number
): TujuanPembelajaranItem[] {
  const allElemen = snapshot.cp.capaian_pembelajaran_fase.elemen;
  const activeElemen =
    selectedElementCodes.length > 0
      ? allElemen.filter((el) => selectedElementCodes.includes(el.kode))
      : allElemen;

  if (activeElemen.length === 0) return [];

  const rawEntries: Array<{ elemen: BskapCpElemenDetail; butir: string; seqInElem: number }> = [];
  for (const el of activeElemen) {
    const rawButirList =
      el.butir_kompetensi.length > 0 ? el.butir_kompetensi : [el.deskripsi_utuh];
    // Untuk elemen dengan <= 1 butir_kompetensi (mis. Lampiran III SMK/MAK),
    // dekomposisi frasa CP secara deterministik agar langsung menghasilkan beberapa TP terstruktur.
    const butirList =
      rawButirList.length === 1
        ? decomposeSingleButirDeterministically(rawButirList[0])
        : rawButirList;
    butirList.forEach((butir, idx) => {
      rawEntries.push({ elemen: el, butir, seqInElem: idx + 1 });
    });
  }

  if (rawEntries.length === 0) return [];

  const defaultDimensi = resolveDefaultDimensiFromSnapshot(snapshot);
  const s1Quota = Math.max(0, Math.floor(quotaSem1));
  const s2Quota = Math.max(0, Math.floor(quotaSem2));

  // Tentukan pembagian jumlah TP ke Semester 1 dan Semester 2 secara deterministik
  let sem1Count: number;
  if (s1Quota === 0 && s2Quota > 0) {
    sem1Count = 0;
  } else if (s2Quota === 0) {
    sem1Count = rawEntries.length;
  } else if (rawEntries.length === 1) {
    sem1Count = 1;
  } else {
    const totalQuota = s1Quota + s2Quota;
    sem1Count = Math.max(
      1,
      Math.min(rawEntries.length - 1, Math.round((rawEntries.length * s1Quota) / totalQuota))
    );
  }

  const sem2Count = rawEntries.length - sem1Count;
  const sem1Jps = distributeJpEvenly(sem1Count, s1Quota);
  const sem2Jps = distributeJpEvenly(sem2Count, s2Quota);

  const result: TujuanPembelajaranItem[] = [];
  rawEntries.forEach((entry, idx) => {
    const isSem1 = idx < sem1Count;
    const semester: 1 | 2 = isSem1 ? 1 : 2;
    const alokasiJp = isSem1 ? (sem1Jps[idx] ?? 0) : (sem2Jps[idx - sem1Count] ?? 0);
    const baseKode = generateTpCode(
      snapshot.metadata.mata_pelajaran,
      snapshot.metadata.fase,
      entry.elemen.kode,
      entry.seqInElem
    );
    const kodeTp = ensureUniqueTpCode(baseKode, result);

    result.push({
      kode_tp: kodeTp,
      kode_elemen: entry.elemen.kode,
      semester,
      urutan_atp: idx + 1,
      alokasi_jp: alokasiJp,
      kalimat_tp: formatButirToKalimatTp(entry.butir),
      dimensi_profil_lulusan: [...defaultDimensi],
      kktp: {
        model: "rubrik_4_level",
        kriteria: [],
      },
    });
  });

  return result;
}

/**
 * Membuat satu item TP baru dari elemen CP terpilih (untuk aksi `+ Turunkan TP dari Elemen CP`).
 */
export function createTpFromElemen(
  snapshot: BskapModuleJson | null,
  elemenKode: string,
  existingList: readonly TujuanPembelajaranItem[],
  semester: 1 | 2 = 1,
  alokasiJp = 4,
  butirIndex = 0
): TujuanPembelajaranItem {
  const elemen = snapshot?.cp.capaian_pembelajaran_fase.elemen.find(
    (el) => el.kode === elemenKode
  );
  const countInElem = existingList.filter((t) => t.kode_elemen === elemenKode).length;
  const baseKode = generateTpCode(
    snapshot?.metadata.mata_pelajaran ?? "MAPEL",
    snapshot?.metadata.fase ?? "Fase",
    elemenKode || "1",
    countInElem + 1
  );
  const kodeTp = ensureUniqueTpCode(baseKode, existingList);
  const butir =
    elemen?.butir_kompetensi[butirIndex] ??
    elemen?.butir_kompetensi[0] ??
    elemen?.deskripsi_utuh ??
    "";

  return {
    kode_tp: kodeTp,
    kode_elemen: elemenKode,
    semester,
    urutan_atp: existingList.length + 1,
    alokasi_jp: Math.max(0, Math.floor(alokasiJp)),
    kalimat_tp: formatButirToKalimatTp(butir),
    dimensi_profil_lulusan: resolveDefaultDimensiFromSnapshot(snapshot),
    kktp: {
      model: "rubrik_4_level",
      kriteria: [],
    },
  };
}

/** Menormalkan `urutan_atp` agar selalu berurutan 1..N sesuai posisi array. */
export function reindexAtpOrder(
  tpList: readonly TujuanPembelajaranItem[]
): TujuanPembelajaranItem[] {
  return tpList.map((item, idx) => ({
    ...item,
    urutan_atp: idx + 1,
  }));
}

/** Memindahkan item TP dari `fromIndex` ke `toIndex` dan memperbarui `urutan_atp`. */
export function reorderTpList(
  tpList: readonly TujuanPembelajaranItem[],
  fromIndex: number,
  toIndex: number
): TujuanPembelajaranItem[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= tpList.length ||
    toIndex >= tpList.length
  ) {
    return reindexAtpOrder(tpList);
  }
  const copy = [...tpList];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return reindexAtpOrder(copy);
}

/** Menggeser satu item TP naik atau turun 1 posisi berdasarkan `kode_tp`. */
export function moveTpItem(
  tpList: readonly TujuanPembelajaranItem[],
  kodeTp: string,
  direction: "up" | "down"
): TujuanPembelajaranItem[] {
  const idx = tpList.findIndex((t) => t.kode_tp === kodeTp);
  if (idx === -1) return reindexAtpOrder(tpList);
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  return reorderTpList(tpList, idx, targetIdx);
}

/**
 * Memecah satu item TP menjadi `parts` (default 2) sub-TP secara deterministik
 * dengan pembagian JP seimbang sehingga total JP tetap 100% sama.
 */
export function splitTpItem(
  tpList: readonly TujuanPembelajaranItem[],
  kodeTp: string,
  parts = 2
): TujuanPembelajaranItem[] {
  const idx = tpList.findIndex((t) => t.kode_tp === kodeTp);
  if (idx === -1 || parts < 2) return reindexAtpOrder(tpList);

  const source = tpList[idx];
  const jps = distributeJpEvenly(parts, source.alokasi_jp);
  const cleanText = source.kalimat_tp.trim().replace(/\.+$/, "");

  const generated: TujuanPembelajaranItem[] = [];
  const existingPool = [...tpList];
  for (let i = 0; i < parts; i += 1) {
    const newCode =
      i === 0
        ? source.kode_tp
        : ensureUniqueTpCode(`${source.kode_tp}.${i + 1}`, existingPool);
    const subItem: TujuanPembelajaranItem = {
      ...source,
      kode_tp: newCode,
      alokasi_jp: jps[i] ?? 0,
      kalimat_tp: `${cleanText} (Bagian ${i + 1}/${parts}).`,
      dimensi_profil_lulusan: [...source.dimensi_profil_lulusan],
      kktp: {
        ...source.kktp,
        kriteria: [...source.kktp.kriteria],
      },
    };
    generated.push(subItem);
    if (i > 0) existingPool.push(subItem);
  }

  const next = [...tpList];
  next.splice(idx, 1, ...generated);
  return reindexAtpOrder(next);
}
