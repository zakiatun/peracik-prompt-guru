/**
 * Kontrak tipe inti untuk Peracik Prompt untuk Guru (BSKAP 2025).
 * Merujuk langsung pada struktur JSON `/data/bskap-2025/` dan `PRD.md` bagian 5.2.
 */

export interface BskapElemenRingkas {
  readonly kode: string;
  readonly elemen: string;
}

export interface BskapFaseEntry {
  readonly fase: string;
  readonly target_jenjang: string;
  readonly halaman_fase: readonly [number, number];
  readonly jumlah_elemen: number;
  readonly elemen: readonly BskapElemenRingkas[];
  readonly file_path: string;
}

export interface BskapSubjectMenuItem {
  readonly kode_mapel: string | null;
  readonly nama: string;
  readonly judul_resmi: string;
  readonly slug: string;
  readonly halaman_mapel: readonly [number, number];
  readonly fase_list: readonly BskapFaseEntry[];
}

export interface BskapKetentuanTambahan {
  readonly kode: string | null;
  readonly judul: string;
  readonly halaman: readonly [number, number];
  readonly file_path: string;
}

export interface BskapKetentuanJson {
  readonly metadata: {
    readonly dokumen: string;
    readonly tanggal_penetapan: string;
    readonly file_sumber: string;
    readonly lampiran: string;
    readonly kode_bagian: string | null;
    readonly judul: string;
    readonly jenis: string;
    readonly halaman: readonly [number, number];
    readonly generated_at: string;
  };
  readonly teks_utuh: string;
  readonly paragraf: readonly string[];
}

export interface BskapJenjangMenu {
  readonly lampiran_kode: string;
  readonly label: string;
  readonly lampiran_nama_resmi: string;
  readonly folder: string;
  readonly halaman_lampiran: readonly [number, number];
  readonly jumlah_mapel_cp: number;
  readonly jumlah_kombinasi_mapel_fase: number;
  readonly fase_tersedia: readonly string[];
  readonly catatan_lintas_lampiran: string | null;
  readonly ketentuan_tambahan: readonly BskapKetentuanTambahan[];
  readonly mata_pelajaran: readonly BskapSubjectMenuItem[];
}

export interface BskapIndex {
  readonly metadata: {
    readonly dokumen: string;
    readonly tanggal_penetapan: string;
    readonly mencabut: string;
    readonly file_sumber: string;
    readonly total_halaman_pdf: number;
    readonly total_entri_toc: number;
    readonly total_mapel_cp: number;
    readonly total_kombinasi_mapel_fase: number;
    readonly total_file_json_dihasilkan: number;
    readonly generated_at: string;
  };
  readonly jenjang_menu: readonly BskapJenjangMenu[];
  readonly ringkasan_ekstraksi: {
    readonly total_gagal: number;
    readonly total_peringatan_elemen_kosong: number;
    readonly daftar_gagal: readonly unknown[];
    readonly daftar_peringatan: readonly unknown[];
  };
}

export interface BskapTujuanItem {
  readonly nomor: number;
  readonly deskripsi: string;
  readonly fokus_kecakapan: string | null;
}

export interface BskapElemenDeskripsi {
  readonly elemen: string;
  readonly deskripsi: string;
}

export interface BskapCpElemenDetail {
  readonly kode: string;
  readonly elemen: string;
  readonly halaman: readonly number[];
  readonly deskripsi_utuh: string;
  readonly butir_kompetensi: readonly string[];
}

export interface BskapPrinsipPm {
  readonly berkesadaran?: {
    readonly jangkar_pdf: string;
    readonly fokus_mapel?: readonly string[];
  };
  readonly bermakna?: {
    readonly jangkar_pdf: string;
    readonly fokus_mapel?: readonly string[];
  };
  readonly menggembirakan?: {
    readonly jangkar_pdf: string;
    readonly fokus_elemen_proses?: readonly string[];
    readonly fokus_elemen?: readonly string[];
  };
}

