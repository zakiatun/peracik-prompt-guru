import { describe, expect, it } from "vitest";
import {
  analyzeAcademicYear,
  analyzeSemester,
  epochDayToIso,
  isoToEpochDay,
  serializeNonEffectiveDates,
  withCalendarAnalysis,
  type SemesterCalendarInput,
} from "./calendarEngine";
import type { AgendaNonKbm } from "./types";
import { createDefaultWorkspaceState } from "../services/workspaceStorage";

function agenda(
  id: string,
  kategori: AgendaNonKbm["kategori"],
  mulai: string,
  selesai = mulai,
  label = id
): AgendaNonKbm {
  return { id, kategori, label, mulai, selesai };
}

function base(over: Partial<SemesterCalendarInput> = {}): SemesterCalendarInput {
  return {
    semester: 1,
    mulai: "2025-07-14", // Senin
    selesai: "2025-07-27", // Minggu
    hariBelajar: 5,
    jadwal: [
      { hari: "Senin", jp: 3 },
      { hari: "Kamis", jp: 2 },
    ],
    agenda: [],
    jpCadangan: 0,
    ...over,
  };
}

describe("calendarEngine — aritmetika tanggal murni", () => {
  it("round-trip ISO ⇄ epoch dan menolak tanggal kalender yang tidak ada", () => {
    expect(epochDayToIso(isoToEpochDay("2025-07-14")!)).toBe("2025-07-14");
    expect(isoToEpochDay("2025-02-29")).toBeNull();
    expect(isoToEpochDay("2024-02-29")).not.toBeNull();
    expect(isoToEpochDay("14-07-2025")).toBeNull();
    expect(isoToEpochDay("2025-13-01")).toBeNull();
  });

  it("hari berurutan tepat 1 epoch day (tahan perubahan zona waktu/DST)", () => {
    const a = isoToEpochDay("2025-03-29")!;
    const b = isoToEpochDay("2025-03-30")!;
    const c = isoToEpochDay("2025-10-26")!;
    const d = isoToEpochDay("2025-10-27")!;
    expect(b - a).toBe(1);
    expect(d - c).toBe(1);
  });
});

describe("calendarEngine — 5 hari vs 6 hari belajar", () => {
  const jadwalSenSab = [
    { hari: "Senin" as const, jp: 3 },
    { hari: "Sabtu" as const, jp: 2 },
  ];

  it("5 hari: hari Sabtu diabaikan dengan peringatan; 6 hari: Sabtu dihitung", () => {
    const lima = analyzeSemester(base({ jadwal: jadwalSenSab, hariBelajar: 5 }));
    const enam = analyzeSemester(base({ jadwal: jadwalSenSab, hariBelajar: 6 }));

    expect(lima.totalMingguKalender).toBe(2);
    expect(lima.pertemuanEfektif).toBe(2); // 2 Senin
    expect(lima.jpKotor).toBe(6);
    expect(lima.peringatan.some((p) => p.includes("Sabtu"))).toBe(true);

    expect(enam.totalMingguKalender).toBe(2);
    expect(enam.pertemuanEfektif).toBe(4); // 2 Senin + 2 Sabtu
    expect(enam.jpKotor).toBe(10);
    expect(enam.peringatan.some((p) => p.includes("Sabtu"))).toBe(false);
  });

  it("rentang yang hanya berisi Sabtu–Minggu: 0 pekan (5 hari) vs 1 pekan (6 hari)", () => {
    const lima = analyzeSemester(
      base({ mulai: "2025-07-26", selesai: "2025-07-27", jadwal: jadwalSenSab, hariBelajar: 5 })
    );
    const enam = analyzeSemester(
      base({ mulai: "2025-07-26", selesai: "2025-07-27", jadwal: jadwalSenSab, hariBelajar: 6 })
    );
    expect(lima.totalMingguKalender).toBe(0);
    expect(lima.mingguEfektif).toBe(0);
    expect(enam.totalMingguKalender).toBe(1);
    expect(enam.pertemuanEfektif).toBe(1);
    expect(enam.jpKotor).toBe(2);
  });

  it("semester yang dimulai di tengah pekan: hari terjadwal sebelum mulai tidak dihitung", () => {
    // Mulai Rabu 16 Jul: Senin 14 Jul di luar rentang, Kamis 17 Jul masuk
    const r = analyzeSemester(base({ mulai: "2025-07-16", selesai: "2025-07-20" }));
    expect(r.totalMingguKalender).toBe(1);
    expect(r.pertemuanEfektif).toBe(1);
    expect(r.jpKotor).toBe(2);
    expect(r.pertemuanList[0].tanggal).toBe("2025-07-17");
  });
});

