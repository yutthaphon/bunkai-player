import Hls from "hls.js";
import {
  decodeSubtitleBytes,
  parseAssDocument,
  parseSrtOrVttCues,
  renderActiveAssCues,
  type AssRenderedSpan,
  type ParsedAss,
  type SubtitleCueSimple,
} from "./ass";
import { ICONS } from "./icons";
import { createBunkaiHlsLoader, installMseHookGuard, isMseTampered } from "./stealth";

// Layer 4: Lock native MediaSource / SourceBuffer.appendBuffer immediately on script boot
installMseHookGuard();

// @ts-ignore injected at build time
import PLAYER_CSS from "./bunkai-player.css" with { type: "text" };

export interface BunkaiChapter {
  id: number;
  title: string;
  start: number;
  end: number;
}

export interface BunkaiFontMeta {
  file_name: string;
  family: string;
  uri: string;
  mime_type: string;
}

export interface BunkaiLogoOverlay {
  uri: string;
  position: "top-left" | "top-right" | "bottom-left" | "bottom-right" | string;
  opacity?: number;
  size_px?: number;
  href?: string;
}

export interface BunkaiPgsCue {
  start: number;
  end: number;
  x: number;
  y: number;
  w: number;
  h: number;
  uri: string;
}

export interface BunkaiPgsManifest {
  format: string;
  canvas_width: number;
  canvas_height: number;
  cues: BunkaiPgsCue[];
}

export interface BunkaiCatalogEntry {
  prefix: string;
  title: string;
  duration: number;
  video_codec?: string;
  resolutions?: string[];
  audio_count?: number;
  subtitle_count?: number;
  master_key: string;
  metadata_key?: string;
  poster_key?: string;
}

export interface BunkaiMetadata {
  title: string;
  duration: number;
  fps?: number;
  video_codec: string;
  encoder_used: string;
  segment_duration: number;
  resolutions: {
    id: string;
    label: string;
    width: number;
    height: number;
    bitrate_kbps: number;
    codec: string;
    playlist: string;
  }[];
  audio_tracks: {
    id: string;
    name: string;
    language: string;
    codec: string;
    channels: number;
    bitrate_kbps: number;
    is_default: boolean;
    playlist: string;
  }[];
  subtitle_tracks: {
    id: string;
    name: string;
    language: string;
    format: string;
    is_default: boolean;
    is_forced: boolean;
    uri: string;
    playlist: string;
    ass_uri?: string;
    pgs_uri?: string;
  }[];
  chapters: BunkaiChapter[];
  skip_intro?: { start: number; end: number };
  skip_outro?: { start: number; end: number };
  thumbnails_vtt?: string;
  fonts?: BunkaiFontMeta[];
  encrypted_aes128?: boolean;
  stealth_mode?: boolean;
  dynamic_stealth_v2?: boolean;
  poster?: string;
  logo_overlay?: BunkaiLogoOverlay;
  forensic_watermark?: string;
}

export interface BunkaiPlayerOptions {
  src: string;
  metadataUrl?: string;
  autoplay?: boolean;
  muted?: boolean;
  start?: number;
  poster?: string;
  accent?: string;
  fill?: boolean;
  authToken?: string;
  authHeader?: string;
  withCredentials?: boolean;
  keyGateway?: string;
  gatewayToken?: string;
  epKey?: string;
  streamPrefix?: string;
  logoSrc?: string;
  logoPosition?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
  logoOpacity?: number;
  logoSize?: number;
  logoHref?: string;
  logoOverlay?: BunkaiLogoOverlay;
  watermark?: string;
  watermarkOpacity?: number;
  catalogUrl?: string;
  sessionEndpoint?: string;
  nextSrc?: string;
  nextTitle?: string;
  analyticsUrl?: string;
}

