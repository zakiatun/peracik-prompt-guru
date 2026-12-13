#!/usr/bin/env python3
"""Parser modular & batch extractor untuk dokumen KepKa BSKAP Nomor 046/H/KR/2025 (PDF).

Menggunakan macOS native Apple PDFKit (melalui osascript JXA) untuk membaca
struktur daftar isi (outline/bookmark) dan mengekstrak teks per halaman tanpa
dependensi eksternal pihak ketiga, lalu membedah seluruh atau satu mata pelajaran
ke dalam format JSON modular:
  - cp
  - pembelajaran_mendalam
  - asesmen
serta menghasilkan index.json sebagai menu pilihan berjenjang (Jenjang -> Mapel -> Fase).
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
from pathlib import Path
from typing import Any


OFFICIAL_DIMENSIONS_8 = [
    ("Keimanan dan Ketakwaan terhadap Tuhan YME", ["keimanan", "ketakwaan"]),
    ("Kewargaan", ["kewargaan"]),
    ("Penalaran Kritis", ["penalaran kritis"]),
    ("Kreativitas", ["kreativitas"]),
    ("Kolaborasi", ["kolaborasi"]),
    ("Kemandirian", ["kemandirian"]),
    ("Kesehatan", ["kesehatan"]),
    ("Komunikasi", ["komunikasi"]),
]

# Kata kerja operasional untuk pemetaan deterministik Pembelajaran Mendalam & Asesmen
KKO_MEMAHAMI = [
    "membaca",
    "menulis",
    "mengenal",
    "mengenali",
    "memahami",
    "menjelaskan",
    "membandingkan",
    "membedakan",
    "menyatakan",
    "merumuskan",
    "mengidentifikasi",
    "mendeskripsikan",
    "menyebutkan",
    "mengurutkan",
    "mengetahui",
    "menyadari",
]

KKO_MENGAPLIKASI = [
    "menerapkan",
    "menggunakan",
    "menyelesaikan",
    "menentukan",
    "membuat",
    "melakukan",
    "menyajikan",
    "mengumpulkan",
    "mengambil sampel",
    "menghitung",
    "mengkonstruksi",
    "mengurai",
    "menggambar",
    "memodelkan",
    "mengaplikasikan",
    "mempraktikkan",
    "memproduksi",
    "mendiseminasi",
    "menunjukkan",
    "menghasilkan",
    "mengembangkan",
    "merancang",
    "menyusun",
    "mengelola",
]

KKO_MEREFLEKSI = [
    "memprediksi",
    "menggeneralisasi",
    "menunjukkan kebenaran",
    "membuktikan",
    "menyelidiki",
    "menafsirkan",
    "menganalisis",
    "mengevaluasi",
    "membuat keputusan",
    "memberikan estimasi",
    "menginterpretasi",
    "menyimpulkan",
    "memperkirakan",
    "merefleksikan",
    "mengapresiasi",
    "menelaah",
    "menilai",
]

ALL_KKO_ORDERED = KKO_MEREFLEKSI + KKO_MENGAPLIKASI + KKO_MEMAHAMI

LAMPIRAN_FOLDERS = {
    "Lampiran I": "lampiran-1-paud",
    "Lampiran II": "lampiran-2-sd-smp-sma",
    "Lampiran III": "lampiran-3-smk-mak",
    "Lampiran IV": "lampiran-4-paket-a-b-c",
    "Lampiran V": "lampiran-5-pendidikan-khusus",
}

LAMPIRAN_LABELS = {
    "Lampiran I": "PAUD (Fase Fondasi)",
    "Lampiran II": "SD/MI, SMP/MTs, SMA/MA (Fase A–F)",
    "Lampiran III": "SMK/MAK (Fase E–F & Kejuruan)",
    "Lampiran IV": "Program Paket A, Paket B, Paket C (Fase A–F)",
    "Lampiran V": "Pendidikan Khusus TKLB/SDLB/SMPLB/SMALB (Fase Fondasi–F)",
}


class PDFKitReader:
    """Bridge ringan ke macOS Apple PDFKit via JXA (osascript -l JavaScript)."""

    def __init__(self, pdf_path: Path) -> None:
        self.pdf_path = pdf_path.resolve()
        if not self.pdf_path.exists():
            raise FileNotFoundError(f"File PDF tidak ditemukan: {self.pdf_path}")

    def _run_jxa(self, js_code: str) -> Any:
        proc = subprocess.run(
            ["osascript", "-l", "JavaScript", "-e", js_code],
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"Gagal menjalankan JXA PDFKit (exit {proc.returncode}): {proc.stderr.strip()}"
            )
        stdout = proc.stdout.strip()
        if not stdout:
            raise RuntimeError(
                f"Output stdout JXA kosong. Stderr: {proc.stderr.strip()}"
            )
        return json.loads(stdout)

    def get_toc(self) -> dict[str, Any]:
        """Mengambil total halaman serta struktur outline/bookmark PDF."""
        pdf_literal = json.dumps(str(self.pdf_path))
        js_code = f"""
ObjC.import("PDFKit");
ObjC.import("Foundation");

function writeStdout(str) {{
  var data = $(str).dataUsingEncoding($.NSUTF8StringEncoding);
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(data);
}}

function cleanLabel(raw) {{
  if (!raw) return "";
  return String(raw).replace(/\\u200b/g, " ").replace(/\\s+/g, " ").trim();
}}

function pageNumOf(doc, item) {{
  var dest = item.destination;
  if (dest && dest.page) {{
    return Number(doc.indexForPage(dest.page)) + 1;
  }}
  return null;
}}

function walk(doc, node, depth) {{
  var out = [];
  if (!node || depth > 3) return out;
  var count = Number(node.numberOfChildren);
  for (var i = 0; i < count; i++) {{
    var child = node.childAtIndex(i);
    var label = cleanLabel(ObjC.unwrap(child.label));
    var p = pageNumOf(doc, child);
    var children = walk(doc, child, depth + 1);
    if (label || children.length > 0) {{
      out.push({{
        label: label,
        page: p,
        children: children
      }});
    }}
  }}
  return out;
}}

var url = $.NSURL.fileURLWithPath({pdf_literal});
var doc = $.PDFDocument.alloc.initWithURL(url);
if (!doc) {{
  throw new Error("PDFDocument failed to open file.");
}}
var totalPages = Number(doc.pageCount);
var root = doc.outlineRoot;
var tree = root ? walk(doc, root, 0) : [];
writeStdout(JSON.stringify({{ total_pages: totalPages, outline: tree }}));
"""
        raw = self._run_jxa(js_code)
        return self._normalize_toc(raw)

    def extract_pages(self, start_page: int, end_page: int) -> list[dict[str, Any]]:
        """Mengekstrak teks PDF per halaman (1-based inclusive)."""
        pdf_literal = json.dumps(str(self.pdf_path))
        js_code = f"""
ObjC.import("PDFKit");
ObjC.import("Foundation");

function writeStdout(str) {{
  var data = $(str).dataUsingEncoding($.NSUTF8StringEncoding);
  $.NSFileHandle.fileHandleWithStandardOutput.writeData(data);
}}

