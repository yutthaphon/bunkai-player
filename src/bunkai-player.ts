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
import {
  createBunkaiHlsLoader,
  createEphemeralEcdhClient,
  installMseHookGuard,
  isMseTampered,
  unsealEcdhSessionPayload,
} from "./stealth";

interface VaultEntry {
  epKey: string;
  gatewayToken: string;
  authToken: string;
  authHeader: string;
  keyGateway: string;
  streamPrefix: string;
  sessionEndpoint: string;
  pageTicket: string;
  ticketHeader: string;
  ecdhPrivateKey: CryptoKey | null;
  clientPubB64: string;
  negotiatedPrefix: string;
  sessionExpiresAt: number;
  keyFetchCount: number;
  refreshPromise: Promise<boolean> | null;
}

const SECURE_VAULT = new WeakMap<BunkaiPlayerElement, VaultEntry>();

function getVault(el: BunkaiPlayerElement): VaultEntry {
  let v = SECURE_VAULT.get(el);
  if (!v) {
    v = {
      epKey: "",
      gatewayToken: "",
      authToken: "",
      authHeader: "",
      keyGateway: "",
      streamPrefix: "",
      sessionEndpoint: "",
      pageTicket: "",
      ticketHeader: "X-Bunkai-Ticket",
      ecdhPrivateKey: null,
      clientPubB64: "",
      negotiatedPrefix: "",
      sessionExpiresAt: 0,
      keyFetchCount: 0,
      refreshPromise: null,
    };
    SECURE_VAULT.set(el, v);
  }
  return v;
}

export interface SecureStreamConfig {
  src: string;
  metadataUrl?: string;
  prefix?: string;
  sessionEndpoint?: string;
  pageTicket?: string;
  ticketHeader?: string;
  keyGateway?: string;
  epKey?: string;
  gatewayToken?: string;
  authToken?: string;
  authHeader?: string;
  autoplay?: boolean;
}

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

export type BunkaiSourceType = "auto" | "hls" | "video";

export interface BunkaiDirectSource {
  src: string;
  label?: string;
  height?: number;
  bitrate_kbps?: number;
  type?: string;
  is_default?: boolean;
}

export interface BunkaiSidecarSubtitle {
  src: string;
  label?: string;
  language?: string;
  format?: "ass" | "vtt" | "srt" | "pgs";
  is_default?: boolean;
  is_forced?: boolean;
  id?: string;
}

export interface BunkaiSidecarAudio {
  src?: string;
  label?: string;
  language?: string;
  codec?: string;
  channels?: number;
  bitrate_kbps?: number;
  is_default?: boolean;
  id?: string;
}

import {
  inferMediaMimeType,
  isDirectVideoUrl,
  parseChaptersVtt,
  parseTimeRangeAttr,
} from "./direct";
export {
  inferMediaMimeType,
  isDirectVideoUrl,
  parseChaptersVtt,
  parseTimeRangeAttr,
};