describe("calendarEngine — hari libur beruntun", () => {
  it("dua pekan penuh libur nasional → 2 pekan berstatus libur, ME berkurang 2", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-07-14",
        selesai: "2025-08-08", // 4 pekan
        agenda: [agenda("l", "libur_nasional", "2025-07-21", "2025-08-01", "Libur")],
      })
    );
    expect(r.totalMingguKalender).toBe(4);
    expect(r.mingguLibur).toBe(2);
    expect(r.mingguTidakEfektifLain).toBe(0);
    expect(r.mingguTidakEfektif).toBe(2);
    expect(r.mingguEfektif).toBe(2);
    expect(r.pertemuanEfektif).toBe(4); // 14 & 17 Jul, 4 & 7 Agu
    expect(r.jpKotor).toBe(3 + 2 + 3 + 2);
    expect(r.minggu.map((m) => m.status)).toEqual(["efektif", "libur", "libur", "efektif"]);
  });

  it("libur beruntun lintas pergantian tahun: pekan dihitung pada bulan hari belajar pertamanya", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-12-22",
        selesai: "2026-01-16",
        agenda: [agenda("ls", "libur_semester", "2025-12-22", "2026-01-02", "Libur Semester")],
      })
    );
    expect(r.totalMingguKalender).toBe(4);
    expect(r.mingguEfektif).toBe(2);
    expect(r.mingguLibur).toBe(2);
    const des = r.bulan.find((b) => b.kunci === "2025-12")!;
    const jan = r.bulan.find((b) => b.kunci === "2026-01")!;
    expect(des).toMatchObject({ jumlahMinggu: 2, mingguTidakEfektif: 2, mingguEfektif: 0, pertemuan: 0 });
    expect(jan).toMatchObject({ jumlahMinggu: 2, mingguTidakEfektif: 0, mingguEfektif: 2, pertemuan: 4, totalJp: 10 });
    expect(des.keterangan).toContain("Libur Semester");
  });

  it("libur sebagian pekan: bila salah satu hari mapel masih bebas, pekan tetap efektif", () => {
    const r = analyzeSemester(
      base({ agenda: [agenda("l", "libur_nasional", "2025-07-14", "2025-07-14")] })
    );
    expect(r.mingguEfektif).toBe(2);
    expect(r.pertemuanEfektif).toBe(3); // Kamis 17, Senin 21, Kamis 24
    expect(r.jpKotor).toBe(2 + 3 + 2);
  });

  it("seluruh hari mapel libur tetapi hari lain bebas → pekan tidak efektif bagi mapel", () => {
    // Senin & Kamis libur pekan 1, Selasa/Rabu/Jumat tetap KBM bagi mapel lain
    const r = analyzeSemester(
      base({
        agenda: [
          agenda("a", "libur_nasional", "2025-07-14"),
          agenda("b", "libur_nasional", "2025-07-17"),
        ],
      })
    );
    expect(r.minggu[0].status).toBe("libur");
    expect(r.mingguEfektif).toBe(1);
  });

  it("agenda yang tumpang tindih tidak menghitung ganda & agenda di luar rentang diabaikan", () => {
    const r = analyzeSemester(
      base({
        agenda: [
          agenda("a", "libur_nasional", "2025-07-14", "2025-07-18"),
          agenda("b", "sts", "2025-07-16", "2025-07-20"),
          agenda("luar", "sas", "2024-01-01", "2024-01-05"),
        ],
      })
    );
    expect(r.minggu[0].status).toBe("tidak_efektif"); // campuran libur + STS ≠ murni libur
    expect(r.pertemuanEfektif).toBe(2); // hanya pekan ke-2
  });
});