var url = $.NSURL.fileURLWithPath({pdf_literal});
var doc = $.PDFDocument.alloc.initWithURL(url);
if (!doc) {{
  throw new Error("PDFDocument failed to open file.");
}}
var total = Number(doc.pageCount);
var startP = Math.max(1, {int(start_page)});
var endP = Math.min(total, {int(end_page)});
var pages = [];
for (var p = startP; p <= endP; p++) {{
  var pg = doc.pageAtIndex(p - 1);
  var txt = pg ? (ObjC.unwrap(pg.string) || "") : "";
  pages.push({{ page: p, text: txt }});
}}
writeStdout(JSON.stringify(pages));
"""
        return self._run_jxa(js_code)

    def extract_all_pages(self, total_pages: int, chunk_size: int = 300) -> dict[int, str]:
        """Mengekstrak seluruh halaman PDF secara batch (chunked) ke memori."""
        page_map: dict[int, str] = {}
        for start in range(1, total_pages + 1, chunk_size):
            end = min(total_pages, start + chunk_size - 1)
            chunk = self.extract_pages(start, end)
            for item in chunk:
                page_map[int(item["page"])] = item["text"]
        return page_map

    @staticmethod
    def _split_subject_code_title(label: str) -> tuple[str | None, str]:
        cleaned = re.sub(r"\s+", " ", label.replace("\u200b", " ")).strip()
        # Hilangkan duplikasi judul bookmark (mis. PJOK di Lampiran II)
        half = len(cleaned) // 2
        if len(cleaned) > 20 and cleaned[:half].strip() == cleaned[half:].strip():
            cleaned = cleaned[:half].strip()

        m = re.match(
            r"^([IVXLCDM]+(?:\.\d+)*)\.?[\s]+(CAPAIAN PEMBELAJARAN\b.*)$",
            cleaned,
            flags=re.IGNORECASE,
        )
        if m:
            return m.group(1).upper(), m.group(2).strip()
        m2 = re.match(r"^([IVXLCDM]+(?:\.\d+)*)\.?\s+(.+)$", cleaned)
        if m2:
            return m2.group(1).upper(), m2.group(2).strip()
        return None, cleaned

    def _normalize_toc(self, raw: dict[str, Any]) -> dict[str, Any]:
        total_pages = int(raw["total_pages"])
        raw_sections = raw.get("outline", [])
        sections: list[dict[str, Any]] = []

        for idx, sec in enumerate(raw_sections):
            sec_label = sec.get("label", "")
            start_page = sec.get("page") or 1
            next_start = (
                raw_sections[idx + 1].get("page")
                if idx + 1 < len(raw_sections)
                else total_pages + 1
            )
            end_page = (next_start - 1) if next_start else total_pages

            if idx == 0:
                lampiran_kode = "SK"
                lampiran_nama = "Keputusan Kepala BSKAP Nomor 046/H/KR/2025"
            else:
                m_lamp = re.match(
                    r"^(Lampiran\s+[IVX]+)\.\s*(.+?)(?:\.pdf.*)?$",
                    sec_label,
                    flags=re.IGNORECASE,
                )
                if m_lamp:
                    lampiran_kode = m_lamp.group(1)
                    lampiran_nama = re.sub(r"\s*\(p\.\d+-\d+\)$", "", m_lamp.group(2)).strip()
                else:
                    lampiran_kode = f"Bagian {idx + 1}"
                    lampiran_nama = sec_label

            raw_children = [c for c in sec.get("children", []) if c.get("label")]
            subjects: list[dict[str, Any]] = []
            for c_idx, child in enumerate(raw_children):
                c_start = child.get("page") or start_page
                if c_idx + 1 < len(raw_children) and raw_children[c_idx + 1].get("page"):
                    c_end = raw_children[c_idx + 1]["page"]
                else:
                    c_end = end_page

                code, title = self._split_subject_code_title(child["label"])
                subsections = [
                    {"title": sub["label"], "page": sub.get("page")}
                    for sub in child.get("children", [])
                    if sub.get("label")
                ]
                subjects.append(
                    {
                        "index": c_idx + 1,
                        "code": code,
                        "title": title,
                        "raw_label": child["label"],
                        "start_page": c_start,
                        "end_page": c_end,
                        "subsections": subsections,
                    }
                )

            sections.append(
                {
                    "index": idx + 1,
                    "lampiran_kode": lampiran_kode,
                    "lampiran_nama": lampiran_nama,
                    "raw_label": sec_label,
                    "start_page": start_page,
                    "end_page": end_page,
                    "subject_count": len(subjects),
                    "subjects": subjects,
                }
            )

        return {
            "file_sumber": self.pdf_path.name,
            "total_pages": total_pages,
            "total_sections": len(sections),
            "total_subjects_indexed": sum(s["subject_count"] for s in sections),
            "sections": sections,
        }


def clean_line(line: str) -> str:
    return re.sub(r"\s+", " ", line.replace("\u200b", "")).strip()


def clean_text_block(text: str) -> str:
    return text.replace("\r\n", "\n").replace("\r", "\n").replace("\u200b", "")


def slugify(text: str, max_len: int = 80) -> str:
    s = text.lower()
    s = re.sub(r"[^a-z0-9]+", "_", s).strip("_")
    if len(s) <= max_len:
        return s
    cut = s[:max_len]
    if "_" in cut:
        cut = cut.rsplit("_", 1)[0]
    return cut or s[:max_len]


def strip_signature_block(lines: list[tuple[int, str]]) -> list[tuple[int, str]]:
    """Menghapus blok tanda tangan 'KEPALA BADAN / TTD. / TONI TOHARUDIN' di akhir Lampiran."""
    for i, (_, ln) in enumerate(lines):
        if re.match(r"^KEPALA BADAN\b", ln):
            tail = " ".join(l for _, l in lines[i : i + 6])
            if "TONI TOHARUDIN" in tail or "TTD." in tail:
                return lines[:i]
    return lines


def unwrap_paragraphs(lines: list[str]) -> list[str]:
    """Menggabungkan soft line-wrap PDF menjadi paragraf utuh secara hati-hati."""
    paragraphs: list[str] = []
    buf: list[str] = []

    def flush() -> None:
        if buf:
            joined = " ".join(buf)
            joined = re.sub(r"\s+", " ", joined).strip()
            if joined:
                paragraphs.append(joined)
            buf.clear()

    for raw in lines:
        line = clean_line(raw)
        if not line:
            flush()
            continue

        # Bullet standalone (● / •) menjadi pemisah item/paragraf bersih
        if line in ("●", "•"):
            flush()
            continue
        if line.startswith(("● ", "• ")):
            flush()
            line = line[2:].strip()

        if buf:
            prev = buf[-1]
            is_short_sentence_end = prev.endswith((".", "!", "?")) and len(prev) < 50
            is_explicit_para_start = prev.endswith(".") and bool(
                re.match(r"^(Murid dapat|Dengan demikian,|Pada akhir)\b", line)
            )
            if is_short_sentence_end or is_explicit_para_start:
                flush()

        buf.append(line)

    flush()
    return paragraphs


def find_subject(
    toc: dict[str, Any], lampiran_num: int, subject_query: str
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any] | None]:
    """Mencari section, subject target, dan subject berikutnya di TOC."""
    target_section = None
    roman_map = {1: "Lampiran I", 2: "Lampiran II", 3: "Lampiran III", 4: "Lampiran IV", 5: "Lampiran V"}
    expected_code = roman_map.get(lampiran_num)
    for sec in toc["sections"]:
        if sec["lampiran_kode"].lower() == (expected_code or "").lower():
            target_section = sec
            break
    if not target_section:
        raise ValueError(f"Lampiran {lampiran_num} tidak ditemukan dalam TOC.")

    q_norm = re.sub(r"\s+", " ", subject_query.strip().upper())
    candidates: list[tuple[int, int, dict[str, Any]]] = []
    for idx, subj in enumerate(target_section["subjects"]):
        title_up = subj["title"].upper()
        short_up = re.sub(r"^CAPAIAN PEMBELAJARAN\s+", "", title_up).strip()
        if short_up == q_norm or title_up == q_norm:
            candidates.append((0, idx, subj))
        elif re.search(rf"\b{re.escape(q_norm)}\b", short_up):
            candidates.append((1, idx, subj))
        elif q_norm in title_up:
            candidates.append((2, idx, subj))

    if not candidates:
        raise ValueError(
            f"Mata pelajaran '{subject_query}' tidak ditemukan di {target_section['lampiran_kode']}."
        )
    candidates.sort(key=lambda item: (item[0], len(item[2]["title"]), item[1]))
    _, match_idx, chosen = candidates[0]
    next_subj = (
        target_section["subjects"][match_idx + 1]
        if match_idx + 1 < len(target_section["subjects"])
        else None
    )
    return target_section, chosen, next_subj


def _find_heading_index(
    all_lines: list[tuple[int, str]],
    subj: dict[str, Any],
    start_from: int = 0,
    min_page: int | None = None,
    max_page: int | None = None,
) -> int | None:
    """Mencari indeks baris awal judul mapel dengan dukungan wrap hingga 5 baris."""
    code = subj.get("code")
    title = re.sub(r"\s+", " ", subj["title"]).strip()
    title_pat = re.escape(title).replace(r"\ ", r"\s+")

    # Gunakan min/max page jika tersedia agar tidak melompat ke mapel tetangga
    cand_pats: list[re.Pattern[str]] = []
    if code:
        code_pat = re.escape(code)
        cand_pats.append(re.compile(rf"^{code_pat}\.?\s+{title_pat}\b", flags=re.IGNORECASE))
    cand_pats.append(re.compile(rf"^{title_pat}\b", flags=re.IGNORECASE))

    # Toleran terhadap salah ketik kode romawi di bookmark (mis. XXII.3 vs XXXII.3)
    words = title.split()
    if len(words) >= 5:
        head_pat = r"\s+".join(re.escape(w) for w in words[: min(8, len(words))])
        if code:
            cand_pats.append(re.compile(rf"^{re.escape(code)}\.?\s+{head_pat}\b", flags=re.IGNORECASE))
        cand_pats.append(re.compile(rf"^[IVXLCDM]+(?:\.\d+)*\.?\s+{head_pat}\b", flags=re.IGNORECASE))
        cand_pats.append(re.compile(rf"^{head_pat}\b", flags=re.IGNORECASE))
    elif code:
        cand_pats.append(re.compile(rf"^[IVXLCDM]+(?:\.\d+)*\.?\s+{title_pat}\b", flags=re.IGNORECASE))

    n = len(all_lines)
    for pat in cand_pats:
        for i in range(start_from, n):
            pnum, line = all_lines[i]
            if min_page is not None and pnum < min_page:
                continue
            if max_page is not None and pnum > max_page:
                break
            if not line:
                continue
            # Cek baris tunggal lalu window 2..5 baris pada halaman yang sama
            if pat.match(line):
                return i
            window = line
            for k in range(1, 5):
                if i + k >= n or all_lines[i + k][0] != pnum:
                    break
                nxt_ln = all_lines[i + k][1]
                if not nxt_ln:
                    break
                window = f"{window} {nxt_ln}"
                if pat.match(window):
                    return i
    return None


def slice_subject_lines(
    pages: list[dict[str, Any]],
    subject: dict[str, Any],
    next_subject: dict[str, Any] | None,
) -> list[tuple[int, str]]:
    """Memotong baris teks berlabel halaman tepat dari heading mapel hingga sebelum mapel berikutnya."""
    all_lines: list[tuple[int, str]] = []
    for pg in pages:
        pnum = int(pg["page"])
        txt = clean_text_block(pg["text"])
        for line in txt.split("\n"):
            all_lines.append((pnum, clean_line(line)))

    subj_start_p = int(subject["start_page"])
    start_idx = _find_heading_index(
        all_lines,
        subject,
        start_from=0,
        min_page=max(1, subj_start_p - 1),
        max_page=subj_start_p + 1,
    )
    if start_idx is None:
        start_idx = _find_heading_index(all_lines, subject, start_from=0)
    if start_idx is None:
        start_idx = 0

    end_idx = len(all_lines)
    if next_subject is not None:
        next_start_p = int(next_subject["start_page"])
        found_end = _find_heading_index(
            all_lines,
            next_subject,
            start_from=start_idx + 1,
            min_page=max(1, next_start_p - 1),
            max_page=next_start_p + 1,
        )
        if found_end is not None:
            end_idx = found_end

    sliced = all_lines[start_idx:end_idx]
    return strip_signature_block(sliced)


def split_major_sections(
    subject_lines: list[tuple[int, str]]
) -> dict[str, list[tuple[int, str]]]:
    """Memisahkan teks mapel menjadi bagian A (Rasional), B (Tujuan), C (Karakteristik), D (CP)."""
    markers = {
        "A": re.compile(r"^A\.\s+Rasional\b", flags=re.IGNORECASE),
        "B": re.compile(r"^B\.\s+Tujuan\b", flags=re.IGNORECASE),
        "C": re.compile(r"^C\.\s+Karakteristik\b", flags=re.IGNORECASE),
        "D": re.compile(r"^D\.\s+Capaian Pembelajaran\b", flags=re.IGNORECASE),
    }
    positions: dict[str, int] = {}
    for idx, (_, line) in enumerate(subject_lines):
        for key, pat in markers.items():
            if key not in positions and pat.match(line):
                positions[key] = idx

    ordered = sorted(positions.items(), key=lambda kv: kv[1])
    result: dict[str, list[tuple[int, str]]] = {}
    for i, (key, start) in enumerate(ordered):
        end = ordered[i + 1][1] if i + 1 < len(ordered) else len(subject_lines)
        result[key] = subject_lines[start + 1 : end]
    return result


def parse_rasional(lines: list[tuple[int, str]]) -> dict[str, Any]:
    paragraf = unwrap_paragraphs([ln for _, ln in lines])
    return {
        "teks_utuh": "\n\n".join(paragraf),
        "paragraf": paragraf,
    }


def parse_tujuan(lines: list[tuple[int, str]]) -> dict[str, Any]:
    raw_lines = [ln for _, ln in lines if ln]
    intro_lines: list[str] = []
    items: list[tuple[int, list[str]]] = []

    for ln in raw_lines:
        m = re.match(r"^(\d+)\.\s+(.*)$", ln)
        if m:
            items.append((int(m.group(1)), [m.group(2)]))
        elif items:
            items[-1][1].append(ln)
        else:
            intro_lines.append(ln)

    daftar = []
    for num, chunk in items:
        full_desc = re.sub(r"\s+", " ", " ".join(chunk)).strip()
        fokus = None
        m_foc = re.search(r"\(([^()]+)\)\s*[;.]?\s*(?:dan\s*)?[;.]?\s*$", full_desc)
        if m_foc:
            fokus = m_foc.group(1).strip()
        daftar.append(
            {
                "nomor": num,
                "deskripsi": full_desc,
                "fokus_kecakapan": fokus,
            }
        )

    return {
        "pengantar": re.sub(r"\s+", " ", " ".join(intro_lines)).strip(),
        "daftar": daftar,
    }


def _parse_elemen_table(
    lines: list[str], mode: str = "auto", known_elements: list[str] | None = None
) -> tuple[list[dict[str, str]], str]:
    """Mem-parse tabel 'Elemen | Deskripsi' dari teks PDFKit yang rata-kiri."""
    cleaned = [ln for ln in lines if ln and not re.match(r"^Elemen\s+Deskripsi$", ln, re.IGNORECASE)]

    def parse_konten(rows: list[str]) -> list[dict[str, str]]:
        joined = "\n".join(rows)
        pattern = re.compile(
            r"(?:^|\n)([A-Z][^\n]{1,60}(?:\n[a-zA-Z][^\n]{1,40})?)\s+"
            r"(Bidang kajian\s+[\s\S]*?)(?=(?:\n[A-Z][^\n]{1,60}(?:\n[a-zA-Z][^\n]{1,40})?\s+Bidang kajian\b)|\Z)"
        )
        out: list[dict[str, str]] = []
        for m in pattern.finditer(joined):
            el = re.sub(r"\s+", " ", m.group(1)).strip()
            desc = re.sub(r"\s+", " ", m.group(2)).strip()
            out.append({"elemen": el, "deskripsi": desc})
        return out

    def parse_proses(rows: list[str]) -> list[dict[str, str]]:
        joined = re.sub(r"\s+", " ", " ".join(rows)).strip()
        row_start_pat = re.compile(
            r"\b(([A-Z][a-zA-Z]+)(?:\s+(?:dan|[A-Z][a-zA-Z]+)){0,4})\s+(\2\b[^.]*?\bterkait dengan\b)"
        )
        matches = list(row_start_pat.finditer(joined))
        out: list[dict[str, str]] = []
        for idx, m in enumerate(matches):
            el = m.group(1).strip()
            desc_start = m.start(3)
            desc_end = matches[idx + 1].start(1) if idx + 1 < len(matches) else len(joined)
            desc = joined[desc_start:desc_end].strip()
            out.append({"elemen": el, "deskripsi": desc})
        return out

    if mode == "konten":
        res = parse_konten(cleaned)
        if res:
            return res, ""

    if mode == "proses":
        res = parse_proses(cleaned)
        if res:
            return res, ""

    # Mode umum berbasis daftar nama elemen dari Bab D (mengatasi berbagai variasi tabel)
    if known_elements:
        joined = re.sub(r"\s+", " ", " ".join(cleaned)).strip()
        # Urutkan unik sesuai kemunculan pertama di joined menggunakan boundary nama elemen
        unique_names = list(dict.fromkeys(el.strip() for el in known_elements if el.strip()))
        # Cari posisi kemunculan awal tiap nama elemen (case-insensitive, toleran spasi)
        # Hanya ambil kemunculan yang diikuti huruf kapital (awal deskripsi) atau awal tabel
        found_spans: list[tuple[int, int, str]] = []
        used_names: set[str] = set()

        # Coba cocokkan dari nama terpanjang lebih dulu agar tidak tertukar substring
        for name in sorted(unique_names, key=len, reverse=True):
            name_pat = r"\s+".join(re.escape(tok) for tok in name.split())
            # Nama elemen tabel umumnya muncul tepat sebagai frasa diikuti deskripsi (diawali huruf kapital / angka)
            pat = re.compile(
                rf"(?:^|\.\s+|\)\s+)({name_pat})\s+(?=[A-Z0-9])",
                flags=re.IGNORECASE,
            )
            for m in pat.finditer(joined):
                pos = m.start(1)
                end_pos = m.end(1)
                # Pastikan tidak tumpang tindih dengan match lebih panjang
                if any(s <= pos < e or s < end_pos <= e for s, e, _ in found_spans):
                    continue
                if name.lower() not in used_names:
                    used_names.add(name.lower())
                    found_spans.append((pos, end_pos, name))
                    break

        if found_spans:
            found_spans.sort(key=lambda x: x[0])
            prefix_text = joined[: found_spans[0][0]].strip()
            out: list[dict[str, str]] = []
            for idx, (_, end_pos, name) in enumerate(found_spans):
                desc_end = found_spans[idx + 1][0] if idx + 1 < len(found_spans) else len(joined)
                desc = joined[end_pos:desc_end].strip()
                out.append({"elemen": name, "deskripsi": desc})
            return out, prefix_text

    return (
        [{"elemen": "Umum", "deskripsi": re.sub(r"\s+", " ", " ".join(cleaned)).strip()}],
        "",
    )


def parse_karakteristik(
    lines: list[tuple[int, str]], known_elements: list[str] | None = None
) -> dict[str, Any]:
    raw_lines = [ln for _, ln in lines if ln]
    idx_1 = next((i for i, ln in enumerate(raw_lines) if re.match(r"^1\.\s+Elemen\s+konten\b", ln, re.I)), None)
    idx_2 = next((i for i, ln in enumerate(raw_lines) if re.match(r"^2\.\s+Elemen\s+proses\b", ln, re.I)), None)

    if idx_1 is not None and idx_2 is not None and idx_2 > idx_1:
        pengantar = re.sub(r"\s+", " ", " ".join(raw_lines[:idx_1])).strip()
        blok_1 = raw_lines[idx_1:idx_2]
        blok_2 = raw_lines[idx_2:]

        def split_intro_table(blok: list[str]) -> tuple[str, list[str]]:
            tbl_idx = next(
                (i for i, ln in enumerate(blok) if re.match(r"^Elemen\s+Deskripsi$", ln, re.I)),
                None,
            )
            if tbl_idx is not None:
                intro = re.sub(r"\s+", " ", " ".join(blok[:tbl_idx])).strip()
                return intro, blok[tbl_idx + 1 :]
            return "", blok

        intro_1, tbl_1 = split_intro_table(blok_1)
        intro_2, tbl_2 = split_intro_table(blok_2)
        ek, _ = _parse_elemen_table(tbl_1, mode="konten")
        ep, _ = _parse_elemen_table(tbl_2, mode="proses")
        return {
            "pengantar": pengantar,
            "pengantar_elemen_konten": intro_1,
            "elemen_konten": ek,
            "pengantar_elemen_proses": intro_2,
            "elemen_proses": ep,
        }

    tbl_idx = next(
        (i for i, ln in enumerate(raw_lines) if re.match(r"^Elemen\s+Deskripsi$", ln, re.I)),
        None,
    )
    if tbl_idx is not None:
        pengantar = re.sub(r"\s+", " ", " ".join(raw_lines[:tbl_idx])).strip()
        tbl_lines = raw_lines[tbl_idx + 1 :]
        elemen_list, extra_prefix = _parse_elemen_table(
            tbl_lines, mode="auto", known_elements=known_elements
        )
        if extra_prefix:
            pengantar = f"{pengantar} {extra_prefix}".strip()
        return {
            "pengantar": pengantar,
            "elemen": elemen_list,
        }

    # Tanpa tabel Elemen Deskripsi (mis. PAUD)
    paragraf = unwrap_paragraphs(raw_lines)
    return {
        "pengantar": "\n\n".join(paragraf),
        "paragraf": paragraf,
        "elemen": [],
    }


def split_competency_clauses(text: str) -> list[str]:
    """Memecah deskripsi CP menjadi butir kompetensi atomik tanpa memotong isi tanda kurung."""
    clauses: list[str] = []
    buf: list[str] = []
    depth = 0
    i = 0
    n = len(text)

    while i < n:
        ch = text[i]
        if ch == "(":
            depth += 1
            buf.append(ch)
        elif ch == ")":
            depth = max(0, depth - 1)
            buf.append(ch)
        elif depth == 0 and ch == ";":
            clause = "".join(buf).strip()
            if clause:
                clauses.append(clause)
            buf.clear()
        elif depth == 0 and ch == "." and (i + 1 == n or text[i + 1].isspace()):
            clause = "".join(buf).strip()
            if clause:
                clauses.append(clause)
            buf.clear()
        else:
            buf.append(ch)
        i += 1

    tail = "".join(buf).strip()
    if tail:
        clauses.append(tail)

    cleaned_clauses: list[str] = []
    for c in clauses:
        c_clean = re.sub(r"\s+", " ", c).strip()
        c_clean = re.sub(r"^(?:serta|dan)\s+", "", c_clean, flags=re.IGNORECASE).strip()
        if c_clean:
            if not c_clean.endswith((".", "!", "?")):
                c_clean += "."
            cleaned_clauses.append(c_clean)
    return cleaned_clauses


def _infer_single_fase(
    lines: list[tuple[int, str]], subject: dict[str, Any], section: dict[str, Any]
) -> tuple[str, str]:
    head_text = " ".join(ln for _, ln in lines[:12] if ln)
    m = re.search(r"\bFase\s+(Fondasi|[A-F])\b", head_text, flags=re.IGNORECASE)
    lampiran_kode = section.get("lampiran_kode", "")
    code = (subject.get("code") or "").upper()

    if m:
        raw_f = m.group(1)
        fase_label = "Fase Fondasi" if raw_f.lower() == "fondasi" else f"Fase {raw_f.upper()}"
    elif lampiran_kode == "Lampiran I" or code.startswith("XXXII"):
        fase_label = "Fase Fondasi"
    elif lampiran_kode == "Lampiran III" and code.startswith("V."):
        fase_label = "Fase E"
    elif lampiran_kode == "Lampiran III" and (code.startswith("VI.") or code == "IX"):
        fase_label = "Fase F"
    else:
        fase_label = "Fase Umum"

    default_targets = {
        "Fase Fondasi": "Pendidikan Anak Usia Dini / Fase Fondasi",
        "Fase E": "Umumnya untuk Kelas X SMK/MAK/Program Paket C",
        "Fase F": "Umumnya untuk Kelas XI–XII (atau Kelas XIII Program 4 Tahun) SMK/MAK/SMA/MA",
    }
    return fase_label, default_targets.get(fase_label, lampiran_kode)


def _is_wrapped_title_continuation(title_so_far: str, next_ln: str) -> bool:
    """Mendeteksi apakah baris berikutnya adalah lanjutan judul elemen yang terpotong."""
    if not next_ln or len(next_ln) > 55:
        return False
    if next_ln.endswith((".", ";", ":")) or next_ln.startswith(("●", "•")):
        return False
    if re.match(r"^(Murid|Peserta|Siswa|Pada akhir|\d+\.)", next_ln, flags=re.IGNORECASE):
        return False
    # Bila akhir baris sebelumnya menggantung pada kata hubung / koma
    if re.search(r"(?:\b(?:dan|serta|atau|pada|untuk|yang|dari)|,)$", title_so_far.strip(), re.IGNORECASE):
        return True
    # Bila baris berikutnya singkat (1-4 kata) dan seluruh kata bermakna diawali huruf kapital
    words = next_ln.split()
    if 1 <= len(words) <= 4:
        connectors = {"dan", "atau", "serta", "di", "ke", "dari", "pada", "untuk", "dalam", "yang"}
        if all(w[0].isupper() or w.lower() in connectors for w in words):
            # Hindari menyatukan awal kalimat deskripsi seperti "Menerapkan ..."
            if not re.match(r"^(Me|Ber|Di|Ter)[a-z]+", words[0]) or len(words) <= 2:
                return True
    return False


def parse_capaian_pembelajaran(
    lines: list[tuple[int, str]],
    subject: dict[str, Any] | None = None,
    section: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Mem-parse seluruh blok Fase (A-F / Fondasi) beserta elemen CP di bagian D."""
    fase_pat = re.compile(
        r"^(?:\d+\.\s+)?Fase\s+(Fondasi|[A-F])(?:\s*(\(.*)|\s*$)",
        flags=re.IGNORECASE,
    )
    sub_elem_pat = re.compile(r"^(\d+\.\d+)\.\s+(.+)$")
    simple_elem_pat = re.compile(r"^(\d+)\.\s+(.+)$")

    fase_blocks: list[dict[str, Any]] = []
    i = 0
    n = len(lines)

    while i < n:
        pnum, ln = lines[i]
        m = fase_pat.match(ln)
        if m:
            raw_f = m.group(1)
            fase_label = "Fase Fondasi" if raw_f.lower() == "fondasi" else f"Fase {raw_f.upper()}"
            paren_text = (m.group(2) or "").strip()
            if paren_text:
                steps = 0
                while ")" not in paren_text and i + 1 < n and steps < 3:
                    nxt = lines[i + 1][1]
                    if re.match(r"^(Pada akhir|\d+\.\d+\.|\d+\.\s+Fase|Fase\s+)", nxt, re.IGNORECASE):
                        break
                    i += 1
                    steps += 1
                    paren_text += " " + nxt
                target_jenjang = re.sub(r"^\(|\)$", "", re.sub(r"\s+", " ", paren_text)).strip()
            else:
                target_jenjang = ""
            fase_blocks.append(
                {
                    "fase": fase_label,
                    "target_jenjang": target_jenjang,
                    "start_page": pnum,
                    "raw_lines": [],
                }
            )
        elif fase_blocks:
            fase_blocks[-1]["raw_lines"].append((pnum, ln))
        i += 1

    # Fallback fase tunggal (mis. PAUD, SMK V.x/VI.x, Lampiran V XXXII.x)
    if not fase_blocks and lines:
        inferred_fase, inferred_target = _infer_single_fase(
            lines, subject or {}, section or {}
        )
        fase_blocks.append(
            {
                "fase": inferred_fase,
                "target_jenjang": inferred_target,
                "start_page": lines[0][0],
                "raw_lines": list(lines),
            }
        )

    parsed_fases: list[dict[str, Any]] = []
    for fb in fase_blocks:
        raw_lines = fb["raw_lines"]
        has_decimal_elems = any(sub_elem_pat.match(ln) for _, ln in raw_lines)

        pengantar_lines: list[str] = []
        elements: list[dict[str, Any]] = []
        current_el: dict[str, Any] | None = None
        idx = 0
        m_len = len(raw_lines)

        while idx < m_len:
            pnum, ln = raw_lines[idx]
            m_el = sub_elem_pat.match(ln)
            if not m_el and not has_decimal_elems:
                m_simple = simple_elem_pat.match(ln)
                if m_simple:
                    cand_title = m_simple.group(2).strip()
                    if len(cand_title) <= 140 and not cand_title.endswith((".", ";")):
                        m_el = m_simple

            if m_el:
                if current_el is not None:
                    elements.append(current_el)
                el_code = m_el.group(1)
                el_title = m_el.group(2).strip()
                pages_seen = [pnum]
                # Cek apakah judul elemen wrap ke baris berikutnya
                while idx + 1 < m_len and _is_wrapped_title_continuation(
                    el_title, raw_lines[idx + 1][1]
                ):
                    idx += 1
                    p_next, ln_next = raw_lines[idx]
                    if p_next not in pages_seen:
                        pages_seen.append(p_next)
                    el_title = f"{el_title} {ln_next}".strip()

                current_el = {
                    "kode": el_code,
                    "elemen": re.sub(r"\s+", " ", el_title).strip(),
                    "pages": pages_seen,
                    "body_lines": [],
                }
            elif current_el is not None:
                if pnum not in current_el["pages"]:
                    current_el["pages"].append(pnum)
                current_el["body_lines"].append(ln)
            elif ln:
                pengantar_lines.append(ln)
            idx += 1

        if current_el is not None:
            elements.append(current_el)

        formatted_elements = []
        all_pages: list[int] = [fb["start_page"]]
        for el in elements:
            all_pages.extend(el["pages"])
            paragraf = unwrap_paragraphs(el["body_lines"])
            deskripsi_utuh = "\n\n".join(paragraf)
            butir = split_competency_clauses(re.sub(r"\s+", " ", deskripsi_utuh))
            formatted_elements.append(
                {
                    "kode": el["kode"],
                    "elemen": el["elemen"],
                    "halaman": sorted(set(el["pages"])),
                    "deskripsi_utuh": deskripsi_utuh,
                    "butir_kompetensi": butir,
                }
            )

        target_jenjang = fb["target_jenjang"]
        if not target_jenjang and section:
            target_jenjang = LAMPIRAN_LABELS.get(section.get("lampiran_kode", ""), "")

        parsed_fases.append(
            {
                "fase": fb["fase"],
                "target_jenjang": target_jenjang,
                "halaman_fase": [min(all_pages), max(all_pages)],
                "pengantar": re.sub(r"\s+", " ", " ".join(pengantar_lines)).strip(),
                "elemen": formatted_elements,
            }
        )

    return parsed_fases


