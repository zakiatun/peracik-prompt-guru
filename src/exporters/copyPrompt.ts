/**
 * Utilitas salin prompt ke Clipboard beserta fallback textarea aman
 * dan estimasi jumlah karakter/token (Milestone M5–M7, AGENT.md 4.3).
 */

export interface PromptCopyStats {
  copied: boolean;
  chars: number;
  estimatedTokens: number;
}

export function estimatePromptStats(text: string): { chars: number; estimatedTokens: number } {
  const chars = text.length;
  const estimatedTokens = chars === 0 ? 0 : Math.ceil(chars / 4);
  return { chars, estimatedTokens };
}

export async function copyPromptText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function") {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Lanjut ke fallback textarea di bawah bila konteks browser membatasi Clipboard API
  }

  try {
    if (typeof document !== "undefined" && document.body) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "true");
      area.style.position = "fixed";
      area.style.top = "-9999px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(area);
      return ok;
    }
  } catch {
    return false;
  }

  return false;
}

export async function copyPromptWithStats(text: string): Promise<PromptCopyStats> {
  const { chars, estimatedTokens } = estimatePromptStats(text);
  const copied = await copyPromptText(text);
  return { copied, chars, estimatedTokens };
}

/** Teks notifikasi singkat sesuai DESIGN.md 7.2 (karakter + estimasi token). */
export function formatCopyNotice(stats: PromptCopyStats, label = "Prompt"): string {
  const chars = stats.chars.toLocaleString("id-ID");
  const tokens = stats.estimatedTokens.toLocaleString("id-ID");
  return stats.copied
    ? `${label} tersalin ke Clipboard (${chars} karakter • ~${tokens} token)`
    : `Gagal menyalin otomatis — salin manual dari kotak ${label} (${chars} karakter • ~${tokens} token)`;
}