interface ThumbCue {
  start: number;
  end: number;
  url: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SubTrackItem {
  index: number;
  id: string;
  name: string;
  lang: string;
  external?: boolean;
  format?: "ass" | "vtt" | "pgs";
}

type AspectMode = "fit" | "fill" | "16:9" | "21:9" | "4:3";

type MenuKind =
  | null
  | "audio"
  | "subs"
  | "subs-dual"
  | "subs-style"
  | "chapters"
  | "settings"
  | "quality"
  | "speed"
  | "audio-dsp"
  | "aspect"
  | "ab-loop";

const ASPECT_CYCLE: AspectMode[] = ["fit", "fill", "16:9", "21:9", "4:3"];
const MILESTONES = [25, 50, 75, 90, 100];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function fmtBytes(b: number): string {
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

function resolveRel(baseUrl: string, rel: string): string {
  if (/^https?:\/\//i.test(rel) || rel.startsWith("data:") || rel.startsWith("blob:")) {
    return rel;
  }
  const cleanBase = baseUrl.split("?")[0];
  const dir = cleanBase.slice(0, cleanBase.lastIndexOf("/") + 1);
  return `${dir}${rel.replace(/^\/+/, "")}`;
}

function parseThumbsVtt(vtt: string, vttUrl: string): ThumbCue[] {
  const lines = vtt.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const cues: ThumbCue[] = [];
  const timeRe = /^(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[.,]\d{1,3})/;
  const toSec = (s: string) => {
    const p = s.replace(",", ".").split(":").map(Number);
    if (p.length === 3) return p[0] * 3600 + p[1] * 60 + p[2];
    if (p.length === 2) return p[0] * 60 + p[1];
    return 0;
  };
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(timeRe);
    if (m) {
      const start = toSec(m[1]);
      const end = toSec(m[2]);
      i++;
      const line = (lines[i] || "").trim();
      const xy = line.match(/^([^#]+)#xywh=(\d+),(\d+),(\d+),(\d+)/i);
      if (xy && end > start) {
        cues.push({
          start,
          end,
          url: resolveRel(vttUrl, xy[1].trim()),
          x: Number(xy[2]),
          y: Number(xy[3]),
          w: Number(xy[4]),
          h: Number(xy[5]),
        });
      }
    }
    i++;
  }
  return cues;
}

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, val: string): void {
  try {
    localStorage.setItem(key, val);
  } catch {
    // Ignore storage errors (private browsing / sandboxed iframe)
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export class BunkaiPlayerElement extends HTMLElement {
  static observedAttributes = [
    "src",
    "metadata",
    "autoplay",
    "muted",
    "start",
    "poster",
    "accent",
    "fill",
    "auth-token",
    "auth-header",
    "with-credentials",
    "key-gateway",
    "gateway-token",
    "ep-key",
    "stream-prefix",
    "logo-src",
    "logo-position",
    "logo-opacity",
    "logo-size",
    "logo-href",
    "watermark",
    "watermark-opacity",
    "catalog-url",
    "session-endpoint",
    "next-src",
    "next-title",
    "analytics-url",
    "theater",
  ];

  private shadow: ShadowRoot;
  private video!: HTMLVideoElement;
  private subStage!: HTMLDivElement;
  private titleEl!: HTMLDivElement;
  private centerPlay!: HTMLButtonElement;
  private spinner!: HTMLDivElement;
  private ripple!: HTMLDivElement;
  private errBox!: HTMLDivElement;
  private skipBtn!: HTMLButtonElement;
  private statsHud!: HTMLDivElement;
  private statsBody!: HTMLDivElement;
  private speedPill!: HTMLDivElement;
  private flashEl!: HTMLDivElement;
  private toastEl!: HTMLDivElement;
  private upnextEl!: HTMLDivElement;
  private dropMask!: HTMLDivElement;
  private fileInput!: HTMLInputElement;

  private scrubWrap!: HTMLDivElement;
  private scrubBuf!: HTMLDivElement;
  private scrubFill!: HTMLDivElement;
  private scrubThumb!: HTMLDivElement;
  private abRangeEl!: HTMLDivElement;
  private chGaps!: HTMLDivElement;
  private scrubInput!: HTMLInputElement;
  private hoverCard!: HTMLDivElement;
  private hoverThumb!: HTMLDivElement;
  private hoverLabel!: HTMLDivElement;

  private playBtn!: HTMLButtonElement;
  private volBtn!: HTMLButtonElement;
  private volBadge!: HTMLSpanElement;
  private volSlider!: HTMLInputElement;
  private timeEl!: HTMLDivElement;
  private chTrigger!: HTMLButtonElement;
  private chTriggerTxt!: HTMLSpanElement;
  private abChip!: HTMLButtonElement;
  private audioBtn!: HTMLButtonElement;
  private audioBadge!: HTMLSpanElement;
  private ccBtn!: HTMLButtonElement;
  private ccBadge!: HTMLSpanElement;
  private shotBtn!: HTMLButtonElement;
  private gearBtn!: HTMLButtonElement;
  private resBadge!: HTMLSpanElement;
  private castBtn!: HTMLButtonElement;
  private theaterBtn!: HTMLButtonElement;
  private pipBtn!: HTMLButtonElement;
  private fsBtn!: HTMLButtonElement;
  private menuPopover!: HTMLDivElement;

  private hls: Hls | null = null;
  private meta: BunkaiMetadata | null = null;
  private currentSrc = "";
  private videoRect = { width: 854, height: 480 };
  private audioTracks: { index: number; name: string; lang: string }[] = [];
  private activeAudioIdx = 0;

  // Subtitles (primary + dual + external + ASS fonts + PGS bitmap)
  private subTracks: SubTrackItem[] = [];
  private activeSubMode: "off" | "ass" | "vtt" | "pgs" = "off";
  private activeSubIdx = -1;
  private dualSubMode: "off" | "ass" | "vtt" | "pgs" = "off";
  private dualSubIdx = -1;
  private assDocs: Record<string, ParsedAss> = {};
  private vttDocs: Record<number, SubtitleCueSimple[]> = {};
  private pgsDocs: Record<string, { manifest: BunkaiPgsManifest; baseUrl: string }> = {};
  private loadedFontUris = new Set<string>();
  private subScale = 1;
  private subOffset = 0;
  private subColor = "auto";
  private subBgMode: "outline" | "shadow" | "box60" | "box90" = "outline";
  private subVertPct = 6;
  private subSearch = "";
  private audioSearch = "";

  // Logo Overlay, Forensic Watermark, & Episode Drawer
  private logoEl!: HTMLAnchorElement;
  private logoImg!: HTMLImageElement;
  private explicitLogoCfg: BunkaiLogoOverlay | null | undefined = undefined;
  private wmEl!: HTMLDivElement;
  private wmText = "";
  private wmTimer: number | null = null;
  private wmObserver: MutationObserver | null = null;
  private epBtn!: HTMLButtonElement;
  private epDrawer!: HTMLDivElement;
  private epListEl!: HTMLDivElement;
  private catalogItems: BunkaiCatalogEntry[] = [];
  private catalogBaseUrl = "";
  private detectedStealthV2 = false;

  // Thumbnails
  private thumbCues: ThumbCue[] = [];

  // Gestures (Hold-for-2x + Double-tap zones)
  private holdTimer: number | null = null;
  private isHold2x = false;
  private prevRateBeforeHold = 1;
  private holdStartX = 0;
  private holdStartY = 0;
  private suppressNextClick = false;
  private spaceHeld = false;
  private spaceHoldTimer: number | null = null;
  private lastTapTime = 0;
  private lastTapX = 0;

  // Web Audio DSP
  private audioCtx: AudioContext | null = null;
  private mediaSrcNode: MediaElementAudioSourceNode | null = null;
  private vocalFilter: BiquadFilterNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private gainNode: GainNode | null = null;
  private gainPct = 100;
  private nightMode = false;

  // A-B Loop & Aspect & Ambient & Theater
  private loopA: number | null = null;
  private loopB: number | null = null;
  private aspectMode: AspectMode = "fit";
  private ambientEnabled = true;
  private theaterOn = false;
  private ambientCanvas: HTMLCanvasElement | null = null;
  private ambientCtx: CanvasRenderingContext2D | null = null;
  private lastAmbientSample = 0;

  // Up Next & Auto-Resume & Analytics
  private nextSrc = "";
  private nextTitle = "";
  private upnextDismissed = false;
  private upnextTimer: number | null = null;
  private upnextLeft = 5;
  private milestonesFired = new Set<number>();
  private lastResumeSave = 0;

  // UI state
  private menu: MenuKind = null;
  private hideTimer: number | null = null;
  private toastTimer: number | null = null;
  private showStats = false;
  private lastFragText = "—";
  private activeLevelLabel = "Auto";
  private isScrubbing = false;
  private hasStarted = false;
  private pendingStartSec = 0;
  private ro: ResizeObserver | null = null;
  private rafId: number | null = null;
  private lastStateEmit = 0;
  private detectedAes128 = false;
  private detectedStealth = false;
  private ctxMenu!: HTMLDivElement;

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: "open" });
    this.renderShell();
  }

  connectedCallback() {
    this.classList.add("is-paused", "controls-shown");
    this.tabIndex = 0;
    this.bindEvents();
    this.ro = new ResizeObserver(() => this.recomputeSubRect());
    this.ro.observe(this);
    const accent = this.getAttribute("accent");
    if (accent) this.style.setProperty("--bp-accent", accent);
    const poster = this.getAttribute("poster");
    if (poster) this.video.poster = poster;
    this.nextSrc = this.getAttribute("next-src") || "";
    this.nextTitle = this.getAttribute("next-title") || "";
    this.theaterOn = this.hasAttribute("theater") && this.getAttribute("theater") !== "false";
    this.theaterBtn.innerHTML = this.theaterOn ? ICONS.theaterExit : ICONS.theater;
    this.detectCastSupport();
    this.loadSavedSubStyle();
    this.applyLogoFromAttrOrMeta();
    const wmAttr = this.getAttribute("watermark") || "";
    if (wmAttr) this.setWatermark(wmAttr);
    const catAttr = this.getAttribute("catalog-url") || "";
    if (catAttr) void this.loadCatalogFromUrl(catAttr);

    const src = this.getAttribute("src");
    if (src && src !== this.currentSrc) {
      void this.load(src, this.getAttribute("metadata") || undefined);
    }
  }

  disconnectedCallback() {
    this.ro?.disconnect();
    this.ro = null;
    this.clearHideTimer();
    this.stopRaf();
    this.stopUpnext();
    this.clearHold();
    this.stopWatermarkGuard();
    this.hls?.destroy();
    this.hls = null;
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  attributeChangedCallback(name: string, _old: string | null, val: string | null) {
    if (!this.video) return;
    if (name === "accent" && val) {
      this.style.setProperty("--bp-accent", val);
    } else if (name === "poster") {
      this.video.poster = val || "";
    } else if (name === "src" && val && val !== this.currentSrc) {
      void this.load(val, this.getAttribute("metadata") || undefined);
    } else if (name === "muted") {
      this.video.muted = val !== null && val !== "false";
      this.updateVolumeIcon();
    } else if (name === "next-src") {
      this.nextSrc = val || "";
      this.upnextDismissed = false;
    } else if (name === "next-title") {
      this.nextTitle = val || "";
    } else if (name === "theater") {
      this.theaterOn = val !== null && val !== "false";
      this.theaterBtn.innerHTML = this.theaterOn ? ICONS.theaterExit : ICONS.theater;
      this.theaterBtn.classList.toggle("is-on", this.theaterOn);
    } else if (name === "logo-src" || name === "logo-position" || name === "logo-opacity" || name === "logo-size" || name === "logo-href") {
      this.explicitLogoCfg = undefined;
      this.applyLogoFromAttrOrMeta();
    } else if (name === "watermark" || name === "watermark-opacity") {
      this.setWatermark(this.getAttribute("watermark") || "");
    } else if (name === "catalog-url" && val) {
      void this.loadCatalogFromUrl(val);
    }
  }

  private loadSavedSubStyle() {
    try {
      const raw = safeGetStorage("bunkai:sub-style");
      if (!raw) return;
      const st = JSON.parse(raw) as { v?: number; scale?: number; color?: string; bg?: string; vert?: number };
      if (typeof st.scale === "number") this.subScale = st.scale;
      if (typeof st.color === "string") {
        if (st.v === 2) {
          this.subColor = st.color;
        } else {
          this.subColor = st.color.toLowerCase() === "#f8fafc" ? "auto" : st.color;
        }
      }
      if (st.v === 2 && (st.bg === "outline" || st.bg === "shadow" || st.bg === "box60" || st.bg === "box90")) {
        this.subBgMode = st.bg;
      }
      if (typeof st.vert === "number") this.subVertPct = st.vert;
    } catch {
      // ignore
    }
  }

  private saveSubStyle() {
    safeSetStorage(
      "bunkai:sub-style",
      JSON.stringify({ v: 2, scale: this.subScale, color: this.subColor, bg: this.subBgMode, vert: this.subVertPct })
    );
  }

  public setLogoOverlay(cfg: BunkaiLogoOverlay | null) {
    this.explicitLogoCfg = cfg;
    this.renderLogoOverlay();
  }

  private applyLogoFromAttrOrMeta() {
    this.renderLogoOverlay();
  }

  private renderLogoOverlay() {
    if (!this.logoEl) return;
    let cfg: BunkaiLogoOverlay | null = null;
    if (this.explicitLogoCfg !== undefined) {
      cfg = this.explicitLogoCfg;
    } else {
      const attrSrc = this.getAttribute("logo-src")?.trim();
      if (attrSrc) {
        cfg = {
          uri: attrSrc,
          position: this.getAttribute("logo-position")?.trim() || "top-right",
          opacity: Number(this.getAttribute("logo-opacity") || "0.9") || 0.9,
          size_px: Number(this.getAttribute("logo-size") || "44") || 44,
          href: this.getAttribute("logo-href")?.trim() || "",
        };
      } else if (this.meta?.logo_overlay?.uri) {
        cfg = this.meta.logo_overlay;
      }
    }
    if (!cfg || !cfg.uri) {
      this.logoEl.classList.remove("show");
      return;
    }
    const pos = ["top-left", "top-right", "bottom-left", "bottom-right"].includes(cfg.position)
      ? cfg.position
      : "top-right";
    const resolved = this.currentSrc ? resolveRel(this.currentSrc, cfg.uri) : cfg.uri;
    this.logoImg.src = resolved;
    this.logoImg.style.height = `${Math.max(20, Math.min(120, cfg.size_px || 44))}px`;
    this.logoEl.style.opacity = String(Math.max(0.1, Math.min(1, cfg.opacity ?? 0.9)));
    this.logoEl.dataset.pos = pos;
    if (cfg.href) {
      this.logoEl.href = cfg.href;
      this.logoEl.target = "_blank";
      this.logoEl.rel = "noopener";
      this.logoEl.classList.remove("is-static");
    } else {
      this.logoEl.removeAttribute("href");
      this.logoEl.classList.add("is-static");
    }
    this.logoEl.classList.add("show");
  }

  public setWatermark(text: string) {
    this.wmText = text.trim();
    if (!this.wmEl) return;
    if (!this.wmText) {
      this.stopWatermarkGuard();
      this.wmEl.classList.remove("show");
      return;
    }
    this.wmEl.textContent = this.wmText;
    const op = Number(this.getAttribute("watermark-opacity") || "0.32") || 0.32;
    this.wmEl.style.opacity = String(Math.max(0.1, Math.min(0.8, op)));
    this.wmEl.classList.add("show");
    this.cycleWatermarkPosition();
    this.startWatermarkGuard();
  }

  public cycleWatermarkPosition() {
    if (!this.wmEl) return;
    const left = Math.round(10 + Math.random() * 58);
    const top = Math.round(14 + Math.random() * 58);
    this.wmEl.style.left = `${left}%`;
    this.wmEl.style.top = `${top}%`;
  }

  private startWatermarkGuard() {
    if (this.wmTimer === null) {
      this.wmTimer = window.setInterval(() => this.cycleWatermarkPosition(), 10_000);
    }
    const root = this.shadow.querySelector(".bp-root");
    if (!root || this.wmObserver) return;
    this.wmObserver = new MutationObserver(() => {
      if (!this.wmText) return;
      const cur = this.shadow.querySelector(".bp-watermark") as HTMLDivElement | null;
      const hidden =
        !cur ||
        !cur.isConnected ||
        !cur.classList.contains("show") ||
        cur.style.display === "none" ||
        cur.style.visibility === "hidden" ||
        Number(cur.style.opacity || "1") < 0.05;
      if (hidden) {
        if (!cur || !cur.isConnected) {
          root.appendChild(this.wmEl);
        }
        this.wmEl.textContent = this.wmText;
        this.wmEl.classList.add("show");
        this.wmEl.style.display = "block";
        this.wmEl.style.visibility = "visible";
        this.wmEl.style.opacity = "0.32";
        this.pause();
        this.showToast("Protected stream: Watermark tamper blocked", undefined, 4000);
      }
    });
    this.wmObserver.observe(root, { childList: true, attributes: true, subtree: true, attributeFilter: ["style", "class"] });
  }

  private stopWatermarkGuard() {
    if (this.wmTimer !== null) {
      window.clearInterval(this.wmTimer);
      this.wmTimer = null;
    }
    this.wmObserver?.disconnect();
    this.wmObserver = null;
  }

  public async loadCatalogFromUrl(url: string) {
    try {
      const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}t=${Date.now()}`, { mode: "cors" });
      if (!res.ok) return;
      const json = (await res.json()) as { items?: BunkaiCatalogEntry[] };
      if (Array.isArray(json.items)) {
        const base = url.split("?")[0].slice(0, url.split("?")[0].lastIndexOf("/"));
        this.setCatalog(json.items, base);
      }
    } catch {
      // catalog optional
    }
  }

  public setCatalog(items: BunkaiCatalogEntry[], baseUrl: string) {
    this.catalogItems = items;
    this.catalogBaseUrl = baseUrl.replace(/\/+$/, "");
    if (this.epBtn) {
      this.epBtn.style.display = items.length > 0 ? "inline-flex" : "none";
    }
    this.renderEpisodeDrawer();
  }

  private renderEpisodeDrawer() {
    if (!this.epListEl) return;
    this.epListEl.innerHTML = "";
    for (const item of this.catalogItems) {
      const itemUrl = `${this.catalogBaseUrl}/${item.master_key.replace(/^\/+/, "")}`;
      const isCur = itemUrl === this.currentSrc.split("?")[0];
      let savedPct = 0;
      const raw = safeGetStorage(`bunkai:resume:${itemUrl}`);
      if (raw) {
        try {
          const s = JSON.parse(raw) as { time?: number; duration?: number };
          if (s.time && s.duration && s.duration > 1) {
            savedPct = Math.min(100, Math.round((s.time / s.duration) * 100));
          }
        } catch { /* ignore */ }
      }
      const badge = item.video_codec?.toLowerCase() === "av1"
        ? "AV1"
        : item.master_key.endsWith(".bin")
        ? "STEALTH"
        : "HLS";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `bp-ep-item ${isCur ? "active" : ""}`;
      btn.innerHTML = `
        <div class="bp-ep-poster">
          ${item.poster_key ? `<img src="${this.catalogBaseUrl}/${item.poster_key.replace(/^\/+/, "")}" alt="" loading="lazy" />` : ICONS.play}
          <span class="bp-ep-badge">${badge}</span>
          <span class="bp-ep-dur">${fmtTime(item.duration)}</span>
          ${savedPct > 0 ? `<div class="bp-ep-prog"><span style="width:${savedPct}%"></span></div>` : ""}
        </div>
        <div class="bp-ep-info">
          <div class="bp-ep-name"></div>
          <div class="bp-ep-meta">${(item.resolutions || []).length} ABR · ${item.audio_count || 0}A · ${item.subtitle_count || 0}S${savedPct > 0 ? ` · ${savedPct}%` : ""}</div>
        </div>
      `;
      (btn.querySelector(".bp-ep-name") as HTMLDivElement).textContent = item.title;
      btn.addEventListener("click", async () => {
        this.epDrawer.classList.remove("open");
        const sessApi = this.getAttribute("session-endpoint")?.trim();
        if (sessApi && item.master_key.endsWith(".bin")) {
          try {
            const sr = await fetch(`${sessApi}?prefix=${encodeURIComponent(item.prefix)}`, { cache: "no-store" });
            if (sr.ok) {
              const sj = (await sr.json()) as { token?: string; key_gateway?: string; ep_key?: string };
              if (sj.key_gateway) this.setAttribute("key-gateway", sj.key_gateway);
              this.setAttribute("stream-prefix", item.prefix);
              if (sj.token) this.setAttribute("gateway-token", sj.token);
              if (sj.ep_key) this.setAttribute("ep-key", sj.ep_key);
              else this.removeAttribute("ep-key");
            }
          } catch { /* ignore */ }
        } else {
          this.removeAttribute("ep-key");
        }
        this.emitEvent("bunkai:episode-select", { prefix: item.prefix, src: itemUrl, title: item.title });
        void this.load(itemUrl);
        this.renderEpisodeDrawer();
      });
      this.epListEl.appendChild(btn);
    }
  }

  public setNextEpisode(src: string, title: string) {
    this.nextSrc = src;
    this.nextTitle = title;
    this.upnextDismissed = false;
    this.stopUpnext();
  }

  public setAmbientEnabled(enabled: boolean) {
    this.ambientEnabled = enabled;
    if (!enabled) {
      this.dispatchEvent(
        new CustomEvent("bunkai:ambient", {
          detail: { enabled: false, primary: "0,0,0", secondary: "0,0,0" },
          bubbles: true,
          composed: true,
        })
      );
    }
  }

  private renderShell() {
    this.shadow.innerHTML = `
      <style>${PLAYER_CSS}</style>
      <div class="bp-root">
        <video class="bp-video" playsinline crossorigin="anonymous" controlslist="nodownload noplaybackrate"></video>
        <div class="bp-sub-stage"></div>
        <a class="bp-logo-overlay is-static" data-pos="top-right"><img alt="Logo" /></a>
        <div class="bp-watermark" aria-hidden="true"></div>
        <div class="bp-ep-drawer" role="dialog" aria-label="Episodes">
          <div class="bp-ep-head">
            <span>Episodes</span>
            <button type="button" class="bp-ep-close" aria-label="Close episodes">${ICONS.close}</button>
          </div>
          <div class="bp-ep-list"></div>
        </div>
        <div class="bp-ctx-menu" role="menu">
          <div class="bp-ctx-head">BunkaiHLS Player</div>
          <button type="button" class="bp-ctx-btn" data-ctx="share">Copy Link at Current Time</button>
          <button type="button" class="bp-ctx-btn" data-ctx="shot">Capture Frame (.png)</button>
          <button type="button" class="bp-ctx-btn" data-ctx="stats">Stats for nerds</button>
        </div>

        <div class="bp-top">
          <div class="bp-title"></div>
        </div>

        <div class="bp-speed-pill">${ICONS.bolt}<span>2× Speed</span></div>
        <div class="bp-flash"></div>
        <div class="bp-toast" role="status"></div>

        <div class="bp-stats-hud" role="status">
          <button class="bp-stats-close" type="button" aria-label="Close stats">${ICONS.close}</button>
          <div class="bp-stats-body"></div>
        </div>

        <button class="bp-center-play" type="button" aria-label="Play">${ICONS.play}</button>
        <div class="bp-spinner" aria-hidden="true"></div>
        <div class="bp-ripple" aria-hidden="true"></div>
        <div class="bp-error" role="alert"></div>

        <button class="bp-skip" type="button"></button>

        <div class="bp-upnext" role="dialog" aria-label="Up Next">
          <div class="bp-upnext-kicker"></div>
          <div class="bp-upnext-title"></div>
          <div class="bp-upnext-actions">
            <button type="button" class="bp-upnext-play">Play Now</button>
            <button type="button" class="bp-upnext-cancel">Cancel</button>
          </div>
        </div>

        <div class="bp-drop-mask">
          Drop Subtitle File
          <span>Supports .srt · .ass · .ssa · .vtt (UTF-8 / Thai Windows-874)</span>
        </div>

        <input class="bp-file-input" type="file" accept=".srt,.ass,.ssa,.vtt,.txt" hidden />

        <div class="bp-popover" role="dialog" aria-label="Player menu"></div>

        <div class="bp-chrome">
          <div class="bp-scrub-wrap">
            <div class="bp-scrub-rail">
              <div class="bp-scrub-buf"></div>
              <div class="bp-ab-range"></div>
              <div class="bp-scrub-fill"></div>
              <div class="bp-ch-gaps"></div>
              <div class="bp-scrub-thumb"></div>
            </div>
            <input class="bp-scrub-input" type="range" min="0" max="100" step="0.1" value="0" aria-label="Seek timeline" />
            <div class="bp-hover-card">
              <div class="bp-hover-thumb"></div>
              <div class="bp-hover-label">00:00</div>
            </div>
          </div>

          <div class="bp-bar">
            <div class="bp-cluster">
              <button class="bp-btn bp-btn-play" type="button" aria-label="Play">${ICONS.play}</button>
              <button class="bp-btn bp-skip-10 bp-btn-back" type="button" aria-label="Back 10 seconds">${ICONS.back10}</button>
              <button class="bp-btn bp-skip-10 bp-btn-fwd" type="button" aria-label="Forward 10 seconds">${ICONS.fwd10}</button>
              <div class="bp-vol-group">
                <button class="bp-btn bp-btn-vol" type="button" aria-label="Mute">
                  ${ICONS.volHigh}
                  <span class="bp-micro-badge bp-vol-badge" style="display:none"></span>
                </button>
                <div class="bp-vol-slider-wrap">
                  <input class="bp-vol-slider" type="range" min="0" max="1" step="0.02" value="1" aria-label="Volume" />
                </div>
              </div>
              <div class="bp-time">00:00 <span>/ 00:00</span></div>
              <button class="bp-ab-chip" type="button" title="Click to clear A-B loop">A–B</button>
              <button class="bp-ch-trigger" type="button" style="display:none" aria-label="Chapters">
                <span class="bp-ch-dot"></span>
                <span class="bp-ch-txt"></span>
              </button>
            </div>

            <div class="bp-cluster">
              <button class="bp-btn bp-btn-audio" type="button" aria-label="Audio tracks" style="display:none">
                ${ICONS.headphones}
                <span class="bp-micro-badge bp-audio-badge"></span>
              </button>
              <button class="bp-btn bp-btn-cc" type="button" aria-label="Subtitles">
                ${ICONS.cc}
                <span class="bp-micro-badge bp-cc-badge" style="display:none">2×</span>
              </button>
              <button class="bp-btn bp-btn-shot" type="button" aria-label="Screenshot frame" title="Screenshot (S)">
                ${ICONS.camera}
              </button>
              <button class="bp-btn bp-btn-episodes" type="button" aria-label="Episodes" title="Episodes" style="display:none">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
              </button>
              <button class="bp-btn bp-btn-gear" type="button" aria-label="Settings">
                ${ICONS.gear}
                <span class="bp-micro-badge bp-res-badge" style="display:none"></span>
              </button>
              <button class="bp-btn bp-btn-cast" type="button" aria-label="Cast / AirPlay" style="display:none">
                ${ICONS.cast}
              </button>
              <button class="bp-btn bp-btn-theater" type="button" aria-label="Theater mode" title="Theater mode (T)">
                ${ICONS.theater}
              </button>
              <button class="bp-btn bp-btn-pip" type="button" aria-label="Picture in Picture">
                ${ICONS.pip}
              </button>
              <button class="bp-btn bp-btn-fs" type="button" aria-label="Fullscreen">
                ${ICONS.fsEnter}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    const q = <T extends HTMLElement>(s: string) => this.shadow.querySelector(s) as T;
    this.video = q(".bp-video");
    this.subStage = q(".bp-sub-stage");
    this.logoEl = q(".bp-logo-overlay") as HTMLAnchorElement;
    this.logoImg = q(".bp-logo-overlay img") as HTMLImageElement;
    this.wmEl = q(".bp-watermark");
    this.epDrawer = q(".bp-ep-drawer");
    this.epListEl = q(".bp-ep-list");
    this.epBtn = q(".bp-btn-episodes");
    this.titleEl = q(".bp-title");
    this.centerPlay = q(".bp-center-play");
    this.spinner = q(".bp-spinner");
    this.ripple = q(".bp-ripple");
    this.errBox = q(".bp-error");
    this.skipBtn = q(".bp-skip");
    this.statsHud = q(".bp-stats-hud");
    this.statsBody = q(".bp-stats-body");
    this.speedPill = q(".bp-speed-pill");
    this.flashEl = q(".bp-flash");
    this.toastEl = q(".bp-toast");
    this.upnextEl = q(".bp-upnext");
    this.dropMask = q(".bp-drop-mask");
    this.fileInput = q(".bp-file-input") as HTMLInputElement;

    this.scrubWrap = q(".bp-scrub-wrap");
    this.scrubBuf = q(".bp-scrub-buf");
    this.scrubFill = q(".bp-scrub-fill");
    this.scrubThumb = q(".bp-scrub-thumb");
    this.abRangeEl = q(".bp-ab-range");
    this.chGaps = q(".bp-ch-gaps");
    this.scrubInput = q(".bp-scrub-input") as HTMLInputElement;
    this.hoverCard = q(".bp-hover-card");
    this.hoverThumb = q(".bp-hover-thumb");
    this.hoverLabel = q(".bp-hover-label");

    this.playBtn = q(".bp-btn-play");
    this.volBtn = q(".bp-btn-vol");
    this.volBadge = q(".bp-vol-badge");
    this.volSlider = q(".bp-vol-slider") as HTMLInputElement;
    this.timeEl = q(".bp-time");
    this.chTrigger = q(".bp-ch-trigger");
    this.chTriggerTxt = q(".bp-ch-txt");
    this.abChip = q(".bp-ab-chip");
    this.audioBtn = q(".bp-btn-audio");
    this.audioBadge = q(".bp-audio-badge");
    this.ccBtn = q(".bp-btn-cc");
    this.ccBadge = q(".bp-cc-badge");
    this.shotBtn = q(".bp-btn-shot");
    this.gearBtn = q(".bp-btn-gear");
    this.resBadge = q(".bp-res-badge");
    this.castBtn = q(".bp-btn-cast");
    this.theaterBtn = q(".bp-btn-theater");
    this.pipBtn = q(".bp-btn-pip");
    this.fsBtn = q(".bp-btn-fs");
    this.menuPopover = q(".bp-popover");
    this.ctxMenu = q(".bp-ctx-menu");

    if (!document.pictureInPictureEnabled) {
      this.pipBtn.style.display = "none";
    }
  }

  private detectCastSupport() {
    const v = this.video as HTMLVideoElement & {
      remote?: { state?: string; prompt?: () => Promise<void> };
      webkitShowPlaybackTargetPicker?: () => void;
    };
    const canCast = Boolean(v.remote?.prompt || v.webkitShowPlaybackTargetPicker);
    this.castBtn.style.display = canCast ? "inline-flex" : "none";
  }

  private applyAuthToUrl(url: string): string {
    const token = this.getAttribute("auth-token")?.trim();
    if (!token) return url;
    // When using a signed key gateway without explicit auth-token separation, keep S3 URLs clean & cacheable.
    if (this.getAttribute("key-gateway")?.trim() && !this.getAttribute("gateway-token")?.trim()) {
      return url;
    }
    try {
      const u = new URL(url, location.href);
      if (!u.searchParams.has("token")) u.searchParams.set("token", token);
      return u.toString();
    } catch {
      const sep = url.includes("?") ? "&" : "?";
      return `${url}${sep}token=${encodeURIComponent(token)}`;
    }
  }

  private async authedFetch(url: string, init?: RequestInit): Promise<Response> {
    const finalUrl = this.applyAuthToUrl(url);
    const headers = new Headers(init?.headers);
    const authHdr = this.getAttribute("auth-header")?.trim();
    if (authHdr) {
      headers.set("Authorization", authHdr);
    }
    const creds = this.getAttribute("with-credentials");
    return fetch(finalUrl, {
      ...init,
      headers,
      mode: "cors",
      credentials: creds === "true" || creds === "1" ? "include" : "same-origin",
    });
  }

  private emitEvent(name: string, detail: Record<string, unknown> = {}, sendBeacon = false) {
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
    if (sendBeacon) {
      const url = this.getAttribute("analytics-url")?.trim();
      if (url && typeof navigator.sendBeacon === "function") {
        try {
          const payload = JSON.stringify({
            event: name,
            src: this.currentSrc,
            title: this.meta?.title || "",
            ts: Date.now(),
            ...detail,
          });
          navigator.sendBeacon(url, new Blob([payload], { type: "application/json" }));
        } catch {
          // ignore beacon failures
        }
      }
    }
  }

  private showToast(text: string, action?: { label: string; onClick: () => void }, ms = 3600) {
    this.toastEl.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = text;
    this.toastEl.appendChild(span);
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = action.label;
      b.addEventListener("click", () => {
        action.onClick();
        this.toastEl.classList.remove("show");
      });
      this.toastEl.appendChild(b);
    }
    this.toastEl.classList.add("show");
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove("show"), ms);
  }

  private bindEvents() {
    this.addEventListener("mousemove", () => this.pokeControls());
    this.addEventListener("touchstart", () => this.pokeControls(), { passive: true });
    this.addEventListener("mouseleave", () => {
      if (!this.video.paused && !this.menu && !this.isScrubbing) {
        this.hideControlsNow();
      }
    });

    // Layer 4: Custom anti-download context menu (replaces browser "Save video as...")
    this.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const rect = this.getBoundingClientRect();
      const x = Math.min(Math.max(8, e.clientX - rect.left), Math.max(8, rect.width - 220));
      const y = Math.min(Math.max(8, e.clientY - rect.top), Math.max(8, rect.height - 140));
      const head = this.ctxMenu.querySelector(".bp-ctx-head") as HTMLDivElement;
      if (this.detectedStealth) {
        head.textContent = "🛡 Stealth Anti-IDM Shield Active";
        head.classList.add("stealth");
      } else {
        head.textContent = "BunkaiHLS Player";
        head.classList.remove("stealth");
      }
      this.ctxMenu.style.left = `${x}px`;
      this.ctxMenu.style.top = `${y}px`;
      this.ctxMenu.classList.add("show");
    });
    this.shadow.addEventListener("click", (e) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest?.(".bp-ctx-menu")) {
        this.ctxMenu.classList.remove("show");
      }
    });
    this.ctxMenu.querySelectorAll<HTMLButtonElement>("[data-ctx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.ctxMenu.classList.remove("show");
        const act = btn.dataset.ctx;
        if (act === "share") void this.shareCurrentTimestamp();
        else if (act === "shot") void this.captureScreenshot();
        else if (act === "stats") {
          this.showStats = !this.showStats;
          this.statsHud.classList.toggle("show", this.showStats);
          this.updateStatsHud();
        }
      });
    });

    // Drag & drop external subtitle onto player
    let dragDepth = 0;
    this.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragDepth++;
      this.dropMask.classList.add("show");
    });
    this.addEventListener("dragover", (e) => {
      e.preventDefault();
    });
    this.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) this.dropMask.classList.remove("show");
    });
    this.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      this.dropMask.classList.remove("show");
      const file = e.dataTransfer?.files?.[0];
      if (file) void this.loadExternalSubtitleFile(file);
    });

    this.fileInput.addEventListener("change", () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = "";
      if (file) void this.loadExternalSubtitleFile(file);
    });

    // Hold-for-2x Speed gesture on video surface
    this.video.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.holdStartX = e.clientX;
      this.holdStartY = e.clientY;
      this.clearHold();
      if (!this.video.paused && !this.menu) {
        this.holdTimer = window.setTimeout(() => {
          this.isHold2x = true;
          this.suppressNextClick = true;
          this.prevRateBeforeHold = this.video.playbackRate;
          this.video.playbackRate = 2;
          this.speedPill.classList.add("show");
        }, 320);
      }
    });
    this.video.addEventListener("pointermove", (e) => {
      if (this.holdTimer !== null && !this.isHold2x) {
        if (Math.hypot(e.clientX - this.holdStartX, e.clientY - this.holdStartY) > 14) {
          this.clearHold();
        }
      }
    });
    const endHold = () => this.clearHold();
    this.video.addEventListener("pointerup", endHold);
    this.video.addEventListener("pointercancel", endHold);

    // Click & Double-Tap zones (left 30% -10s, center 40% FS, right 30% +10s)
    this.video.addEventListener("click", (e) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      if (this.menu) {
        this.setMenu(null);
        return;
      }
      if (e.pointerType === "touch") {
        const now = performance.now();
        if (now - this.lastTapTime < 280 && Math.abs(e.clientX - this.lastTapX) < 120) {
          this.handleZoneDoubleTap(e.clientX);
          this.lastTapTime = 0;
          return;
        }
        this.lastTapTime = now;
        this.lastTapX = e.clientX;
      }
      this.togglePlay();
    });
    this.video.addEventListener("dblclick", (e) => {
      this.handleZoneDoubleTap(e.clientX);
    });

    this.centerPlay.addEventListener("click", () => this.togglePlay());
    this.playBtn.addEventListener("click", () => this.togglePlay());
    this.shadow.querySelector(".bp-btn-back")?.addEventListener("click", () => {
      this.seek(this.video.currentTime - 10);
      this.flashRipple(ICONS.back10);
    });
    this.shadow.querySelector(".bp-btn-fwd")?.addEventListener("click", () => {
      this.seek(this.video.currentTime + 10);
      this.flashRipple(ICONS.fwd10);
    });
    this.epBtn.addEventListener("click", () => {
      this.renderEpisodeDrawer();
      this.epDrawer.classList.toggle("open");
    });
    this.shadow.querySelector(".bp-ep-close")?.addEventListener("click", () => {
      this.epDrawer.classList.remove("open");
    });

    this.volBtn.addEventListener("click", () => {
      this.video.muted = !this.video.muted;
      this.updateVolumeIcon();
    });
    this.volSlider.addEventListener("input", () => {
      const v = Number(this.volSlider.value);
      this.video.volume = v;
      this.video.muted = v === 0;
      this.updateVolumeIcon();
    });

    this.abChip.addEventListener("click", () => this.clearAbLoop());
    this.chTrigger.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setMenu(this.menu === "chapters" ? null : "chapters");
    });
    this.audioBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setMenu(this.menu === "audio" ? null : "audio");
    });
    this.ccBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.setMenu(
        this.menu === "subs" || this.menu === "subs-dual" || this.menu === "subs-style" ? null : "subs"
      );
    });
    this.shotBtn.addEventListener("click", () => void this.captureScreenshot());
    this.gearBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const isSettings =
        this.menu === "settings" ||
        this.menu === "quality" ||
        this.menu === "speed" ||
        this.menu === "audio-dsp" ||
        this.menu === "aspect" ||
        this.menu === "ab-loop";
      this.setMenu(isSettings ? null : "settings");
    });
    this.castBtn.addEventListener("click", () => void this.triggerCast());
    this.theaterBtn.addEventListener("click", () => this.toggleTheater());
    this.pipBtn.addEventListener("click", () => void this.togglePiP());
    this.fsBtn.addEventListener("click", () => this.toggleFullscreen());
    this.shadow.querySelector(".bp-stats-close")?.addEventListener("click", () => {
      this.showStats = false;
      this.statsHud.classList.remove("show");
    });

    this.shadow.querySelector(".bp-upnext-play")?.addEventListener("click", () => this.triggerNextEpisode());
    this.shadow.querySelector(".bp-upnext-cancel")?.addEventListener("click", () => {
      this.upnextDismissed = true;
      this.stopUpnext();
    });

    this.skipBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const t = this.video.currentTime;
      const kind = this.skipBtn.dataset.kind;
      if (this.meta?.skip_intro && ((t >= this.meta.skip_intro.start - 0.5 && t < this.meta.skip_intro.end) || kind === "intro")) {
        this.skipBtn.dataset.kind = "";
        this.skipBtn.classList.remove("show");
        this.classList.remove("skip-shown");
        this.seek(this.meta.skip_intro.end);
      } else if (this.meta?.skip_outro && ((t >= this.meta.skip_outro.start - 0.5 && t < this.meta.skip_outro.end) || kind === "outro")) {
        this.skipBtn.dataset.kind = "";
        this.skipBtn.classList.remove("show");
        this.classList.remove("skip-shown");
        this.seek(this.meta.skip_outro.end);
      }
    });

    // Scrub bar + thumbnail sprite hover preview
    this.scrubInput.addEventListener("pointerdown", () => {
      this.isScrubbing = true;
      this.classList.add("is-scrubbing");
      this.pokeControls();
    });
    window.addEventListener("pointerup", () => {
      if (this.isScrubbing) {
        this.isScrubbing = false;
        this.classList.remove("is-scrubbing");
        this.pokeControls();
      }
    });
    this.scrubInput.addEventListener("input", () => {
      this.seek(Number(this.scrubInput.value));
    });
    this.scrubWrap.addEventListener("mousemove", (e) => {
      const rect = this.scrubWrap.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const dur = this.getDuration();
      if (dur <= 0) return;
      const sec = frac * dur;
      const ch = this.meta?.chapters?.find((c) => sec >= c.start && sec < c.end);
      this.hoverLabel.textContent = ch ? `${fmtTime(sec)} • ${ch.title}` : fmtTime(sec);
      const tc = this.thumbCues.find((c) => sec >= c.start && sec <= c.end);
      if (tc) {
        this.hoverThumb.style.width = `${tc.w}px`;
        this.hoverThumb.style.height = `${tc.h}px`;
        this.hoverThumb.style.backgroundImage = `url("${this.applyAuthToUrl(tc.url)}")`;
        this.hoverThumb.style.backgroundPosition = `-${tc.x}px -${tc.y}px`;
        this.hoverThumb.classList.add("has-img");
      } else {
        this.hoverThumb.classList.remove("has-img");
      }
      const half = tc ? Math.max(84, tc.w / 2 + 4) : 52;
      this.hoverCard.style.left = `${Math.max(half, Math.min(rect.width - half, frac * rect.width))}px`;
      this.hoverCard.classList.add("show");
    });
    this.scrubWrap.addEventListener("mouseleave", () => {
      this.hoverCard.classList.remove("show");
    });

    // Video lifecycle
    this.video.addEventListener("play", () => {
      this.hasStarted = true;
      this.classList.remove("is-paused");
      this.centerPlay.classList.add("hidden");
      this.playBtn.innerHTML = ICONS.pause;
      this.playBtn.setAttribute("aria-label", "Pause");
      this.pokeControls();
      this.startRafIfNeeded();
      this.syncMediaSession();
      this.emitState(true);
      this.emitEvent("bunkai:play", { currentTime: this.video.currentTime || 0, duration: this.getDuration() }, true);
    });
    this.video.addEventListener("pause", () => {
      this.classList.add("is-paused");
      this.classList.add("controls-shown");
      this.classList.remove("is-idle");
      this.clearHideTimer();
      this.stopRaf();
      if (!this.menu) this.centerPlay.classList.remove("hidden");
      this.playBtn.innerHTML = this.video.ended ? ICONS.replay : ICONS.play;
      this.playBtn.setAttribute("aria-label", "Play");
      this.syncMediaSession();
      this.persistResume(true);
      this.emitState(true);
      this.emitEvent("bunkai:pause", { currentTime: this.video.currentTime || 0, duration: this.getDuration() }, true);
    });
    this.video.addEventListener("ended", () => {
      this.emitEvent("bunkai:ended", { duration: this.getDuration() }, true);
      if (this.nextSrc && !this.upnextDismissed) {
        this.startUpnext();
      }
      safeRemoveStorage(this.resumeKey());
    });
    this.video.addEventListener("seeked", () => {
      this.syncMediaSession();
      this.emitEvent("bunkai:seeked", { currentTime: this.video.currentTime || 0 });
    });
    this.video.addEventListener("waiting", () => this.spinner.classList.add("show"));
    this.video.addEventListener("playing", () => this.spinner.classList.remove("show"));
    this.video.addEventListener("canplay", () => this.spinner.classList.remove("show"));
    this.video.addEventListener("timeupdate", () => this.onTimeUpdate());
    this.video.addEventListener("loadedmetadata", () => {
      this.recomputeSubRect();
      this.renderChapterGaps();
      if (this.pendingStartSec > 0) {
        this.seek(this.pendingStartSec);
        this.pendingStartSec = 0;
      }
      this.syncMediaSession();
      this.onTimeUpdate();
    });
    this.video.addEventListener("resize", () => this.recomputeSubRect());
    document.addEventListener("fullscreenchange", () => {
      const isFs = document.fullscreenElement === this;
      this.fsBtn.innerHTML = isFs ? ICONS.fsExit : ICONS.fsEnter;
      requestAnimationFrame(() => this.recomputeSubRect());
    });

    // Hotkeys
    this.addEventListener("keydown", (e) => {
      const first = e.composedPath()[0] as HTMLElement | undefined;
      if (first && (first.tagName === "INPUT" || first.tagName === "SELECT")) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat && !this.spaceHeld) {
          this.spaceHeld = true;
          if (!this.video.paused) {
            this.spaceHoldTimer = window.setTimeout(() => {
              this.isHold2x = true;
              this.prevRateBeforeHold = this.video.playbackRate;
              this.video.playbackRate = 2;
              this.speedPill.classList.add("show");
            }, 300);
          }
        }
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        this.seek(this.video.currentTime - 5);
        this.flashRipple(ICONS.back10);
      } else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") {
        e.preventDefault();
        this.seek(this.video.currentTime + 5);
        this.flashRipple(ICONS.fwd10);
      } else if (e.key === "m" || e.key === "M") {
        this.volBtn.click();
      } else if (e.key === "f" || e.key === "F") {
        this.toggleFullscreen();
      } else if (e.key === "t" || e.key === "T") {
        this.toggleTheater();
      } else if (e.key === "s" || e.key === "S") {
        void this.captureScreenshot();
      } else if (e.key === "z" || e.key === "Z") {
        this.cycleAspectMode();
      } else if (e.key === "g" || e.key === "G") {
        this.subOffset = Math.round((this.subOffset - 0.1) * 10) / 10;
        this.renderSubtitles();
        this.showToast(`Subtitle sync: ${this.subOffset >= 0 ? "+" : ""}${this.subOffset.toFixed(1)}s`, undefined, 1300);
      } else if (e.key === "h" || e.key === "H") {
        this.subOffset = Math.round((this.subOffset + 0.1) * 10) / 10;
        this.renderSubtitles();
        this.showToast(`Subtitle sync: ${this.subOffset >= 0 ? "+" : ""}${this.subOffset.toFixed(1)}s`, undefined, 1300);
      } else if (e.key === ",") {
        this.stepFrame(-1);
      } else if (e.key === ".") {
        this.stepFrame(1);
      } else if (e.key === "[") {
        this.setLoopA();
      } else if (e.key === "]") {
        this.setLoopB();
      } else if (e.key === "\\") {
        this.clearAbLoop();
      } else if (e.key === "Escape" && this.menu) {
        this.setMenu(null);
      }
    });
    this.addEventListener("keyup", (e) => {
      if (e.code === "Space" && this.spaceHeld) {
        const was2x = this.isHold2x;
        this.spaceHeld = false;
        if (this.spaceHoldTimer !== null) {
          window.clearTimeout(this.spaceHoldTimer);
          this.spaceHoldTimer = null;
        }
        if (was2x) {
          this.clearHold();
        } else {
          this.togglePlay();
        }
      }
    });
  }

  private clearHold() {
    if (this.holdTimer !== null) {
      window.clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    if (this.isHold2x) {
      this.isHold2x = false;
      this.video.playbackRate = this.prevRateBeforeHold;
      this.speedPill.classList.remove("show");
    }
  }

  private handleZoneDoubleTap(clientX: number) {
    const rect = this.getBoundingClientRect();
    const frac = (clientX - rect.left) / Math.max(1, rect.width);
    if (frac < 0.3) {
      this.seek(this.video.currentTime - 10);
      this.flashRipple(ICONS.back10);
      this.showToast("−10s", undefined, 1100);
    } else if (frac > 0.7) {
      this.seek(this.video.currentTime + 10);
      this.flashRipple(ICONS.fwd10);
      this.showToast("+10s", undefined, 1100);
    } else {
      this.toggleFullscreen();
    }
  }

  private resumeKey(): string {
    return `bunkai:resume:${this.currentSrc.split("?")[0]}`;
  }

  private persistResume(force = false) {
    if (!this.currentSrc) return;
    const now = performance.now();
    if (!force && now - this.lastResumeSave < 2500) return;
    this.lastResumeSave = now;
    const t = this.video.currentTime || 0;
    const dur = this.getDuration();
    if (dur > 10 && t > 5 && t < dur - 8) {
      const aLang = this.audioTracks[this.activeAudioIdx]?.lang || "";
      const sLang = this.activeSubIdx >= 0 ? this.subTracks[this.activeSubIdx]?.lang || "" : "";
      safeSetStorage(
        this.resumeKey(),
        JSON.stringify({ time: t, duration: dur, audioLang: aLang, subLang: sLang, updatedAt: Date.now() })
      );
    }
  }

  private ensureWebAudio() {
    if (this.audioCtx) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      const src = ctx.createMediaElementSource(this.video);
      const filter = ctx.createBiquadFilter();
      filter.type = "peaking";
      filter.frequency.value = 1800;
      filter.Q.value = 0.9;
      filter.gain.value = 0;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = 0;
      comp.ratio.value = 1;
      comp.attack.value = 0.01;
      comp.release.value = 0.25;

      const gain = ctx.createGain();
      gain.gain.value = 1;

      src.connect(filter);
      filter.connect(comp);
      comp.connect(gain);
      gain.connect(ctx.destination);

      this.audioCtx = ctx;
      this.mediaSrcNode = src;
      this.vocalFilter = filter;
      this.compressor = comp;
      this.gainNode = gain;
    } catch {
      // ignore if unsupported or blocked
    }
  }

  private applyAudioDsp() {
    if (this.gainPct !== 100 || this.nightMode) {
      this.ensureWebAudio();
    }
    if (this.audioCtx?.state === "suspended") {
      void this.audioCtx.resume().catch(() => {});
    }
    if (this.gainNode) {
      this.gainNode.gain.value = Math.max(0, Math.min(2.5, this.gainPct / 100));
    }
    if (this.compressor) {
      this.compressor.threshold.value = this.nightMode ? -24 : 0;
      this.compressor.knee.value = this.nightMode ? 18 : 0;
      this.compressor.ratio.value = this.nightMode ? 6 : 1;
    }
    if (this.vocalFilter) {
      this.vocalFilter.gain.value = this.nightMode ? 3.5 : 0;
    }
    if (this.gainPct > 100) {
      this.volBadge.textContent = `${this.gainPct}%`;
      this.volBadge.style.display = "block";
    } else if (this.nightMode) {
      this.volBadge.textContent = "NM";
      this.volBadge.style.display = "block";
    } else {
      this.volBadge.style.display = "none";
    }
  }

  public async loadExternalSubtitleFile(file: File) {
    try {
      const buf = await file.arrayBuffer();
      const { text, encoding } = decodeSubtitleBytes(buf);
      const lower = file.name.toLowerCase();
      const isAss = lower.endsWith(".ass") || lower.endsWith(".ssa") || /\[v4\+? styles\]/i.test(text);
      const id = `ext-${Date.now()}`;
      const idx = this.subTracks.length;
      if (isAss) {
        this.assDocs[id] = parseAssDocument(text);
      } else {
        this.vttDocs[idx] = parseSrtOrVttCues(text);
      }
      this.subTracks.push({
        index: idx,
        id,
        name: `${file.name.replace(/\.[^.]+$/, "")} (Local)`,
        lang: "ext",
        external: true,
        format: isAss ? "ass" : "vtt",
      });
      this.selectSubtitle(idx, isAss ? "ass" : "vtt");
      this.syncTrackButtons();
      this.showToast(`Loaded ${file.name} (${encoding})`);
      if (this.menu === "subs" || this.menu === "subs-dual") this.renderMenu();
    } catch (e) {
      this.showToast(`Subtitle error: ${String(e)}`);
    }
  }

  private async loadFonts(fonts: BunkaiFontMeta[] | undefined, srcBase: string) {
    if (!fonts?.length || typeof FontFace === "undefined") return;
    for (const f of fonts) {
      const fullUrl = resolveRel(srcBase, f.uri);
      if (this.loadedFontUris.has(fullUrl)) continue;
      this.loadedFontUris.add(fullUrl);
      try {
        const res = await this.authedFetch(fullUrl);
        if (!res.ok) continue;
        const buf = await res.arrayBuffer();
        const face = new FontFace(f.family, buf);
        await face.load();
        document.fonts.add(face);
      } catch {
        // ignore missing/corrupt font
      }
    }
    this.renderSubtitles();
  }

  private async loadThumbnails(vttRel: string | undefined, srcBase: string) {
    this.thumbCues = [];
    if (!vttRel) return;
    const vttUrl = resolveRel(srcBase, vttRel);
    try {
      const res = await this.authedFetch(vttUrl);
      if (res.ok) {
        this.thumbCues = parseThumbsVtt(await res.text(), vttUrl);
      }
    } catch {
      // thumbnails optional
    }
  }

  public async load(src: string, metadataUrl?: string): Promise<void> {
    this.currentSrc = src;
    this.errBox.classList.remove("show");
    this.spinner.classList.add("show");
    this.hasStarted = false;
    this.meta = null;
    this.assDocs = {};
    this.vttDocs = {};
    this.pgsDocs = {};
    this.thumbCues = [];
    this.audioTracks = [];
    this.subTracks = [];
    this.activeSubMode = "off";
    this.activeSubIdx = -1;
    this.dualSubMode = "off";
    this.dualSubIdx = -1;
    this.detectedAes128 = false;
    this.detectedStealth = /\.bin(\?|$)/i.test(src);
    this.detectedStealthV2 = false;
    this.milestonesFired.clear();
    this.upnextDismissed = false;
    this.stopUpnext();
    this.clearAbLoop();
    this.setMenu(null);

    const explicitStart = Number(this.getAttribute("start") || "0") || 0;
    this.pendingStartSec = explicitStart;
    if (explicitStart <= 0) {
      const raw = safeGetStorage(this.resumeKey());
      if (raw) {
        try {
          const saved = JSON.parse(raw) as { time?: number; duration?: number };
          if (saved.time && saved.duration && saved.time > 5 && saved.time < saved.duration - 8) {
            this.pendingStartSec = saved.time;
            this.showToast(
              `Resumed at ${fmtTime(saved.time)}`,
              {
                label: "Start Over",
                onClick: () => {
                  safeRemoveStorage(this.resumeKey());
                  this.seek(0);
                },
              },
              6000
            );
          }
        } catch {
          // ignore invalid json
        }
      }
    }

    if (this.getAttribute("muted") !== null && this.getAttribute("muted") !== "false") {
      this.video.muted = true;
      this.updateVolumeIcon();
    }

    const metaTarget = metadataUrl || resolveRel(src, "metadata.json");
    try {
      const r = await this.authedFetch(`${metaTarget}?t=${Date.now()}`);
      if (r.ok) {
        const meta = (await r.json()) as BunkaiMetadata;
        this.meta = meta;
        this.detectedAes128 = Boolean(meta.encrypted_aes128);
        if (meta.stealth_mode) this.detectedStealth = true;
        if (meta.dynamic_stealth_v2) this.detectedStealthV2 = true;
        if (meta.poster && !this.getAttribute("poster")) {
          this.video.poster = this.applyAuthToUrl(resolveRel(src, meta.poster));
        }
        this.renderLogoOverlay();
        if (meta.forensic_watermark && !this.getAttribute("watermark")) {
          this.setWatermark(meta.forensic_watermark);
        }
        this.titleEl.textContent = meta.title || "";
        this.renderChapterGaps();
        this.syncMediaSession();
        this.dispatchEvent(new CustomEvent("bunkai:metadata", { detail: meta, bubbles: true, composed: true }));

        void this.loadThumbnails(meta.thumbnails_vtt, src);
        void this.loadFonts(meta.fonts, src);

        void Promise.all(
          (meta.subtitle_tracks || []).map(async (st, idx) => {
            if (st.pgs_uri) {
              try {
                const pgsUrl = resolveRel(src, st.pgs_uri);
                const rp = await this.authedFetch(pgsUrl);
                if (rp.ok) {
                  this.pgsDocs[st.id] = { manifest: (await rp.json()) as BunkaiPgsManifest, baseUrl: pgsUrl };
                }
              } catch { /* ignore */ }
            }
            if (st.ass_uri) {
              try {
                const ra = await this.authedFetch(resolveRel(src, st.ass_uri));
                if (ra.ok) this.assDocs[st.id] = parseAssDocument(await ra.text());
              } catch { /* ignore */ }
            }
            if (st.uri) {
              try {
                const rv = await this.authedFetch(resolveRel(src, st.uri));
                if (rv.ok) this.vttDocs[idx] = parseSrtOrVttCues(await rv.text());
              } catch { /* ignore */ }
            }
          })
        ).then(() => {
          const defIdx = meta.subtitle_tracks.findIndex((s) => s.is_default);
          const pick = defIdx >= 0 ? defIdx : meta.subtitle_tracks.length > 0 ? 0 : -1;
          if (pick >= 0 && this.activeSubMode === "off") {
            const st = meta.subtitle_tracks[pick];
            this.selectSubtitle(pick, this.pgsDocs[st.id] ? "pgs" : this.assDocs[st.id] ? "ass" : "vtt");
          }
          this.startRafIfNeeded();
          if (this.menu === "subs" || this.menu === "subs-dual") this.renderMenu();
        });
      }
    } catch { /* metadata optional */ }

    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }

    if (!Hls.isSupported()) {
      if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
        this.video.src = this.applyAuthToUrl(src);
        this.spinner.classList.remove("show");
      } else {
        this.showError("This browser does not support HLS playback.");
      }
      return;
    }

    const withCreds = this.getAttribute("with-credentials") === "true" || this.getAttribute("with-credentials") === "1";
    const authHeader = this.getAttribute("auth-header")?.trim();
    const isStealthReq = this.detectedStealth || /\.bin(\?|$)/i.test(src);
    if (isStealthReq && !this.hasAttribute("allow-mse-hooks") && isMseTampered()) {
      this.showError("Playback protected: Disable video recorder / downloader browser extensions.");
      return;
    }

    const stealthLoader = createBunkaiHlsLoader(Hls, () => ({
      keyGateway: this.getAttribute("key-gateway")?.trim() || "",
      streamPrefix: this.getAttribute("stream-prefix")?.trim() || "",
      authToken: this.getAttribute("auth-token")?.trim() || "",
      gatewayToken:
        this.getAttribute("gateway-token")?.trim() ||
        this.getAttribute("auth-token")?.trim() ||
        "",
      epKey: this.getAttribute("ep-key")?.trim() || "",
      applyAuthToUrl: (u) => this.applyAuthToUrl(u),
      onStealthDetected: (version) => {
        if (!this.detectedStealth || (version === 2 && !this.detectedStealthV2)) {
          this.detectedStealth = true;
          if (version === 2) this.detectedStealthV2 = true;
          this.updateStatsHud();
        }
      },
    }));

    const hls = new Hls({
      enableWorker: true,
      enableSoftwareAES: true,
      progressive: false,
      lowLatencyMode: false,
      backBufferLength: 60,
      loader: stealthLoader,
      xhrSetup: (xhr, url) => {
        const isGatewayKey = url.includes("/api/key");
        if (withCreds || isGatewayKey) xhr.withCredentials = false;
        if (withCreds && !isGatewayKey) xhr.withCredentials = true;
        if (authHeader && !isGatewayKey) {
          xhr.setRequestHeader("Authorization", authHeader);
        }
      },
    });
    this.hls = hls;
    hls.loadSource(src);
    hls.attachMedia(this.video);

    hls.on(Hls.Events.MANIFEST_PARSED, (_e, data) => {
      this.spinner.classList.remove("show");
      const rawA = data.audioTracks?.length
        ? data.audioTracks
        : hls.audioTracks.length
        ? hls.audioTracks
        : (this.meta?.audio_tracks || []).map((a) => ({ name: a.name, lang: a.language, default: a.is_default }));
      this.audioTracks = rawA.map((a, idx) => ({
        index: idx,
        name: a.name || `Audio ${idx + 1}`,
        lang: a.lang || "und",
      }));
      const defA = rawA.findIndex((a) => Boolean((a as { default?: boolean }).default));
      this.activeAudioIdx = Math.max(0, hls.audioTrack >= 0 ? hls.audioTrack : defA >= 0 ? defA : 0);
      this.syncTrackButtons();

      const rawS = data.subtitleTracks?.length
        ? data.subtitleTracks
        : hls.subtitleTracks.length
        ? hls.subtitleTracks
        : (this.meta?.subtitle_tracks || []).map((s) => ({ name: s.name, lang: s.language, id: s.id }));
      const extKeep = this.subTracks.filter((x) => x.external);
      this.subTracks = [
        ...rawS.map((s, idx) => ({
          index: idx,
          id: this.meta?.subtitle_tracks?.[idx]?.id || `sub_${idx}`,
          name: s.name || `Subtitle ${idx + 1}`,
          lang: s.lang || "und",
        })),
        ...extKeep,
      ];
      hls.subtitleDisplay = false;
      hls.subtitleTrack = -1;
      this.syncTrackButtons();

      if (this.hasAttribute("autoplay") && this.getAttribute("autoplay") !== "false") {
        void this.video.play().catch(() => {});
      }
    });

    hls.on(Hls.Events.LEVEL_LOADED, (_e, data) => {
      if (data.details?.fragments?.some((f) => f.decryptdata && f.decryptdata.method === "AES-128")) {
        this.detectedAes128 = true;
        this.updateStatsHud();
      }
    });

    hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, (_e, d) => {
      this.audioTracks = d.audioTracks.map((a, idx) => ({
        index: idx,
        name: a.name || `Audio ${idx + 1}`,
        lang: a.lang || "und",
      }));
      if (hls.audioTrack >= 0) this.activeAudioIdx = hls.audioTrack;
      this.syncTrackButtons();
    });

    hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_e, d) => {
      this.activeAudioIdx = d.id;
      this.syncTrackButtons();
      this.emitEvent("bunkai:track", { kind: "audio", index: d.id, label: this.audioTracks[d.id]?.name || "" });
      if (this.menu === "audio") this.renderMenu();
    });

    hls.on(Hls.Events.LEVEL_SWITCHED, (_e, data) => {
      const lv = hls.levels[data.level];
      if (!lv) return;
      this.activeLevelLabel = lv.height ? `${lv.height}p` : `L${data.level}`;
      if (lv.height >= 2000) {
        this.resBadge.textContent = "4K";
        this.resBadge.style.display = "block";
      } else if (lv.height >= 1000) {
        this.resBadge.textContent = "HD";
        this.resBadge.style.display = "block";
      } else {
        this.resBadge.style.display = "none";
      }
      this.emitEvent("bunkai:quality", { level: data.level, label: this.activeLevelLabel, height: lv.height });
      this.updateStatsHud();
    });

    hls.on(Hls.Events.FRAG_LOADED, (_e, data) => {
      const ms = Math.max(1, Math.round((data.frag.stats.loading.end || 0) - (data.frag.stats.loading.start || 0)));
      const seg = data.frag.url.split("/").slice(-2).join("/");
      this.lastFragText = `${seg} (${fmtBytes(data.frag.stats.loaded || 0)}, ${ms}ms)`;
      if (data.frag.decryptdata?.method === "AES-128") this.detectedAes128 = true;
      this.updateStatsHud();
    });

    hls.on(Hls.Events.ERROR, (_e, data) => {
      if (data.fatal) {
        this.showError(`Stream error: ${data.details}${data.response?.code ? ` (HTTP ${data.response.code})` : ""}`);
      }
    });
  }

  public play() {
    return this.video.play();
  }

  public pause() {
    this.video.pause();
  }

  public togglePlay() {
    if (this.video.paused) {
      void this.video.play().catch((e) => this.showError(String(e)));
      if (this.hasStarted) this.flashRipple(ICONS.play);
    } else {
      this.video.pause();
      this.flashRipple(ICONS.pause);
    }
  }

  public seek(sec: number) {
    const maxDur = this.getDuration() || 999999;
    this.video.currentTime = Math.max(0, Math.min(maxDur, sec));
    this.onTimeUpdate();
  }

  public stepFrame(dir: -1 | 1) {
    this.video.pause();
    const fps = this.meta?.fps && this.meta.fps > 1 ? this.meta.fps : 23.976;
    this.seek(this.video.currentTime + dir / fps);
    this.showToast(`Frame ${dir > 0 ? "+1" : "−1"} (${fmtTime(this.video.currentTime)})`, undefined, 900);
  }

  public setLoopA() {
    this.loopA = this.video.currentTime;
    if (this.loopB !== null && this.loopB <= this.loopA) this.loopB = null;
    this.updateAbVisuals();
    this.showToast(`Loop A set: ${fmtTime(this.loopA)}`, undefined, 1600);
  }

  public setLoopB() {
    if (this.loopA === null) this.loopA = 0;
    const t = this.video.currentTime;
    if (t > this.loopA + 0.3) {
      this.loopB = t;
      this.updateAbVisuals();
      this.startRafIfNeeded();
      this.showToast(`Loop A–B: ${fmtTime(this.loopA)} → ${fmtTime(this.loopB)}`, undefined, 1800);
    }
  }

  public clearAbLoop() {
    this.loopA = null;
    this.loopB = null;
    this.updateAbVisuals();
  }

  private updateAbVisuals() {
    const dur = this.getDuration();
    if (this.loopA !== null && this.loopB !== null && dur > 0) {
      this.abRangeEl.style.left = `${(this.loopA / dur) * 100}%`;
      this.abRangeEl.style.width = `${((this.loopB - this.loopA) / dur) * 100}%`;
      this.abRangeEl.style.display = "block";
      this.abChip.textContent = `${fmtTime(this.loopA)}–${fmtTime(this.loopB)}`;
      this.abChip.classList.add("show");
    } else if (this.loopA !== null) {
      this.abRangeEl.style.display = "none";
      this.abChip.textContent = `A: ${fmtTime(this.loopA)}`;
      this.abChip.classList.add("show");
    } else {
      this.abRangeEl.style.display = "none";
      this.abChip.classList.remove("show");
    }
  }

  public setAspectMode(mode: AspectMode) {
    this.aspectMode = mode;
    this.video.classList.remove("aspect-fill", "aspect-16-9", "aspect-21-9", "aspect-4-3");
    if (mode === "fill") this.video.classList.add("aspect-fill");
    else if (mode === "16:9") this.video.classList.add("aspect-16-9");
    else if (mode === "21:9") this.video.classList.add("aspect-21-9");
    else if (mode === "4:3") this.video.classList.add("aspect-4-3");
    this.recomputeSubRect();
    this.showToast(`Aspect: ${mode.toUpperCase()}`, undefined, 1200);
  }

  private cycleAspectMode() {
    const idx = ASPECT_CYCLE.indexOf(this.aspectMode);
    this.setAspectMode(ASPECT_CYCLE[(idx + 1) % ASPECT_CYCLE.length]);
  }

  public toggleTheater() {
    this.theaterOn = !this.theaterOn;
    this.theaterBtn.innerHTML = this.theaterOn ? ICONS.theaterExit : ICONS.theater;
    this.theaterBtn.classList.toggle("is-on", this.theaterOn);
    this.emitEvent("bunkai:theater", { enabled: this.theaterOn });
  }

  public async triggerCast() {
    const v = this.video as HTMLVideoElement & {
      remote?: { prompt?: () => Promise<void> };
      webkitShowPlaybackTargetPicker?: () => void;
    };
    try {
      if (v.webkitShowPlaybackTargetPicker) v.webkitShowPlaybackTargetPicker();
      else if (v.remote?.prompt) await v.remote.prompt();
    } catch {
      this.showToast("No cast devices available");
    }
  }

  public async captureScreenshot() {
    if (!this.video.videoWidth || !this.video.videoHeight) return;
    try {
      const c = document.createElement("canvas");
      c.width = this.video.videoWidth;
      c.height = this.video.videoHeight;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(this.video, 0, 0, c.width, c.height);

      // Optional subtitle composite (simple bottom cue text)
      const activeText = Array.from(this.subStage.querySelectorAll(".bp-sub-cue, .bp-vtt-cue"))
        .map((n) => (n.textContent || "").trim())
        .filter(Boolean);
      if (activeText.length > 0) {
        const fs = Math.max(20, Math.round(c.height * 0.04));
        ctx.font = `600 ${fs}px "Noto Sans Thai", "Inter", sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = Math.max(3, fs * 0.14);
        ctx.strokeStyle = "rgba(0,0,0,0.9)";
        ctx.fillStyle = "#fff";
        let y = c.height - fs * 1.4;
        for (let i = activeText.length - 1; i >= 0; i--) {
          const lines = activeText[i].split("\n");
          for (let j = lines.length - 1; j >= 0; j--) {
            ctx.strokeText(lines[j], c.width / 2, y);
            ctx.fillText(lines[j], c.width / 2, y);
            y -= fs * 1.25;
          }
        }
      }

      const dataUrl = c.toDataURL("image/png");
      this.flashEl.classList.remove("go");
      void this.flashEl.offsetWidth;
      this.flashEl.classList.add("go");

      const a = document.createElement("a");
      a.href = dataUrl;
      const slug = (this.meta?.title || "bunkai-frame").replace(/[^\w\-]+/g, "_").slice(0, 48);
      a.download = `${slug}_${fmtTime(this.video.currentTime).replace(/:/g, "-")}.png`;
      a.click();
      this.showToast(`Captured ${c.width}×${c.height} PNG`);
      this.emitEvent("bunkai:screenshot", {
        width: c.width,
        height: c.height,
        time: this.video.currentTime,
      });
    } catch {
      this.showToast("Screenshot blocked by CORS policy");
    }
  }

  private async shareCurrentTimestamp() {
    const sec = Math.floor(this.video.currentTime || 0);
    try {
      const u = new URL(location.href);
      u.searchParams.set("start", String(sec));
      await navigator.clipboard.writeText(u.toString());
      this.showToast(`Copied link at ${fmtTime(sec)}`);
    } catch {
      this.showToast(`Link timestamp: ?start=${sec}`);
    }
  }

  private startUpnext() {
    if (!this.nextSrc || this.upnextTimer !== null || this.upnextDismissed) return;
    this.upnextLeft = 5;
    (this.upnextEl.querySelector(".bp-upnext-kicker") as HTMLDivElement).textContent = `Up Next in ${this.upnextLeft}s`;
    (this.upnextEl.querySelector(".bp-upnext-title") as HTMLDivElement).textContent = this.nextTitle || "Next Episode";
    this.upnextEl.classList.add("show");
    this.upnextTimer = window.setInterval(() => {
      this.upnextLeft -= 1;
      if (this.upnextLeft <= 0) {
        this.triggerNextEpisode();
      } else {
        (this.upnextEl.querySelector(".bp-upnext-kicker") as HTMLDivElement).textContent = `Up Next in ${this.upnextLeft}s`;
      }
    }, 1000);
  }

  private stopUpnext() {
    if (this.upnextTimer !== null) {
      window.clearInterval(this.upnextTimer);
      this.upnextTimer = null;
    }
    this.upnextEl.classList.remove("show");
  }

  private triggerNextEpisode() {
    const next = { src: this.nextSrc, title: this.nextTitle };
    this.stopUpnext();
    if (!next.src) return;
    this.emitEvent("bunkai:next", next, true);
    void this.load(next.src);
  }

  private syncMediaSession() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.meta?.title || document.title || "BunkaiHLS Stream",
        artist: "BunkaiHLS",
        album: this.meta?.chapters?.find((c) => this.video.currentTime >= c.start && this.video.currentTime < c.end)?.title || "",
      });
      navigator.mediaSession.setActionHandler("play", () => void this.play());
      navigator.mediaSession.setActionHandler("pause", () => this.pause());
      navigator.mediaSession.setActionHandler("seekbackward", () => this.seek(this.video.currentTime - 10));
      navigator.mediaSession.setActionHandler("seekforward", () => this.seek(this.video.currentTime + 10));
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") this.seek(d.seekTime);
      });
      if (this.nextSrc) {
        navigator.mediaSession.setActionHandler("nexttrack", () => this.triggerNextEpisode());
      }
      const dur = this.getDuration();
      if (dur > 0 && navigator.mediaSession.setPositionState) {
        navigator.mediaSession.setPositionState({
          duration: dur,
          playbackRate: this.video.playbackRate || 1,
          position: Math.min(dur, Math.max(0, this.video.currentTime || 0)),
        });
      }
    } catch {
      // ignore unsupported MediaSession handlers
    }
  }

  private sampleAmbient() {
    if (!this.ambientEnabled || this.video.paused || !this.video.videoWidth) return;
    const now = performance.now();
    if (now - this.lastAmbientSample < 240) return;
    this.lastAmbientSample = now;
    try {
      if (!this.ambientCanvas) {
        this.ambientCanvas = document.createElement("canvas");
        this.ambientCanvas.width = 16;
        this.ambientCanvas.height = 9;
        this.ambientCtx = this.ambientCanvas.getContext("2d", { willReadFrequently: true });
      }
      if (!this.ambientCtx) return;
      this.ambientCtx.drawImage(this.video, 0, 0, 16, 9);
      const d = this.ambientCtx.getImageData(0, 0, 16, 9).data;
      let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
      let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
      for (let i = 0; i < d.length; i += 4) {
        const px = (i / 4) % 16;
        if (px < 8) { r1 += d[i]; g1 += d[i + 1]; b1 += d[i + 2]; n1++; }
        else { r2 += d[i]; g2 += d[i + 1]; b2 += d[i + 2]; n2++; }
      }
      const primary = `${Math.round(r1 / n1)},${Math.round(g1 / n1)},${Math.round(b1 / n1)}`;
      const secondary = `${Math.round(r2 / n2)},${Math.round(g2 / n2)},${Math.round(b2 / n2)}`;
      this.dispatchEvent(
        new CustomEvent("bunkai:ambient", {
          detail: { enabled: true, primary, secondary },
          bubbles: true,
          composed: true,
        })
      );
    } catch {
      // canvas tainted
    }
  }

  private startRafIfNeeded() {
    const activeAss = this.getActiveAssDoc(this.activeSubIdx);
    const dualAss = this.getActiveAssDoc(this.dualSubIdx);
    const need =
      !this.video.paused &&
      (Boolean(activeAss?.hasAnimations) ||
        Boolean(dualAss?.hasAnimations) ||
        (this.loopA !== null && this.loopB !== null));
    if (need && this.rafId === null) {
      const tick = () => {
        if (this.video.paused) {
          this.rafId = null;
          return;
        }
        if (this.loopA !== null && this.loopB !== null && this.video.currentTime >= this.loopB) {
          this.video.currentTime = this.loopA;
        }
        this.renderSubtitles();
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } else if (!need) {
      this.stopRaf();
    }
  }

  private stopRaf() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public getMetadata() {
    return this.meta;
  }

  public setMenu(next: MenuKind) {
    this.menu = next;
    this.menuPopover.classList.toggle("open", next !== null);
    this.classList.toggle("menu-open", next !== null);
    if (next) {
      this.centerPlay.classList.add("hidden");
      this.clearHideTimer();
      this.classList.add("controls-shown");
      this.classList.remove("is-idle");
      this.renderMenu();
    } else {
      if (this.video.paused) this.centerPlay.classList.remove("hidden");
      this.pokeControls();
    }
  }

  private showError(msg: string) {
    this.spinner.classList.remove("show");
    this.errBox.textContent = msg;
    this.errBox.classList.add("show");
  }

  private getDuration(): number {
    return Number.isFinite(this.video.duration) && this.video.duration > 0
      ? this.video.duration
      : this.meta?.duration || 0;
  }

  private updateVolumeIcon() {
    if (this.video.muted || this.video.volume === 0) this.volBtn.innerHTML = ICONS.volMute;
    else if (this.video.volume < 0.5) this.volBtn.innerHTML = ICONS.volLow;
    else this.volBtn.innerHTML = ICONS.volHigh;
    this.volBtn.appendChild(this.volBadge);
    this.volSlider.value = String(this.video.muted ? 0 : this.video.volume);
  }

  private flashRipple(iconSvg: string) {
    this.ripple.innerHTML = iconSvg;
    this.ripple.classList.remove("pop");
    void this.ripple.offsetWidth;
    this.ripple.classList.add("pop");
  }

  private toggleFullscreen() {
    if (document.fullscreenElement === this) void document.exitFullscreen();
    else void this.requestFullscreen?.().catch(() => {});
  }

  private async togglePiP() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await this.video.requestPictureInPicture();
    } catch { /* ignore */ }
  }

  private clearHideTimer() {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private pokeControls() {
    this.classList.add("controls-shown");
    this.classList.remove("is-idle");
    this.clearHideTimer();
    if (!this.video.paused && !this.menu && !this.isScrubbing) {
      this.hideTimer = window.setTimeout(() => this.hideControlsNow(), 2500);
    }
  }

  private hideControlsNow() {
    this.classList.remove("controls-shown");
    if (!this.video.paused && !this.menu) this.classList.add("is-idle");
  }

  private syncTrackButtons() {
    if (this.audioTracks.length > 1) {
      this.audioBtn.style.display = "inline-flex";
      const cur = this.audioTracks.find((a) => a.index === this.activeAudioIdx) ?? this.audioTracks[0];
      this.audioBadge.textContent = (cur?.lang || "").slice(0, 2).toUpperCase();
    } else {
      this.audioBtn.style.display = "none";
    }
    this.ccBtn.classList.toggle("is-on", this.activeSubMode !== "off");
    this.ccBadge.style.display = this.dualSubMode !== "off" && this.dualSubIdx >= 0 ? "block" : "none";
  }

  private getActiveAssDoc(idx: number): ParsedAss | null {
    if (idx < 0) return null;
    const item = this.subTracks[idx];
    if (!item) return null;
    return this.assDocs[item.id] ?? null;
  }

  private selectSubtitle(idx: number, mode: "off" | "ass" | "vtt" | "pgs") {
    this.activeSubIdx = idx;
    this.activeSubMode = idx < 0 ? "off" : mode;
    if (this.hls) {
      const item = this.subTracks[idx];
      if (this.activeSubMode === "vtt" && item && !item.external && !this.vttDocs[idx]) {
        this.hls.subtitleTrack = idx;
        this.hls.subtitleDisplay = true;
      } else {
        this.hls.subtitleDisplay = false;
        this.hls.subtitleTrack = -1;
      }
    }
    this.syncTrackButtons();
    this.startRafIfNeeded();
    this.renderSubtitles();
    this.updateStatsHud();
    if (idx >= 0) {
      this.emitEvent("bunkai:track", { kind: "subtitle", index: idx, mode, label: this.subTracks[idx]?.name || "" });
    }
  }

  private selectDualSubtitle(idx: number, mode: "off" | "ass" | "vtt" | "pgs") {
    this.dualSubIdx = idx;
    this.dualSubMode = idx < 0 ? "off" : mode;
    this.syncTrackButtons();
    this.startRafIfNeeded();
    this.renderSubtitles();
  }

  private recomputeSubRect() {
    const cw = this.clientWidth || 1;
    const ch = this.clientHeight || 1;
    let rw = cw;
    let rh = ch;
    if (this.aspectMode === "fit") {
      const vw = this.video.videoWidth || this.meta?.resolutions?.[0]?.width || 16;
      const vh = this.video.videoHeight || this.meta?.resolutions?.[0]?.height || 9;
      const scale = Math.min(cw / vw, ch / vh);
      rw = Math.max(80, Math.round(vw * scale));
      rh = Math.max(60, Math.round(vh * scale));
    }
    this.videoRect = { width: rw, height: rh };
    this.subStage.style.width = `${rw}px`;
    this.subStage.style.height = `${rh}px`;
    this.renderSubtitles();
  }

  private renderChapterGaps() {
    this.chGaps.innerHTML = "";
    const chs = this.meta?.chapters ?? [];
    const dur = this.getDuration();
    if (dur <= 0 || chs.length === 0) {
      this.chTrigger.style.display = "none";
      return;
    }
    for (const ch of chs) {
      if (ch.start > 0.2 && ch.start < dur - 0.2) {
        const g = document.createElement("div");
        g.className = "bp-ch-gap";
        g.style.left = `${(ch.start / dur) * 100}%`;
        this.chGaps.appendChild(g);
      }
    }
  }

  private resolveAssOverrideColor(overrideHex: string, assColor: string): string {
    const clean = overrideHex.trim();
    let r = 0, g = 0, b = 0;
    const m6 = clean.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
    const m3 = !m6 ? clean.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i) : null;
    if (m6) {
      r = parseInt(m6[1], 16);
      g = parseInt(m6[2], 16);
      b = parseInt(m6[3], 16);
    } else if (m3) {
      r = parseInt(m3[1] + m3[1], 16);
      g = parseInt(m3[2] + m3[2], 16);
      b = parseInt(m3[3] + m3[3], 16);
    } else {
      return overrideHex;
    }
    const ma = assColor.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/i);
    const a = ma ? ma[1] : "1";
    return `rgba(${r},${g},${b},${a})`;
  }

  private appendSpanLine(container: HTMLElement, spans: AssRenderedSpan[]) {
    const lineDiv = document.createElement("div");
    const isBox = this.subBgMode === "box60" || this.subBgMode === "box90";
    if (isBox) {
      lineDiv.style.background = this.subBgMode === "box90" ? "rgba(0, 0, 0, 0.9)" : "rgba(0, 0, 0, 0.62)";
      lineDiv.style.padding = "2px 10px";
      lineDiv.style.borderRadius = "6px";
      lineDiv.style.display = "inline-block";
      lineDiv.style.margin = "1px 0";
    }
    for (const sp of spans) {
      const s = document.createElement("span");
      s.textContent = sp.text;
      s.style.fontFamily = sp.fontFamily;
      s.style.fontSize = `${sp.fontSizePx}px`;
      s.style.fontWeight = sp.bold ? "700" : "500";
      s.style.fontStyle = sp.italic ? "italic" : "normal";
      if (sp.underline || sp.strikeOut) {
        s.style.textDecoration = `${sp.underline ? "underline" : ""} ${sp.strikeOut ? "line-through" : ""}`.trim();
      }
      if (sp.spacing) s.style.letterSpacing = `${sp.spacing.toFixed(1)}px`;
      const effectiveColor = this.subColor !== "auto" ? this.resolveAssOverrideColor(this.subColor, sp.color) : sp.color;
      const o = sp.outline;
      if (this.subBgMode === "shadow") {
        s.style.textShadow = "0 2px 6px rgba(0,0,0,0.95), 0 0 3px #000";
      } else if (isBox) {
        s.style.textShadow = "0 1px 3px rgba(0,0,0,0.95)";
      } else {
        s.style.textShadow = `${-o}px ${-o}px 0 ${sp.outlineColor}, ${o}px ${-o}px 0 ${sp.outlineColor}, ${-o}px ${o}px 0 ${sp.outlineColor}, ${o}px ${o}px 0 ${sp.outlineColor}, 0 ${sp.shadow + 1}px 4px rgba(0,0,0,0.85)`;
      }
      if (sp.karaokeProgress !== null) {
        const pct = Math.round(sp.karaokeProgress * 100);
        s.style.backgroundImage = `linear-gradient(90deg, ${effectiveColor} ${pct}%, ${sp.secondaryColor} ${pct}%)`;
        s.style.webkitBackgroundClip = "text";
        s.style.backgroundClip = "text";
        s.style.color = "transparent";
        s.style.textShadow = "none";
        s.style.filter = isBox
          ? "none"
          : this.subBgMode === "shadow"
          ? "drop-shadow(0 2px 4px rgba(0,0,0,0.95))"
          : `drop-shadow(0 0 ${Math.max(1, o)}px ${sp.outlineColor})`;
      } else {
        s.style.color = effectiveColor;
      }
      lineDiv.appendChild(s);
    }
    if (isBox) {
      const row = document.createElement("div");
      row.appendChild(lineDiv);
      container.appendChild(row);
    } else {
      container.appendChild(lineDiv);
    }
  }

  private renderSubtitles() {
    this.subStage.innerHTML = "";
    const t = this.video.currentTime - this.subOffset;

    // 1. Primary subtitle
    if (this.activeSubMode === "pgs" && this.activeSubIdx >= 0) {
      const item = this.subTracks[this.activeSubIdx];
      const pdoc = item ? this.pgsDocs[item.id] : undefined;
      if (pdoc && pdoc.manifest.cues.length > 0) {
        const cw = Math.max(1, pdoc.manifest.canvas_width);
        const ch = Math.max(1, pdoc.manifest.canvas_height);
        for (const cue of pdoc.manifest.cues) {
          if (t >= cue.start && t <= cue.end) {
            const img = document.createElement("img");
            img.className = "bp-pgs-cue";
            img.src = this.applyAuthToUrl(resolveRel(pdoc.baseUrl, cue.uri));
            img.alt = "";
            img.style.left = `${(cue.x / cw) * 100}%`;
            img.style.top = `${(cue.y / ch) * 100}%`;
            img.style.width = `${(cue.w / cw) * 100}%`;
            img.style.height = `${(cue.h / ch) * 100}%`;
            this.subStage.appendChild(img);
          }
        }
      }
    } else if (this.activeSubMode === "ass" && this.activeSubIdx >= 0) {
      const doc = this.getActiveAssDoc(this.activeSubIdx);
      if (doc) {
        const cues = renderActiveAssCues(doc, t, this.videoRect.height, this.subScale);
        for (const cue of cues) {
          const node = document.createElement("div");
          node.className = "bp-sub-cue";
          node.style.zIndex = String(10 + cue.layer);
          node.style.opacity = String(cue.opacity);
          if (cue.blurPx > 0.2) node.style.filter = `blur(${cue.blurPx.toFixed(1)}px)`;
          const xforms: string[] = [];
          if (cue.posXPct !== null && cue.posYPct !== null) {
            node.style.left = `${cue.posXPct}%`;
            node.style.top = `${cue.posYPct}%`;
            xforms.push("translate(-50%, -50%)");
          } else if (cue.alignment >= 7) {
            node.style.top = `${cue.marginVPct}%`;
            node.style.left = "5%";
            node.style.right = "5%";
            node.style.textAlign = cue.alignment === 7 ? "left" : cue.alignment === 9 ? "right" : "center";
          } else if (cue.alignment >= 4) {
            node.style.top = "50%";
            node.style.left = "5%";
            node.style.right = "5%";
            xforms.push("translateY(-50%)");
            node.style.textAlign = cue.alignment === 4 ? "left" : cue.alignment === 6 ? "right" : "center";
          } else {
            node.dataset.anchor = "bottom";
            node.style.bottom = this.subVertPct === 6 ? `${Math.max(cue.marginVPct, 6)}%` : `${this.subVertPct}%`;
            node.style.left = "5%";
            node.style.right = "5%";
            node.style.textAlign = cue.alignment === 1 ? "left" : cue.alignment === 3 ? "right" : "center";
          }
          if (Math.abs(cue.rotateDeg) > 0.1) xforms.push(`rotate(${cue.rotateDeg.toFixed(2)}deg)`);
          if (Math.abs(cue.scaleX - 1) > 0.02 || Math.abs(cue.scaleY - 1) > 0.02) {
            xforms.push(`scale(${cue.scaleX.toFixed(2)}, ${cue.scaleY.toFixed(2)})`);
          }
          if (xforms.length > 0 && node.dataset.anchor !== "bottom") {
            node.style.transform = xforms.join(" ");
          }
          for (const spanLine of cue.lines) {
            this.appendSpanLine(node, spanLine);
          }
          this.subStage.appendChild(node);
        }
      }
    } else if (this.activeSubMode === "vtt" && this.activeSubIdx >= 0) {
      const cues = this.vttDocs[this.activeSubIdx];
      const active = cues ? cues.filter((c) => t >= c.start && t <= c.end) : [];
      if (active.length > 0) {
        const wrap = document.createElement("div");
        wrap.className = "bp-vtt-wrap";
        wrap.style.paddingBottom = `${this.subVertPct}%`;
        for (const c of active) {
          const node = document.createElement("div");
          node.className = "bp-vtt-cue";
          node.style.fontSize = `${Math.max(12, Math.round(this.videoRect.height * 0.036 * this.subScale))}px`;
          const vttColor = this.subColor === "auto" ? "#f8fafc" : this.subColor;
          node.style.color = vttColor;
          if (this.subBgMode === "outline") {
            node.style.background = "transparent";
            node.style.textShadow = "-1.5px -1.5px 0 #000, 1.5px -1.5px 0 #000, -1.5px 1.5px 0 #000, 1.5px 1.5px 0 #000";
          } else if (this.subBgMode === "shadow") {
            node.style.background = "transparent";
            node.style.textShadow = "0 2px 6px rgba(0,0,0,0.95), 0 0 3px #000";
          } else if (this.subBgMode === "box90") {
            node.style.background = "rgba(0, 0, 0, 0.9)";
          } else {
            node.style.background = "rgba(0, 0, 0, 0.62)";
          }
          node.textContent = c.text;
          wrap.appendChild(node);
        }
        this.subStage.appendChild(wrap);
      }
    }

    // 2. Secondary dual subtitle (always cleanly anchored at top)
    if (this.dualSubMode !== "off" && this.dualSubIdx >= 0 && this.dualSubIdx !== this.activeSubIdx) {
      let dualTexts: string[] = [];
      if (this.dualSubMode === "ass") {
        const doc = this.getActiveAssDoc(this.dualSubIdx);
        if (doc) {
          dualTexts = renderActiveAssCues(doc, t, this.videoRect.height, this.subScale)
            .map((c) => c.textLines.join("\n"))
            .filter(Boolean);
        }
      } else {
        const cues = this.vttDocs[this.dualSubIdx];
        if (cues) {
          dualTexts = cues.filter((c) => t >= c.start && t <= c.end).map((c) => c.text);
        }
      }
      if (dualTexts.length > 0) {
        const wrap = document.createElement("div");
        wrap.className = "bp-dual-wrap";
        for (const txt of dualTexts) {
          const node = document.createElement("div");
          node.className = "bp-dual-cue";
          node.style.fontSize = `${Math.max(11, Math.round(this.videoRect.height * 0.03 * this.subScale))}px`;
          node.textContent = txt;
          wrap.appendChild(node);
        }
        this.subStage.appendChild(wrap);
      }
    }
  }

  private onTimeUpdate() {
    const t = this.video.currentTime || 0;
    const dur = this.getDuration();
    if (this.loopA !== null && this.loopB !== null && t >= this.loopB) {
      this.video.currentTime = this.loopA;
      return;
    }

    const pct = dur > 0 ? Math.min(100, (t / dur) * 100) : 0;
    this.scrubInput.max = String(dur || 100);
    this.scrubInput.value = String(t);
    this.scrubFill.style.width = `${pct}%`;
    this.scrubThumb.style.left = `${pct}%`;
    this.timeEl.innerHTML = `${fmtTime(t)} <span>/ ${fmtTime(dur)}</span>`;

    if (this.video.buffered.length > 0 && dur > 0) {
      const end = this.video.buffered.end(this.video.buffered.length - 1);
      this.scrubBuf.style.width = `${Math.min(100, (end / dur) * 100)}%`;
    }

    const ch = this.meta?.chapters?.find((c) => t >= c.start && t < c.end);
    if (ch) {
      this.chTrigger.style.display = "inline-flex";
      this.chTriggerTxt.textContent = ch.title;
    } else if (this.meta?.chapters?.length) {
      this.chTrigger.style.display = "inline-flex";
      this.chTriggerTxt.textContent = "Chapters";
    } else {
      this.chTrigger.style.display = "none";
    }

    const si = this.meta?.skip_intro;
    const so = this.meta?.skip_outro;
    if (si && t >= si.start && t < si.end - 0.5) {
      if (this.skipBtn.dataset.kind !== "intro") {
        this.skipBtn.dataset.kind = "intro";
        this.skipBtn.innerHTML = `Skip Intro ${ICONS.skipFwd}`;
      }
      this.skipBtn.classList.add("show");
      this.classList.add("skip-shown");
    } else if (so && t >= so.start && t < so.end - 0.5) {
      if (this.skipBtn.dataset.kind !== "outro") {
        this.skipBtn.dataset.kind = "outro";
        this.skipBtn.innerHTML = `Skip Outro ${ICONS.skipFwd}`;
      }
      this.skipBtn.classList.add("show");
      this.classList.add("skip-shown");
    } else {
      this.skipBtn.dataset.kind = "";
      this.skipBtn.classList.remove("show");
      this.classList.remove("skip-shown");
    }

    // Up Next trigger near end of stream
    if (this.nextSrc && !this.upnextDismissed && dur >= 20 && dur - t <= 6 && t > 1) {
      this.startUpnext();
    }

    // Analytics milestones (25/50/75/90/100%)
    if (dur > 0) {
      for (const m of MILESTONES) {
        if (pct >= m && !this.milestonesFired.has(m)) {
          this.milestonesFired.add(m);
          this.emitEvent("bunkai:milestone", { percent: m, currentTime: t, duration: dur }, true);
        }
      }
    }

    this.sampleAmbient();
    this.persistResume(false);
    this.renderSubtitles();
    this.updateStatsHud();
    this.emitState(false);
  }

  private emitState(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastStateEmit < 250) return;
    this.lastStateEmit = now;
    this.dispatchEvent(
      new CustomEvent("bunkai:state", {
        detail: {
          currentTime: this.video.currentTime || 0,
          duration: this.getDuration(),
          paused: this.video.paused,
          muted: this.video.muted,
          src: this.currentSrc,
        },
        bubbles: true,
        composed: true,
      })
    );
  }

  private updateStatsHud() {
    if (!this.showStats) return;
    let buf = 0;
    const t = this.video.currentTime || 0;
    for (let i = 0; i < this.video.buffered.length; i++) {
      if (t >= this.video.buffered.start(i) - 0.5 && t <= this.video.buffered.end(i) + 0.5) {
        buf = Math.max(0, this.video.buffered.end(i) - t);
        break;
      }
    }
    const bw = this.hls?.bandwidthEstimate ? `${(this.hls.bandwidthEstimate / 1e6).toFixed(1)} Mbps` : "—";
    let origin = "—";
    try { origin = new URL(this.currentSrc).host; } catch { /* ignore */ }
    const subLabel =
      this.activeSubMode === "off"
        ? "Off"
        : `${this.activeSubMode.toUpperCase()} #${this.activeSubIdx}${this.dualSubMode !== "off" ? ` + Dual #${this.dualSubIdx}` : ""}`;
    this.statsBody.innerHTML = `
      <div class="bp-stats-row"><span>Resolution</span><span>${this.video.videoWidth}×${this.video.videoHeight} (${this.activeLevelLabel})</span></div>
      <div class="bp-stats-row"><span>Codec</span><span>${this.meta?.video_codec?.toUpperCase() || "HLS"} · fMP4</span></div>
      <div class="bp-stats-row"><span>Encryption</span><span>${this.detectedAes128 ? "AES-128" : "None"}</span></div>
      <div class="bp-stats-row"><span>Protection</span><span>${this.detectedStealth ? (this.detectedStealthV2 ? "Stealth v2 (Vault)" : this.getAttribute("key-gateway") ? "Stealth .bin + KeyGW" : "Stealth .bin + AES") : "Standard HLS"}</span></div>
      <div class="bp-stats-row"><span>Bandwidth</span><span>${bw}</span></div>
      <div class="bp-stats-row"><span>Buffer</span><span>${buf.toFixed(1)} s</span></div>
      <div class="bp-stats-row"><span>Audio / Sub</span><span>#${this.activeAudioIdx} / ${subLabel}</span></div>
      <div class="bp-stats-row"><span>DSP / Aspect</span><span>${this.gainPct}%${this.nightMode ? " NM" : ""} · ${this.aspectMode}</span></div>
      <div class="bp-stats-row"><span>Fonts / Thumbs</span><span>${this.meta?.fonts?.length || 0}F · ${this.thumbCues.length}T</span></div>
      <div class="bp-stats-row"><span>Origin</span><span>${origin}</span></div>
      <div class="bp-stats-row"><span>Last Fetch</span><span>${this.lastFragText}</span></div>
    `;
  }

  private renderSubTabs(active: "subs" | "subs-dual" | "subs-style") {
    const tabs = document.createElement("div");
    tabs.className = "bp-tab-row";
    const defs: [typeof active, string][] = [
      ["subs", "Primary"],
      ["subs-dual", "Dual (2nd)"],
      ["subs-style", "Style"],
    ];
    for (const [k, label] of defs) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `bp-tab-btn ${active === k ? "active" : ""}`;
      b.textContent = label;
      b.addEventListener("click", () => this.setMenu(k));
      tabs.appendChild(b);
    }
    this.menuPopover.appendChild(tabs);
  }

  private renderMenu() {
    const p = this.menuPopover;
    p.innerHTML = "";
    const addHead = (title: string, backTo?: MenuKind, rightBtn?: { label: string; onClick: () => void }) => {
      const head = document.createElement("div");
      head.className = "bp-pop-head";
      const left = document.createElement("div");
      left.className = "bp-pop-head-left";
      if (backTo) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "bp-back-btn";
        b.innerHTML = ICONS.chevronLeft;
        b.addEventListener("click", () => this.setMenu(backTo));
        left.appendChild(b);
      }
      const sp = document.createElement("span");
      sp.textContent = title;
      left.appendChild(sp);
      head.appendChild(left);
      if (rightBtn) {
        const rb = document.createElement("button");
        rb.type = "button";
        rb.className = "bp-link-btn";
        rb.textContent = rightBtn.label;
        rb.addEventListener("click", rightBtn.onClick);
        head.appendChild(rb);
      }
      p.appendChild(head);
    };

    const makeItem = (
      label: string,
      active: boolean,
      onClick: () => void,
      rightHtml = ""
    ) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `bp-item ${active ? "active" : ""}`;
      btn.innerHTML = `
        <span class="bp-item-main">
          <span class="bp-item-check">${active ? ICONS.check : ""}</span>
          <span class="bp-item-label"></span>
        </span>
        <span class="bp-item-right">${rightHtml}</span>
      `;
      (btn.querySelector(".bp-item-label") as HTMLSpanElement).textContent = label;
      btn.addEventListener("click", onClick);
      return btn;
    };

    if (this.menu === "audio") {
      addHead(`Audio (${this.audioTracks.length})`);
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const renderItems = () => {
        list.innerHTML = "";
        const q = this.audioSearch.trim().toLowerCase();
        for (const a of this.audioTracks) {
          if (q && !`${a.name} ${a.lang}`.toLowerCase().includes(q)) continue;
          const active = a.index === this.activeAudioIdx;
          list.appendChild(
            makeItem(a.name, active, () => {
              this.activeAudioIdx = a.index;
              if (this.hls) this.hls.audioTrack = a.index;
              this.syncTrackButtons();
              this.setMenu(null);
            }, `<span class="bp-tag">${a.lang.toUpperCase()}</span>`)
          );
        }
      };
      if (this.audioTracks.length > 6) {
        const sw = document.createElement("div");
        sw.className = "bp-search-wrap";
        const inp = document.createElement("input");
        inp.className = "bp-search";
        inp.placeholder = "Filter language...";
        inp.value = this.audioSearch;
        inp.addEventListener("input", () => {
          this.audioSearch = inp.value;
          renderItems();
        });
        sw.appendChild(inp);
        p.appendChild(sw);
      }
      renderItems();
      p.appendChild(list);
      return;
    }

    if (this.menu === "subs" || this.menu === "subs-dual") {
      const isDual = this.menu === "subs-dual";
      addHead(
        isDual ? "Dual Subtitle (Top)" : `Subtitles (${this.subTracks.length})`,
        undefined,
        { label: "+ Load File", onClick: () => this.fileInput.click() }
      );
      this.renderSubTabs(this.menu);
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const renderItems = () => {
        list.innerHTML = "";
        const q = this.subSearch.trim().toLowerCase();
        if (!q) {
          list.appendChild(
            makeItem(
              "Off",
              isDual ? this.dualSubMode === "off" : this.activeSubMode === "off",
              () => {
                if (isDual) this.selectDualSubtitle(-1, "off");
                else this.selectSubtitle(-1, "off");
                this.setMenu(null);
              }
            )
          );
        }
        for (const s of this.subTracks) {
          if (q && !`${s.name} ${s.lang}`.toLowerCase().includes(q)) continue;
          const hasPgs = Boolean(this.pgsDocs[s.id]);
          const hasAss = Boolean(this.assDocs[s.id]);
          const isActive = isDual
            ? this.dualSubIdx === s.index && this.dualSubMode !== "off"
            : this.activeSubIdx === s.index && this.activeSubMode !== "off";
          list.appendChild(
            makeItem(
              s.name,
              isActive,
              () => {
                const mode = hasPgs ? "pgs" : hasAss ? "ass" : "vtt";
                if (isDual) this.selectDualSubtitle(s.index, mode);
                else this.selectSubtitle(s.index, mode);
                this.setMenu(null);
              },
              `<span class="bp-tag ${hasAss || hasPgs ? "ass" : ""}">${hasPgs ? "PGS" : hasAss ? "ASS" : s.external ? "EXT" : "VTT"}</span>`
            )
          );
        }
      };
      if (this.subTracks.length > 6) {
        const sw = document.createElement("div");
        sw.className = "bp-search-wrap";
        const inp = document.createElement("input");
        inp.className = "bp-search";
        inp.placeholder = "Filter subtitles...";
        inp.value = this.subSearch;
        inp.addEventListener("input", () => {
          this.subSearch = inp.value;
          renderItems();
        });
        sw.appendChild(inp);
        p.appendChild(sw);
      }
      renderItems();
      p.appendChild(list);
      return;
    }

    if (this.menu === "subs-style") {
      addHead("Sync & Style", undefined, { label: "+ Load File", onClick: () => this.fileInput.click() });
      this.renderSubTabs("subs-style");
      const box = document.createElement("div");
      box.className = "bp-style-section";
      const curHasAss = Boolean(this.getActiveAssDoc(this.activeSubIdx));
      const presetColors = ["#ffffff", "#fde047", "#67e8f9", "#86efac"];
      const normColor = this.subColor.toLowerCase();
      const isCustomColor = normColor !== "auto" && !presetColors.includes(normColor);
      box.innerHTML = `
        <div>
          <div class="bp-style-lbl">Font Size</div>
          <div class="bp-pill-row" data-group="scale">
            ${[0.75, 1, 1.25, 1.5].map((v) => `<button type="button" class="bp-opt-pill ${this.subScale === v ? "active" : ""}" data-val="${v}">${Math.round(v * 100)}%</button>`).join("")}
          </div>
        </div>
        <div>
          <div class="bp-style-lbl">Text Color</div>
          <div class="bp-color-row" data-group="color">
            <button type="button" class="bp-color-dot is-auto ${normColor === "auto" ? "active" : ""}" data-val="auto" title="Original subtitle color">Auto</button>
            ${[["#ffffff", "W"], ["#fde047", "Y"], ["#67e8f9", "C"], ["#86efac", "G"]].map(([hex, lbl]) => `<button type="button" class="bp-color-dot ${normColor === hex ? "active" : ""}" style="background:${hex}" data-val="${hex}">${lbl}</button>`).join("")}
            <label class="bp-color-dot bp-color-custom ${isCustomColor ? "active" : ""}" title="Custom color"${isCustomColor ? ` style="background:${this.subColor}"` : ""}>
              <span>+</span>
              <input type="color" class="bp-color-input" value="${isCustomColor ? this.subColor : "#ff66cc"}" aria-label="Custom subtitle color" />
            </label>
          </div>
        </div>
        <div>
          <div class="bp-style-lbl">Background & Position</div>
          <div class="bp-pill-row" data-group="bg">
            ${[["outline", "Outline"], ["shadow", "Shadow"], ["box60", "Box 60%"], ["box90", "Box 90%"]].map(([k, lbl]) => `<button type="button" class="bp-opt-pill ${this.subBgMode === k ? "active" : ""}" data-val="${k}">${lbl}</button>`).join("")}
          </div>
          <div class="bp-pill-row" data-group="vert" style="margin-top:4px">
            ${[[2, "Low"], [6, "Normal"], [14, "High"]].map(([v, lbl]) => `<button type="button" class="bp-opt-pill ${this.subVertPct === v ? "active" : ""}" data-val="${v}">${lbl}</button>`).join("")}
          </div>
        </div>
        <div>
          <div class="bp-style-lbl">Live Timing Sync (G / H) — ${this.subOffset >= 0 ? "+" : ""}${this.subOffset.toFixed(1)}s</div>
          <div class="bp-pill-row" data-group="offset">
            ${[-0.5, -0.1, 0, 0.1, 0.5].map((v) => `<button type="button" class="bp-opt-pill ${Math.abs(this.subOffset - v) < 0.01 ? "active" : ""}" data-val="${v}">${v > 0 ? `+${v}s` : `${v}s`}</button>`).join("")}
          </div>
        </div>
        ${curHasAss ? `
        <div>
          <div class="bp-style-lbl">Renderer</div>
          <div class="bp-pill-row" data-group="mode">
            <button type="button" class="bp-opt-pill ${this.activeSubMode === "ass" ? "active" : ""}" data-val="ass">Styled ASS</button>
            <button type="button" class="bp-opt-pill ${this.activeSubMode === "vtt" ? "active" : ""}" data-val="vtt">Plain VTT</button>
          </div>
        </div>` : ""}
      `;
      box.querySelectorAll<HTMLButtonElement>("[data-group='scale'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.subScale = Number(b.dataset.val);
          this.saveSubStyle();
          this.renderSubtitles();
          this.renderMenu();
        })
      );
      box.querySelectorAll<HTMLButtonElement>("[data-group='color'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.subColor = b.dataset.val || "auto";
          this.saveSubStyle();
          this.renderSubtitles();
          this.renderMenu();
        })
      );
      const colorInp = box.querySelector<HTMLInputElement>(".bp-color-input");
      if (colorInp) {
        colorInp.addEventListener("input", () => {
          this.subColor = colorInp.value;
          this.renderSubtitles();
        });
        colorInp.addEventListener("change", () => {
          this.subColor = colorInp.value;
          this.saveSubStyle();
          this.renderSubtitles();
          this.renderMenu();
        });
      }
      box.querySelectorAll<HTMLButtonElement>("[data-group='bg'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.subBgMode = (b.dataset.val || "box60") as typeof this.subBgMode;
          this.saveSubStyle();
          this.renderSubtitles();
          this.renderMenu();
        })
      );
      box.querySelectorAll<HTMLButtonElement>("[data-group='vert'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.subVertPct = Number(b.dataset.val);
          this.saveSubStyle();
          this.renderSubtitles();
          this.renderMenu();
        })
      );
      box.querySelectorAll<HTMLButtonElement>("[data-group='offset'] button").forEach((b) =>
        b.addEventListener("click", () => {
          const val = Number(b.dataset.val);
          this.subOffset = val === 0 ? 0 : Math.round((this.subOffset + val) * 10) / 10;
          this.renderSubtitles();
          this.renderMenu();
        })
      );
      box.querySelectorAll<HTMLButtonElement>("[data-group='mode'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.selectSubtitle(this.activeSubIdx, b.dataset.val as "ass" | "vtt");
          this.renderMenu();
        })
      );
      p.appendChild(box);
      return;
    }

    if (this.menu === "chapters") {
      const chs = this.meta?.chapters ?? [];
      addHead(`Chapters (${chs.length})`);
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const t = this.video.currentTime || 0;
      for (const ch of chs) {
        const active = t >= ch.start && t < ch.end;
        list.appendChild(
          makeItem(ch.title, active, () => {
            this.seek(ch.start);
            this.setMenu(null);
          }, `<span>${fmtTime(ch.start)}</span>`)
        );
      }
      p.appendChild(list);
      return;
    }

    if (this.menu === "settings") {
      addHead("Settings");
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const curQ =
        !this.hls || this.hls.currentLevel === -1
          ? `Auto (${this.activeLevelLabel})`
          : this.activeLevelLabel;
      const curSpd = this.video.playbackRate === 1 ? "Normal" : `${this.video.playbackRate}x`;
      const dspVal = `${this.gainPct}%${this.nightMode ? " · NM" : ""}`;
      const abVal = this.loopA !== null && this.loopB !== null ? `${fmtTime(this.loopA)}–${fmtTime(this.loopB)}` : "Off";

      list.appendChild(makeItem("Quality", false, () => this.setMenu("quality"), `<span>${curQ}</span>${ICONS.chevronRight}`));
      list.appendChild(makeItem("Playback Speed", false, () => this.setMenu("speed"), `<span>${curSpd}</span>${ICONS.chevronRight}`));
      list.appendChild(makeItem("Audio Boost & Night", this.gainPct !== 100 || this.nightMode, () => this.setMenu("audio-dsp"), `<span>${dspVal}</span>${ICONS.chevronRight}`));
      list.appendChild(makeItem("Aspect & View", this.aspectMode !== "fit", () => this.setMenu("aspect"), `<span>${this.aspectMode.toUpperCase()}</span>${ICONS.chevronRight}`));
      list.appendChild(makeItem("Frame & A-B Loop", this.loopA !== null, () => this.setMenu("ab-loop"), `<span>${abVal}</span>${ICONS.chevronRight}`));
      list.appendChild(
        makeItem(
          "Ambient Light Glow",
          this.ambientEnabled,
          () => {
            this.setAmbientEnabled(!this.ambientEnabled);
            this.renderMenu();
          },
          `<span>${this.ambientEnabled ? "On" : "Off"}</span>`
        )
      );
      list.appendChild(
        makeItem("Share at Current Time", false, () => {
          void this.shareCurrentTimestamp();
          this.setMenu(null);
        }, `<span>${fmtTime(this.video.currentTime)}</span>`)
      );
      list.appendChild(
        makeItem(
          "Stats for nerds",
          this.showStats,
          () => {
            this.showStats = !this.showStats;
            this.statsHud.classList.toggle("show", this.showStats);
            this.updateStatsHud();
            this.setMenu(null);
          },
          `<span>${this.showStats ? "On" : "Off"}</span>`
        )
      );
      p.appendChild(list);
      return;
    }

    if (this.menu === "audio-dsp") {
      addHead("Audio Boost & Night Mode", "settings");
      const box = document.createElement("div");
      box.className = "bp-style-section";
      box.innerHTML = `
        <div>
          <div class="bp-style-lbl">Volume Boost (Web Audio)</div>
          <div class="bp-pill-row" data-group="gain">
            ${[100, 150, 200, 250].map((v) => `<button type="button" class="bp-opt-pill ${this.gainPct === v ? "active" : ""}" data-val="${v}">${v}%</button>`).join("")}
          </div>
        </div>
        <div>
          <div class="bp-style-lbl">Night Mode Compressor</div>
          <div class="bp-pill-row" data-group="night">
            <button type="button" class="bp-opt-pill ${!this.nightMode ? "active" : ""}" data-val="0">Off</button>
            <button type="button" class="bp-opt-pill ${this.nightMode ? "active" : ""}" data-val="1">On (Dialogue Boost)</button>
          </div>
        </div>
      `;
      box.querySelectorAll<HTMLButtonElement>("[data-group='gain'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.gainPct = Number(b.dataset.val);
          this.applyAudioDsp();
          this.updateStatsHud();
          this.renderMenu();
        })
      );
      box.querySelectorAll<HTMLButtonElement>("[data-group='night'] button").forEach((b) =>
        b.addEventListener("click", () => {
          this.nightMode = b.dataset.val === "1";
          this.applyAudioDsp();
          this.updateStatsHud();
          this.renderMenu();
        })
      );
      p.appendChild(box);
      return;
    }

    if (this.menu === "aspect") {
      addHead("Aspect & View", "settings");
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const labels: Record<AspectMode, string> = {
        fit: "Fit (Original Ratio)",
        fill: "Fill / Crop (Zoom)",
        "16:9": "Stretch 16:9",
        "21:9": "Ultrawide 21:9",
        "4:3": "Classic 4:3",
      };
      for (const m of ASPECT_CYCLE) {
        list.appendChild(
          makeItem(labels[m], this.aspectMode === m, () => {
            this.setAspectMode(m);
            this.setMenu(null);
          })
        );
      }
      p.appendChild(list);
      return;
    }

    if (this.menu === "ab-loop") {
      addHead("Frame Step & A-B Loop", "settings");
      const box = document.createElement("div");
      box.className = "bp-style-section";
      box.innerHTML = `
        <div>
          <div class="bp-style-lbl">Frame Step (, / .)</div>
          <div class="bp-pill-row">
            <button type="button" class="bp-opt-pill" id="bp-step-b">◀ −1 Frame</button>
            <button type="button" class="bp-opt-pill" id="bp-step-f">+1 Frame ▶</button>
          </div>
        </div>
        <div>
          <div class="bp-style-lbl">A-B Loop ([ / ] / \\)</div>
          <div class="bp-pill-row">
            <button type="button" class="bp-opt-pill ${this.loopA !== null ? "active" : ""}" id="bp-set-a">Set A${this.loopA !== null ? ` (${fmtTime(this.loopA)})` : ""}</button>
            <button type="button" class="bp-opt-pill ${this.loopB !== null ? "active" : ""}" id="bp-set-b">Set B${this.loopB !== null ? ` (${fmtTime(this.loopB)})` : ""}</button>
          </div>
          <div class="bp-pill-row" style="margin-top:5px">
            <button type="button" class="bp-opt-pill" id="bp-clear-ab">Clear Loop</button>
            <button type="button" class="bp-opt-pill" id="bp-shot-btn">Screenshot PNG</button>
          </div>
        </div>
      `;
      box.querySelector("#bp-step-b")?.addEventListener("click", () => this.stepFrame(-1));
      box.querySelector("#bp-step-f")?.addEventListener("click", () => this.stepFrame(1));
      box.querySelector("#bp-set-a")?.addEventListener("click", () => { this.setLoopA(); this.renderMenu(); });
      box.querySelector("#bp-set-b")?.addEventListener("click", () => { this.setLoopB(); this.renderMenu(); });
      box.querySelector("#bp-clear-ab")?.addEventListener("click", () => { this.clearAbLoop(); this.renderMenu(); });
      box.querySelector("#bp-shot-btn")?.addEventListener("click", () => { void this.captureScreenshot(); this.setMenu(null); });
      p.appendChild(box);
      return;
    }

    if (this.menu === "quality") {
      addHead("Quality", "settings");
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      const cur = this.hls ? this.hls.currentLevel : -1;
      list.appendChild(
        makeItem(`Auto (${this.activeLevelLabel})`, cur === -1, () => {
          if (this.hls) this.hls.currentLevel = -1;
          this.setMenu(null);
        })
      );
      (this.hls?.levels || []).forEach((lv, i) => {
        const tag = lv.height >= 2000 ? `<span class="bp-tag ass">4K</span>` : lv.height >= 1000 ? `<span class="bp-tag">HD</span>` : "";
        list.appendChild(
          makeItem(
            `${lv.height ? lv.height + "p" : "Level " + i}`,
            cur === i,
            () => {
              if (this.hls) this.hls.currentLevel = i;
              this.setMenu(null);
            },
            `${tag}<span>${(lv.bitrate / 1e6).toFixed(1)} Mbps</span>`
          )
        );
      });
      p.appendChild(list);
      return;
    }

    if (this.menu === "speed") {
      addHead("Playback Speed", "settings");
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      for (const r of [0.5, 0.75, 1, 1.25, 1.5, 2]) {
        list.appendChild(
          makeItem(r === 1 ? "Normal" : `${r}x`, this.video.playbackRate === r, () => {
            this.video.playbackRate = r;
            this.setMenu(null);
          })
        );
      }
      p.appendChild(list);
    }
  }
}

