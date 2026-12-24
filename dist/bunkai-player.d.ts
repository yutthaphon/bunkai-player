// Type definitions for bunkai-player 1.2.0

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
  ticketHeader?: string;
  nextSrc?: string;
  nextTitle?: string;
  analyticsUrl?: string;
  ambient?: "on" | "off" | "event-only";
  theaterMode?: "auto" | "event-only";
  castAppId?: string;
  castTicket?: string;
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

export interface EphemeralEcdhClient {
  privateKey: CryptoKey;
  clientPubB64: string;
}

export interface StealthLoaderOptions {
  keyGateway?: string;
  streamPrefix?: string;
  authToken?: string;
  gatewayToken?: string;
  epKey?: string;
  ecdhPrivateKey?: CryptoKey | null;
  clientPubB64?: string;
  applyAuthToUrl?: (url: string) => string;
  onStealthDetected?: (version?: 1 | 2) => void;
  needsKeySessionRefresh?: () => boolean;
  refreshKeySession?: () => Promise<void>;
  onKeyFetched?: () => void;
}

export declare class BunkaiPlayerElement extends HTMLElement {
  static observedAttributes: string[];
  load(src: string, metadataUrl?: string): Promise<void>;
  loadSecureStream(cfg: SecureStreamConfig): Promise<void>;
  play(): Promise<void> | undefined;
  pause(): void;
  togglePlay(): void;
  seek(sec: number): void;
  stepFrame(dir: -1 | 1): void;
  setLoopA(): void;
  setLoopB(): void;
  clearAbLoop(): void;
  setAspectMode(mode: "fit" | "fill" | "16:9" | "21:9" | "4:3"): void;
  toggleTheater(): void;
  triggerCast(): Promise<void>;
  disconnectCast(): void;
  setAudioTrack(idx: number): void;
  setSubtitleTrack(idx: number, mode?: "off" | "ass" | "vtt" | "pgs"): void;
  setDualSubtitleTrack(idx: number, mode?: "off" | "ass" | "vtt" | "pgs"): void;
  captureScreenshot(): Promise<void>;
  setNextEpisode(src: string, title: string, prefix?: string): void;
  setAmbientEnabled(enabled: boolean): void;
  setLogoOverlay(cfg: BunkaiLogoOverlay | null): void;
  setWatermark(text: string): void;
  cycleWatermarkPosition(): void;
  loadCatalogFromUrl(url: string): Promise<void>;
  setCatalog(items: BunkaiCatalogEntry[], baseUrl: string): void;
  loadExternalSubtitleFile(file: File): Promise<void>;
  getMetadata(): BunkaiMetadata | null;
  setMenu(next: string | null): void;
}

export declare const BunkaiPlayer: {
  mount(container: HTMLElement | string, opts: BunkaiPlayerOptions): BunkaiPlayerElement;
};

export declare function installMseHookGuard(): void;
export declare function isMseTampered(): boolean;
export declare function createEphemeralEcdhClient(): Promise<EphemeralEcdhClient>;
export declare function unsealEcdhSessionPayload(
  privateKey: CryptoKey,
  serverPubB64: string,
  ivB64: string,
  sealedB64: string,
  prefix: string
): Promise<{ ep_key?: string }>;
export declare function isBnkw3Key(buf: ArrayBuffer): boolean;
export declare function unwrapKeyBnkw3(
  buf: ArrayBuffer,
  privateKey: CryptoKey,
  prefix: string
): Promise<ArrayBuffer>;
export declare function createBunkaiHlsLoader(
  HlsClass: any,
  getOpts?: () => StealthLoaderOptions
): any;

declare global {
  interface Window {
    BunkaiPlayer: typeof BunkaiPlayer;
  }
  interface HTMLElementTagNameMap {
    "bunkai-player": BunkaiPlayerElement;
  }
  namespace JSX {
    interface IntrinsicElements {
      "bunkai-player": {
        ref?: any;
        id?: string;
        class?: string;
        className?: string;
        style?: any;
        src?: string;
        metadata?: string;
        autoplay?: string | boolean;
        muted?: string | boolean;
        start?: string | number;
        poster?: string;
        accent?: string;
        fill?: string | boolean;
        "auth-token"?: string;
        "auth-header"?: string;
        "with-credentials"?: string | boolean;
        "key-gateway"?: string;
        "gateway-token"?: string;
        "ep-key"?: string;
        "stream-prefix"?: string;
        "logo-src"?: string;
        "logo-position"?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | string;
        "logo-opacity"?: string | number;
        "logo-size"?: string | number;
        "logo-href"?: string;
        watermark?: string;
        "watermark-opacity"?: string | number;
        "catalog-url"?: string;
        "session-endpoint"?: string;
        "page-ticket"?: string;
        "ticket-header"?: string;
        "next-src"?: string;
        "next-title"?: string;
        "analytics-url"?: string;
        theater?: string | boolean;
        ambient?: "on" | "off" | "event-only" | string;
        "theater-mode"?: "auto" | "event-only" | string;
        "cast-app-id"?: string;
        "cast-ticket"?: string;
        [key: string]: any;
      };
    }
  }
}