describe("calendarEngine — agenda STS / SAS", () => {
  it("pekan STS penuh → tidak efektif (bukan libur) dan JP tidak terhitung", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-10-06",
        selesai: "2025-10-24",
        agenda: [agenda("sts", "sts", "2025-10-06", "2025-10-10", "STS")],
      })
    );
    expect(r.totalMingguKalender).toBe(3);
    expect(r.mingguTidakEfektif).toBe(1);
    expect(r.mingguLibur).toBe(0);
    expect(r.mingguTidakEfektifLain).toBe(1);
    expect(r.mingguEfektif).toBe(2);
    expect(r.pertemuanEfektif).toBe(4);
    expect(r.jpKotor).toBe(10);
    expect(r.minggu[0].alasan).toEqual(["STS"]);
    expect(r.bulan[0].keterangan).toContain("STS (6–10 Okt)");
  });

  it("STS hanya Senin–Rabu sementara Kamis bebas → pekan tetap efektif dengan 1 pertemuan", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-10-06",
        selesai: "2025-10-12",
        agenda: [agenda("sts", "sts", "2025-10-06", "2025-10-08", "STS")],
      })
    );
    expect(r.mingguEfektif).toBe(1);
    expect(r.pertemuanEfektif).toBe(1);
    expect(r.jpKotor).toBe(2);
  });

  it("SAS + classmeeting beruntun di akhir semester menggugurkan seluruh pekan terakhir", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-12-01",
        selesai: "2025-12-19",
        agenda: [
          agenda("sas", "sas", "2025-12-08", "2025-12-12", "SAS"),
          agenda("cm", "classmeeting", "2025-12-15", "2025-12-19", "Classmeeting"),
        ],
      })
    );
    expect(r.totalMingguKalender).toBe(3);
    expect(r.mingguEfektif).toBe(1);
    expect(r.mingguTidakEfektif).toBe(2);
    expect(r.pertemuanEfektif).toBe(2);
    expect(r.jpKotor).toBe(5);
  });

  it("agenda lintas dua bulan tercatat pada tiap bulan yang terkena", () => {
    const r = analyzeSemester(
      base({
        mulai: "2025-07-28",
        selesai: "2025-08-08",
        agenda: [agenda("x", "mpls", "2025-07-30", "2025-08-01", "MPLS")],
      })
    );
    expect(r.bulan.find((b) => b.kunci === "2025-07")!.keterangan).toContain("MPLS (30–31 Jul)");
    expect(r.bulan.find((b) => b.kunci === "2025-08")!.keterangan).toContain("MPLS (1 Agu)");
  });
});

describe("calendarEngine — JP cadangan, kelebihan/kekurangan & validasi", () => {
  it("Total JP Efektif bersih = JP kotor − JP cadangan", () => {
    const r = analyzeSemester(base({ jpCadangan: 4 }));
    expect(r.jpKotor).toBe(10);
    expect(r.jpCadangan).toBe(4);
    expect(r.totalJpEfektif).toBe(6);
  });

  it("JP cadangan melebihi JP kotor dikunci 0 dengan peringatan (tidak negatif)", () => {
    const r = analyzeSemester(base({ jpCadangan: 50 }));
    expect(r.totalJpEfektif).toBe(0);
    expect(r.peringatan.some((p) => p.includes("melebihi"))).toBe(true);
  });

  it("jadwal kosong → pertemuan & JP 0 dengan peringatan", () => {
    const r = analyzeSemester(base({ jadwal: [] }));
    expect(r.pertemuanEfektif).toBe(0);
    expect(r.jpKotor).toBe(0);
    expect(r.totalMingguKalender).toBe(2);
    expect(r.peringatan.some((p) => p.includes("Jadwal mapel belum diisi"))).toBe(true);
  });

  it("tanggal tidak valid atau terbalik → hasil tidak valid bernilai 0", () => {
    const a = analyzeSemester(base({ mulai: "bukan-tanggal" }));
    const b = analyzeSemester(base({ mulai: "2025-08-01", selesai: "2025-07-01" }));
    expect(a.valid).toBe(false);
    expect(b.valid).toBe(false);
    expect(b.totalMingguKalender).toBe(0);
    expect(b.peringatan.length).toBeGreaterThan(0);
  });

  it("satu hari JP berganda pada hari yang sama dijumlahkan & JP ≤ 0 diabaikan", () => {
    const r = analyzeSemester(
      base({
        jadwal: [
          { hari: "Senin", jp: 2 },
          { hari: "Senin", jp: 1 },
          { hari: "Kamis", jp: 0 },
        ],
      })
    );
    expect(r.pertemuanEfektif).toBe(2);
    expect(r.jpKotor).toBe(6);
  });

  it("deterministik: dua kali panggilan dengan input sama menghasilkan hasil identik", () => {
    const input = base({
      agenda: [agenda("a", "sts", "2025-07-15", "2025-07-16")],
      jpCadangan: 2,
    });
    expect(analyzeSemester(input)).toEqual(analyzeSemester(input));
  });
});