export interface BskapModuleJson {
  readonly metadata: {
    readonly dokumen: string;
    readonly tanggal_penetapan: string;
    readonly mencabut: string;
    readonly file_sumber: string;
    readonly lampiran: string;
    readonly kode_mapel: string | null;
    readonly mata_pelajaran: string;
    readonly fase: string;
    readonly target_jenjang: string;
    readonly halaman_mapel: readonly [number, number];
    readonly halaman_fase: readonly [number, number];
    readonly fase_tersedia_di_mapel: readonly string[];
    readonly generated_at: string;
  };
  readonly cp: {
    readonly rasional: {
      readonly teks_utuh: string;
      readonly paragraf: readonly string[];
    };
    readonly tujuan: {
      readonly pengantar: string;
      readonly daftar: readonly BskapTujuanItem[];
    };
    readonly karakteristik: {
      readonly pengantar: string;
      readonly pengantar_elemen_konten?: string;
      readonly elemen_konten?: readonly BskapElemenDeskripsi[];
      readonly pengantar_elemen_proses?: string;
      readonly elemen_proses?: readonly BskapElemenDeskripsi[];
      readonly elemen?: readonly BskapElemenDeskripsi[];
      readonly paragraf?: readonly string[];
    };
    readonly capaian_pembelajaran_fase: {
      readonly fase: string;
      readonly target_jenjang: string;
      readonly pengantar: string;
      readonly elemen: readonly BskapCpElemenDetail[];
    };
  };
  readonly pembelajaran_mendalam: {
    readonly sumber_eksplisit_pdf: {
      readonly penyebutan_harfiah_pembelajaran_mendalam: readonly string[];
      readonly catatan_eksplisit: string;
      readonly dimensi_profil_lulusan: {
        readonly tersebut_eksplisit: readonly string[];
        readonly kutipan_sumber: readonly string[];
      };
      readonly elemen_proses_pendukung: readonly BskapElemenDeskripsi[];
      readonly disposisi_dan_koneksi_kontekstual: readonly BskapTujuanItem[];
    };
    readonly kerangka_prompt_pembelajaran_mendalam: {
      readonly sifat: string;
      readonly prinsip_pm: BskapPrinsipPm;
      readonly pemetaan_pengalaman_belajar_per_elemen: readonly {
        readonly kode_elemen: string;
        readonly elemen: string;
        readonly pengalaman_belajar: {
          readonly memahami: readonly string[];
          readonly mengaplikasi: readonly string[];
          readonly merefleksi: readonly string[];
        };
      }[];
    };
  };
  readonly asesmen: {
    readonly catatan_sumber: string;
    readonly sumber_eksplisit_pdf: readonly string[];
    readonly pemetaan_asesmen_per_elemen: {
      readonly sifat: string;
      readonly daftar: readonly {
        readonly kode_elemen: string;
        readonly elemen: string;
        readonly kata_kerja_operasional: readonly string[];
        readonly indikator_ketercapaian: readonly string[];
        readonly rekomendasi_bentuk_asesmen: readonly string[];
      }[];
    };
  };
}

export type JenjangWaktu = "paud" | "sd" | "smp" | "sma" | "lainnya";

/** Lingkup periode penyusunan perangkat ajar (PRD.md 4.1 & 5.2). */
export type LingkupPeriode = "semester_1" | "semester_2" | "tahunan";

export interface JadwalHari {
  hari: "Senin" | "Selasa" | "Rabu" | "Kamis" | "Jumat" | "Sabtu";
  jp: number;
}

export type HariBelajar = 5 | 6;

export type KategoriAgenda =
  | "libur_nasional"
  | "cuti_bersama"
  | "libur_semester"
  | "sts"
  | "sas"
  | "mpls"
  | "classmeeting"
  | "lainnya";

/** Satu entri Agenda Non-KBM (rentang tanggal inklusif, format ISO `YYYY-MM-DD`). */
export interface AgendaNonKbm {
  id: string;
  kategori: KategoriAgenda;
  label: string;
  mulai: string;
  selesai: string;
}

export interface RentangSemester {
  mulai: string;
  selesai: string;
}

export interface RingkasanSemester {
  /** Minggu Efektif (ME) */
  minggu_efektif: number;
  /** Pertemuan Efektif Spesifik Mapel */
  pertemuan_efektif: number;
  /** Total JP Efektif BERSIH (setelah dikurangi JP cadangan) — kuota Modul 3 & 4 */
  total_jp_efektif: number;
  total_minggu_kalender: number;
  minggu_tidak_efektif: number;
  /** JP efektif kotor sebelum dikurangi cadangan */
  jp_kotor: number;
  jp_cadangan: number;
}

