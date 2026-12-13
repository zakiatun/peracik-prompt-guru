import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearBskapCache,
  getCatalogSubjectsForLampiran,
  getLoaderStats,
  loadBskapIndex,
  loadBskapKetentuan,
  loadBskapModule,
  type FetchLike,
} from "./bskapLoader";

const ROOT_DIR = path.resolve(__dirname, "../..");
const DATA_DIR = path.join(ROOT_DIR, "data/bskap-2025");

function createDiskFetcher(): { fetcher: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const fetcher: FetchLike = vi.fn(async (url: string) => {
    calls.push(url);
    const rel = url.replace(/^\/data\/bskap-2025\//, "");
    const target = path.resolve(DATA_DIR, rel);
    if (!fs.existsSync(target)) {
      return {
        ok: false,
        status: 404,
        statusText: "Not Found",
        json: async () => ({}),
      };
    }
    const content = JSON.parse(fs.readFileSync(target, "utf-8")) as unknown;
    return {
      ok: true,
      status: 200,
      statusText: "OK",
      json: async () => content,
    };
  });
  return { fetcher, calls };
}

describe("bskapLoader (Lazy-Loading, Lintas Lampiran & Zero Hallucination)", () => {
  beforeEach(() => {
    clearBskapCache();
  });

  it("hanya memuat index.json pada startup tanpa memuat modul JSON lain, lalu menyajikannya dari cache", async () => {
    const { fetcher, calls } = createDiskFetcher();

    const first = await loadBskapIndex(fetcher);
    expect(first.fromCache).toBe(false);
    expect(first.data.metadata.total_mapel_cp).toBe(290);
    expect(first.data.metadata.total_kombinasi_mapel_fase).toBe(576);
    expect(first.data.metadata.total_file_json_dihasilkan).toBe(578);
    expect(first.data.ringkasan_ekstraksi.total_gagal).toBe(0);
    expect(calls).toEqual(["/data/bskap-2025/index.json"]);

    const statsBeforeModule = getLoaderStats();
    expect(statsBeforeModule.indexLoaded).toBe(true);
    expect(statsBeforeModule.cacheSize).toBe(0);

    const second = await loadBskapIndex(fetcher);
    expect(second.fromCache).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("memuat file modul mapel on-demand, membekukan snapshot CP verbatim, dan mengunci teks resmi", async () => {
    const { fetcher, calls } = createDiskFetcher();
    const targetPath = "lampiran-2-sd-smp-sma/matematika_fase_d.json";

    const res = await loadBskapModule(targetPath, fetcher);
    expect(res.fromCache).toBe(false);
    expect(calls).toEqual([`/data/bskap-2025/${targetPath}`]);
    expect(res.data.metadata.mata_pelajaran).toBe("Matematika");
    expect(res.data.metadata.fase).toBe("Fase D");
    expect(res.data.cp.capaian_pembelajaran_fase.elemen).toHaveLength(5);

    // Zero Hallucination check: teks asli SK termasuk ejaan resmi dipertahankan utuh & immutable
    const aljabar = res.data.cp.capaian_pembelajaran_fase.elemen[1];
    expect(aljabar.deskripsi_utuh).toContain("persaman linear dua variabel");
    expect(Object.isFrozen(res.data)).toBe(true);
    expect(Object.isFrozen(res.data.cp.capaian_pembelajaran_fase.elemen)).toBe(true);

    // Pastikan prinsip Pembelajaran Mendalam (Mindful, Meaningful, Joyful) terbaca
    const prinsip = res.data.pembelajaran_mendalam.kerangka_prompt_pembelajaran_mendalam.prinsip_pm;
    expect(prinsip.berkesadaran?.jangkar_pdf).toBeTruthy();
    expect(prinsip.bermakna?.jangkar_pdf).toBeTruthy();
    expect(prinsip.menggembirakan?.jangkar_pdf).toBeTruthy();

    const cachedRes = await loadBskapModule(targetPath, fetcher);
    expect(cachedRes.fromCache).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("memuat ketentuan_umum.json dan ketentuan_mapel_pilihan.json secara lazy-load dan immutable", async () => {
    const { fetcher, calls } = createDiskFetcher();
    const umumPath = "lampiran-3-smk-mak/ketentuan_umum.json";
    const pilihanPath = "lampiran-3-smk-mak/ketentuan_mapel_pilihan.json";

    const umum = await loadBskapKetentuan(umumPath, fetcher);
    expect(umum.fromCache).toBe(false);
    expect(umum.data.metadata.kode_bagian).toBe("I");
    expect(umum.data.teks_utuh).toContain("mengacu pada lampiran II");
    expect(Object.isFrozen(umum.data)).toBe(true);

    const pilihan = await loadBskapKetentuan(pilihanPath, fetcher);
    expect(pilihan.fromCache).toBe(false);
    expect(pilihan.data.metadata.kode_bagian).toBe("VIII");
    expect(Object.isFrozen(pilihan.data)).toBe(true);

    const umumCached = await loadBskapKetentuan(umumPath, fetcher);
    expect(umumCached.fromCache).toBe(true);
    expect(calls).toHaveLength(2);
    expect(getLoaderStats().loadedKetentuanPaths).toEqual([umumPath, pilihanPath]);
  });

  it("menolak path traversal atau path non-JSON pada modul maupun ketentuan", async () => {
    const { fetcher } = createDiskFetcher();
    await expect(loadBskapModule("../package.json", fetcher)).rejects.toThrow();
    await expect(loadBskapModule("lampiran-1-paud/bad.txt", fetcher)).rejects.toThrow();
    await expect(loadBskapKetentuan("../package.json", fetcher)).rejects.toThrow();
  });

  it("menyelesaikan rujukan lintas lampiran berdasarkan catatan_lintas_lampiran untuk Lampiran III & IV", async () => {
    const { fetcher } = createDiskFetcher();
    const { data: idx } = await loadBskapIndex(fetcher);

    const smkOptions = getCatalogSubjectsForLampiran(idx, "Lampiran III");
    const smkNative = smkOptions.filter((o) => !o.isCrossReferenced);
    const smkXref = smkOptions.filter((o) => o.isCrossReferenced);
    expect(smkNative).toHaveLength(183);
    expect(smkXref).toHaveLength(16);
    for (const opt of smkXref) {
      expect(opt.sourceLampiranKode).toBe("Lampiran II");
      expect(opt.ketentuanFilePath).toBe("lampiran-3-smk-mak/ketentuan_umum.json");
      expect(opt.crossRefReason).toContain("mengacu pada Lampiran II");
      expect(opt.faseList.every((f) => f.fase === "Fase E" || f.fase === "Fase F")).toBe(true);
    }

    const paketOptions = getCatalogSubjectsForLampiran(idx, "Lampiran IV");
    expect(paketOptions.filter((o) => !o.isCrossReferenced)).toHaveLength(11);
    const paketXref = paketOptions.filter((o) => o.isCrossReferenced);
    expect(paketXref).toHaveLength(46);
    expect(paketXref[0].crossRefReason).toContain("Lampiran II");

    // Pastikan mapel rujukan silang (Matematika Fase E dari Lampiran III) bisa dimuat lazy-load
    const smkMat = smkXref.find((o) => o.subject.kode_mapel === "IV.1");
    expect(smkMat).toBeDefined();
    const faseE = smkMat!.faseList.find((f) => f.fase === "Fase E");
    expect(faseE?.file_path).toBe("lampiran-2-sd-smp-sma/matematika_fase_e.json");
    const mod = await loadBskapModule(faseE!.file_path, fetcher);
    expect(mod.data.metadata.fase).toBe("Fase E");
    expect(Object.isFrozen(mod.data)).toBe(true);
  });

  it("dapat memuat sampel dari kelima Lampiran (PAUD, SD/SMP/SMA, SMK, Paket, Pendidikan Khusus)", async () => {
    const { fetcher } = createDiskFetcher();
    const { data: idx } = await loadBskapIndex(fetcher);
    expect(idx.jenjang_menu).toHaveLength(5);

    for (const jenjang of idx.jenjang_menu) {
      const firstFile = jenjang.mata_pelajaran[0].fase_list[0].file_path;
      const mod = await loadBskapModule(firstFile, fetcher);
      expect(mod.data.cp.capaian_pembelajaran_fase.elemen.length).toBeGreaterThan(0);
      expect(Object.isFrozen(mod.data)).toBe(true);
    }
  });
});