describe("calendarEngine — invarian & integrasi TeacherWorkspaceState", () => {
  const ws = createDefaultWorkspaceState();
  const year = analyzeAcademicYear(ws.profil_dan_kalender);

  it("invarian: ME + tidak efektif = total minggu; Σ bulan = total semester", () => {
    for (const s of [year.semester1, year.semester2]) {
      expect(s.valid).toBe(true);
      expect(s.mingguEfektif + s.mingguTidakEfektif).toBe(s.totalMingguKalender);
      expect(s.mingguLibur + s.mingguTidakEfektifLain).toBe(s.mingguTidakEfektif);
      expect(s.bulan.reduce((n, b) => n + b.jumlahMinggu, 0)).toBe(s.totalMingguKalender);
      expect(s.bulan.reduce((n, b) => n + b.mingguEfektif, 0)).toBe(s.mingguEfektif);
      expect(s.bulan.reduce((n, b) => n + b.pertemuan, 0)).toBe(s.pertemuanEfektif);
      expect(s.bulan.reduce((n, b) => n + b.totalJp, 0)).toBe(s.jpKotor);
      expect(s.pertemuanList.length).toBe(s.pertemuanEfektif);
      expect(s.totalJpEfektif).toBe(Math.max(0, s.jpKotor - s.jpCadangan));
    }
  });

  it("Semester 1 default: 6 bulan (Jul–Des 2025) & Semester 2 default: Jan–Jun 2026", () => {
    expect(year.semester1.bulan.map((b) => b.kunci)).toEqual([
      "2025-07",
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
    ]);
    expect(year.semester2.bulan.map((b) => b.kunci)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
      "2026-04",
      "2026-05",
      "2026-06",
    ]);
  });

  it("withCalendarAnalysis menyelaraskan analisis_minggu_efektif & hari_non_efektif", () => {
    const p = ws.profil_dan_kalender;
    expect(p.analisis_minggu_efektif.semester_1).toEqual({
      minggu_efektif: year.semester1.mingguEfektif,
      pertemuan_efektif: year.semester1.pertemuanEfektif,
      total_jp_efektif: year.semester1.totalJpEfektif,
      total_minggu_kalender: year.semester1.totalMingguKalender,
      minggu_tidak_efektif: year.semester1.mingguTidakEfektif,
      jp_kotor: year.semester1.jpKotor,
      jp_cadangan: year.semester1.jpCadangan,
    });
    expect(p.hari_non_efektif).toContain("2025-12-08..2025-12-12");
    expect(p.hari_non_efektif).toContain("2025-09-05");
  });

  it("mengubah jadwal/hari belajar di profil langsung memperbarui ringkasan hilir", () => {
    const p = ws.profil_dan_kalender;
    const sebelum = p.analisis_minggu_efektif.semester_1.total_jp_efektif;
    const lebihBanyak = withCalendarAnalysis({
      ...p,
      jadwal_mingguan: [...p.jadwal_mingguan, { hari: "Rabu", jp: 2 }],
    });
    expect(lebihBanyak.analisis_minggu_efektif.semester_1.total_jp_efektif).toBeGreaterThan(sebelum);

    const tambahAgenda = withCalendarAnalysis({
      ...p,
      agenda_non_kbm: [
        ...p.agenda_non_kbm,
        agenda("x", "libur_semester", "2025-11-03", "2025-11-14", "Libur Tambahan"),
      ],
    });
    expect(tambahAgenda.analisis_minggu_efektif.semester_1.minggu_efektif).toBe(
      p.analisis_minggu_efektif.semester_1.minggu_efektif - 2
    );
  });

  it("serializeNonEffectiveDates: tanggal tunggal vs rentang, terurut & unik", () => {
    expect(
      serializeNonEffectiveDates([
        agenda("b", "sas", "2025-12-08", "2025-12-12"),
        agenda("a", "libur_nasional", "2025-08-17"),
        agenda("c", "libur_nasional", "2025-08-17"),
      ])
    ).toEqual(["2025-08-17", "2025-12-08..2025-12-12"]);
  });
});
