export interface DirectChapterCue {
  id: number;
  title: string;
  start: number;
  end: number;
}

export function isDirectVideoUrl(url: string, explicitType?: string): boolean {
  const mode = (explicitType || "").trim().toLowerCase();
  if (mode === "video" || mode === "direct" || mode.startsWith("video/")) return true;
  if (mode === "hls" || mode === "application/vnd.apple.mpegurl" || mode === "application/x-mpegurl") return false;
  const clean = (url || "").trim().toLowerCase();
  if (!clean) return false;
  if (clean.startsWith("blob:") || clean.startsWith("data:video/")) return true;
  const noHash = clean.split("#")[0].split("?")[0];
  if (/\.(m3u8|bin)$/i.test(noHash)) return false;
  return /\.(mp4|m4v|webm|mkv|mov|ogv|ogg)$/i.test(noHash);
}

export function inferMediaMimeType(url: string, explicitType?: string): string {
  const t = (explicitType || "").trim().toLowerCase();
  if (t.includes("/")) return t;
  const noHash = (url || "").trim().toLowerCase().split("#")[0].split("?")[0];
  if (noHash.endsWith(".m3u8")) return "application/x-mpegurl";
  if (noHash.endsWith(".webm")) return "video/webm";
  if (noHash.endsWith(".ogv") || noHash.endsWith(".ogg")) return "video/ogg";
  if (noHash.endsWith(".mov")) return "video/quicktime";
  if (noHash.endsWith(".mkv")) return "video/x-matroska";
  return "video/mp4";
}

function parseSingleTimestamp(raw: string): number {
  const s = raw.trim().replace(",", ".");
  if (!s) return NaN;
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const parts = s.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return NaN;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return NaN;
}

export function parseTimeRangeAttr(raw: string | null | undefined): { start: number; end: number } | undefined {
  if (!raw) return undefined;
  const m = raw.trim().match(/^([^,-]+)[,-]([^,-]+)$/);
  if (!m) return undefined;
  const start = parseSingleTimestamp(m[1]);
  const end = parseSingleTimestamp(m[2]);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return undefined;
  return { start, end };
}

export function parseChaptersVtt(vtt: string): DirectChapterCue[] {
  const lines = vtt.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const out: DirectChapterCue[] = [];
  const timeRe = /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/;
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(timeRe);
    if (m) {
      const start = parseSingleTimestamp(m[1]);
      const end = parseSingleTimestamp(m[2]);
      const textLines: string[] = [];
      i++;
      while (i < lines.length && lines[i].trim() !== "") {
        textLines.push(lines[i].trim());
        i++;
      }
      const title = textLines.join(" ").trim();
      if (Number.isFinite(start) && Number.isFinite(end) && end > start && title) {
        out.push({ id: out.length, title, start, end });
      }
    }
    i++;
  }
  return out;
}