export type KktpModel = "deskripsi_kriteria" | "rubrik_4_level" | "interval_nilai";

export interface KktpDeskripsiItem {
  id: string;
  kriteria: string;
  catatan_memadai?: string;
}

export interface KktpRubrikAspek {
  id: string;
  aspek: string;
  baru_berkembang: string;
  layak: string;
  cakap: string;
  mahir: string;
}

export interface KktpIntervalBand {
  id: string;
  min: number;
  max: number;
  label: string;
  tindak_lanjut: string;
  tuntas: boolean;
}

export interface KktpConfig {
  model: KktpModel;
  /** Ringkasan kriteria (selalu tersinkron dari pendekatan aktif untuk kontrak PRD.md 5.2) */
  kriteria: string[];
  minimal_memadai?: number;
  deskripsi_items?: KktpDeskripsiItem[];
  rubrik_aspek?: KktpRubrikAspek[];
  interval_bands?: KktpIntervalBand[];
}

export interface PromesDistribusiItem {
  kode_tp: string;
  bulan: string;
  minggu_ke: number;
  jp: number;
}

export interface TujuanPembelajaranItem {
  kode_tp: string;
  kode_elemen: string;
  semester: 1 | 2;
  urutan_atp: number;
  alokasi_jp: number;
  kalimat_tp: string;
  dimensi_profil_lulusan: string[];
  kktp: KktpConfig;
}

export type PrinsipPembelajaranMendalam =
  | "berkesadaran"
  | "bermakna"
  | "menggembirakan";

export type SintaksPengalamanBelajar =
  | "Memahami"
  | "Mengaplikasi"
  | "Merefleksi";

export type TahapKegiatanRpm =
  | "kegiatan_awal"
  | "memahami"
  | "mengaplikasi"
  | "merefleksi"
  | "penutup";

export type JenisPengetahuanMateri =
  | "Faktual & Konseptual"
  | "Konseptual & Prosedural"
  | "Prosedural & Metakognitif"
  | "Faktual, Konseptual, Prosedural & Metakognitif";

export interface RpmIdentifikasi {
  kesiapan_awal_murid: string;
  jenis_pengetahuan: JenisPengetahuanMateri;
  karakteristik_materi: string;
  relevansi_kehidupan_nyata: string;
  tingkat_kesulitan: string;
  dimensi_profil_lulusan: string[];
}

export interface RpmDesainPembelajaran {
  topik_pembelajaran: string;
  lintas_disiplin_ilmu: string;
  praktik_pedagogis: string;
  strategi_pedagogis: string;
  kemitraan_pembelajaran: string;
  lingkungan_pembelajaran: string;
  pemanfaatan_digital: string;
}

export interface RpmLangkahKegiatan {
  id: string;
  tahap: TahapKegiatanRpm;
  judul_tahap: string;
  sintaks: SintaksPengalamanBelajar | null;
  prinsip: PrinsipPembelajaranMendalam[];
  durasi_menit: number;
  deskripsi_kegiatan: string;
  aktivitas_murid: string[];
}

export interface RpmPengalamanBelajar {
  /** Ringkasan per sintaks agar 100% kompatibel dengan kontrak PRD.md 5.2 */
  memahami: string[];
  mengaplikasi: string[];
  merefleksi: string[];
  jumlah_pertemuan: number;
  langkah_kegiatan: RpmLangkahKegiatan[];
}

export interface RpmAsesmenTahap {
  teknik: string;
  instrumen: string;
  deskripsi: string;
}

export interface RpmAsesmen {
  awal: RpmAsesmenTahap;
  proses: RpmAsesmenTahap;
  akhir: RpmAsesmenTahap;
}

export interface RpmLkpdZonaMemahami {
  linked_step_id: string;
  judul_zona: string;
  pemantik_kontekstual: string;
  pertanyaan_pemahaman: string[];
}