function safeJsonParse<T>(raw: string | null | undefined): T | null {
  if (!raw || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export interface BunkaiMetadata {
  title: string;
  duration: number;
  fps?: number;
  video_codec: string;
  encoder_used: string;
  segment_duration: number;
  sources?: BunkaiDirectSource[];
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
    src?: string;
    uri?: string;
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
  src?: string;
  sourceType?: BunkaiSourceType;
  sources?: BunkaiDirectSource[];
  subtitles?: BunkaiSidecarSubtitle[];
  audioTracks?: BunkaiSidecarAudio[];
  fonts?: BunkaiFontMeta[];
  skipIntro?: { start: number; end: number } | string;
  skipOutro?: { start: number; end: number } | string;
  thumbnailsVtt?: string;
  chapters?: BunkaiChapter[];
  title?: string;
  allowFileDrop?: boolean;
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
  ticketHeader?: string;
  nextSrc?: string;
  nextTitle?: string;
  analyticsUrl?: string;
  ambient?: "on" | "off" | "event-only";
  theaterMode?: "auto" | "event-only";
  castAppId?: string;
  castTicket?: string;
}

const CAST_NAMESPACE = "urn:x-cast:com.bunkaihls.player";
const DEFAULT_CAST_APP_ID = "CC1AD845";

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

function inferPrefixFromSrc(src: string): string {
  const clean = (src || "").split("?")[0].replace(/\/+$/, "");
  const parts = clean.split("/").filter(Boolean);
  if (parts.length < 2) return "";
  const file = parts[parts.length - 1].toLowerCase();
  if (file === "manifest.bin" || file === "master.m3u8") {
    const parent = parts[parts.length - 2];
    if (parent && !parent.includes(":") && parent !== "..") return parent;
  }
  return "";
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
    "page-ticket",
    "ticket-header",
    "next-src",
    "next-title",
    "analytics-url",
    "theater",
    "ambient",
    "theater-mode",
    "cast-app-id",
    "cast-ticket",
    "source-type",
    "sources",
    "subtitles",
    "audio-tracks",
    "fonts",
    "skip-intro",
    "skip-outro",
    "thumbnails-vtt",
    "chapters",
    "video-title",
    "allow-file-drop",
  ];

  #shadow: ShadowRoot;
  private root!: HTMLDivElement;
  #video!: HTMLVideoElement;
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

  #hls: Hls | null = null;
  private meta: BunkaiMetadata | null = null;
  private currentSrc = "";
  private isDirectMode = false;
  private triedDirectFallback = false;
  private directCorsRetried = false;
  private directSources: BunkaiDirectSource[] = [];
  private activeDirectSourceIdx = -1;
  private explicitSources: BunkaiDirectSource[] | null = null;
  private explicitSubtitles: BunkaiSidecarSubtitle[] | null = null;
  private explicitAudioTracks: BunkaiSidecarAudio[] | null = null;
  private sidecarAudio: HTMLAudioElement | null = null;
  private sidecarMediaSrcNode: MediaElementAudioSourceNode | null = null;
  private userMuted = false;
  private userVolume = 1;
  private localObjectUrl: string | null = null;
  private childObserver: MutationObserver | null = null;
  private pendingRestoreRate = 1;
  private pendingRestorePlay = false;
  private videoRect = { width: 854, height: 480 };
  private audioTracks: { index: number; name: string; lang: string; sidecarSrc?: string; nativeIdx?: number }[] = [];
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
  #wmEl!: HTMLDivElement;
  #wmText = "";
  #wmLocked = false;
  #wmTimer: number | null = null;
  #wmObserver: MutationObserver | null = null;
  private epBtn!: HTMLButtonElement;
  private epBackdrop!: HTMLDivElement;
  private epDrawer!: HTMLDivElement;
  private epListEl!: HTMLDivElement;
  private catalogItems: BunkaiCatalogEntry[] = [];
  private catalogBaseUrl = "";
  private detectedStealthV2 = false;

  // Thumbnails
  private thumbCues: ThumbCue[] = [];

  // Gestures (Hold-for-2x / Rewind + Touch overlay + Double-tap zones)
  private pendingPlayPromise: Promise<void> | null = null;
  private lastPointerType: "mouse" | "touch" | "pen" = "mouse";
  private holdTimer: number | null = null;
  private isHold2x = false;
  private isHoldRewind = false;
  private wasPlayingBeforeHold = false;
  private holdRewindRaf: number | null = null;
  private holdRewindLastTs = 0;
  private holdRewindLastSeekTs = 0;
  private holdRewindTargetTime = 0;
  private lastHoldEndTime = 0;
  private prevRateBeforeHold = 1;
  private holdStartX = 0;
  private holdStartY = 0;
  private tapDownX = 0;
  private tapDownY = 0;
  private tapMoved = false;
  private singleTapTimer: number | null = null;
  private mouseClickTimer: number | null = null;
  private suppressClickTimer: number | null = null;
  private suppressNextClick = false;
  private spaceHeld = false;
  private spaceHoldTimer: number | null = null;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;
  private seekStreakCount = 0;
  private seekStreakDir: -1 | 0 | 1 = 0;
  private seekStreakTimer: number | null = null;
  private pseudoFs = false;
  private wasNativeFs = false;
  private pushedFsHistory = false;
  private forcedLandscape = false;
  private activeLogoSizePx = 22;
  private orientTimers: number[] = [];
  private lastViewportLandscape: boolean | null = null;
  private onFsChangeBound = () => this.handleFullscreenChange();
  private onOrientChangeBound = () => this.scheduleOrientationSettle();
  private onPopStateBound = () => this.handlePopState();
  private onDocPointerDownBound = (e: PointerEvent) => this.handleDocPointerDown(e);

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
  private ambSmoothA: [number, number, number] | null = null;
  private ambSmoothB: [number, number, number] | null = null;

  // Cast / AirPlay Remote Session
  private castBannerEl!: HTMLDivElement;
  private castBannerTxt!: HTMLSpanElement;
  private castSession: any = null;
  private castContext: any = null;
  private castActive = false;
  private castIsCustom = false;
  private castSdkPromise: Promise<any> | null = null;
  private castRemoteState = { currentTime: 0, duration: 0, paused: true, muted: false };
  private castMsgListenerBound = (_ns: string, msg: string) => this.handleCastMessage(msg);

  // Up Next & Auto-Resume & Analytics
  private nextSrc = "";
  private nextTitle = "";
  private nextPrefix = "";
  private pendingNextPrefix = "";
  private pendingResumeAudioLang = "";
  private pendingResumeSubLang = "";
  private resumeAudioApplied = false;
  private attrLoadScheduled = false;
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
    this.#shadow = this.attachShadow({ mode: "closed" });
    this.renderShell();
  }

  connectedCallback() {
    this.classList.add("is-paused", "controls-shown");
    this.tabIndex = 0;
    this.bindEvents();
    document.addEventListener("pointerdown", this.onDocPointerDownBound, { capture: true });
    this.ro = new ResizeObserver(() => this.recomputeSubRect());
    this.ro.observe(this);
    const accent = this.getAttribute("accent");
    if (accent) this.style.setProperty("--bp-accent", accent);
    const poster = this.getAttribute("poster");
    if (poster) this.#video.poster = poster;
    this.nextSrc = this.getAttribute("next-src") || "";
    this.nextTitle = this.getAttribute("next-title") || "";
    const ambAttr = (this.getAttribute("ambient") || "").trim().toLowerCase();
    if (ambAttr === "off" || ambAttr === "false") {
      this.ambientEnabled = false;
    }
    this.theaterOn = this.hasAttribute("theater") && this.getAttribute("theater") !== "false";
    this.theaterBtn.innerHTML = this.theaterOn ? ICONS.theaterExit : ICONS.theater;
    this.classList.toggle("is-theater", this.theaterOn);
    this.theaterBtn.classList.toggle("is-on", this.theaterOn);
    this.detectCastSupport();
    this.loadSavedSubStyle();
    this.applyLogoFromAttrOrMeta();
    const wmAttr = this.getAttribute("watermark") || "";
    if (wmAttr) this.setWatermark(wmAttr);
    this.#scrubSensitiveAttrs();
    const catAttr = this.getAttribute("catalog-url") || "";
    if (catAttr) void this.loadCatalogFromUrl(catAttr);
    if (this.getAttribute("muted") !== null && this.getAttribute("muted") !== "false") {
      this.userMuted = true;
      this.#video.muted = true;
    }

    if (!this.childObserver) {
      this.childObserver = new MutationObserver(() => {
        if (!this.currentSrc) this.scheduleAttrLoad();
      });
      this.childObserver.observe(this, { childList: true });
    }

    const src = this.getAttribute("src") || this.resolveInitialDeclarativeSrc();
    if (src && src !== this.currentSrc) {
      this.scheduleAttrLoad();
    }
  }

  private resolveInitialDeclarativeSrc(): string {
    const explicit = this.getAttribute("src")?.trim();
    if (explicit) return explicit;
    const sources = this.collectDirectSources("");
    if (sources.length === 0) return "";
    const def = sources.find((s) => s.is_default) || sources[0];
    return def.src || "";
  }

  private scheduleAttrLoad() {
    if (this.attrLoadScheduled) return;
    this.attrLoadScheduled = true;
    queueMicrotask(() => {
      this.attrLoadScheduled = false;
      if (!this.isConnected) return;
      this.#scrubSensitiveAttrs();
      const src = this.resolveInitialDeclarativeSrc();
      if (src && src !== this.currentSrc) {
        void this.load(src, this.getAttribute("metadata") || undefined);
      }
    });
  }

  disconnectedCallback() {
    this.ro?.disconnect();
    this.ro = null;
    this.clearHideTimer();
    this.clearOrientTimers();
    this.clearTapTimers();
    this.stopRaf();
    this.stopUpnext();
    this.clearHold();
    this.stopWatermarkGuard();
    document.removeEventListener("fullscreenchange", this.onFsChangeBound);
    document.removeEventListener("webkitfullscreenchange", this.onFsChangeBound);
    this.#video?.removeEventListener("webkitendfullscreen", this.onFsChangeBound);
    window.removeEventListener("popstate", this.onPopStateBound);
    document.removeEventListener("pointerdown", this.onDocPointerDownBound, { capture: true });
    try {
      screen.orientation?.removeEventListener?.("change", this.onOrientChangeBound);
    } catch { /* ignore */ }
    window.removeEventListener("orientationchange", this.onOrientChangeBound);
    window.visualViewport?.removeEventListener("resize", this.onOrientChangeBound);
    window.removeEventListener("resize", this.onOrientChangeBound);
    if (this.pseudoFs) {
      this.pseudoFs = false;
      this.classList.remove("is-pseudo-fs");
      document.documentElement.classList.remove("bunkai-pseudo-fs");
      document.documentElement.style.overflow = "";
    }
    document.documentElement.classList.remove("bunkai-pseudo-fs");
    if (this.forcedLandscape) {
      this.forcedLandscape = false;
      this.classList.remove("is-forced-landscape");
    }
    try {
      (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
    } catch { /* ignore */ }
    if (this.castSession) {
      try {
        this.castSession.removeMessageListener?.(CAST_NAMESPACE, this.castMsgListenerBound);
      } catch { /* ignore */ }
      this.castSession = null;
    }
    this.#hls?.destroy();
    this.#hls = null;
    this.childObserver?.disconnect();
    this.childObserver = null;
    if (this.sidecarAudio) {
      try {
        this.sidecarAudio.pause();
        this.sidecarAudio.src = "";
      } catch { /* ignore */ }
    }
    if (this.localObjectUrl) {
      try { URL.revokeObjectURL(this.localObjectUrl); } catch { /* ignore */ }
      this.localObjectUrl = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  attributeChangedCallback(name: string, _old: string | null, val: string | null) {
    if (!this.#video) return;
    if (name === "accent" && val) {
      this.style.setProperty("--bp-accent", val);
    } else if (name === "poster") {
      this.#video.poster = val || "";
    } else if (name === "src" && val && val !== this.currentSrc) {
      this.scheduleAttrLoad();
    } else if (name === "muted") {
      this.userMuted = val !== null && val !== "false";
      this.applyEffectiveVolume();
    } else if (name === "sources" || name === "source-type") {
      if (name === "sources") this.explicitSources = safeJsonParse<BunkaiDirectSource[]>(val);
      if (!this.currentSrc) this.scheduleAttrLoad();
      else if (this.isDirectMode) {
        this.directSources = this.collectDirectSources(this.currentSrc);
        if (this.menu === "quality") this.renderMenu();
      }
    } else if (name === "subtitles") {
      this.explicitSubtitles = safeJsonParse<BunkaiSidecarSubtitle[]>(val);
      if (this.currentSrc && this.explicitSubtitles) {
        void this.loadDeclarativeSubtitles(this.currentSrc);
      }
    } else if (name === "audio-tracks") {
      this.explicitAudioTracks = safeJsonParse<BunkaiSidecarAudio[]>(val);
      if (this.currentSrc && this.isDirectMode && this.explicitAudioTracks) {
        this.applyDirectAudioTracks(this.explicitAudioTracks);
      }
    } else if (name === "skip-intro" || name === "skip-outro" || name === "video-title" || name === "chapters" || name === "thumbnails-vtt" || name === "fonts") {
      if (this.currentSrc) this.applyStandaloneMetaAttrs(this.currentSrc);
    } else if (name === "next-src") {
      this.nextSrc = val || "";
      this.upnextDismissed = false;
    } else if (name === "next-title") {
      this.nextTitle = val || "";
    } else if (name === "theater") {
      this.theaterOn = val !== null && val !== "false";
      this.theaterBtn.innerHTML = this.theaterOn ? ICONS.theaterExit : ICONS.theater;
      this.theaterBtn.classList.toggle("is-on", this.theaterOn);
      this.classList.toggle("is-theater", this.theaterOn);
      if (!this.theaterOn) {
        this.classList.remove("is-standalone-theater");
      }
    } else if (name === "ambient") {
      const lower = (val || "").trim().toLowerCase();
      if (lower === "off" || lower === "false") {
        this.setAmbientEnabled(false);
      } else {
        this.setAmbientEnabled(true);
        if (lower === "event-only") {
          this.removeAttribute("data-ambient-active");
        }
      }
    } else if (name === "cast-app-id") {
      this.detectCastSupport();
    } else if (name === "logo-src" || name === "logo-position" || name === "logo-opacity" || name === "logo-size" || name === "logo-href") {
      this.explicitLogoCfg = undefined;
      this.applyLogoFromAttrOrMeta();
    } else if (name === "watermark" || name === "watermark-opacity") {
      if (name === "watermark" && this.#wmLocked && !(val || "").trim()) {
        return;
      }
      this.setWatermark(this.getAttribute("watermark") || "");
    } else if (
      name === "ep-key" ||
      name === "gateway-token" ||
      name === "auth-token" ||
      name === "auth-header" ||
      name === "page-ticket"
    ) {
      if (val) {
        const v = getVault(this);
        if (name === "ep-key") v.epKey = val.trim();
        else if (name === "gateway-token") v.gatewayToken = val.trim();
        else if (name === "auth-token") v.authToken = val.trim();
        else if (name === "auth-header") v.authHeader = val.trim();
        else if (name === "page-ticket") v.pageTicket = val.trim();
        this.removeAttribute(name);
      }
    } else if (name === "ticket-header" && val) {
      getVault(this).ticketHeader = val.trim() || "X-Bunkai-Ticket";
    } else if (name === "key-gateway" && val) {
      getVault(this).keyGateway = val.trim();
    } else if (name === "stream-prefix" && val) {
      getVault(this).streamPrefix = val.trim();
    } else if (name === "session-endpoint" && val) {
      getVault(this).sessionEndpoint = val.trim();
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
          opacity: Number(this.getAttribute("logo-opacity") || "0.8") || 0.8,
          size_px: Number(this.getAttribute("logo-size") || "22") || 22,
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
    this.activeLogoSizePx = Math.max(12, Math.min(64, cfg.size_px || 22));
    this.logoEl.style.opacity = String(Math.max(0.1, Math.min(1, cfg.opacity ?? 0.8)));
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
    this.updateLogoLayout();
  }

  private updateLogoLayout() {
    if (!this.logoEl || !this.logoImg) return;
    const rw = this.videoRect.width || 0;
    const rh = this.videoRect.height || 0;
    if (rw <= 0 || rh <= 0) return;
    const cw = this.root?.clientWidth || this.clientWidth || rw;
    const ch = this.root?.clientHeight || this.clientHeight || rh;
    const insetX = Math.max(10, Math.round((cw - rw) / 2 + Math.max(10, rw * 0.018)));
    const insetY = Math.max(10, Math.round((ch - rh) / 2 + Math.max(10, rh * 0.024)));
    const scaledH = Math.round(
      Math.max(13, Math.min(this.activeLogoSizePx * 1.35, (rh / 540) * this.activeLogoSizePx))
    );
    const maxW = Math.round(Math.max(64, Math.min(165, rw * 0.135)));
    this.logoImg.style.height = `${scaledH}px`;
    this.logoImg.style.maxWidth = `${maxW}px`;
    this.logoEl.style.setProperty("--bp-logo-x", `${insetX}px`);
    this.logoEl.style.setProperty("--bp-logo-y", `${insetY}px`);
  }

  #scrubSensitiveAttrs() {
    const v = getVault(this);
    const epk = this.getAttribute("ep-key")?.trim();
    if (epk) { v.epKey = epk; this.removeAttribute("ep-key"); }
    const gt = this.getAttribute("gateway-token")?.trim();
    if (gt) { v.gatewayToken = gt; this.removeAttribute("gateway-token"); }
    const at = this.getAttribute("auth-token")?.trim();
    if (at) { v.authToken = at; this.removeAttribute("auth-token"); }
    const ah = this.getAttribute("auth-header")?.trim();
    if (ah) { v.authHeader = ah; this.removeAttribute("auth-header"); }
    const pt = this.getAttribute("page-ticket")?.trim();
    if (pt) { v.pageTicket = pt; this.removeAttribute("page-ticket"); }
    const th = this.getAttribute("ticket-header")?.trim();
    if (th) v.ticketHeader = th;
    const kg = this.getAttribute("key-gateway")?.trim();
    if (kg) v.keyGateway = kg;
    const sp = this.getAttribute("stream-prefix")?.trim();
    if (sp) v.streamPrefix = sp;
    const se = this.getAttribute("session-endpoint")?.trim();
    if (se) v.sessionEndpoint = se;
  }

  async #negotiateSecureSession(
    sessionEndpoint: string,
    prefix: string,
    pageTicket?: string
  ): Promise<boolean> {
    const v = getVault(this);
    if (v.refreshPromise && v.negotiatedPrefix === prefix) {
      return v.refreshPromise;
    }
    const task = (async () => {
      const ecdh = await createEphemeralEcdhClient();
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const ticketVal = pageTicket ?? v.pageTicket;
      if (ticketVal) {
        headers[v.ticketHeader || "X-Bunkai-Ticket"] = ticketVal;
      }
      const sr = await fetch(sessionEndpoint, {
        method: "POST",
        headers,
        cache: "no-store",
        credentials: "same-origin",
        body: JSON.stringify({ prefix, client_pub: ecdh.clientPubB64 }),
      });
      if (!sr.ok) {
        throw new Error(`Session HTTP ${sr.status}`);
      }
      const sj = (await sr.json()) as {
        v?: number;
        server_pub?: string;
        iv?: string;
        sealed?: string;
        token?: string;
        expires_in?: number;
        key_gateway?: string;
        ep_key?: string;
      };
      v.streamPrefix = prefix;
      v.negotiatedPrefix = prefix;
      v.sessionEndpoint = sessionEndpoint;
      if (pageTicket !== undefined) v.pageTicket = pageTicket;
      v.ecdhPrivateKey = ecdh.privateKey;
      v.clientPubB64 = ecdh.clientPubB64;
      v.keyFetchCount = 0;
      const ttlSec = typeof sj.expires_in === "number" && sj.expires_in > 0 ? sj.expires_in : 90;
      v.sessionExpiresAt = Date.now() + ttlSec * 1000;
      if (sj.key_gateway) v.keyGateway = sj.key_gateway;
      if (sj.token) v.gatewayToken = sj.token;
      if (sj.server_pub && sj.iv && sj.sealed) {
        const opened = await unsealEcdhSessionPayload(
          ecdh.privateKey,
          sj.server_pub,
          sj.iv,
          sj.sealed,
          prefix
        );
        v.epKey = opened.ep_key || "";
      } else {
        v.epKey = sj.ep_key || "";
      }
      this.removeAttribute("ep-key");
      this.removeAttribute("gateway-token");
      this.removeAttribute("auth-token");
      this.removeAttribute("page-ticket");
      return true;
    })();
    v.negotiatedPrefix = prefix;
    v.refreshPromise = task;
    try {
      return await task;
    } finally {
      if (v.refreshPromise === task) v.refreshPromise = null;
    }
  }

  public async loadSecureStream(cfg: SecureStreamConfig): Promise<void> {
    const v = getVault(this);
    v.streamPrefix = cfg.prefix || v.streamPrefix || inferPrefixFromSrc(cfg.src);
    if (cfg.sessionEndpoint) v.sessionEndpoint = cfg.sessionEndpoint;
    if (cfg.pageTicket !== undefined) v.pageTicket = cfg.pageTicket;
    if (cfg.ticketHeader) v.ticketHeader = cfg.ticketHeader.trim() || "X-Bunkai-Ticket";
    if (cfg.keyGateway !== undefined) v.keyGateway = cfg.keyGateway;
    if (cfg.epKey !== undefined) v.epKey = cfg.epKey;
    if (cfg.gatewayToken !== undefined) v.gatewayToken = cfg.gatewayToken;
    if (cfg.authToken !== undefined) v.authToken = cfg.authToken;
    if (cfg.authHeader !== undefined) v.authHeader = cfg.authHeader;
    if (cfg.autoplay) this.setAttribute("autoplay", "true");
    else this.removeAttribute("autoplay");
    await this.load(cfg.src, cfg.metadataUrl);
  }

  public setWatermark(text: string) {
    const next = text.trim();
    if (!next) {
      if (this.#wmLocked && this.#wmText) {
        return;
      }
      this.#wmText = "";
      if (!this.#wmEl) return;
      this.stopWatermarkGuard();
      this.#wmEl.classList.remove("show");
      return;
    }
    if (this.#wmLocked && this.#wmText && next !== this.#wmText) {
      return;
    }
    this.#wmText = next;
    this.#wmLocked = true;
    if (!this.#wmEl) return;
    this.#wmEl.textContent = this.#wmText;
    const op = Number(this.getAttribute("watermark-opacity") || "0.32") || 0.32;
    this.#wmEl.style.opacity = String(Math.max(0.18, Math.min(0.85, op)));
    this.#wmEl.classList.add("show");
    this.cycleWatermarkPosition();
    this.startWatermarkGuard();
  }

  public cycleWatermarkPosition() {
    if (!this.#wmEl) return;
    const left = Math.round(10 + Math.random() * 58);
    const top = Math.round(14 + Math.random() * 58);
    this.#wmEl.style.left = `${left}%`;
    this.#wmEl.style.top = `${top}%`;
  }

  private startWatermarkGuard() {
    if (this.#wmTimer === null) {
      this.#wmTimer = window.setInterval(() => this.cycleWatermarkPosition(), 10_000);
    }
    const root = this.#shadow.querySelector(".bp-root");
    if (!root || this.#wmObserver) return;
    this.#wmObserver = new MutationObserver(() => {
      if (!this.#wmText) return;
      const cur = this.#shadow.querySelector(".bp-watermark") as HTMLDivElement | null;
      const cs = cur ? getComputedStyle(cur) : null;
      const hidden =
        !cur ||
        !cur.isConnected ||
        !cur.classList.contains("show") ||
        cur.style.display === "none" ||
        cur.style.visibility === "hidden" ||
        Number(cur.style.opacity || "1") < 0.16 ||
        (cs &&
          (cs.display === "none" ||
            cs.visibility === "hidden" ||
            Number(cs.opacity || "1") < 0.16 ||
            (cs.clipPath && cs.clipPath !== "none") ||
            parseFloat(cs.fontSize || "13") < 9 ||
            /scale\(\s*0/i.test(cs.transform || "") ||
            cur.textContent?.trim() !== this.#wmText));
      if (hidden) {
        if (!cur || !cur.isConnected) {
          root.appendChild(this.#wmEl);
        }
        this.#wmEl.textContent = this.#wmText;
        this.#wmEl.classList.add("show");
        this.#wmEl.style.display = "block";
        this.#wmEl.style.visibility = "visible";
        const restoredOp = Number(this.getAttribute("watermark-opacity") || "0.32") || 0.32;
        this.#wmEl.style.opacity = String(Math.max(0.18, Math.min(0.85, restoredOp)));
        this.#wmEl.style.clipPath = "none";
        this.#wmEl.style.transform = "none";
        this.#wmEl.style.fontSize = "13px";
        this.safePause();
        this.showToast("Protected stream: Watermark tamper blocked", undefined, 4000);
      }
    });
    this.#wmObserver.observe(root, {
      childList: true,
      attributes: true,
      characterData: true,
      subtree: true,
      attributeFilter: ["style", "class"],
    });
  }

  private stopWatermarkGuard() {
    if (this.#wmTimer !== null) {
      window.clearInterval(this.#wmTimer);
      this.#wmTimer = null;
    }
    this.#wmObserver?.disconnect();
    this.#wmObserver = null;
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
    if (this.currentSrc) this.syncNextFromCatalog(this.currentSrc);
    this.renderEpisodeDrawer();
  }

  private syncNextFromCatalog(src: string) {
    if (this.getAttribute("next-src")) return;
    if (this.catalogItems.length === 0) return;
    const curClean = src.split("?")[0];
    const curPrefix = getVault(this).streamPrefix || inferPrefixFromSrc(src);
    const idx = this.catalogItems.findIndex((item) => {
      const itemClean = this.resolveCatalogUrl(item.master_key).split("?")[0];
      return itemClean === curClean || (Boolean(curPrefix) && item.prefix === curPrefix);
    });
    if (idx >= 0 && idx + 1 < this.catalogItems.length) {
      const nxt = this.catalogItems[idx + 1];
      this.nextSrc = this.resolveCatalogUrl(nxt.master_key);
      this.nextTitle = nxt.title;
      this.nextPrefix = nxt.prefix || "";
    } else if (idx === this.catalogItems.length - 1) {
      this.nextSrc = "";
      this.nextTitle = "";
      this.nextPrefix = "";
    }
  }

  private handleDocPointerDown(e: PointerEvent) {
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    const insideHost = path.length > 0 ? path.includes(this) : this.contains(e.target as Node);
    if (!insideHost) {
      if (this.isEpDrawerOpen()) this.closeEpDrawer();
      if (this.menu !== null) this.setMenu(null);
      this.ctxMenu?.classList.remove("show");
    }
  }

  private resolveCatalogUrl(rawKey: string): string {
    const trimmed = (rawKey || "").trim();
    if (!trimmed) return "";
    if (
      /^https?:\/\//i.test(trimmed) ||
      trimmed.startsWith("data:") ||
      trimmed.startsWith("blob:")
    ) {
      return trimmed;
    }
    if (trimmed.startsWith("/")) {
      try {
        return new URL(trimmed, window.location.origin).toString();
      } catch {
        return trimmed;
      }
    }
    return this.catalogBaseUrl
      ? `${this.catalogBaseUrl}/${trimmed.replace(/^\/+/, "")}`
      : trimmed;
  }

  private isEpDrawerOpen(): boolean {
    return Boolean(this.epDrawer?.classList.contains("open"));
  }

  private openEpDrawer() {
    if (!this.epDrawer) return;
    if (this.menu !== null) this.setMenu(null);
    this.ctxMenu?.classList.remove("show");
    this.renderEpisodeDrawer();
    this.epDrawer.classList.add("open");
    this.epBackdrop?.classList.add("open");
    this.clearHideTimer();
    this.classList.add("controls-shown");
    this.classList.remove("is-idle");
    requestAnimationFrame(() => {
      const activeEl = this.epListEl?.querySelector<HTMLElement>(".bp-ep-item.active");
      activeEl?.scrollIntoView({ block: "nearest" });
    });
  }

  private closeEpDrawer() {
    if (!this.epDrawer || !this.epDrawer.classList.contains("open")) return;
    this.epDrawer.classList.remove("open");
    this.epBackdrop?.classList.remove("open");
    this.pokeControls();
  }

  private toggleEpDrawer() {
    if (this.isEpDrawerOpen()) this.closeEpDrawer();
    else this.openEpDrawer();
  }

  private renderEpisodeDrawer() {
    if (!this.epListEl) return;
    this.epListEl.innerHTML = "";
    const curClean = this.currentSrc.split("?")[0];
    const curPrefix =
      getVault(this).streamPrefix || this.getAttribute("stream-prefix")?.trim() || "";
    for (const item of this.catalogItems) {
      const itemUrl = this.resolveCatalogUrl(item.master_key);
      const metaUrl = item.metadata_key ? this.resolveCatalogUrl(item.metadata_key) : undefined;
      const posterUrl = item.poster_key ? this.resolveCatalogUrl(item.poster_key) : "";
      const isCur =
        (Boolean(curClean) && itemUrl.split("?")[0] === curClean) ||
        (Boolean(curPrefix) && Boolean(item.prefix) && item.prefix === curPrefix);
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
          <span class="bp-ep-badge">${badge}</span>
          <span class="bp-ep-dur">${fmtTime(item.duration)}</span>
          ${savedPct > 0 ? `<div class="bp-ep-prog"><span style="width:${savedPct}%"></span></div>` : ""}
        </div>
        <div class="bp-ep-info">
          <div class="bp-ep-name"></div>
          <div class="bp-ep-meta">${(item.resolutions || []).length} ABR · ${item.audio_count || 0}A · ${item.subtitle_count || 0}S${savedPct > 0 ? ` · ${savedPct}%` : ""}</div>
        </div>
      `;
      const posterDiv = btn.querySelector(".bp-ep-poster") as HTMLDivElement;
      if (posterUrl) {
        const img = document.createElement("img");
        img.referrerPolicy = "strict-origin";
        img.loading = "lazy";
        img.decoding = "async";
        img.alt = "";
        img.addEventListener(
          "error",
          () => {
            img.remove();
            posterDiv.insertAdjacentHTML("afterbegin", ICONS.play);
          },
          { once: true }
        );
        img.src = posterUrl;
        posterDiv.insertBefore(img, posterDiv.firstChild);
      } else {
        posterDiv.insertAdjacentHTML("afterbegin", ICONS.play);
      }
      (btn.querySelector(".bp-ep-name") as HTMLDivElement).textContent = item.title;
      btn.addEventListener("click", async () => {
        this.closeEpDrawer();
        const ev = new CustomEvent("bunkai:episode-select", {
          detail: { prefix: item.prefix, src: itemUrl, metadataUrl: metaUrl, title: item.title },
          bubbles: true,
          composed: true,
          cancelable: true,
        });
        if (!this.dispatchEvent(ev)) {
          return;
        }
        const v = getVault(this);
        v.streamPrefix = item.prefix || "";
        const sessApi = v.sessionEndpoint || this.getAttribute("session-endpoint")?.trim();
        if (sessApi && /\.bin(\?|$)/i.test(itemUrl)) {
          try {
            await this.#negotiateSecureSession(sessApi, item.prefix, v.pageTicket);
          } catch { /* ignore */ }
        } else {
          v.epKey = "";
          v.gatewayToken = "";
          v.ecdhPrivateKey = null;
          v.clientPubB64 = "";
          this.removeAttribute("ep-key");
        }
        await this.load(itemUrl, metaUrl);
        void this.safePlay();
        this.renderEpisodeDrawer();
      });
      this.epListEl.appendChild(btn);
    }
  }

  public setNextEpisode(src: string, title: string, prefix = "") {
    this.nextSrc = src;
    this.nextTitle = title;
    this.nextPrefix = prefix;
    this.upnextDismissed = false;
    this.stopUpnext();
  }

  public setAmbientEnabled(enabled: boolean) {
    this.ambientEnabled = enabled;
    if (!enabled) {
      if (this.ambientCanvas) this.ambientCanvas.style.opacity = "0";
      this.removeAttribute("data-ambient-active");
      this.ambSmoothA = null;
      this.ambSmoothB = null;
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
    this.#shadow.innerHTML = `
      <style>${PLAYER_CSS}</style>
      <div class="bp-root">
        <canvas class="bp-ambient-canvas" width="32" height="18" aria-hidden="true"></canvas>
        <video class="bp-video" playsinline crossorigin="anonymous" controlslist="nodownload noplaybackrate"></video>
        <div class="bp-sub-stage"></div>
        <div class="bp-cast-banner" role="status">
          <span class="bp-cast-txt">Casting</span>
          <button type="button" class="bp-cast-stop">Disconnect</button>
        </div>
        <a class="bp-logo-overlay is-static" data-pos="top-right"><img alt="Logo" referrerpolicy="strict-origin" /></a>
        <div class="bp-watermark" aria-hidden="true"></div>
        <div class="bp-ep-backdrop" aria-hidden="true"></div>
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

        <button class="bp-center-play is-play-icon" type="button" aria-label="Play">${ICONS.play}</button>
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
                ${ICONS.chapters}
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

    const q = <T extends HTMLElement>(s: string) => this.#shadow.querySelector(s) as T;
    this.root = q(".bp-root");
    this.ambientCanvas = q(".bp-ambient-canvas") as HTMLCanvasElement;
    this.ambientCtx = this.ambientCanvas.getContext("2d", { willReadFrequently: true });
    this.#video = q(".bp-video");
    this.subStage = q(".bp-sub-stage");
    this.castBannerEl = q(".bp-cast-banner");
    this.castBannerTxt = q(".bp-cast-txt");
    q(".bp-cast-stop").addEventListener("click", () => this.disconnectCast());
    this.logoEl = q(".bp-logo-overlay") as HTMLAnchorElement;
    this.logoImg = q(".bp-logo-overlay img") as HTMLImageElement;
    this.#wmEl = q(".bp-watermark");
    this.epBackdrop = q(".bp-ep-backdrop");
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
    const blockedCapture = () => {
      throw new DOMException("Protected stream", "NotAllowedError");
    };
    for (const k of ["captureStream", "mozCaptureStream"] as const) {
      try {
        Object.defineProperty(this.#video, k, {
          value: blockedCapture,
          writable: false,
          configurable: false,
        });
      } catch { /* already locked */ }
    }
  }

  private detectCastSupport() {
    const v = this.#video as HTMLVideoElement & {
      remote?: { state?: string; prompt?: () => Promise<void> };
      webkitShowPlaybackTargetPicker?: () => void;
    };
    if (!this.#video.dataset.airplayBound) {
      this.#video.dataset.airplayBound = "1";
      this.#video.addEventListener("webkitplaybacktargetavailabilitychanged", (ev: Event) => {
        const avail = (ev as Event & { availability?: string }).availability === "available";
        if (avail) this.castBtn.style.display = "inline-flex";
      });
      this.#video.addEventListener("webkitcurrentplaybacktargetiswireless", () => {
        const wireless = Boolean((this.#video as HTMLVideoElement & { webkitCurrentPlaybackTargetIsWireless?: boolean }).webkitCurrentPlaybackTargetIsWireless);
        this.castBtn.classList.toggle("is-on", wireless);
      });
    }
    const win = window as Window & { chrome?: unknown };
    const isSecure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
    const canCastSdk = Boolean(win.chrome && isSecure) || Boolean(this.getAttribute("cast-app-id")?.trim());
    const canCast = Boolean(canCastSdk || v.remote?.prompt || v.webkitShowPlaybackTargetPicker);
    this.castBtn.style.display = canCast ? "inline-flex" : "none";
  }

  private ensureCastSenderSdk(appId: string): Promise<any> {
    if (this.castSdkPromise) return this.castSdkPromise;
    this.castSdkPromise = new Promise((resolve, reject) => {
      const win = window as any;
      const initFramework = () => {
        try {
          const castFw = win.cast?.framework;
          const chromeCast = win.chrome?.cast;
          if (!castFw || !chromeCast) {
            reject(new Error("Cast framework unavailable"));
            return;
          }
          const ctx = castFw.CastContext.getInstance();
          ctx.setOptions({
            receiverApplicationId: appId,
            autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
          });
          this.castContext = ctx;
          ctx.addEventListener(castFw.CastContextEventType.SESSION_STATE_CHANGED, (ev: any) => {
            const state = ev?.sessionState;
            if (state === castFw.SessionState.SESSION_ENDED || state === castFw.SessionState.SESSION_END_FAILED) {
              this.onCastSessionEnded();
            } else if (state === castFw.SessionState.SESSION_STARTED || state === castFw.SessionState.SESSION_RESUMED) {
              this.attachCastSession(ctx.getCurrentSession?.());
            }
          });
          resolve(ctx);
        } catch (err) {
          reject(err);
        }
      };

      if (win.cast?.framework?.CastContext) {
        initFramework();
        return;
      }
      const prevCb = win.__onGCastApiAvailable;
      win.__onGCastApiAvailable = (isAvailable: boolean) => {
        if (typeof prevCb === "function") prevCb(isAvailable);
        if (isAvailable) initFramework();
        else reject(new Error("Google Cast SDK not available"));
      };
      if (!document.querySelector('script[data-bunkai-cast-sdk="1"]')) {
        const s = document.createElement("script");
        s.src = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
        s.async = true;
        s.dataset.bunkaiCastSdk = "1";
        s.onerror = () => reject(new Error("Failed loading Cast Sender SDK"));
        document.head.appendChild(s);
      }
    }).catch((err) => {
      this.castSdkPromise = null;
      throw err;
    });
    return this.castSdkPromise;
  }

  private attachCastSession(session: any) {
    if (!session) return;
    if (this.castSession && this.castSession !== session) {
      try {
        this.castSession.removeMessageListener?.(CAST_NAMESPACE, this.castMsgListenerBound);
      } catch { /* ignore */ }
    }
    this.castSession = session;
    this.castActive = true;
    this.castBtn.classList.add("is-on");
    const devName = session.getCastDevice?.()?.friendlyName || "TV";
    this.castBannerTxt.textContent = `Casting to ${devName}`;
    this.castBannerEl.classList.add("show");
    try {
      session.addMessageListener?.(CAST_NAMESPACE, this.castMsgListenerBound);
    } catch { /* ignore */ }
  }

  private onCastSessionEnded() {
    if (this.castSession) {
      try {
        this.castSession.removeMessageListener?.(CAST_NAMESPACE, this.castMsgListenerBound);
      } catch { /* ignore */ }
    }
    const resumeAt = this.castRemoteState.currentTime;
    this.castSession = null;
    this.castActive = false;
    this.castIsCustom = false;
    this.castBtn.classList.remove("is-on");
    this.castBannerEl.classList.remove("show");
    if (resumeAt > 1 && this.#video) {
      try {
        this.#video.currentTime = resumeAt;
      } catch { /* ignore */ }
    }
  }

  private sendCastCommand(payload: Record<string, unknown>) {
    if (!this.castActive || !this.castIsCustom || !this.castSession) return;
    try {
      void this.castSession.sendMessage?.(CAST_NAMESPACE, payload);
    } catch { /* ignore */ }
  }

  private handleCastMessage(raw: string) {
    try {
      const msg = JSON.parse(raw) as {
        type?: string;
        currentTime?: number;
        duration?: number;
        paused?: boolean;
        muted?: boolean;
      };
      if (msg.type === "STATE") {
        const cur = Number(msg.currentTime) || 0;
        const dur = Number(msg.duration) || this.getDuration();
        const paused = Boolean(msg.paused);
        this.castRemoteState = { currentTime: cur, duration: dur, paused, muted: Boolean(msg.muted) };
        const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
        this.scrubInput.max = String(dur || 100);
        this.scrubInput.value = String(cur);
        this.scrubFill.style.width = `${pct}%`;
        this.scrubThumb.style.left = `${pct}%`;
        this.timeEl.innerHTML = `${fmtTime(cur)} <span>/ ${fmtTime(dur)}</span>`;
        this.playBtn.innerHTML = paused ? ICONS.play : ICONS.pause;
      }
    } catch { /* ignore malformed message */ }
  }

  public disconnectCast() {
    if (this.castSession) {
      try {
        this.sendCastCommand({ type: "STOP" });
        this.castSession.endSession?.(true);
      } catch { /* ignore */ }
    }
    this.onCastSessionEnded();
  }

  private applyAuthToUrl(url: string): string {
    const v = getVault(this);
    const token = v.authToken || this.getAttribute("auth-token")?.trim();
    if (!token) return url;
    // When using a signed key gateway without explicit auth-token separation, keep S3 URLs clean & cacheable.
    if ((v.keyGateway || this.getAttribute("key-gateway")?.trim()) && !(v.gatewayToken || this.getAttribute("gateway-token")?.trim())) {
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
    const v = getVault(this);
    const authHdr = v.authHeader || this.getAttribute("auth-header")?.trim();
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
    this.addEventListener(
      "pointerdown",
      (e) => {
        if (e.pointerType === "mouse" || e.pointerType === "touch" || e.pointerType === "pen") {
          this.lastPointerType = e.pointerType;
        }
      },
      { capture: true }
    );
    this.addEventListener("pointermove", (e) => {
      if (e.pointerType === "mouse") {
        this.lastPointerType = "mouse";
        this.pokeControls();
      }
    });
    this.#shadow.querySelector(".bp-chrome")?.addEventListener("pointerdown", () => {
      if (this.classList.contains("controls-shown")) {
        this.pokeControls(3500);
      }
    });
    this.addEventListener("mouseleave", () => {
      if (!this.#video.paused && !this.menu && !this.isScrubbing) {
        this.hideControlsNow();
      }
    });

    // Layer 4: Custom anti-download context menu (replaces browser "Save video as...")
    this.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const pt = (e as PointerEvent).pointerType;
      if (
        pt === "touch" ||
        pt === "pen" ||
        this.lastPointerType !== "mouse" ||
        this.isHoldActive() ||
        this.holdTimer !== null ||
        performance.now() - this.lastHoldEndTime < 600
      ) {
        this.ctxMenu.classList.remove("show");
        return;
      }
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
    this.#shadow.addEventListener("click", (e) => {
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

    // Drag & drop external subtitle or local video onto player
    let dragDepth = 0;
    this.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragDepth++;
      this.updateDropMaskText();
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
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length === 0) return;
      const isVid = (f: File) =>
        f.type.startsWith("video/") || /\.(mp4|m4v|webm|mkv|mov|ogv|ogg)$/i.test(f.name);
      const isSub = (f: File) => /\.(srt|ass|ssa|vtt|txt)$/i.test(f.name);
      const vidFile = files.find(isVid);
      const subFiles = files.filter(isSub);
      if (vidFile && this.isFileDropAllowed()) {
        void this.loadLocalVideoFile(vidFile, subFiles);
      } else if (subFiles.length > 0) {
        void (async () => {
          for (const sf of subFiles) await this.loadExternalSubtitleFile(sf);
        })();
      }
    });

    this.fileInput.addEventListener("change", () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = "";
      if (file) void this.loadExternalSubtitleFile(file);
    });

    // Directional Hold gesture on video surface (Left = 2x Rewind, Right = 2x Forward)
    this.#video.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (e.pointerType === "mouse" || e.pointerType === "touch" || e.pointerType === "pen") {
        this.lastPointerType = e.pointerType;
      }
      this.holdStartX = e.clientX;
      this.holdStartY = e.clientY;
      this.tapDownX = e.clientX;
      this.tapDownY = e.clientY;
      this.tapMoved = false;
      this.clearHold();
      if (!this.menu) {
        this.holdTimer = window.setTimeout(() => {
          this.holdTimer = null;
          if (this.tapMoved || this.menu) return;
          const { frac } = this.getLocalHorizontalFrac(this, this.holdStartX, this.holdStartY);
          if (frac < 0.5) {
            if ((this.#video.currentTime || 0) > 0.05) {
              this.startHoldRewind();
            }
          } else if (!this.#video.paused) {
            this.isHold2x = true;
            this.suppressNextClick = true;
            this.prevRateBeforeHold = this.#video.playbackRate;
            this.#video.playbackRate = 2;
            this.speedPill.innerHTML = `${ICONS.bolt}<span>2× Speed</span>${ICONS.fastFwd}`;
            this.speedPill.classList.add("show");
            this.centerPlay.classList.add("hidden");
          }
        }, 320);
      }
    });
    this.#video.addEventListener("pointermove", (e) => {
      if (Math.hypot(e.clientX - this.tapDownX, e.clientY - this.tapDownY) > 14) {
        this.tapMoved = true;
        if (this.holdTimer !== null && !this.isHoldActive()) {
          this.clearHold();
        }
      }
    });
    this.#video.addEventListener("pointerup", (e) => {
      if (this.isHoldActive()) {
        this.clearHold();
        this.armSuppressClick();
        return;
      }
      this.clearHold();
      if (!this.isTouchEvent(e)) return;
      this.armSuppressClick();
      if (this.tapMoved) return;
      if (this.menu) {
        this.setMenu(null);
        return;
      }
      if (this.ctxMenu.classList.contains("show")) {
        this.ctxMenu.classList.remove("show");
        return;
      }
      const now = performance.now();
      const { frac } = this.getLocalHorizontalFrac(this, e.clientX, e.clientY);
      // Consecutive streak taps (-20s, -30s / +20s, +30s)
      if (
        this.seekStreakCount > 0 &&
        ((this.seekStreakDir === -1 && frac < 0.45) || (this.seekStreakDir === 1 && frac > 0.55))
      ) {
        if (this.singleTapTimer !== null) {
          window.clearTimeout(this.singleTapTimer);
          this.singleTapTimer = null;
        }
        this.seekStreakCount += 1;
        this.lastTapTime = 0;
        this.seek(this.#video.currentTime + this.seekStreakDir * 10);
        this.flashRipple(this.seekStreakDir === -1 ? ICONS.back10 : ICONS.fwd10);
        this.showToast(
          this.seekStreakDir === -1 ? `−${this.seekStreakCount * 10}s` : `+${this.seekStreakCount * 10}s`,
          undefined,
          1100
        );
        this.armSeekStreakReset();
        return;
      }
      if (
        now - this.lastTapTime < 280 &&
        Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY) < 120
      ) {
        if (this.singleTapTimer !== null) {
          window.clearTimeout(this.singleTapTimer);
          this.singleTapTimer = null;
        }
        this.lastTapTime = 0;
        this.handleZoneDoubleTap(e.clientX, e.clientY, true);
        return;
      }
      this.lastTapTime = now;
      this.lastTapX = e.clientX;
      this.lastTapY = e.clientY;
      if (this.singleTapTimer !== null) {
        window.clearTimeout(this.singleTapTimer);
      }
      this.singleTapTimer = window.setTimeout(() => {
        this.singleTapTimer = null;
        this.toggleTouchControlsOverlay();
      }, 250);
    });
    this.#video.addEventListener("pointercancel", () => this.clearHold());

    // Desktop mouse click & double-click zones (touch taps handled in pointerup above)
    this.#video.addEventListener("click", (e) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        if (this.suppressClickTimer !== null) {
          window.clearTimeout(this.suppressClickTimer);
          this.suppressClickTimer = null;
        }
        return;
      }
      if (this.isTouchEvent(e)) return;
      if (this.menu) {
        this.setMenu(null);
        return;
      }
      if (this.mouseClickTimer !== null) {
        window.clearTimeout(this.mouseClickTimer);
      }
      this.mouseClickTimer = window.setTimeout(() => {
        this.mouseClickTimer = null;
        this.togglePlay();
      }, 210);
    });
    this.#video.addEventListener("dblclick", (e) => {
      if (this.isTouchEvent(e)) return;
      if (this.mouseClickTimer !== null) {
        window.clearTimeout(this.mouseClickTimer);
        this.mouseClickTimer = null;
      }
      this.handleZoneDoubleTap(e.clientX, e.clientY, false);
    });

    this.centerPlay.addEventListener("click", (e) => {
      e.stopPropagation();
      this.togglePlay();
    });
    this.playBtn.addEventListener("click", () => this.togglePlay());
    this.#shadow.querySelector(".bp-btn-back")?.addEventListener("click", () => {
      this.seek(this.#video.currentTime - 10);
      this.flashRipple(ICONS.back10);
    });
    this.#shadow.querySelector(".bp-btn-fwd")?.addEventListener("click", () => {
      this.seek(this.#video.currentTime + 10);
      this.flashRipple(ICONS.fwd10);
    });
    this.epBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      this.toggleEpDrawer();
    });
    this.#shadow.querySelector(".bp-ep-close")?.addEventListener("click", () => {
      this.closeEpDrawer();
    });
    this.epBackdrop.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
    });
    this.epBackdrop.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.closeEpDrawer();
    });

    this.volBtn.addEventListener("click", () => {
      this.userMuted = !this.userMuted;
      this.applyEffectiveVolume();
    });
    this.volSlider.addEventListener("input", () => {
      const v = Number(this.volSlider.value);
      this.userVolume = v;
      this.userMuted = v === 0;
      this.applyEffectiveVolume();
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
    this.#shadow.querySelector(".bp-stats-close")?.addEventListener("click", () => {
      this.showStats = false;
      this.statsHud.classList.remove("show");
    });

    this.#shadow.querySelector(".bp-upnext-play")?.addEventListener("click", () => this.triggerNextEpisode());
    this.#shadow.querySelector(".bp-upnext-cancel")?.addEventListener("click", () => {
      this.upnextDismissed = true;
      this.stopUpnext();
    });

    this.skipBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const t = this.#video.currentTime;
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
      const { frac, width } = this.getLocalHorizontalFrac(this.scrubWrap, e.clientX, e.clientY);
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
      this.hoverCard.style.left = `${Math.max(half, Math.min(width - half, frac * width))}px`;
      this.hoverCard.classList.add("show");
    });
    this.scrubWrap.addEventListener("mouseleave", () => {
      this.hoverCard.classList.remove("show");
    });

    // Video lifecycle
    this.#video.addEventListener("play", () => {
      if (this.isHoldRewind) return;
      this.hasStarted = true;
      this.classList.remove("is-paused");
      this.playBtn.innerHTML = ICONS.pause;
      this.playBtn.setAttribute("aria-label", "Pause");
      this.pokeControls(this.lastPointerType !== "mouse" ? 1800 : 2500);
      this.syncSidecarAudio("play");
      this.startRafIfNeeded();
      this.syncMediaSession();
      this.emitState(true);
      this.emitEvent("bunkai:play", { currentTime: this.#video.currentTime || 0, duration: this.getDuration() }, true);
    });
    this.#video.addEventListener("pause", () => {
      if (this.isHoldRewind) return;
      this.classList.add("is-paused");
      this.classList.add("controls-shown");
      this.classList.remove("is-idle");
      this.clearHideTimer();
      this.syncSidecarAudio("pause");
      this.stopRaf();
      this.syncCenterPlayButton();
      this.playBtn.innerHTML = this.#video.ended ? ICONS.replay : ICONS.play;
      this.playBtn.setAttribute("aria-label", "Play");
      this.syncMediaSession();
      this.persistResume(true);
      this.emitState(true);
      this.emitEvent("bunkai:pause", { currentTime: this.#video.currentTime || 0, duration: this.getDuration() }, true);
    });
    this.#video.addEventListener("ended", () => {
      this.syncSidecarAudio("pause");
      this.syncCenterPlayButton();
      this.emitEvent("bunkai:ended", { duration: this.getDuration() }, true);
      if (this.nextSrc && !this.upnextDismissed) {
        this.startUpnext();
      }
      safeRemoveStorage(this.resumeKey());
    });
    this.#video.addEventListener("seeked", () => {
      this.syncSidecarAudio("seek");
      this.syncMediaSession();
      this.emitEvent("bunkai:seeked", { currentTime: this.#video.currentTime || 0 });
    });
    this.#video.addEventListener("waiting", () => {
      this.spinner.classList.add("show");
      this.syncSidecarAudio("pause");
    });
    this.#video.addEventListener("playing", () => {
      this.spinner.classList.remove("show");
      this.syncSidecarAudio("play");
    });
    this.#video.addEventListener("canplay", () => this.spinner.classList.remove("show"));
    this.#video.addEventListener("ratechange", () => {
      if (this.sidecarAudio) {
        this.sidecarAudio.playbackRate = this.#video.playbackRate || 1;
      }
    });
    this.#video.addEventListener("error", () => {
      if (!this.isDirectMode || !this.currentSrc) return;
      if (!this.directCorsRetried && this.#video.hasAttribute("crossorigin")) {
        this.directCorsRetried = true;
        const resumeAt = this.#video.currentTime || this.pendingStartSec || 0;
        const wantPlay = !this.#video.paused || this.pendingRestorePlay;
        this.#video.removeAttribute("crossorigin");
        this.#video.src = this.applyAuthToUrl(this.currentSrc);
        this.#video.load();
        if (resumeAt > 0.2) this.pendingStartSec = resumeAt;
        if (wantPlay) void this.safePlay(false);
        return;
      }
      const errCode = this.#video.error?.code;
      this.showError(
        errCode === 4
          ? "Direct video format is not supported by this browser."
          : `Unable to load video stream${errCode ? ` (media error ${errCode})` : ""}.`
      );
    });
    this.#video.addEventListener("timeupdate", () => this.onTimeUpdate());
    this.#video.addEventListener("loadedmetadata", () => {
      this.spinner.classList.remove("show");
      this.recomputeSubRect();
      this.renderChapterGaps();
      if (this.isDirectMode) {
        this.syncDirectQualityBadge();
        this.discoverNativeAudioTracks();
        this.applyEffectiveVolume();
      }
      if (this.pendingStartSec > 0) {
        this.seek(this.pendingStartSec);
        this.pendingStartSec = 0;
      }
      if (this.pendingRestoreRate && this.pendingRestoreRate !== 1) {
        this.#video.playbackRate = this.pendingRestoreRate;
        this.pendingRestoreRate = 1;
      }
      if (this.pendingRestorePlay) {
        this.pendingRestorePlay = false;
        void this.safePlay(false);
      }
      this.syncMediaSession();
      this.onTimeUpdate();
    });
    this.#video.addEventListener("resize", () => this.recomputeSubRect());
    document.addEventListener("fullscreenchange", this.onFsChangeBound);
    document.addEventListener("webkitfullscreenchange", this.onFsChangeBound);
    this.#video.addEventListener("webkitendfullscreen", this.onFsChangeBound);
    window.addEventListener("popstate", this.onPopStateBound);
    try {
      screen.orientation?.addEventListener?.("change", this.onOrientChangeBound);
    } catch { /* ignore */ }
    window.addEventListener("orientationchange", this.onOrientChangeBound);
    window.visualViewport?.addEventListener("resize", this.onOrientChangeBound);
    window.addEventListener("resize", this.onOrientChangeBound);

    // Hotkeys
    this.addEventListener("keydown", (e) => {
      const first = e.composedPath()[0] as HTMLElement | undefined;
      if (first && (first.tagName === "INPUT" || first.tagName === "SELECT")) return;
      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat && !this.spaceHeld) {
          this.spaceHeld = true;
          if (!this.#video.paused) {
            this.spaceHoldTimer = window.setTimeout(() => {
              this.isHold2x = true;
              this.prevRateBeforeHold = this.#video.playbackRate;
              this.#video.playbackRate = 2;
              this.speedPill.innerHTML = `${ICONS.bolt}<span>2× Speed</span>${ICONS.fastFwd}`;
              this.speedPill.classList.add("show");
            }, 300);
          }
        }
      } else if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        this.togglePlay();
      } else if (e.key === "ArrowLeft" || e.key === "j" || e.key === "J") {
        e.preventDefault();
        this.seek(this.#video.currentTime - 5);
        this.flashRipple(ICONS.back10);
      } else if (e.key === "ArrowRight" || e.key === "l" || e.key === "L") {
        e.preventDefault();
        this.seek(this.#video.currentTime + 5);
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
      } else if (e.key === "Escape" && this.isEpDrawerOpen()) {
        e.preventDefault();
        this.closeEpDrawer();
      } else if (e.key === "Escape" && this.menu) {
        this.setMenu(null);
      } else if (e.key === "Escape" && this.pseudoFs) {
        void this.exitFullscreen();
      } else if (e.key === "Escape" && this.theaterOn) {
        this.toggleTheater();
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

  private isHoldActive(): boolean {
    return this.isHold2x || this.isHoldRewind;
  }

  private isTouchEvent(e?: Event): boolean {
    const pt = (e as PointerEvent | undefined)?.pointerType;
    if (pt === "touch" || pt === "pen") return true;
    if (pt === "mouse") return false;
    return this.lastPointerType !== "mouse";
  }

  private armSuppressClick() {
    this.suppressNextClick = true;
    if (this.suppressClickTimer !== null) window.clearTimeout(this.suppressClickTimer);
    this.suppressClickTimer = window.setTimeout(() => {
      this.suppressClickTimer = null;
      this.suppressNextClick = false;
    }, 400);
  }

  private armSeekStreakReset() {
    if (this.seekStreakTimer !== null) window.clearTimeout(this.seekStreakTimer);
    this.seekStreakTimer = window.setTimeout(() => {
      this.seekStreakTimer = null;
      this.seekStreakCount = 0;
      this.seekStreakDir = 0;
    }, 550);
  }

  private clearTapTimers() {
    if (this.singleTapTimer !== null) {
      window.clearTimeout(this.singleTapTimer);
      this.singleTapTimer = null;
    }
    if (this.mouseClickTimer !== null) {
      window.clearTimeout(this.mouseClickTimer);
      this.mouseClickTimer = null;
    }
    if (this.suppressClickTimer !== null) {
      window.clearTimeout(this.suppressClickTimer);
      this.suppressClickTimer = null;
    }
    if (this.seekStreakTimer !== null) {
      window.clearTimeout(this.seekStreakTimer);
      this.seekStreakTimer = null;
    }
    this.seekStreakCount = 0;
    this.seekStreakDir = 0;
    this.suppressNextClick = false;
  }

  private syncCenterPlayButton() {
    if (!this.centerPlay) return;
    const isPaused = this.#video.paused;
    const isEnded = this.#video.ended;
    const iconHtml = isPaused ? (isEnded ? ICONS.replay : ICONS.play) : ICONS.pause;
    if (this.centerPlay.innerHTML !== iconHtml) {
      this.centerPlay.innerHTML = iconHtml;
    }
    this.centerPlay.setAttribute("aria-label", isPaused ? "Play" : "Pause");
    this.centerPlay.classList.toggle("is-play-icon", isPaused && !isEnded);
    const shouldShow =
      !this.menu &&
      !this.isHoldActive() &&
      (isPaused || (this.lastPointerType !== "mouse" && this.classList.contains("controls-shown")));
    this.centerPlay.classList.toggle("hidden", !shouldShow);
  }

  private toggleTouchControlsOverlay() {
    if (this.classList.contains("controls-shown") && !this.#video.paused && !this.menu) {
      this.hideControlsNow();
    } else {
      this.pokeControls(3500);
    }
  }

  private safePlay(showFailure = false): Promise<void> {
    if (!this.#video) return Promise.resolve();
    try {
      const p = this.#video.play();
      if (!p || typeof p.then !== "function") return Promise.resolve();
      const wrapped = p
        .catch((err: unknown) => {
          const domErr = err as { name?: string; message?: string } | null;
          const name = domErr?.name || "";
          const msg = String(domErr?.message || err || "");
          if (
            name === "AbortError" ||
            /interrupted by a call to pause|interrupted by a new load/i.test(msg)
          ) {
            return;
          }
          if (name === "NotAllowedError") {
            this.classList.add("is-paused", "controls-shown");
            this.syncCenterPlayButton();
            return;
          }
          if (showFailure) {
            this.showError(String(err));
          }
        })
        .finally(() => {
          if (this.pendingPlayPromise === wrapped) {
            this.pendingPlayPromise = null;
          }
        });
      this.pendingPlayPromise = wrapped;
      return wrapped;
    } catch (err) {
      const domErr = err as { name?: string; message?: string } | null;
      const name = domErr?.name || "";
      if (name !== "AbortError" && name !== "NotAllowedError" && showFailure) {
        this.showError(String(err));
      }
      return Promise.resolve();
    }
  }

  private safePause() {
    if (!this.#video) return;
    try {
      this.#video.pause();
    } catch {
      // ignore pause errors
    }
  }

  private startHoldRewind() {
    this.isHoldRewind = true;
    this.suppressNextClick = true;
    this.wasPlayingBeforeHold = !this.#video.paused;
    this.holdRewindTargetTime = this.#video.currentTime || 0;
    this.holdRewindLastTs = performance.now();
    this.holdRewindLastSeekTs = 0;
    this.centerPlay.classList.add("hidden");
    this.safePause();
    this.speedPill.innerHTML = `${ICONS.rewind}<span>2× Rewind</span>`;
    this.speedPill.classList.add("show");

    const step = (now: number) => {
      if (!this.isHoldRewind) {
        this.holdRewindRaf = null;
        return;
      }
      const dt = Math.min(0.12, Math.max(0, (now - this.holdRewindLastTs) / 1000));
      this.holdRewindLastTs = now;
      this.holdRewindTargetTime = Math.max(0, this.holdRewindTargetTime - dt * 2.0);
      const dur = this.getDuration();
      const pct = dur > 0 ? Math.min(100, (this.holdRewindTargetTime / dur) * 100) : 0;
      this.scrubInput.max = String(dur || 100);
      this.scrubInput.value = String(this.holdRewindTargetTime);
      this.scrubFill.style.width = `${pct}%`;
      this.scrubThumb.style.left = `${pct}%`;
      this.timeEl.innerHTML = `${fmtTime(this.holdRewindTargetTime)} <span>/ ${fmtTime(dur)}</span>`;
      if ((!this.#video.seeking && now - this.holdRewindLastSeekTs >= 75) || now - this.holdRewindLastSeekTs >= 180) {
        this.holdRewindLastSeekTs = now;
        try {
          this.#video.currentTime = this.holdRewindTargetTime;
        } catch {
          // ignore transient seek errors
        }
        this.renderSubtitles();
      }
      this.holdRewindRaf = requestAnimationFrame(step);
    };
    this.holdRewindRaf = requestAnimationFrame(step);
  }

  private clearHold() {
    if (this.holdTimer !== null) {
      window.clearTimeout(this.holdTimer);
      this.holdTimer = null;
    }
    if (this.holdRewindRaf !== null) {
      cancelAnimationFrame(this.holdRewindRaf);
      this.holdRewindRaf = null;
    }
    if (this.isHold2x) {
      this.isHold2x = false;
      this.lastHoldEndTime = performance.now();
      this.#video.playbackRate = this.prevRateBeforeHold;
      this.speedPill.classList.remove("show");
      this.syncCenterPlayButton();
    }
    if (this.isHoldRewind) {
      const resume = this.wasPlayingBeforeHold;
      const target = this.holdRewindTargetTime;
      this.isHoldRewind = false;
      this.lastHoldEndTime = performance.now();
      this.speedPill.classList.remove("show");
      this.seek(target);
      if (resume) {
        void this.safePlay(false);
      } else {
        this.classList.add("is-paused", "controls-shown");
        this.syncCenterPlayButton();
      }
    }
  }

  private getLocalHorizontalFrac(
    el: HTMLElement,
    clientX: number,
    clientY: number
  ): { frac: number; width: number } {
    const rect = el.getBoundingClientRect();
    if (this.forcedLandscape) {
      const width = Math.max(1, rect.height);
      const frac = Math.max(0, Math.min(1, (clientY - rect.top) / width));
      return { frac, width };
    }
    const width = Math.max(1, rect.width);
    const frac = Math.max(0, Math.min(1, (clientX - rect.left) / width));
    return { frac, width };
  }

  private handleZoneDoubleTap(clientX: number, clientY = 0, fromTouch = false) {
    const { frac } = this.getLocalHorizontalFrac(this, clientX, clientY);
    if (frac < 0.38) {
      this.seek(this.#video.currentTime - 10);
      this.flashRipple(ICONS.back10);
      this.showToast("−10s", undefined, 1100);
      if (fromTouch) {
        this.seekStreakDir = -1;
        this.seekStreakCount = 1;
        this.armSeekStreakReset();
      }
    } else if (frac > 0.62) {
      this.seek(this.#video.currentTime + 10);
      this.flashRipple(ICONS.fwd10);
      this.showToast("+10s", undefined, 1100);
      if (fromTouch) {
        this.seekStreakDir = 1;
        this.seekStreakCount = 1;
        this.armSeekStreakReset();
      }
    } else {
      this.seekStreakCount = 0;
      this.seekStreakDir = 0;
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
    const t = this.#video.currentTime || 0;
    const dur = this.getDuration();
    if (dur > 10 && t > 5 && t < dur - 8) {
      const aLang = this.audioTracks[this.activeAudioIdx]?.lang || "";
      const sLang = this.activeSubMode === "off"
        ? "off"
        : this.activeSubIdx >= 0
        ? this.subTracks[this.activeSubIdx]?.lang || ""
        : "off";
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
      const src = ctx.createMediaElementSource(this.#video);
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
    this.ensureSidecarWebAudio();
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

  private isFileDropAllowed(): boolean {
    if (this.detectedStealth) return false;
    const attr = (this.getAttribute("allow-file-drop") || "").trim().toLowerCase();
    return attr !== "false" && attr !== "0";
  }

  private updateDropMaskText() {
    if (!this.dropMask) return;
    if (this.isFileDropAllowed()) {
      this.dropMask.innerHTML =
        'Drop Video or Subtitle File<span>Supports .mp4 · .webm · .mkv · .mov and .srt · .ass · .ssa · .vtt</span>';
    } else {
      this.dropMask.innerHTML =
        'Drop Subtitle File<span>Supports .srt · .ass · .ssa · .vtt (UTF-8 / Thai Windows-874)</span>';
    }
  }

  private getSourceTypeMode(): BunkaiSourceType {
    const raw = (this.getAttribute("source-type") || "auto").trim().toLowerCase();
    if (raw === "video" || raw === "direct") return "video";
    if (raw === "hls") return "hls";
    return "auto";
  }

  private isSidecarAudioActive(): boolean {
    const cur = this.audioTracks.find((a) => a.index === this.activeAudioIdx);
    return Boolean(cur?.sidecarSrc && this.sidecarAudio);
  }

  private applyEffectiveVolume() {
    if (!this.#video) return;
    const sidecar = this.isSidecarAudioActive();
    if (sidecar && this.sidecarAudio) {
      this.#video.muted = true;
      this.sidecarAudio.muted = this.userMuted;
      this.sidecarAudio.volume = Math.max(0, Math.min(1, this.userVolume));
    } else {
      this.#video.muted = this.userMuted;
      this.#video.volume = Math.max(0, Math.min(1, this.userVolume));
    }
    this.updateVolumeIcon();
  }

  private ensureSidecarWebAudio() {
    if (!this.audioCtx || !this.vocalFilter || !this.sidecarAudio || this.sidecarMediaSrcNode) return;
    try {
      const node = this.audioCtx.createMediaElementSource(this.sidecarAudio);
      node.connect(this.vocalFilter);
      this.sidecarMediaSrcNode = node;
    } catch {
      // ignore if cross-origin element cannot connect
    }
  }

  private syncSidecarAudio(action: "play" | "pause" | "seek" | "drift") {
    if (!this.sidecarAudio || !this.isSidecarAudioActive()) return;
    const a = this.sidecarAudio;
    const vt = this.#video.currentTime || 0;
    if (action === "seek") {
      try { a.currentTime = vt; } catch { /* ignore */ }
      return;
    }
    if (action === "pause") {
      if (!a.paused) {
        try { a.pause(); } catch { /* ignore */ }
      }
      return;
    }
    if (action === "play") {
      try {
        if (Math.abs((a.currentTime || 0) - vt) > 0.12) a.currentTime = vt;
        a.playbackRate = this.#video.playbackRate || 1;
        if (a.paused && !this.#video.paused) {
          void a.play().catch(() => {});
        }
      } catch { /* ignore */ }
      return;
    }
    if (!this.#video.paused && !a.paused) {
      if (Math.abs((a.currentTime || 0) - vt) > 0.18) {
        try { a.currentTime = vt; } catch { /* ignore */ }
      }
    }
  }

  private collectDirectSources(primarySrc: string): BunkaiDirectSource[] {
    const out: BunkaiDirectSource[] = [];
    const seen = new Set<string>();
    const push = (item: BunkaiDirectSource) => {
      const s = (item?.src || "").trim();
      if (!s || seen.has(s)) return;
      seen.add(s);
      out.push({
        src: s,
        label: item.label || (item.height ? `${item.height}p` : ""),
        height: item.height,
        bitrate_kbps: item.bitrate_kbps,
        type: item.type || inferMediaMimeType(s),
        is_default: item.is_default,
      });
    };
    const list =
      this.explicitSources ||
      safeJsonParse<BunkaiDirectSource[]>(this.getAttribute("sources")) ||
      this.meta?.sources ||
      [];
    for (const s of list) push(s);
    const childSources = Array.from(this.querySelectorAll("source"));
    for (const el of childSources) {
      const s = (el.getAttribute("src") || "").trim();
      if (!s) continue;
      const h = Number(el.getAttribute("data-height") || el.getAttribute("size") || "0") || undefined;
      const br = Number(el.getAttribute("data-bitrate") || "0") || undefined;
      push({
        src: s,
        label: el.getAttribute("label") || el.getAttribute("data-label") || (h ? `${h}p` : ""),
        height: h,
        bitrate_kbps: br,
        type: el.getAttribute("type") || undefined,
        is_default: el.hasAttribute("default"),
      });
    }
    if (out.length === 0 && primarySrc && isDirectVideoUrl(primarySrc, this.getSourceTypeMode())) {
      push({ src: primarySrc, label: "Original", type: inferMediaMimeType(primarySrc), is_default: true });
    }
    return out;
  }

  private collectDeclarativeSubtitles(srcBase: string): BunkaiSidecarSubtitle[] {
    const out: BunkaiSidecarSubtitle[] = [];
    const list =
      this.explicitSubtitles ||
      safeJsonParse<BunkaiSidecarSubtitle[]>(this.getAttribute("subtitles")) ||
      [];
    for (const s of list) {
      if (!s?.src) continue;
      out.push({ ...s, src: resolveRel(srcBase, s.src) });
    }
    const tracks = Array.from(this.querySelectorAll("track"));
    for (const tr of tracks) {
      const kind = (tr.getAttribute("kind") || "subtitles").toLowerCase();
      if (kind !== "subtitles" && kind !== "captions") continue;
      const s = (tr.getAttribute("src") || "").trim();
      if (!s) continue;
      const lower = s.split("?")[0].toLowerCase();
      const fmt: BunkaiSidecarSubtitle["format"] = lower.endsWith(".ass") || lower.endsWith(".ssa")
        ? "ass"
        : lower.endsWith(".json")
        ? "pgs"
        : lower.endsWith(".srt")
        ? "srt"
        : "vtt";
      out.push({
        src: resolveRel(srcBase, s),
        label: tr.getAttribute("label") || tr.getAttribute("srclang") || "Subtitle",
        language: tr.getAttribute("srclang") || "und",
        format: fmt,
        is_default: tr.hasAttribute("default"),
      });
    }
    return out;
  }

  private async loadDeclarativeSubtitles(srcBase: string) {
    const items = this.collectDeclarativeSubtitles(srcBase);
    if (items.length === 0) return;
    let firstDefaultIdx = -1;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const lower = item.src.split("?")[0].toLowerCase();
      const fmt =
        item.format ||
        (lower.endsWith(".ass") || lower.endsWith(".ssa")
          ? "ass"
          : lower.endsWith(".json")
          ? "pgs"
          : "vtt");
      const id = item.id || `sidecar-sub-${i}-${Date.now()}`;
      try {
        const res = await this.authedFetch(item.src);
        if (!res.ok) continue;
        const idx = this.subTracks.length;
        if (fmt === "pgs") {
          this.pgsDocs[id] = { manifest: (await res.json()) as BunkaiPgsManifest, baseUrl: item.src };
        } else {
          const buf = await res.arrayBuffer();
          const { text } = decodeSubtitleBytes(buf);
          if (fmt === "ass" || /\[v4\+? styles\]/i.test(text)) {
            this.assDocs[id] = parseAssDocument(text);
          } else {
            this.vttDocs[idx] = parseSrtOrVttCues(text);
          }
        }
        const resolvedFmt: "ass" | "vtt" | "pgs" = this.pgsDocs[id]
          ? "pgs"
          : this.assDocs[id]
          ? "ass"
          : "vtt";
        this.subTracks.push({
          index: idx,
          id,
          name: item.label || item.language || `Subtitle ${idx + 1}`,
          lang: item.language || "und",
          format: resolvedFmt,
        });
        if (item.is_default && firstDefaultIdx < 0) firstDefaultIdx = idx;
      } catch {
        // ignore unreachable sidecar subtitle
      }
    }
    this.syncTrackButtons();
    if (this.pendingResumeSubLang === "off") {
      this.selectSubtitle(-1, "off");
    } else if (this.activeSubMode === "off" && this.subTracks.length > 0) {
      const resumeIdx = this.pendingResumeSubLang
        ? this.subTracks.findIndex((s) => s.lang.toLowerCase() === this.pendingResumeSubLang.toLowerCase())
        : -1;
      const pick = resumeIdx >= 0 ? resumeIdx : firstDefaultIdx >= 0 ? firstDefaultIdx : 0;
      const st = this.subTracks[pick];
      if (st) this.selectSubtitle(pick, this.pgsDocs[st.id] ? "pgs" : this.assDocs[st.id] ? "ass" : "vtt");
    }
    this.pendingResumeSubLang = "";
    this.startRafIfNeeded();
    if (this.menu === "subs" || this.menu === "subs-dual") this.renderMenu();
  }

  private applyDirectAudioTracks(tracks: BunkaiSidecarAudio[]) {
    if (!tracks || tracks.length === 0) return;
    this.audioTracks = tracks.map((t, idx) => ({
      index: idx,
      name: t.label || t.language || (t.src ? `Audio ${idx + 1}` : "Original Audio"),
      lang: t.language || "und",
      sidecarSrc: t.src ? resolveRel(this.currentSrc, t.src) : undefined,
    }));
    const defIdx = Math.max(0, tracks.findIndex((t) => Boolean(t.is_default)));
    const resumeIdx = this.pendingResumeAudioLang
      ? this.audioTracks.findIndex((a) => a.lang.toLowerCase() === this.pendingResumeAudioLang.toLowerCase())
      : -1;
    const pick = resumeIdx >= 0 ? resumeIdx : defIdx;
    this.setAudioTrack(pick);
    this.syncTrackButtons();
  }

  private discoverNativeAudioTracks() {
    if (this.audioTracks.length > 0) return;
    const native = (this.#video as HTMLVideoElement & {
      audioTracks?: { length: number; [i: number]: { label?: string; language?: string; enabled?: boolean } };
    }).audioTracks;
    if (!native || native.length <= 1) return;
    const list: { index: number; name: string; lang: string; nativeIdx?: number }[] = [];
    let enabledIdx = 0;
    for (let i = 0; i < native.length; i++) {
      const tr = native[i];
      if (tr.enabled) enabledIdx = i;
      list.push({
        index: i,
        name: tr.label || tr.language || `Audio ${i + 1}`,
        lang: tr.language || "und",
        nativeIdx: i,
      });
    }
    this.audioTracks = list;
    this.activeAudioIdx = enabledIdx;
    this.syncTrackButtons();
  }

  private applyStandaloneMetaAttrs(srcBase: string) {
    const titleAttr = (this.getAttribute("video-title") || "").trim();
    const siAttr = parseTimeRangeAttr(this.getAttribute("skip-intro"));
    const soAttr = parseTimeRangeAttr(this.getAttribute("skip-outro"));
    const chAttr = safeJsonParse<BunkaiChapter[]>(this.getAttribute("chapters"));
    const thumbsAttr = (this.getAttribute("thumbnails-vtt") || "").trim();
    const fontsAttr = safeJsonParse<BunkaiFontMeta[]>(this.getAttribute("fonts"));

    if (titleAttr || siAttr || soAttr || chAttr?.length || thumbsAttr || fontsAttr?.length) {
      if (!this.meta) {
        this.meta = {
          title: titleAttr,
          duration: 0,
          video_codec: "direct",
          encoder_used: "native",
          segment_duration: 0,
          resolutions: [],
          audio_tracks: [],
          subtitle_tracks: [],
          chapters: chAttr || [],
        };
      }
      if (titleAttr) this.meta.title = titleAttr;
      if (siAttr) this.meta.skip_intro = siAttr;
      if (soAttr) this.meta.skip_outro = soAttr;
      if (chAttr?.length) this.meta.chapters = chAttr;
      if (thumbsAttr) this.meta.thumbnails_vtt = thumbsAttr;
      if (fontsAttr?.length) this.meta.fonts = fontsAttr;
      this.titleEl.textContent = this.meta.title || "";
      this.renderChapterGaps();
    }

    if (thumbsAttr) {
      void this.loadThumbnails(thumbsAttr, srcBase);
    } else {
      const thumbTrack = Array.from(this.querySelectorAll("track")).find(
        (t) => (t.getAttribute("kind") || "").toLowerCase() === "thumbnails" && t.getAttribute("src")
      );
      if (thumbTrack) {
        void this.loadThumbnails(thumbTrack.getAttribute("src") || undefined, srcBase);
      }
    }

    const chTrack = Array.from(this.querySelectorAll("track")).find(
      (t) => (t.getAttribute("kind") || "").toLowerCase() === "chapters" && t.getAttribute("src")
    );
    if (chTrack) {
      const chUrl = resolveRel(srcBase, chTrack.getAttribute("src") || "");
      void this.authedFetch(chUrl)
        .then((r) => (r.ok ? r.text() : ""))
        .then((txt) => {
          if (!txt) return;
          const parsed = parseChaptersVtt(txt);
          if (parsed.length > 0 && this.meta) {
            this.meta.chapters = parsed;
            this.renderChapterGaps();
          } else if (parsed.length > 0) {
            this.meta = {
              title: titleAttr,
              duration: 0,
              video_codec: "direct",
              encoder_used: "native",
              segment_duration: 0,
              resolutions: [],
              audio_tracks: [],
              subtitle_tracks: [],
              chapters: parsed,
            };
            this.renderChapterGaps();
          }
        })
        .catch(() => {});
    }

    if (fontsAttr?.length) {
      void this.loadFonts(fontsAttr, srcBase);
    }
  }

  private syncDirectQualityBadge() {
    const cur = this.directSources[this.activeDirectSourceIdx];
    const h = cur?.height || this.#video.videoHeight || 0;
    this.activeLevelLabel = cur?.label || (h ? `${h}p` : "Original");
    if (h >= 2000) {
      this.resBadge.textContent = "4K";
      this.resBadge.style.display = "block";
    } else if (h >= 1000) {
      this.resBadge.textContent = "HD";
      this.resBadge.style.display = "block";
    } else {
      this.resBadge.style.display = "none";
    }
  }

  private attachDirectVideo(src: string, keepTracks = false) {
    this.isDirectMode = true;
    this.directCorsRetried = false;
    if (this.#hls) {
      this.#hls.destroy();
      this.#hls = null;
    }
    if (!keepTracks) {
      this.directSources = this.collectDirectSources(src);
      const matchIdx = this.directSources.findIndex((s) => s.src === src);
      this.activeDirectSourceIdx = matchIdx >= 0 ? matchIdx : 0;
      const sidecarList =
        this.explicitAudioTracks ||
        safeJsonParse<BunkaiSidecarAudio[]>(this.getAttribute("audio-tracks")) ||
        (this.meta?.audio_tracks || [])
          .filter((a) => Boolean(a.src || a.uri))
          .map((a) => ({
            src: a.src || a.uri,
            label: a.name,
            language: a.language,
            codec: a.codec,
            channels: a.channels,
            bitrate_kbps: a.bitrate_kbps,
            is_default: a.is_default,
            id: a.id,
          }));
      if (sidecarList.length > 0) {
        this.applyDirectAudioTracks(sidecarList);
      }
      void this.loadDeclarativeSubtitles(src);
    }
    this.syncDirectQualityBadge();

    const finalUrl = this.applyAuthToUrl(src);
    const isLocalBlob = /^blob:|^data:/i.test(finalUrl);
    if (isLocalBlob) {
      this.#video.removeAttribute("crossorigin");
    } else {
      const withCreds = this.getAttribute("with-credentials") === "true" || this.getAttribute("with-credentials") === "1";
      this.#video.crossOrigin = withCreds ? "use-credentials" : "anonymous";
    }
    this.#video.src = finalUrl;
    this.#video.load();
    if (this.hasAttribute("autoplay") && this.getAttribute("autoplay") !== "false" && !keepTracks) {
      void this.safePlay(false);
    }
    this.updateStatsHud();
  }

  public setSources(sources: BunkaiDirectSource[], autoLoad = true) {
    this.explicitSources = Array.isArray(sources) ? sources : [];
    this.directSources = this.collectDirectSources(this.currentSrc);
    if (autoLoad && this.directSources.length > 0) {
      const def = this.directSources.find((s) => s.is_default) || this.directSources[0];
      void this.load(def.src, this.getAttribute("metadata") || undefined);
    } else if (this.menu === "quality") {
      this.renderMenu();
    }
  }

  public setSubtitles(subs: BunkaiSidecarSubtitle[]) {
    this.explicitSubtitles = Array.isArray(subs) ? subs : [];
    if (this.currentSrc) {
      void this.loadDeclarativeSubtitles(this.currentSrc);
    }
  }

  public setAudioTracks(tracks: BunkaiSidecarAudio[]) {
    this.explicitAudioTracks = Array.isArray(tracks) ? tracks : [];
    if (this.currentSrc && this.isDirectMode) {
      this.applyDirectAudioTracks(this.explicitAudioTracks);
    }
  }

  public switchDirectQuality(idx: number) {
    const target = this.directSources[idx];
    if (!target || idx === this.activeDirectSourceIdx) return;
    const curTime = this.#video.currentTime || 0;
    const wasPlaying = !this.#video.paused;
    const rate = this.#video.playbackRate || 1;
    this.activeDirectSourceIdx = idx;
    this.currentSrc = target.src;
    this.pendingStartSec = curTime;
    this.pendingRestoreRate = rate;
    this.pendingRestorePlay = wasPlaying;
    this.attachDirectVideo(target.src, true);
    this.emitEvent("bunkai:quality", {
      level: idx,
      label: target.label || (target.height ? `${target.height}p` : `Q${idx + 1}`),
      height: target.height || 0,
    });
    this.showToast(`Quality: ${target.label || (target.height ? `${target.height}p` : `Q${idx + 1}`)}`, undefined, 1300);
  }

  public async loadLocalVideoFile(file: File, companionSubtitles?: File[]): Promise<void> {
    if (this.localObjectUrl) {
      try { URL.revokeObjectURL(this.localObjectUrl); } catch { /* ignore */ }
    }
    const blobUrl = URL.createObjectURL(file);
    this.localObjectUrl = blobUrl;
    this.setAttribute("source-type", "video");
    this.setAttribute("video-title", file.name.replace(/\.[^.]+$/, ""));
    await this.load(blobUrl);
    if (companionSubtitles?.length) {
      for (const sf of companionSubtitles) {
        await this.loadExternalSubtitleFile(sf);
      }
    }
    this.showToast(`Playing local file: ${file.name}`);
  }

  public async load(src: string, metadataUrl?: string): Promise<void> {
    this.clearTapTimers();
    this.clearHold();
    this.#scrubSensitiveAttrs();
    const prevSrcClean = this.currentSrc.split("?")[0];
    if (this.localObjectUrl && src !== this.localObjectUrl) {
      try { URL.revokeObjectURL(this.localObjectUrl); } catch { /* ignore */ }
      this.localObjectUrl = null;
    }
    if (this.sidecarAudio) {
      try {
        this.sidecarAudio.pause();
        this.sidecarAudio.removeAttribute("src");
        this.sidecarAudio.load();
      } catch { /* ignore */ }
    }
    this.currentSrc = src;
    this.isDirectMode = false;
    this.triedDirectFallback = false;
    this.directCorsRetried = false;
    this.directSources = [];
    this.activeDirectSourceIdx = -1;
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
    this.pendingResumeAudioLang = "";
    this.pendingResumeSubLang = "";
    this.resumeAudioApplied = false;
    this.milestonesFired.clear();
    this.upnextDismissed = false;
    this.stopUpnext();
    this.clearAbLoop();
    this.setMenu(null);

    const vaultPre = getVault(this);
    if (this.pendingNextPrefix) {
      vaultPre.streamPrefix = this.pendingNextPrefix;
      this.pendingNextPrefix = "";
    } else if (prevSrcClean && src.split("?")[0] !== prevSrcClean) {
      const inferred = inferPrefixFromSrc(src);
      if (inferred && inferred !== vaultPre.streamPrefix) {
        vaultPre.streamPrefix = inferred;
      }
    } else if (!vaultPre.streamPrefix) {
      const inferred = inferPrefixFromSrc(src);
      if (inferred) vaultPre.streamPrefix = inferred;
    }

    if (this.detectedStealth && vaultPre.sessionEndpoint && vaultPre.streamPrefix) {
      const needSess =
        vaultPre.negotiatedPrefix !== vaultPre.streamPrefix ||
        !vaultPre.gatewayToken ||
        Date.now() >= vaultPre.sessionExpiresAt - 10_000 ||
        vaultPre.keyFetchCount >= 4;
      if (needSess) {
        try {
          await this.#negotiateSecureSession(
            vaultPre.sessionEndpoint,
            vaultPre.streamPrefix,
            vaultPre.pageTicket
          );
        } catch (err) {
          this.showError(`Secure session failed: ${String(err)}`);
          return;
        }
      }
    }
    this.syncNextFromCatalog(src);
    if (this.isEpDrawerOpen()) {
      this.renderEpisodeDrawer();
    }

    const explicitStart = Number(this.getAttribute("start") || "0") || 0;
    this.pendingStartSec = explicitStart;
    if (explicitStart <= 0) {
      const raw = safeGetStorage(this.resumeKey());
      if (raw) {
        try {
          const saved = JSON.parse(raw) as {
            time?: number;
            duration?: number;
            audioLang?: string;
            subLang?: string;
          };
          if (saved.audioLang) this.pendingResumeAudioLang = saved.audioLang;
          if (saved.subLang) this.pendingResumeSubLang = saved.subLang;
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
      this.userMuted = true;
      this.applyEffectiveVolume();
    }

    const explicitType = this.getSourceTypeMode();
    const candidateSources = this.collectDirectSources(src);
    const useDirect =
      explicitType === "video" ||
      (explicitType === "auto" && (isDirectVideoUrl(src) || (candidateSources.length > 0 && !/\.(m3u8|bin)(\?|$)/i.test(src))));
    const explicitMetaUrl = (metadataUrl || this.getAttribute("metadata") || "").trim();

    if (!useDirect || explicitMetaUrl) {
      const metaTarget = explicitMetaUrl || resolveRel(src, "metadata.json");
      try {
        const r = await this.authedFetch(`${metaTarget}?t=${Date.now()}`);
        if (r.ok) {
          const meta = (await r.json()) as BunkaiMetadata;
          this.meta = meta;
          this.detectedAes128 = Boolean(meta.encrypted_aes128);
          if (meta.stealth_mode) this.detectedStealth = true;
          if (meta.dynamic_stealth_v2) this.detectedStealthV2 = true;
          if (meta.poster && !this.getAttribute("poster")) {
            this.#video.poster = this.applyAuthToUrl(resolveRel(src, meta.poster));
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
            if (this.pendingResumeSubLang === "off") {
              this.selectSubtitle(-1, "off");
            } else {
              const resumeIdx = this.pendingResumeSubLang
                ? meta.subtitle_tracks.findIndex(
                    (s) => s.language.toLowerCase() === this.pendingResumeSubLang.toLowerCase()
                  )
                : -1;
              const defIdx = meta.subtitle_tracks.findIndex((s) => s.is_default);
              const pick =
                resumeIdx >= 0
                  ? resumeIdx
                  : defIdx >= 0
                  ? defIdx
                  : meta.subtitle_tracks.length > 0
                  ? 0
                  : -1;
              if (pick >= 0 && this.activeSubMode === "off") {
                const st = meta.subtitle_tracks[pick];
                this.selectSubtitle(pick, this.pgsDocs[st.id] ? "pgs" : this.assDocs[st.id] ? "ass" : "vtt");
              }
            }
            this.pendingResumeSubLang = "";
            this.startRafIfNeeded();
            if (this.menu === "subs" || this.menu === "subs-dual") this.renderMenu();
          });
        }
      } catch { /* metadata optional */ }
    }

    this.applyStandaloneMetaAttrs(src);

    if (this.#hls) {
      this.#hls.destroy();
      this.#hls = null;
    }

    if (useDirect) {
      this.attachDirectVideo(src);
      return;
    }

    if (!Hls.isSupported()) {
      if (this.#video.canPlayType("application/vnd.apple.mpegurl")) {
        this.#video.src = this.applyAuthToUrl(src);
        this.spinner.classList.remove("show");
      } else {
        this.showError("This browser does not support HLS playback.");
      }
      return;
    }

    const withCreds = this.getAttribute("with-credentials") === "true" || this.getAttribute("with-credentials") === "1";
    this.#scrubSensitiveAttrs();
    const vault = getVault(this);
    const authHeader = vault.authHeader;
    const isStealthReq = this.detectedStealth || /\.bin(\?|$)/i.test(src);
    if (isStealthReq && isMseTampered()) {
      this.showError("Playback protected: Disable video recorder / downloader browser extensions.");
      return;
    }

    const stealthLoader = createBunkaiHlsLoader(Hls, () => {
      const v = getVault(this);
      return {
        keyGateway: v.keyGateway || "",
        streamPrefix: v.streamPrefix || "",
        authToken: v.authToken || "",
        gatewayToken: v.gatewayToken || v.authToken || "",
        epKey: v.epKey || "",
        ecdhPrivateKey: v.ecdhPrivateKey,
        clientPubB64: v.clientPubB64,
        applyAuthToUrl: (u) => this.applyAuthToUrl(u),
        onStealthDetected: (version) => {
          if (!this.detectedStealth || (version === 2 && !this.detectedStealthV2)) {
            this.detectedStealth = true;
            if (version === 2) this.detectedStealthV2 = true;
            this.updateStatsHud();
          }
        },
        needsKeySessionRefresh: () => {
          const lv = getVault(this);
          return (
            Boolean(lv.sessionEndpoint && lv.streamPrefix) &&
            (Date.now() >= lv.sessionExpiresAt - 10_000 || lv.keyFetchCount >= 4)
          );
        },
        refreshKeySession:
          v.sessionEndpoint && v.streamPrefix
            ? async () => {
                const lv = getVault(this);
                if (!lv.sessionEndpoint || !lv.streamPrefix) return;
                await this.#negotiateSecureSession(
                  lv.sessionEndpoint,
                  lv.streamPrefix,
                  lv.pageTicket
                );
              }
            : undefined,
        onKeyFetched: () => {
          const lv = getVault(this);
          lv.keyFetchCount += 1;
        },
      };
    });

    const hls = new Hls({
      enableWorker: true,
      enableSoftwareAES: true,
      progressive: false,
      lowLatencyMode: false,
      backBufferLength: 60,
      loader: stealthLoader,
      xhrSetup: (xhr, url) => {
        const gwBase = (getVault(this).keyGateway || "").split("?")[0];
        const isGatewayKey = gwBase ? url.startsWith(gwBase) : url.includes("/api/key");
        xhr.withCredentials = Boolean(withCreds && !isGatewayKey);
        if (authHeader && !isGatewayKey) {
          xhr.setRequestHeader("Authorization", authHeader);
        }
      },
    });
    this.#hls = hls;
    hls.loadSource(src);
    hls.attachMedia(this.#video);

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
      const resumeA = this.pendingResumeAudioLang
        ? this.audioTracks.findIndex(
            (a) => a.lang.toLowerCase() === this.pendingResumeAudioLang.toLowerCase()
          )
        : -1;
      if (resumeA >= 0) {
        this.activeAudioIdx = resumeA;
        hls.audioTrack = resumeA;
        this.resumeAudioApplied = true;
      } else {
        this.activeAudioIdx = Math.max(0, hls.audioTrack >= 0 ? hls.audioTrack : defA >= 0 ? defA : 0);
      }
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
        void this.safePlay(false);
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
      if (this.pendingResumeAudioLang && !this.resumeAudioApplied) {
        const resumeA = this.audioTracks.findIndex(
          (a) => a.lang.toLowerCase() === this.pendingResumeAudioLang.toLowerCase()
        );
        if (resumeA >= 0) {
          this.resumeAudioApplied = true;
          this.activeAudioIdx = resumeA;
          hls.audioTrack = resumeA;
        }
      } else if (hls.audioTrack >= 0) {
        this.activeAudioIdx = hls.audioTrack;
      }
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
        if (
          !this.detectedStealth &&
          this.getSourceTypeMode() === "auto" &&
          !this.triedDirectFallback &&
          (data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR ||
            data.details === Hls.ErrorDetails.MANIFEST_INCOMPATIBLE_CODECS_ERROR)
        ) {
          this.triedDirectFallback = true;
          this.#hls?.destroy();
          this.#hls = null;
          this.attachDirectVideo(src);
          return;
        }
        this.showError(`Stream error: ${data.details}${data.response?.code ? ` (HTTP ${data.response.code})` : ""}`);
      }
    });
  }

  public play() {
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "PLAY" });
      return Promise.resolve();
    }
    return this.safePlay(false);
  }

  public pause() {
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "PAUSE" });
      return;
    }
    this.safePause();
  }

  public togglePlay() {
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: this.castRemoteState.paused ? "PLAY" : "PAUSE" });
      return;
    }
    if (this.#video.paused) {
      void this.safePlay(true);
      if (this.hasStarted) this.flashRipple(ICONS.play);
    } else {
      this.safePause();
      this.flashRipple(ICONS.pause);
    }
  }

  public seek(sec: number) {
    const maxDur = this.getDuration() || 999999;
    const clamped = Math.max(0, Math.min(maxDur, sec));
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "SEEK", time: clamped });
      return;
    }
    this.#video.currentTime = clamped;
    this.onTimeUpdate();
  }

  public stepFrame(dir: -1 | 1) {
    this.safePause();
    const fps = this.meta?.fps && this.meta.fps > 1 ? this.meta.fps : 23.976;
    this.seek(this.#video.currentTime + dir / fps);
    this.showToast(`Frame ${dir > 0 ? "+1" : "−1"} (${fmtTime(this.#video.currentTime)})`, undefined, 900);
  }

  public setLoopA() {
    this.loopA = this.#video.currentTime;
    if (this.loopB !== null && this.loopB <= this.loopA) this.loopB = null;
    this.updateAbVisuals();
    this.showToast(`Loop A set: ${fmtTime(this.loopA)}`, undefined, 1600);
  }

  public setLoopB() {
    if (this.loopA === null) this.loopA = 0;
    const t = this.#video.currentTime;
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
    this.#video.classList.remove("aspect-fill", "aspect-16-9", "aspect-21-9", "aspect-4-3");
    if (mode === "fill") this.#video.classList.add("aspect-fill");
    else if (mode === "16:9") this.#video.classList.add("aspect-16-9");
    else if (mode === "21:9") this.#video.classList.add("aspect-21-9");
    else if (mode === "4:3") this.#video.classList.add("aspect-4-3");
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
    this.classList.toggle("is-theater", this.theaterOn);
    const notCancelled = this.dispatchEvent(
      new CustomEvent("bunkai:theater", {
        detail: { enabled: this.theaterOn },
        bubbles: true,
        composed: true,
        cancelable: true,
      })
    );
    const eventOnly = this.getAttribute("theater-mode") === "event-only";
    this.classList.toggle("is-standalone-theater", this.theaterOn && notCancelled && !eventOnly);
    this.recomputeSubRect();
  }

  public async triggerCast() {
    const v = this.#video as HTMLVideoElement & {
      remote?: { prompt?: () => Promise<void> };
      webkitShowPlaybackTargetPicker?: () => void;
    };
    const win = window as any;
    if (v.webkitShowPlaybackTargetPicker && !win.chrome?.cast) {
      try {
        v.webkitShowPlaybackTargetPicker();
        return;
      } catch { /* fall through */ }
    }

    const appId = (this.getAttribute("cast-app-id") || "").trim() || DEFAULT_CAST_APP_ID;
    const isCustomReceiver = appId.toUpperCase() !== DEFAULT_CAST_APP_ID;
    if (this.detectedStealth && !isCustomReceiver) {
      this.showToast("Stealth v2 stream requires Bunkai Custom Cast Receiver (set cast-app-id)", undefined, 4500);
      return;
    }

    try {
      const ctx = await this.ensureCastSenderSdk(appId);
      await ctx.requestSession();
      const session = ctx.getCurrentSession?.();
      if (!session) return;
      this.attachCastSession(session);
      this.castIsCustom = isCustomReceiver;
      const startTime = this.#video.currentTime || 0;
      this.safePause();

      if (isCustomReceiver) {
        const vault = getVault(this);
        this.sendCastCommand({
          type: "LOAD",
          src: this.currentSrc,
          sourceType: this.isDirectMode ? "video" : "hls",
          sources: this.isDirectMode && this.directSources.length > 0 ? this.directSources : undefined,
          subtitles: this.explicitSubtitles || undefined,
          audioTracks: this.explicitAudioTracks || undefined,
          skipIntro: this.meta?.skip_intro,
          skipOutro: this.meta?.skip_outro,
          thumbnailsVtt: this.meta?.thumbnails_vtt,
          title: this.meta?.title || "",
          metadataUrl: this.getAttribute("metadata") || "",
          isStealth: this.detectedStealth,
          prefix: vault.streamPrefix,
          sessionEndpoint: vault.sessionEndpoint,
          pageTicket: (this.getAttribute("cast-ticket") || "").trim() || vault.pageTicket,
          ticketHeader: vault.ticketHeader || "X-Bunkai-Ticket",
          keyGateway: vault.keyGateway,
          authToken: vault.authToken,
          currentTime: startTime,
          autoplay: true,
          audioIdx: this.activeAudioIdx,
          subMode: this.activeSubMode,
          subIdx: this.activeSubIdx,
          dualSubMode: this.dualSubMode,
          dualSubIdx: this.dualSubIdx,
          logoOverlay: this.explicitLogoCfg || this.meta?.logo_overlay || null,
          watermark: this.#wmText,
          accent: this.getAttribute("accent") || "#06b6d4",
        });
      } else {
        const activeDirect = this.isDirectMode ? this.directSources[this.activeDirectSourceIdx] : undefined;
        const mimeType = inferMediaMimeType(this.currentSrc, activeDirect?.type);
        const mediaInfo = new win.chrome.cast.media.MediaInfo(this.currentSrc, mimeType);
        if (this.meta?.title) {
          const md = new win.chrome.cast.media.GenericMediaMetadata();
          md.title = this.meta.title;
          mediaInfo.metadata = md;
        }
        const req = new win.chrome.cast.media.LoadRequest(mediaInfo);
        req.currentTime = startTime;
        req.autoplay = true;
        await session.loadMedia(req);
      }
      this.showToast(`Casting to ${session.getCastDevice?.()?.friendlyName || "TV"}`);
    } catch {
      try {
        if (v.remote?.prompt) {
          await v.remote.prompt();
          return;
        }
      } catch { /* ignore */ }
      this.showToast("No cast devices available");
    }
  }

  public async captureScreenshot() {
    if (!this.#video.videoWidth || !this.#video.videoHeight) return;
    try {
      const c = document.createElement("canvas");
      c.width = this.#video.videoWidth;
      c.height = this.#video.videoHeight;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(this.#video, 0, 0, c.width, c.height);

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

      // Composite loaded PGS bitmap subtitles at percentage stage coordinates
      const pgsImgs = Array.from(this.subStage.querySelectorAll<HTMLImageElement>(".bp-pgs-cue"));
      for (const img of pgsImgs) {
        if (!img.complete || !img.naturalWidth) continue;
        const leftPct = parseFloat(img.style.left || "0") || 0;
        const topPct = parseFloat(img.style.top || "0") || 0;
        const widthPct = parseFloat(img.style.width || "0") || 0;
        const heightPct = parseFloat(img.style.height || "0") || 0;
        if (widthPct <= 0 || heightPct <= 0) continue;
        try {
          ctx.drawImage(
            img,
            (leftPct / 100) * c.width,
            (topPct / 100) * c.height,
            (widthPct / 100) * c.width,
            (heightPct / 100) * c.height
          );
        } catch { /* ignore tainted PGS image */ }
      }

      if (this.#wmText) {
        const wmFs = Math.max(14, Math.round(c.height * 0.022));
        const wmLeftPct = parseFloat(this.#wmEl?.style.left || "20") || 20;
        const wmTopPct = parseFloat(this.#wmEl?.style.top || "20") || 20;
        const wmX = Math.max(16, Math.min(c.width - 16, Math.round((wmLeftPct / 100) * c.width)));
        const wmY = Math.max(wmFs + 12, Math.min(c.height - 16, Math.round((wmTopPct / 100) * c.height)));
        const wmOp = Math.max(
          0.28,
          Math.min(0.85, Number(this.getAttribute("watermark-opacity") || "0.32") || 0.32)
        );
        ctx.save();
        ctx.globalAlpha = wmOp;
        ctx.font = `600 ${wmFs}px Consolas, monospace`;
        const metrics = ctx.measureText(this.#wmText);
        const padX = Math.round(wmFs * 0.65);
        const boxH = Math.round(wmFs * 1.75);
        const boxW = Math.min(c.width - 24, Math.round(metrics.width + padX * 2));
        const clampedX = Math.max(12, Math.min(c.width - boxW - 12, wmX));
        const clampedY = Math.max(12, Math.min(c.height - boxH - 12, wmY));
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.fillRect(clampedX, clampedY, boxW, boxH);
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(this.#wmText, clampedX + padX, clampedY + boxH / 2);
        ctx.restore();
      }

      const dataUrl = c.toDataURL("image/png");
      this.flashEl.classList.remove("go");
      void this.flashEl.offsetWidth;
      this.flashEl.classList.add("go");

      const a = document.createElement("a");
      a.href = dataUrl;
      const slug = (this.meta?.title || "bunkai-frame").replace(/[^\w\-]+/g, "_").slice(0, 48);
      a.download = `${slug}_${fmtTime(this.#video.currentTime).replace(/:/g, "-")}.png`;
      a.click();
      this.showToast(`Captured ${c.width}×${c.height} PNG`);
      this.emitEvent("bunkai:screenshot", {
        width: c.width,
        height: c.height,
        time: this.#video.currentTime,
      });
    } catch {
      this.showToast("Screenshot blocked by CORS policy");
    }
  }

  private async shareCurrentTimestamp() {
    const sec = Math.floor(this.#video.currentTime || 0);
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
    const next = { src: this.nextSrc, title: this.nextTitle, prefix: this.nextPrefix };
    this.stopUpnext();
    if (!next.src) return;
    this.pendingNextPrefix = next.prefix || "";
    this.emitEvent("bunkai:next", next, true);
    void this.load(next.src);
  }

  private syncMediaSession() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: this.meta?.title || document.title || "BunkaiHLS Stream",
        artist: "BunkaiHLS",
        album: this.meta?.chapters?.find((c) => this.#video.currentTime >= c.start && this.#video.currentTime < c.end)?.title || "",
      });
      navigator.mediaSession.setActionHandler("play", () => void this.play());
      navigator.mediaSession.setActionHandler("pause", () => this.pause());
      navigator.mediaSession.setActionHandler("seekbackward", () => this.seek(this.#video.currentTime - 10));
      navigator.mediaSession.setActionHandler("seekforward", () => this.seek(this.#video.currentTime + 10));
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
          playbackRate: this.#video.playbackRate || 1,
          position: Math.min(dur, Math.max(0, this.#video.currentTime || 0)),
        });
      }
    } catch {
      // ignore unsupported MediaSession handlers
    }
  }

  private sampleAmbient() {
    const ambAttr = (this.getAttribute("ambient") || "").trim().toLowerCase();
    if (!this.ambientEnabled || ambAttr === "off" || ambAttr === "false" || document.hidden || this.#video.paused || !this.#video.videoWidth) {
      if ((ambAttr === "off" || ambAttr === "false" || !this.ambientEnabled) && this.ambientCanvas) {
        this.ambientCanvas.style.opacity = "0";
        this.removeAttribute("data-ambient-active");
      }
      return;
    }
    const now = performance.now();
    if (now - this.lastAmbientSample < 240) return;
    this.lastAmbientSample = now;
    try {
      if (!this.ambientCanvas) return;
      if (!this.ambientCtx) {
        this.ambientCtx = this.ambientCanvas.getContext("2d", { willReadFrequently: true });
      }
      if (!this.ambientCtx) return;
      const w = this.ambientCanvas.width;
      const h = this.ambientCanvas.height;
      this.ambientCtx.drawImage(this.#video, 0, 0, w, h);
      const d = this.ambientCtx.getImageData(0, 0, w, h).data;
      let r1 = 0, g1 = 0, b1 = 0, n1 = 0;
      let r2 = 0, g2 = 0, b2 = 0, n2 = 0;
      const half = w / 2;
      for (let i = 0; i < d.length; i += 4) {
        const px = (i / 4) % w;
        if (px < half) { r1 += d[i]; g1 += d[i + 1]; b1 += d[i + 2]; n1++; }
        else { r2 += d[i]; g2 += d[i + 1]; b2 += d[i + 2]; n2++; }
      }
      const rawA: [number, number, number] = [r1 / Math.max(1, n1), g1 / Math.max(1, n1), b1 / Math.max(1, n1)];
      const rawB: [number, number, number] = [r2 / Math.max(1, n2), g2 / Math.max(1, n2), b2 / Math.max(1, n2)];
      if (!this.ambSmoothA || !this.ambSmoothB) {
        this.ambSmoothA = rawA;
        this.ambSmoothB = rawB;
      } else {
        this.ambSmoothA = [
          this.ambSmoothA[0] * 0.65 + rawA[0] * 0.35,
          this.ambSmoothA[1] * 0.65 + rawA[1] * 0.35,
          this.ambSmoothA[2] * 0.65 + rawA[2] * 0.35,
        ];
        this.ambSmoothB = [
          this.ambSmoothB[0] * 0.65 + rawB[0] * 0.35,
          this.ambSmoothB[1] * 0.65 + rawB[1] * 0.35,
          this.ambSmoothB[2] * 0.65 + rawB[2] * 0.35,
        ];
      }
      const primary = `${Math.round(this.ambSmoothA[0])},${Math.round(this.ambSmoothA[1])},${Math.round(this.ambSmoothA[2])}`;
      const secondary = `${Math.round(this.ambSmoothB[0])},${Math.round(this.ambSmoothB[1])},${Math.round(this.ambSmoothB[2])}`;
      this.ambientCanvas.style.opacity = "0.42";
      const notCancelled = this.dispatchEvent(
        new CustomEvent("bunkai:ambient", {
          detail: { enabled: true, primary, secondary },
          bubbles: true,
          composed: true,
          cancelable: true,
        })
      );
      if (notCancelled && ambAttr !== "event-only") {
        this.setAttribute("data-ambient-active", "true");
        this.style.setProperty("--bp-amb-a", primary);
        this.style.setProperty("--bp-amb-b", secondary);
      } else {
        this.removeAttribute("data-ambient-active");
      }
    } catch {
      // canvas tainted
    }
  }

  private startRafIfNeeded() {
    const activeAss = this.getActiveAssDoc(this.activeSubIdx);
    const dualAss = this.getActiveAssDoc(this.dualSubIdx);
    const need =
      !this.#video.paused &&
      (Boolean(activeAss?.hasAnimations) ||
        Boolean(dualAss?.hasAnimations) ||
        (this.loopA !== null && this.loopB !== null));
    if (need && this.rafId === null) {
      const tick = () => {
        if (this.#video.paused) {
          this.rafId = null;
          return;
        }
        if (this.loopA !== null && this.loopB !== null && this.#video.currentTime >= this.loopB) {
          this.#video.currentTime = this.loopA;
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
      if (this.isEpDrawerOpen()) {
        this.epDrawer.classList.remove("open");
        this.epBackdrop?.classList.remove("open");
      }
      this.clearHideTimer();
      this.classList.add("controls-shown");
      this.classList.remove("is-idle");
      this.syncCenterPlayButton();
      this.renderMenu();
    } else {
      this.pokeControls();
    }
  }

  private showError(msg: string) {
    this.spinner.classList.remove("show");
    this.errBox.textContent = msg;
    this.errBox.classList.add("show");
  }

  private getDuration(): number {
    return Number.isFinite(this.#video.duration) && this.#video.duration > 0
      ? this.#video.duration
      : this.meta?.duration || 0;
  }

  private updateVolumeIcon() {
    if (this.userMuted || this.userVolume === 0) this.volBtn.innerHTML = ICONS.volMute;
    else if (this.userVolume < 0.5) this.volBtn.innerHTML = ICONS.volLow;
    else this.volBtn.innerHTML = ICONS.volHigh;
    this.volBtn.appendChild(this.volBadge);
    this.volSlider.value = String(this.userMuted ? 0 : this.userVolume);
  }

  private flashRipple(iconSvg: string) {
    this.ripple.innerHTML = iconSvg;
    this.ripple.classList.remove("pop");
    void this.ripple.offsetWidth;
    this.ripple.classList.add("pop");
  }

  private isVideoLandscape(): boolean {
    const vw = this.#video.videoWidth || this.meta?.resolutions?.[0]?.width || 16;
    const vh = this.#video.videoHeight || this.meta?.resolutions?.[0]?.height || 9;
    return vw / Math.max(1, vh) >= 1.0;
  }

  private isNativeFullscreenActive(): boolean {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const fsEl = doc.fullscreenElement || doc.webkitFullscreenElement || null;
    return fsEl === this || Boolean(fsEl && this.contains(fsEl));
  }

  private isFullscreenActive(): boolean {
    return this.isNativeFullscreenActive() || this.pseudoFs;
  }

  private clearOrientTimers() {
    for (const id of this.orientTimers) window.clearTimeout(id);
    this.orientTimers = [];
  }

  private scheduleOrientationSettle() {
    this.clearOrientTimers();
    this.syncOrientationAndLayout();
    requestAnimationFrame(() => this.syncOrientationAndLayout());
    this.orientTimers.push(window.setTimeout(() => this.syncOrientationAndLayout(), 140));
    this.orientTimers.push(window.setTimeout(() => this.syncOrientationAndLayout(), 340));
    this.orientTimers.push(window.setTimeout(() => this.syncOrientationAndLayout(), 600));
  }

  private cleanupAfterFullscreenExit() {
    this.pseudoFs = false;
    this.forcedLandscape = false;
    this.classList.remove("is-pseudo-fs", "is-forced-landscape");
    document.documentElement.classList.remove("bunkai-pseudo-fs");
    document.documentElement.style.overflow = "";
    this.style.removeProperty("--bp-fs-w");
    this.style.removeProperty("--bp-fs-h");
    try {
      (screen.orientation as unknown as { unlock?: () => void })?.unlock?.();
    } catch { /* ignore */ }
    if (this.fsBtn) {
      this.fsBtn.innerHTML = ICONS.fsEnter;
    }
    this.scheduleOrientationSettle();
  }

  private handleFullscreenChange() {
    const nativeNow = this.isNativeFullscreenActive();
    if (nativeNow) {
      this.wasNativeFs = true;
      this.scheduleOrientationSettle();
    } else if (this.wasNativeFs) {
      this.wasNativeFs = false;
      this.cleanupAfterFullscreenExit();
    } else {
      this.scheduleOrientationSettle();
    }
  }

  private handlePopState() {
    if (this.pseudoFs) {
      this.pushedFsHistory = false;
      this.cleanupAfterFullscreenExit();
      return;
    }
    if (this.isNativeFullscreenActive()) {
      void this.exitFullscreen();
    }
  }

  private syncOrientationAndLayout() {
    const vpW = Math.round(window.visualViewport?.width || window.innerWidth || 1);
    const vpH = Math.round(window.visualViewport?.height || window.innerHeight || 1);
    const isVpLandscape = vpW >= vpH;
    this.dataset.orientation = isVpLandscape ? "landscape" : "portrait";

    const isFs = this.isFullscreenActive();
    const needCssRotate = isFs && this.isVideoLandscape() && !isVpLandscape;
    this.forcedLandscape = needCssRotate;
    this.classList.toggle("is-forced-landscape", needCssRotate);
    if (needCssRotate) {
      this.style.setProperty("--bp-fs-w", `${vpH}px`);
      this.style.setProperty("--bp-fs-h", `${vpW}px`);
    } else {
      this.style.removeProperty("--bp-fs-w");
      this.style.removeProperty("--bp-fs-h");
    }

    if (this.fsBtn) {
      this.fsBtn.innerHTML = isFs ? ICONS.fsExit : ICONS.fsEnter;
    }

    if (
      !isFs &&
      this.lastViewportLandscape !== null &&
      this.lastViewportLandscape !== isVpLandscape &&
      this.hasStarted &&
      window.matchMedia?.("(pointer: coarse)")?.matches
    ) {
      const r = this.getBoundingClientRect();
      if (r.top < 0 || r.bottom > vpH) {
        this.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    this.lastViewportLandscape = isVpLandscape;
    this.recomputeSubRect();
  }

  private async enterFullscreen() {
    const el = this as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    let enteredNative = false;
    try {
      if (typeof el.requestFullscreen === "function") {
        try {
          await el.requestFullscreen({ navigationUI: "hide" });
        } catch {
          await el.requestFullscreen();
        }
        enteredNative = this.isNativeFullscreenActive();
      } else if (typeof el.webkitRequestFullscreen === "function") {
        await el.webkitRequestFullscreen();
        enteredNative = this.isNativeFullscreenActive();
      }
    } catch {
      enteredNative = false;
    }

    if (enteredNative) {
      this.wasNativeFs = true;
    } else {
      this.pseudoFs = true;
      this.classList.add("is-pseudo-fs");
      document.documentElement.classList.add("bunkai-pseudo-fs");
      document.documentElement.style.overflow = "hidden";
      if (!this.pushedFsHistory) {
        try {
          history.pushState({ bunkaiPseudoFs: true }, "", location.href);
          this.pushedFsHistory = true;
        } catch {
          this.pushedFsHistory = false;
        }
      }
    }

    const lockTarget = this.isVideoLandscape() ? "landscape" : "portrait";
    try {
      await (screen.orientation as unknown as { lock?: (mode: string) => Promise<void> })?.lock?.(
        lockTarget
      );
    } catch {
      // Fallback CSS forced-landscape handled in syncOrientationAndLayout()
    }
    this.scheduleOrientationSettle();
  }

  private async exitFullscreen() {
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const shouldPopHistory = this.pseudoFs && this.pushedFsHistory;
    this.pushedFsHistory = false;
    if (this.isNativeFullscreenActive()) {
      this.wasNativeFs = false;
      if (doc.fullscreenElement && typeof doc.exitFullscreen === "function") {
        try {
          await doc.exitFullscreen();
        } catch { /* ignore */ }
      } else if (doc.webkitFullscreenElement && typeof doc.webkitExitFullscreen === "function") {
        try {
          await doc.webkitExitFullscreen();
        } catch { /* ignore */ }
      }
    }
    this.cleanupAfterFullscreenExit();
    if (shouldPopHistory) {
      try {
        history.back();
      } catch { /* ignore */ }
    }
  }

  private toggleFullscreen() {
    if (this.isFullscreenActive()) {
      void this.exitFullscreen();
    } else {
      void this.enterFullscreen();
    }
  }

  private async togglePiP() {
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await this.#video.requestPictureInPicture();
    } catch { /* ignore */ }
  }

  private clearHideTimer() {
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
  }

  private pokeControls(timeoutMs = 2500) {
    this.classList.add("controls-shown");
    this.classList.remove("is-idle");
    this.syncCenterPlayButton();
    this.clearHideTimer();
    if (!this.#video.paused && !this.menu && !this.isScrubbing) {
      this.hideTimer = window.setTimeout(() => this.hideControlsNow(), timeoutMs);
    }
  }

  private hideControlsNow() {
    this.classList.remove("controls-shown");
    this.syncCenterPlayButton();
    if (!this.#video.paused && !this.menu) this.classList.add("is-idle");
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

  public setAudioTrack(idx: number) {
    this.activeAudioIdx = idx;
    if (this.#hls) {
      this.#hls.audioTrack = idx;
    } else if (this.isDirectMode) {
      const target = this.audioTracks.find((a) => a.index === idx);
      if (target?.sidecarSrc) {
        if (!this.sidecarAudio) {
          this.sidecarAudio = new Audio();
          this.sidecarAudio.preload = "auto";
          this.sidecarAudio.crossOrigin = "anonymous";
        }
        const resolvedUrl = this.applyAuthToUrl(target.sidecarSrc);
        if (this.sidecarAudio.src !== resolvedUrl) {
          this.sidecarAudio.src = resolvedUrl;
          this.sidecarAudio.load();
        }
        try {
          this.sidecarAudio.currentTime = this.#video.currentTime || 0;
          this.sidecarAudio.playbackRate = this.#video.playbackRate || 1;
        } catch { /* ignore */ }
        this.applyEffectiveVolume();
        if (this.audioCtx) this.ensureSidecarWebAudio();
        if (!this.#video.paused) {
          void this.sidecarAudio.play().catch(() => {});
        }
      } else {
        if (this.sidecarAudio) {
          try { this.sidecarAudio.pause(); } catch { /* ignore */ }
        }
        const native = (this.#video as HTMLVideoElement & {
          audioTracks?: { length: number; [i: number]: { enabled?: boolean } };
        }).audioTracks;
        if (native && typeof target?.nativeIdx === "number") {
          for (let i = 0; i < native.length; i++) {
            native[i].enabled = i === target.nativeIdx;
          }
        }
        this.applyEffectiveVolume();
      }
      this.emitEvent("bunkai:track", { kind: "audio", index: idx, label: target?.name || "" });
    }
    this.syncTrackButtons();
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "SET_AUDIO", index: idx });
    }
  }

  public setSubtitleTrack(idx: number, mode?: "off" | "ass" | "vtt" | "pgs") {
    const resolvedMode =
      mode ??
      (idx < 0
        ? "off"
        : this.pgsDocs[this.subTracks[idx]?.id]
        ? "pgs"
        : this.assDocs[this.subTracks[idx]?.id]
        ? "ass"
        : "vtt");
    this.selectSubtitle(idx, resolvedMode);
  }

  public setDualSubtitleTrack(idx: number, mode?: "off" | "ass" | "vtt" | "pgs") {
    const resolvedMode =
      mode ??
      (idx < 0
        ? "off"
        : this.pgsDocs[this.subTracks[idx]?.id]
        ? "pgs"
        : this.assDocs[this.subTracks[idx]?.id]
        ? "ass"
        : "vtt");
    this.selectDualSubtitle(idx, resolvedMode);
  }

  private selectSubtitle(idx: number, mode: "off" | "ass" | "vtt" | "pgs") {
    this.activeSubIdx = idx;
    this.activeSubMode = idx < 0 ? "off" : mode;
    if (this.#hls) {
      const item = this.subTracks[idx];
      if (this.activeSubMode === "vtt" && item && !item.external && !this.vttDocs[idx]) {
        this.#hls.subtitleTrack = idx;
        this.#hls.subtitleDisplay = true;
      } else {
        this.#hls.subtitleDisplay = false;
        this.#hls.subtitleTrack = -1;
      }
    }
    this.syncTrackButtons();
    this.startRafIfNeeded();
    this.renderSubtitles();
    this.updateStatsHud();
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "SET_SUBTITLE", target: "primary", index: idx, mode: this.activeSubMode });
    }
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
    if (this.castActive && this.castIsCustom) {
      this.sendCastCommand({ type: "SET_SUBTITLE", target: "dual", index: idx, mode: this.dualSubMode });
    }
  }

  private recomputeSubRect() {
    const cw = this.root?.clientWidth || this.clientWidth || 1;
    const ch = this.root?.clientHeight || this.clientHeight || 1;
    let rw = cw;
    let rh = ch;
    if (this.aspectMode === "16:9" || this.aspectMode === "21:9" || this.aspectMode === "4:3") {
      const targetR = this.aspectMode === "16:9" ? 16 / 9 : this.aspectMode === "21:9" ? 21 / 9 : 4 / 3;
      if (cw / ch > targetR) {
        rh = ch;
        rw = Math.max(80, Math.round(ch * targetR));
      } else {
        rw = cw;
        rh = Math.max(60, Math.round(cw / targetR));
      }
      this.#video.style.width = `${rw}px`;
      this.#video.style.height = `${rh}px`;
    } else {
      this.#video.style.width = "";
      this.#video.style.height = "";
      if (this.aspectMode === "fit") {
        const vw = this.#video.videoWidth || this.meta?.resolutions?.[0]?.width || 16;
        const vh = this.#video.videoHeight || this.meta?.resolutions?.[0]?.height || 9;
        const scale = Math.min(cw / vw, ch / vh);
        rw = Math.max(80, Math.round(vw * scale));
        rh = Math.max(60, Math.round(vh * scale));
      }
    }
    this.videoRect = { width: rw, height: rh };
    this.subStage.style.width = `${rw}px`;
    this.subStage.style.height = `${rh}px`;
    this.updateLogoLayout();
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
    const t = this.#video.currentTime - this.subOffset;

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
            node.style.top =
              cue.stackOffsetPx > 0
                ? `calc(${cue.marginVPct}% + ${Math.round(cue.stackOffsetPx)}px)`
                : `${cue.marginVPct}%`;
            node.style.left = "5%";
            node.style.right = "5%";
            node.style.textAlign = cue.alignment === 7 ? "left" : cue.alignment === 9 ? "right" : "center";
          } else if (cue.alignment >= 4) {
            node.style.top = "50%";
            node.style.left = "5%";
            node.style.right = "5%";
            xforms.push(
              cue.stackOffsetPx > 0
                ? `translateY(calc(-50% + ${Math.round(cue.stackOffsetPx)}px))`
                : "translateY(-50%)"
            );
            node.style.textAlign = cue.alignment === 4 ? "left" : cue.alignment === 6 ? "right" : "center";
          } else {
            node.dataset.anchor = "bottom";
            const baseBot = this.subVertPct === 6 ? Math.max(cue.marginVPct, 6) : this.subVertPct;
            node.style.bottom = `calc(${baseBot}% + ${Math.round(cue.stackOffsetPx)}px + var(--bp-controls-lift, 0px))`;
            node.style.left = "5%";
            node.style.right = "5%";
            node.style.textAlign = cue.alignment === 1 ? "left" : cue.alignment === 3 ? "right" : "center";
          }
          if (Math.abs(cue.rotateDeg) > 0.1) xforms.push(`rotate(${cue.rotateDeg.toFixed(2)}deg)`);
          if (Math.abs(cue.scaleX - 1) > 0.02 || Math.abs(cue.scaleY - 1) > 0.02) {
            xforms.push(`scale(${cue.scaleX.toFixed(2)}, ${cue.scaleY.toFixed(2)})`);
          }
          if (xforms.length > 0) {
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

    // 2. Secondary dual subtitle (PGS bitmap overlay OR ASS/VTT cleanly anchored at top)
    if (this.dualSubMode !== "off" && this.dualSubIdx >= 0 && this.dualSubIdx !== this.activeSubIdx) {
      if (this.dualSubMode === "pgs") {
        const dualTrack = this.subTracks[this.dualSubIdx];
        const dualPdoc = dualTrack ? this.pgsDocs[dualTrack.id] : undefined;
        if (dualPdoc && dualPdoc.manifest.cues.length > 0) {
          const cw = Math.max(1, dualPdoc.manifest.canvas_width);
          const ch = Math.max(1, dualPdoc.manifest.canvas_height);
          for (const cue of dualPdoc.manifest.cues) {
            if (t >= cue.start && t <= cue.end) {
              const img = document.createElement("img");
              img.className = "bp-pgs-cue is-dual";
              img.src = this.applyAuthToUrl(resolveRel(dualPdoc.baseUrl, cue.uri));
              img.alt = "";
              if (cue.y / ch > 0.55 && this.activeSubMode !== "off") {
                img.style.top = `${Math.max(4, Math.min(20, (1 - (cue.y + cue.h) / ch) * 100))}%`;
                img.style.width = `${(cue.w / cw) * 92}%`;
                img.style.height = `${(cue.h / ch) * 92}%`;
                img.style.left = `${((cue.x + cue.w * 0.04) / cw) * 100}%`;
              } else {
                img.style.left = `${(cue.x / cw) * 100}%`;
                img.style.top = `${(cue.y / ch) * 100}%`;
                img.style.width = `${(cue.w / cw) * 100}%`;
                img.style.height = `${(cue.h / ch) * 100}%`;
              }
              this.subStage.appendChild(img);
            }
          }
        }
      } else {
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
  }

  private onTimeUpdate() {
    const t = this.#video.currentTime || 0;
    const dur = this.getDuration();
    if (this.loopA !== null && this.loopB !== null && t >= this.loopB) {
      this.#video.currentTime = this.loopA;
      return;
    }

    const pct = dur > 0 ? Math.min(100, (t / dur) * 100) : 0;
    this.scrubInput.max = String(dur || 100);
    this.scrubInput.value = String(t);
    this.scrubFill.style.width = `${pct}%`;
    this.scrubThumb.style.left = `${pct}%`;
    this.timeEl.innerHTML = `${fmtTime(t)} <span>/ ${fmtTime(dur)}</span>`;

    if (this.#video.buffered.length > 0 && dur > 0) {
      const end = this.#video.buffered.end(this.#video.buffered.length - 1);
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
    this.syncSidecarAudio("drift");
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
          currentTime: this.#video.currentTime || 0,
          duration: this.getDuration(),
          paused: this.#video.paused,
          muted: this.#video.muted,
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
    const t = this.#video.currentTime || 0;
    for (let i = 0; i < this.#video.buffered.length; i++) {
      if (t >= this.#video.buffered.start(i) - 0.5 && t <= this.#video.buffered.end(i) + 0.5) {
        buf = Math.max(0, this.#video.buffered.end(i) - t);
        break;
      }
    }
    const bw = this.#hls?.bandwidthEstimate ? `${(this.#hls.bandwidthEstimate / 1e6).toFixed(1)} Mbps` : "—";
    let origin = "—";
    try { origin = new URL(this.currentSrc).host; } catch { /* ignore */ }
    const directContainer = this.isDirectMode
      ? this.currentSrc.startsWith("blob:")
        ? "Local Blob · Direct"
        : `${inferMediaMimeType(this.currentSrc, this.directSources[this.activeDirectSourceIdx]?.type).replace(/^video\//, "").toUpperCase()} · Direct`
      : `${this.meta?.video_codec?.toUpperCase() || "HLS"} · fMP4`;
    const subLabel =
      this.activeSubMode === "off"
        ? "Off"
        : `${this.activeSubMode.toUpperCase()} #${this.activeSubIdx}${this.dualSubMode !== "off" ? ` + Dual #${this.dualSubIdx}` : ""}`;
    this.statsBody.innerHTML = `
      <div class="bp-stats-row"><span>Resolution</span><span>${this.#video.videoWidth}×${this.#video.videoHeight} (${this.activeLevelLabel})</span></div>
      <div class="bp-stats-row"><span>Codec</span><span>${directContainer}</span></div>
      <div class="bp-stats-row"><span>Encryption</span><span>${this.detectedAes128 ? "AES-128" : "None"}</span></div>
      <div class="bp-stats-row"><span>Protection</span><span>${this.detectedStealth ? (getVault(this).ecdhPrivateKey ? "Stealth v3 (ECDH Vault)" : this.detectedStealthV2 ? "Stealth v2 (Vault)" : getVault(this).keyGateway ? "Stealth .bin + KeyGW" : "Stealth .bin + AES") : this.isDirectMode ? "Direct Video" : "Standard HLS"}</span></div>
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
              this.setAudioTrack(a.index);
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
      const t = this.#video.currentTime || 0;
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
      const curQ = this.isDirectMode
        ? this.directSources[this.activeDirectSourceIdx]?.label || this.activeLevelLabel
        : !this.#hls || this.#hls.currentLevel === -1
        ? `Auto (${this.activeLevelLabel})`
        : this.activeLevelLabel;
      const curSpd = this.#video.playbackRate === 1 ? "Normal" : `${this.#video.playbackRate}x`;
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
        }, `<span>${fmtTime(this.#video.currentTime)}</span>`)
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
      if (this.isDirectMode) {
        this.directSources.forEach((ds, i) => {
          const h = ds.height || 0;
          const tag = h >= 2000 ? `<span class="bp-tag ass">4K</span>` : h >= 1000 ? `<span class="bp-tag">HD</span>` : "";
          const br = ds.bitrate_kbps ? `<span>${(ds.bitrate_kbps / 1000).toFixed(1)} Mbps</span>` : "";
          list.appendChild(
            makeItem(
              ds.label || (h ? `${h}p` : `Source ${i + 1}`),
              i === this.activeDirectSourceIdx,
              () => {
                this.switchDirectQuality(i);
                this.setMenu(null);
              },
              `${tag}${br}`
            )
          );
        });
      } else {
        const cur = this.#hls ? this.#hls.currentLevel : -1;
        list.appendChild(
          makeItem(`Auto (${this.activeLevelLabel})`, cur === -1, () => {
            if (this.#hls) this.#hls.currentLevel = -1;
            this.setMenu(null);
          })
        );
        (this.#hls?.levels || []).forEach((lv, i) => {
          const tag = lv.height >= 2000 ? `<span class="bp-tag ass">4K</span>` : lv.height >= 1000 ? `<span class="bp-tag">HD</span>` : "";
          list.appendChild(
            makeItem(
              `${lv.height ? lv.height + "p" : "Level " + i}`,
              cur === i,
              () => {
                if (this.#hls) this.#hls.currentLevel = i;
                this.setMenu(null);
              },
              `${tag}<span>${(lv.bitrate / 1e6).toFixed(1)} Mbps</span>`
            )
          );
        });
      }
      p.appendChild(list);
      return;
    }

    if (this.menu === "speed") {
      addHead("Playback Speed", "settings");
      const list = document.createElement("div");
      list.className = "bp-pop-list";
      for (const r of [0.5, 0.75, 1, 1.25, 1.5, 2]) {
        list.appendChild(
          makeItem(r === 1 ? "Normal" : `${r}x`, this.#video.playbackRate === r, () => {
            this.#video.playbackRate = r;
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
    if (opts.withCredentials) el.setAttribute("with-credentials", "true");
    if (opts.keyGateway) el.setAttribute("key-gateway", opts.keyGateway);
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
    if (opts.ambient) el.setAttribute("ambient", opts.ambient);
    if (opts.theaterMode) el.setAttribute("theater-mode", opts.theaterMode);
    if (opts.castAppId) el.setAttribute("cast-app-id", opts.castAppId);
    if (opts.castTicket) el.setAttribute("cast-ticket", opts.castTicket);
    if (opts.ticketHeader) el.setAttribute("ticket-header", opts.ticketHeader);
    if (opts.sourceType) el.setAttribute("source-type", opts.sourceType);
    if (opts.title) el.setAttribute("video-title", opts.title);
    if (opts.thumbnailsVtt) el.setAttribute("thumbnails-vtt", opts.thumbnailsVtt);
    if (opts.skipIntro) {
      el.setAttribute(
        "skip-intro",
        typeof opts.skipIntro === "string" ? opts.skipIntro : `${opts.skipIntro.start},${opts.skipIntro.end}`
      );
    }
    if (opts.skipOutro) {
      el.setAttribute(
        "skip-outro",
        typeof opts.skipOutro === "string" ? opts.skipOutro : `${opts.skipOutro.start},${opts.skipOutro.end}`
      );
    }
    if (opts.chapters?.length) el.setAttribute("chapters", JSON.stringify(opts.chapters));
    if (opts.fonts?.length) el.setAttribute("fonts", JSON.stringify(opts.fonts));
    if (opts.sources?.length) el.setAttribute("sources", JSON.stringify(opts.sources));
    if (opts.subtitles?.length) el.setAttribute("subtitles", JSON.stringify(opts.subtitles));
    if (opts.audioTracks?.length) el.setAttribute("audio-tracks", JSON.stringify(opts.audioTracks));
    if (opts.allowFileDrop === false) el.setAttribute("allow-file-drop", "false");
    host.innerHTML = "";
    host.appendChild(el);
    const initialSrc =
      opts.src ||
      opts.sources?.find((s) => s.is_default)?.src ||
      opts.sources?.[0]?.src ||
      "";
    if (initialSrc && (opts.authToken || opts.authHeader || opts.gatewayToken || opts.epKey || opts.sessionEndpoint)) {
      void el.loadSecureStream({
        src: initialSrc,
        metadataUrl: opts.metadataUrl,
        prefix: opts.streamPrefix,
        sessionEndpoint: opts.sessionEndpoint,
        ticketHeader: opts.ticketHeader,
        keyGateway: opts.keyGateway,
        epKey: opts.epKey,
        gatewayToken: opts.gatewayToken,
        authToken: opts.authToken,
        authHeader: opts.authHeader,
        autoplay: opts.autoplay,
      });
    } else if (initialSrc) {
      el.setAttribute("src", initialSrc);
    }
    return el;
  },
};

(window as unknown as { BunkaiPlayer: typeof BunkaiPlayer }).BunkaiPlayer = BunkaiPlayer;