def extract_sentences_matching(text: str, keyword: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", re.sub(r"\s+", " ", text).strip())
    kw = keyword.lower()
    return [s.strip() for s in sentences if kw in s.lower()]


def detect_kko(text: str) -> list[str]:
    lower = text.lower()
    found: list[tuple[int, str]] = []
    for kko in ALL_KKO_ORDERED:
        m = re.search(rf"\b{re.escape(kko)}\b", lower)
        if m:
            found.append((m.start(), kko))
    found.sort(key=lambda item: item[0])
    seen: set[str] = set()
    ordered: list[str] = []
    for _, kko in found:
        if kko not in seen:
            seen.add(kko)
            ordered.append(kko)
    return ordered


def map_deep_learning_experience(butir_list: list[str]) -> dict[str, list[str]]:
    """Memetakan setiap butir kompetensi ke pengalaman belajar Pembelajaran Mendalam."""
    memahami: list[str] = []
    mengaplikasi: list[str] = []
    merefleksi: list[str] = []

    for butir in butir_list:
        low = butir.lower()
        matched_any = False
        if any(re.search(rf"\b{re.escape(k)}\b", low) for k in KKO_MEMAHAMI):
            memahami.append(butir)
            matched_any = True
        if any(re.search(rf"\b{re.escape(k)}\b", low) for k in KKO_MENGAPLIKASI):
            mengaplikasi.append(butir)
            matched_any = True
        if any(re.search(rf"\b{re.escape(k)}\b", low) for k in KKO_MEREFLEKSI):
            merefleksi.append(butir)
            matched_any = True
        if not matched_any:
            memahami.append(butir)

    return {
        "memahami": memahami,
        "mengaplikasi": mengaplikasi,
        "merefleksi": merefleksi,
    }


def recommend_assessments(deskripsi: str) -> list[str]:
    low = deskripsi.lower()
    recs: list[str] = []
    if any(
        w in low
        for w in [
            "membuat",
            "mengumpulkan",
            "mengambil sampel",
            "menyajikan",
            "diagram",
            "jaring-jaring",
            "transformasi",
            "mempraktikkan",
            "memproduksi",
            "merancang",
            "menyimulasikan",
        ]
    ):
        recs.append("Unjuk Kerja / Proyek (pembuatan representasi, diagram, produk, atau praktik)")
    if any(
        w in low
        for w in [
            "menunjukkan kebenaran",
            "menyelidiki",
            "menjelaskan",
            "memprediksi",
            "menggeneralisasi",
            "menafsirkan",
            "membedakan",
            "menganalisis",
            "mengevaluasi",
            "merefleksikan",
        ]
    ):
        recs.append("Uraian Penalaran & Pembuktian / Tugas Investigasi")
    if any(
        w in low
        for w in [
            "menyelesaikan",
            "menerapkan",
            "menentukan",
            "estimasi",
            "perkiraan",
            "literasi finansial",
            "menghitung",
        ]
    ):
        recs.append("Tes Tertulis Pemecahan Masalah Kontekstual")
    recs.append("Asesmen Formatif (observasi proses berpikir & umpan balik berkala)")
    return recs


def _clean_subject_display_name(raw_title: str) -> str:
    name = re.sub(r"^CAPAIAN PEMBELAJARAN\s+", "", raw_title, flags=re.IGNORECASE).strip()
    # Pertahankan singkatan umum agar tidak berubah menjadi Title Case aneh
    acronyms = {"PAUD", "IPA", "IPS", "IPAS", "SMK/MAK", "SMP/MTS", "SD/MI", "SMA/MA", "KA", "K3LH", "PKL", "TIK", "POMSK", "PKPBI", "ABK", "TKLB", "SDLB", "SMPLB", "SMALB"}
    words = name.split()
    out: list[str] = []
    for w in words:
        w_up = w.upper().strip("(),")
        if w_up in acronyms or w.startswith("(") and w_up in acronyms:
            out.append(w.upper())
        elif w.lower() in {"dan", "atau", "serta", "pada", "di", "ke", "dari", "untuk", "dengan", "yang", "dalam"} and out:
            out.append(w.lower())
        else:
            out.append(w.capitalize())
    return " ".join(out)


def build_modular_payloads(
    pdf_path: Path,
    section: dict[str, Any],
    subject: dict[str, Any],
    subject_lines: list[tuple[int, str]],
    target_fase: str | None = None,
) -> list[dict[str, Any]]:
    """Mem-parse satu mata pelajaran dan mengembalikan daftar JSON modular per fase (atau fase target)."""
    parts = split_major_sections(subject_lines)
    rasional = parse_rasional(parts.get("A", []))
    tujuan = parse_tujuan(parts.get("B", []))
    all_fases = parse_capaian_pembelajaran(parts.get("D", []), subject=subject, section=section)
    known_elements = [el["elemen"] for f in all_fases for el in f["elemen"]]
    karakteristik = parse_karakteristik(parts.get("C", []), known_elements=known_elements)

    if target_fase is not None:
        fase_norm = f"Fase {target_fase.strip().upper()}" if len(target_fase.strip()) == 1 else target_fase.strip()
        selected_fases = [f for f in all_fases if f["fase"].lower() == fase_norm.lower()]
        if not selected_fases:
            avail = [f["fase"] for f in all_fases]
            raise ValueError(f"{fase_norm} tidak ditemukan. Fase tersedia: {avail}")
    else:
        selected_fases = all_fases

    full_subject_text = "\n".join(ln for _, ln in subject_lines if ln)
    pm_mentions = extract_sentences_matching(full_subject_text, "pembelajaran mendalam")

    profil_sentences = extract_sentences_matching(full_subject_text, "profil lulusan")
    profil_scope = " ".join(profil_sentences).lower() if profil_sentences else rasional["teks_utuh"].lower()
    dimensi_found = [
        name for name, keywords in OFFICIAL_DIMENSIONS_8 if any(kw in profil_scope for kw in keywords)
    ]

    disposisi_dan_koneksi = [
        item
        for item in tujuan["daftar"]
        if item.get("fokus_kecakapan") in ("koneksi matematis", "disposisi matematis")
        or any(
            kw in item["deskripsi"].lower()
            for kw in ["kehidupan", "sikap", "rasa ingin tahu", "mandiri", "kreatif", "berakhlak", "refleksi", "konteks"]
        )
    ]

    text_no_header = re.sub(
        r"Badan Standar,\s*Kurikulum,\s*dan Asesmen Pendidikan",
        "",
        full_subject_text,
        flags=re.IGNORECASE,
    )
    asesmen_mentions = extract_sentences_matching(text_no_header, "asesmen")

    subject_display = _clean_subject_display_name(subject["title"])
    subject_pages = [p for p, _ in subject_lines] or [subject["start_page"], subject["end_page"]]
    elemen_proses_list = karakteristik.get("elemen_proses", [])
    elemen_karakteristik_list = karakteristik.get("elemen", karakteristik.get("elemen_konten", []))
    lampiran_kode = section["lampiran_kode"]

    is_matematika = "MATEMATIKA" in subject["title"].upper() and not "TINGKAT LANJUT" in subject["title"].upper()
    if is_matematika:
        prinsip_pm = {
            "berkesadaran": {
                "jangkar_pdf": "Disposisi matematis (rasa ingin tahu, sabar, mandiri, tekun, terbuka, tangguh, ulet, percaya diri) & refleksi proses berpikir.",
                "fokus_mapel": [d["deskripsi"] for d in disposisi_dan_koneksi if d.get("fokus_kecakapan") == "disposisi matematis"],
            },
            "bermakna": {
                "jangkar_pdf": "Koneksi matematis lintas bidang kajian, lintas bidang ilmu, dan konteks kehidupan nyata (termasuk literasi finansial & interpretasi data).",
                "fokus_mapel": [d["deskripsi"] for d in disposisi_dan_koneksi if d.get("fokus_kecakapan") == "koneksi matematis"],
            },
            "menggembirakan": {
                "jangkar_pdf": "Eksplorasi pola, visualisasi benda konkret/jaring-jaring/transformasi, serta pemecahan masalah menantang yang membangun sikap positif terhadap matematika.",
                "fokus_elemen_proses": [ep["elemen"] for ep in elemen_proses_list],
            },
        }
    else:
        prinsip_pm = {
            "berkesadaran": {
                "jangkar_pdf": "Kesiapan diri, kesadaran belajar, refleksi sikap, dan penguatan karakter pada dimensi profil lulusan.",
                "fokus_mapel": [
                    d["deskripsi"]
                    for d in disposisi_dan_koneksi
                    if any(w in d["deskripsi"].lower() for w in ["sikap", "mandiri", "rasa ingin tahu", "refleksi", "kesadaran"])
                ][:3],
            },
            "bermakna": {
                "jangkar_pdf": f"Keterkaitan konsep {subject_display} dengan konteks kehidupan nyata, lingkungan sosial, dan lintas disiplin ilmu.",
                "fokus_mapel": [
                    d["deskripsi"]
                    for d in disposisi_dan_koneksi
                    if any(w in d["deskripsi"].lower() for w in ["kehidupan", "konteks", "masyarakat", "nyata", "lingkungan"])
                ][:3],
            },
            "menggembirakan": {
                "jangkar_pdf": f"Pengalaman belajar aktif, eksploratif, dan kolaboratif sesuai karakteristik elemen {subject_display}.",
                "fokus_elemen": [el["elemen"] for el in (elemen_proses_list or elemen_karakteristik_list) if el.get("elemen") != "Umum"],
            },
        }

    if asesmen_mentions:
        catatan_asesmen = (
            f"KepKa BSKAP Nomor 046/H/KR/2025 {lampiran_kode} memuat rujukan eksplisit tentang asesmen pada bagian ini "
            f"(lihat 'sumber_eksplisit_pdf'). Indikator ketercapaian per elemen di bawah tetap dipetakan secara deterministik "
            "dari Kata Kerja Operasional (KKO) dan butir kompetensi resmi pada dokumen CP."
        )
    else:
        catatan_asesmen = (
            f"KepKa BSKAP Nomor 046/H/KR/2025 {lampiran_kode} hanya menetapkan Capaian Pembelajaran "
            "(Rasional, Tujuan, Karakteristik, dan CP per Fase) dan tidak memuat bab Asesmen tersendiri. "
            "Oleh karena itu, indikator dan bentuk asesmen di bawah diturunkan secara deterministik "
            "dari Kata Kerja Operasional (KKO) dan butir kompetensi resmi pada dokumen CP."
        )

    payloads: list[dict[str, Any]] = []
    for selected_fase in selected_fases:
        pemetaan_pm_elemen = []
        pemetaan_asesmen_elemen = []

        for el in selected_fase["elemen"]:
            pengalaman = map_deep_learning_experience(el["butir_kompetensi"])
            pemetaan_pm_elemen.append(
                {
                    "kode_elemen": el["kode"],
                    "elemen": el["elemen"],
                    "pengalaman_belajar": pengalaman,
                }
            )
            kko = detect_kko(el["deskripsi_utuh"])
            pemetaan_asesmen_elemen.append(
                {
                    "kode_elemen": el["kode"],
                    "elemen": el["elemen"],
                    "kata_kerja_operasional": kko,
                    "indikator_ketercapaian": el["butir_kompetensi"],
                    "rekomendasi_bentuk_asesmen": recommend_assessments(el["deskripsi_utuh"]),
                }
            )

        payloads.append(
            {
                "metadata": {
                    "dokumen": "Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025",
                    "tanggal_penetapan": "2025-07-16",
                    "mencabut": "Keputusan Kepala BSKAP Nomor 32/H/KR/2024",
                    "file_sumber": pdf_path.name,
                    "lampiran": f"{lampiran_kode} - {section['lampiran_nama']}",
                    "kode_mapel": subject.get("code"),
                    "mata_pelajaran": subject_display,
                    "fase": selected_fase["fase"],
                    "target_jenjang": selected_fase["target_jenjang"],
                    "halaman_mapel": [min(subject_pages), max(subject_pages)],
                    "halaman_fase": selected_fase["halaman_fase"],
                    "fase_tersedia_di_mapel": [f["fase"] for f in all_fases],
                    "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
                },
                "cp": {
                    "rasional": rasional,
                    "tujuan": tujuan,
                    "karakteristik": karakteristik,
                    "capaian_pembelajaran_fase": {
                        "fase": selected_fase["fase"],
                        "target_jenjang": selected_fase["target_jenjang"],
                        "pengantar": selected_fase["pengantar"],
                        "elemen": selected_fase["elemen"],
                    },
                },
                "pembelajaran_mendalam": {
                    "sumber_eksplisit_pdf": {
                        "penyebutan_harfiah_pembelajaran_mendalam": pm_mentions,
                        "catatan_eksplisit": (
                            "Frasa harfiah 'pembelajaran mendalam' ditemukan pada teks mapel ini."
                            if pm_mentions
                            else "Frasa harfiah 'pembelajaran mendalam' tidak muncul pada bab mapel ini, "
                            "namun landasannya termuat eksplisit melalui Delapan Dimensi Profil Lulusan (Rasional), "
                            "Elemen/Karakteristik, serta Tujuan pembelajaran."
                        ),
                        "dimensi_profil_lulusan": {
                            "tersebut_eksplisit": dimensi_found,
                            "kutipan_sumber": profil_sentences,
                        },
                        "elemen_proses_pendukung": elemen_proses_list,
                        "disposisi_dan_koneksi_kontekstual": disposisi_dan_koneksi,
                    },
                    "kerangka_prompt_pembelajaran_mendalam": {
                        "sifat": "turunan_deterministik_dari_cp_untuk_peracik_prompt",
                        "prinsip_pm": prinsip_pm,
                        "pemetaan_pengalaman_belajar_per_elemen": pemetaan_pm_elemen,
                    },
                },
                "asesmen": {
                    "catatan_sumber": catatan_asesmen,
                    "sumber_eksplisit_pdf": asesmen_mentions,
                    "pemetaan_asesmen_per_elemen": {
                        "sifat": "turunan_deterministik_dari_cp",
                        "daftar": pemetaan_asesmen_elemen,
                    },
                },
            }
        )

    return payloads


def _build_reference_doc(
    pdf_path: Path,
    section: dict[str, Any],
    subject: dict[str, Any],
    subject_lines: list[tuple[int, str]],
) -> dict[str, Any]:
    """Menyimpan ketentuan umum / mapel pilihan non-CP (mis. Lampiran III I. UMUM & VIII)."""
    paragraf = unwrap_paragraphs([ln for _, ln in subject_lines])
    pages = [p for p, _ in subject_lines] or [subject["start_page"], subject["end_page"]]
    return {
        "metadata": {
            "dokumen": "Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025",
            "tanggal_penetapan": "2025-07-16",
            "file_sumber": pdf_path.name,
            "lampiran": f"{section['lampiran_kode']} - {section['lampiran_nama']}",
            "kode_bagian": subject.get("code"),
            "judul": subject["title"],
            "jenis": "ketentuan_rujukan_lintas_lampiran",
            "halaman": [min(pages), max(pages)],
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        },
        "teks_utuh": "\n\n".join(paragraf),
        "paragraf": paragraf,
    }


def extract_all(reader: PDFKitReader, pdf_path: Path, toc: dict[str, Any], out_dir: Path) -> dict[str, Any]:
    """Mengekstrak seluruh Lampiran I–V ke /data/bskap-2025/ serta menyusun index.json."""
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"[INFO] Mengekstrak teks {toc['total_pages']} halaman PDF melalui Apple PDFKit...")
    page_map = reader.extract_all_pages(toc["total_pages"], chunk_size=300)
    print(f"[OK] Teks {len(page_map)} halaman berhasil dimuat ke memori.")

    jenjang_menu: list[dict[str, Any]] = []
    warnings: list[dict[str, Any]] = []
    failures: list[dict[str, Any]] = []
    total_files_written = 0
    total_cp_subjects = 0

    for sec in toc["sections"]:
        lk = sec["lampiran_kode"]
        if lk == "SK":
            continue

        folder_name = LAMPIRAN_FOLDERS.get(lk, slugify(lk))
        sec_dir = out_dir / folder_name
        sec_dir.mkdir(parents=True, exist_ok=True)

        # Catatan lintas lampiran (khusus Lampiran III & IV yang merujuk Lampiran II)
        catatan_lintas = None
        if lk == "Lampiran III":
            catatan_lintas = (
                "Mata pelajaran umum SMK/MAK (Agama, Pendidikan Pancasila, Bahasa Indonesia, Matematika, "
                "PJOK, Seni Musik/Rupa/Teater/Tari, Bahasa Inggris, Informatika) mengacu pada Lampiran II."
            )
        elif lk == "Lampiran IV":
            catatan_lintas = (
                "Mata pelajaran kelompok umum Program Paket A, Paket B, dan Paket C mengacu pada "
                "Capaian Pembelajaran SD/MI, SMP/MTs, dan SMA/MA di Lampiran II."
            )

        ketentuan_tambahan: list[dict[str, Any]] = []
        subjects_menu: list[dict[str, Any]] = []
        fases_in_lampiran: set[str] = set()
        used_filenames: set[str] = set()

        for idx, subj in enumerate(sec["subjects"]):
            next_subj = sec["subjects"][idx + 1] if idx + 1 < len(sec["subjects"]) else None
            start_p = int(subj["start_page"])
            end_p = int(next_subj["start_page"]) if next_subj else int(sec["end_page"])
            pages = [{"page": p, "text": page_map.get(p, "")} for p in range(start_p, end_p + 1)]
            subject_lines = slice_subject_lines(pages, subj, next_subj)

            # Deteksi 2 bagian rujukan non-CP di Lampiran III (I. UMUM & VIII. MAPEL PILIHAN)
            has_abcd = any(
                re.match(r"^[A-D]\.\s+(Rasional|Tujuan|Karakteristik|Capaian Pembelajaran)\b", ln, re.I)
                for _, ln in subject_lines
            )
            if not has_abcd and lk == "Lampiran III" and subj.get("code") in ("I", "VIII"):
                ref_doc = _build_reference_doc(pdf_path, sec, subj, subject_lines)
                fname = "ketentuan_umum.json" if subj.get("code") == "I" else "ketentuan_mapel_pilihan.json"
                ref_path = sec_dir / fname
                ref_path.write_text(json.dumps(ref_doc, ensure_ascii=False, indent=2), encoding="utf-8")
                total_files_written += 1
                ketentuan_tambahan.append(
                    {
                        "kode": subj.get("code"),
                        "judul": subj["title"],
                        "halaman": ref_doc["metadata"]["halaman"],
                        "file_path": f"{folder_name}/{fname}",
                    }
                )
                continue

            total_cp_subjects += 1
            try:
                payloads = build_modular_payloads(pdf_path, sec, subj, subject_lines, target_fase=None)
                if not payloads:
                    raise ValueError("Tidak ada fase yang terdeteksi di bagian D.")

                subj_display = payloads[0]["metadata"]["mata_pelajaran"]
                subj_slug = slugify(subj_display, max_len=72)
                code_slug = slugify(subj.get("code") or f"s{idx+1}", max_len=16)

                fase_entries: list[dict[str, Any]] = []
                for p in payloads:
                    fase_label = p["metadata"]["fase"]
                    fases_in_lampiran.add(fase_label)
                    fase_slug = slugify(fase_label, max_len=24)
                    fname = f"{subj_slug}_{fase_slug}.json"
                    if fname in used_filenames:
                        fname = f"{code_slug}_{subj_slug}_{fase_slug}.json"
                    used_filenames.add(fname)

                    fpath = sec_dir / fname
                    fpath.write_text(json.dumps(p, ensure_ascii=False, indent=2), encoding="utf-8")
                    total_files_written += 1

                    elems = p["cp"]["capaian_pembelajaran_fase"]["elemen"]
                    if not elems:
                        warnings.append(
                            {
                                "lampiran": lk,
                                "kode_mapel": subj.get("code"),
                                "mata_pelajaran": subj_display,
                                "fase": fase_label,
                                "file_path": f"{folder_name}/{fname}",
                                "pesan": "Daftar elemen CP kosong (0 elemen).",
                            }
                        )

                    fase_entries.append(
                        {
                            "fase": fase_label,
                            "target_jenjang": p["metadata"]["target_jenjang"],
                            "halaman_fase": p["metadata"]["halaman_fase"],
                            "jumlah_elemen": len(elems),
                            "elemen": [{"kode": e["kode"], "elemen": e["elemen"]} for e in elems],
                            "file_path": f"{folder_name}/{fname}",
                        }
                    )

                subjects_menu.append(
                    {
                        "kode_mapel": subj.get("code"),
                        "nama": subj_display,
                        "judul_resmi": subj["title"],
                        "slug": subj_slug,
                        "halaman_mapel": payloads[0]["metadata"]["halaman_mapel"],
                        "fase_list": fase_entries,
                    }
                )
            except Exception as exc:
                failures.append(
                    {
                        "lampiran": lk,
                        "kode_mapel": subj.get("code"),
                        "judul": subj["title"],
                        "halaman_toc": [subj["start_page"], subj["end_page"]],
                        "error": str(exc),
                    }
                )

        jenjang_menu.append(
            {
                "lampiran_kode": lk,
                "label": LAMPIRAN_LABELS.get(lk, sec["lampiran_nama"]),
                "lampiran_nama_resmi": sec["lampiran_nama"],
                "folder": folder_name,
                "halaman_lampiran": [sec["start_page"], sec["end_page"]],
                "jumlah_mapel_cp": len(subjects_menu),
                "jumlah_kombinasi_mapel_fase": sum(len(m["fase_list"]) for m in subjects_menu),
                "fase_tersedia": sorted(fases_in_lampiran),
                "catatan_lintas_lampiran": catatan_lintas,
                "ketentuan_tambahan": ketentuan_tambahan,
                "mata_pelajaran": subjects_menu,
            }
        )

    index_doc = {
        "metadata": {
            "dokumen": "Keputusan Kepala BSKAP Kemendikdasmen Nomor 046/H/KR/2025",
            "tanggal_penetapan": "2025-07-16",
            "mencabut": "Keputusan Kepala BSKAP Nomor 32/H/KR/2024",
            "file_sumber": pdf_path.name,
            "total_halaman_pdf": toc["total_pages"],
            "total_entri_toc": toc["total_subjects_indexed"],
            "total_mapel_cp": total_cp_subjects,
            "total_kombinasi_mapel_fase": sum(j["jumlah_kombinasi_mapel_fase"] for j in jenjang_menu),
            "total_file_json_dihasilkan": total_files_written,
            "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        },
        "jenjang_menu": jenjang_menu,
        "ringkasan_ekstraksi": {
            "total_gagal": len(failures),
            "total_peringatan_elemen_kosong": len(warnings),
            "daftar_gagal": failures,
            "daftar_peringatan": warnings,
        },
    }

    index_path = out_dir / "index.json"
    index_path.write_text(json.dumps(index_doc, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"[OK] Batch selesai -> {out_dir}/ | "
        f"Mapel CP: {total_cp_subjects}, File JSON: {total_files_written}, "
        f"Gagal: {len(failures)}, Peringatan: {len(warnings)}"
    )
    return index_doc


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Ekstraktor modular KepKa BSKAP 046/2025 PDF ke JSON."
    )
    parser.add_argument(
        "--pdf",
        default="KepKaBSKAP-046_2025-ttg-CP.pdf",
        help="Path ke file PDF BSKAP 2025.",
    )
    parser.add_argument(
        "--inspect-toc",
        action="store_true",
        help="Ekspor struktur daftar isi (TOC) lengkap ke file JSON.",
    )
    parser.add_argument(
        "--out-toc",
        default="output/toc_bskap_2025.json",
        help="Path output JSON TOC (default: output/toc_bskap_2025.json).",
    )
    parser.add_argument(
        "--extract-all",
        action="store_true",
        help="Ekstrak seluruh Lampiran I-V ke folder modular + index.json.",
    )
    parser.add_argument(
        "--out-dir",
        default="data/bskap-2025",
        help="Folder output untuk --extract-all (default: data/bskap-2025).",
    )
    parser.add_argument(
        "--lampiran",
        type=int,
        default=2,
        help="Nomor Lampiran (1-5, default: 2 untuk SD/SMP/SMA).",
    )
    parser.add_argument(
        "--subject",
        default=None,
        help="Nama mata pelajaran target (mis. 'MATEMATIKA').",
    )
    parser.add_argument(
        "--fase",
        default="D",
        help="Fase target (A-F atau Fondasi, default: D).",
    )
    parser.add_argument(
        "--out",
        default=None,
        help="Path output JSON hasil bedah mata pelajaran tunggal.",
    )

    args = parser.parse_args()
    pdf_path = Path(args.pdf)
    reader = PDFKitReader(pdf_path)

    toc = reader.get_toc()
    if args.inspect_toc:
        out_toc = Path(args.out_toc)
        out_toc.parent.mkdir(parents=True, exist_ok=True)
        out_toc.write_text(json.dumps(toc, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"[OK] TOC diekspor ke {out_toc} ({toc['total_pages']} halaman, {toc['total_subjects_indexed']} entri)")

    if args.extract_all:
        extract_all(reader, pdf_path, toc, Path(args.out_dir))

    if args.subject:
        section, subject, next_subject = find_subject(toc, args.lampiran, args.subject)
        start_p = int(subject["start_page"])
        end_p = int(next_subject["start_page"]) if next_subject else int(section["end_page"])
        pages = reader.extract_pages(start_p, end_p)
        subject_lines = slice_subject_lines(pages, subject, next_subject)
        payloads = build_modular_payloads(pdf_path, section, subject, subject_lines, args.fase)
        modular_data = payloads[0]

        out_path = Path(
            args.out
            or f"output/{re.sub(r'[^a-z0-9]+', '_', args.subject.lower()).strip('_')}_fase_{args.fase.lower()}.json"
        )
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(
            json.dumps(modular_data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        print(f"[OK] Hasil bedah '{modular_data['metadata']['mata_pelajaran']} {modular_data['metadata']['fase']}' disimpan ke {out_path}")

    if not args.inspect_toc and not args.extract_all and not args.subject:
        parser.print_help()
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