export interface RpmLkpdZonaMengaplikasi {
  linked_step_id: string;
  judul_zona: string;
  tantangan_utama: string;
  langkah_eksplorasi: string[];
  diferensiasi_dasar: string;
  diferensiasi_tantangan: string;
}

export interface RpmLkpdZonaMerefleksi {
  linked_step_id: string;
  judul_zona: string;
  panduan_kesimpulan: string;
  pertanyaan_refleksi: string[];
}

export interface RpmLampiranLkpd {
  judul_lkpd: string;
  petunjuk_penggunaan: string;
  alat_dan_bahan: string;
  zona_memahami: RpmLkpdZonaMemahami;
  zona_mengaplikasi: RpmLkpdZonaMengaplikasi;
  zona_merefleksi: RpmLkpdZonaMerefleksi;
}

export type LevelKognitifSoal =
  | "L1 — Pemahaman"
  | "L2 — Penerapan"
  | "L3 — Penalaran (HOTS)";

export type BentukSoalRpm =
  | "Uraian Kontekstual"
  | "Pilihan Ganda Kompleks"
  | "Studi Kasus / Unjuk Kerja";

export interface RpmButirSoal {
  id: string;
  nomor: number;
  indikator_kktp: string;
  level_kognitif: LevelKognitifSoal;
  bentuk_soal: BentukSoalRpm;
  pertanyaan: string;
  kunci_jawaban: string;
  skor_maksimal: number;
}

export interface RpmObservasiDimensi {
  dimensi: string;
  indikator_perilaku: string;
  tahap_amati: "Mengaplikasi" | "Merefleksi" | "Mengaplikasi & Merefleksi";
}

export interface RpmLampiranRubrik {
  kktp_model_sumber: KktpModel;
  batas_tuntas_konversi: number;
  rumus_konversi: string;
  rubrik_analitik: KktpRubrikAspek[];
  butir_soal: RpmButirSoal[];
  observasi_dimensi: RpmObservasiDimensi[];
}

export interface RpmPromptMpiPid {
  target_hardware: "PID_IFP_16_9_TOUCH";
  scene_count: number;
  prompt_text: string;
  generated_html_artifact: string | null;
}

export interface RpmItem {
  rpm_id: string;
  kode_tp: string;
  identifikasi: RpmIdentifikasi;
  desain_pembelajaran: RpmDesainPembelajaran;
  pengalaman_belajar: RpmPengalamanBelajar;
  asesmen: RpmAsesmen;
  lampiran_lkpd: RpmLampiranLkpd;
  lampiran_rubrik: RpmLampiranRubrik;
  prompt_mpi_pid: RpmPromptMpiPid;
}

export interface TeacherWorkspaceState {
  workspace_id: string;
  /** Snapshot read-only dari JSON BSKAP 2025 aktif (dibekukan dengan Object.freeze di memori) */
  bskapSnapshot: BskapModuleJson | null;
  profil_dan_kalender: {
    nama_sekolah?: string;
    nama_guru?: string;
    tahun_ajaran: string;
    /** Lingkup periode penyusunan aktif; default "tahunan" untuk kompatibilitas mundur */
    lingkup_periode?: LingkupPeriode;
    lampiran_kode: string;
    subject_option_id?: string;
    is_cross_referenced?: boolean;
    file_bskap: string;
    fase: string;
    kelas: string;
    selected_element_codes?: string[];
    durasi_jp_menit: number;
    jenjang_waktu?: JenjangWaktu;
    hari_belajar: HariBelajar;
    jadwal_mingguan: JadwalHari[];
    semester_1: RentangSemester;
    semester_2: RentangSemester;
    agenda_non_kbm: AgendaNonKbm[];
    /** JP cadangan/sumatif yang disisihkan per semester */
    jp_cadangan: { semester_1: number; semester_2: number };
    /** Turunan otomatis dari agenda_non_kbm (`YYYY-MM-DD` atau `YYYY-MM-DD..YYYY-MM-DD`) */
    hari_non_efektif: string[];
    analisis_minggu_efektif: {
      semester_1: RingkasanSemester;
      semester_2: RingkasanSemester;
    };
  };
  tp_atp: TujuanPembelajaranItem[];
  prota_promes: {
    distribusi_mingguan: PromesDistribusiItem[];
  };
  rpm_list: RpmItem[];
}