if (!customElements.get("bunkai-player")) {
  customElements.define("bunkai-player", BunkaiPlayerElement);
}

export const BunkaiPlayer = {
  mount(container: HTMLElement | string, opts: BunkaiPlayerOptions): BunkaiPlayerElement {
    const host = typeof container === "string" ? document.querySelector<HTMLElement>(container) : container;
    if (!host) throw new Error("BunkaiPlayer.mount: container not found");
    const el = document.createElement("bunkai-player") as BunkaiPlayerElement;
    if (opts.fill) el.setAttribute("fill", "");
    if (opts.autoplay) el.setAttribute("autoplay", "true");
    if (opts.muted) el.setAttribute("muted", "true");
    if (opts.start && opts.start > 0) el.setAttribute("start", String(opts.start));
    if (opts.poster) el.setAttribute("poster", opts.poster);
    if (opts.accent) el.setAttribute("accent", opts.accent);
    if (opts.metadataUrl) el.setAttribute("metadata", opts.metadataUrl);
    if (opts.authToken) el.setAttribute("auth-token", opts.authToken);
    if (opts.authHeader) el.setAttribute("auth-header", opts.authHeader);
    if (opts.withCredentials) el.setAttribute("with-credentials", "true");
    if (opts.keyGateway) el.setAttribute("key-gateway", opts.keyGateway);
    if (opts.gatewayToken) el.setAttribute("gateway-token", opts.gatewayToken);
    if (opts.epKey) el.setAttribute("ep-key", opts.epKey);
    if (opts.streamPrefix) el.setAttribute("stream-prefix", opts.streamPrefix);
    const logoCfg = opts.logoOverlay;
    const logoSrc = opts.logoSrc || logoCfg?.uri;
    const logoPos = opts.logoPosition || logoCfg?.position;
    const logoOpacity = opts.logoOpacity ?? logoCfg?.opacity;
    const logoSize = opts.logoSize ?? logoCfg?.size_px;
    const logoHref = opts.logoHref || logoCfg?.href;
    if (logoSrc) el.setAttribute("logo-src", logoSrc);
    if (logoPos) el.setAttribute("logo-position", logoPos);
    if (logoOpacity !== undefined) el.setAttribute("logo-opacity", String(logoOpacity));
    if (logoSize !== undefined) el.setAttribute("logo-size", String(logoSize));
    if (logoHref) el.setAttribute("logo-href", logoHref);
    if (opts.watermark) el.setAttribute("watermark", opts.watermark);
    if (opts.watermarkOpacity !== undefined) el.setAttribute("watermark-opacity", String(opts.watermarkOpacity));
    if (opts.catalogUrl) el.setAttribute("catalog-url", opts.catalogUrl);
    if (opts.sessionEndpoint) el.setAttribute("session-endpoint", opts.sessionEndpoint);
    if (opts.nextSrc) el.setAttribute("next-src", opts.nextSrc);
    if (opts.nextTitle) el.setAttribute("next-title", opts.nextTitle);
    if (opts.analyticsUrl) el.setAttribute("analytics-url", opts.analyticsUrl);
    el.setAttribute("src", opts.src);
    host.innerHTML = "";
    host.appendChild(el);
    return el;
  },
};

(window as unknown as { BunkaiPlayer: typeof BunkaiPlayer }).BunkaiPlayer = BunkaiPlayer;
