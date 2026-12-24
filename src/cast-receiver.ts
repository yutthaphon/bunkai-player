import "./bunkai-player";
import type { BunkaiPlayerElement } from "./bunkai-player";

const CAST_NAMESPACE = "urn:x-cast:com.bunkaihls.player";

interface CastLoadMessage {
  type: "LOAD" | "PLAY" | "PAUSE" | "SEEK" | "SET_VOLUME" | "SET_AUDIO" | "SET_SUBTITLE" | "STOP";
  src?: string;
  sourceType?: "auto" | "hls" | "video";
  sources?: { src: string; label?: string; height?: number; bitrate_kbps?: number; type?: string; is_default?: boolean }[];
  subtitles?: { src: string; label?: string; language?: string; format?: string; is_default?: boolean }[];
  audioTracks?: { src?: string; label?: string; language?: string; is_default?: boolean }[];
  skipIntro?: { start: number; end: number };
  skipOutro?: { start: number; end: number };
  thumbnailsVtt?: string;
  title?: string;
  metadataUrl?: string;
  isStealth?: boolean;
  prefix?: string;
  sessionEndpoint?: string;
  pageTicket?: string;
  ticketHeader?: string;
  keyGateway?: string;
  authToken?: string;
  currentTime?: number;
  autoplay?: boolean;
  audioIdx?: number;
  subMode?: "off" | "ass" | "vtt" | "pgs";
  subIdx?: number;
  dualSubMode?: "off" | "ass" | "vtt" | "pgs";
  dualSubIdx?: number;
  logoOverlay?: {
    uri?: string;
    position?: string;
    opacity?: number;
    size_px?: number;
    href?: string;
  } | null;
  watermark?: string;
  accent?: string;
  time?: number;
  volume?: number;
  muted?: boolean;
  index?: number;
  target?: "primary" | "dual";
  mode?: "off" | "ass" | "vtt" | "pgs";
}

function getPlayer(): BunkaiPlayerElement {
  let el = document.getElementById("cast-player") as BunkaiPlayerElement | null;
  if (!el) {
    el = document.createElement("bunkai-player") as BunkaiPlayerElement;
    el.id = "cast-player";
    el.setAttribute("fill", "");
    el.setAttribute("ambient", "off");
    const host = document.getElementById("player-host") || document.body;
    host.appendChild(el);
  }
  return el;
}

function setSplashVisible(visible: boolean, statusText?: string) {
  const splash = document.getElementById("splash");
  if (splash) splash.classList.toggle("is-hidden", !visible);
  const st = document.getElementById("splash-status");
  if (st && statusText) st.textContent = statusText;
}

function applyReceiverPayload(player: BunkaiPlayerElement, msg: CastLoadMessage) {
  if (!msg.src) return;
  setSplashVisible(false);

  player.setAttribute("fill", "");
  player.setAttribute("ambient", "off");
  player.setAttribute("accent", msg.accent || "#06b6d4");

  if (msg.logoOverlay?.uri) {
    player.setAttribute("logo-src", msg.logoOverlay.uri);
    if (msg.logoOverlay.position) player.setAttribute("logo-position", msg.logoOverlay.position);
    if (msg.logoOverlay.opacity !== undefined) player.setAttribute("logo-opacity", String(msg.logoOverlay.opacity));
    if (msg.logoOverlay.size_px !== undefined) player.setAttribute("logo-size", String(msg.logoOverlay.size_px));
    if (msg.logoOverlay.href) player.setAttribute("logo-href", msg.logoOverlay.href);
  } else {
    player.removeAttribute("logo-src");
  }

  if (msg.watermark) {
    player.setAttribute("watermark", msg.watermark);
  }
  if (msg.currentTime && msg.currentTime > 1) {
    player.setAttribute("start", String(Math.floor(msg.currentTime)));
  } else {
    player.removeAttribute("start");
  }

  const applyTracksOnce = () => {
    window.setTimeout(() => {
      if (typeof msg.audioIdx === "number" && msg.audioIdx >= 0) {
        player.setAudioTrack(msg.audioIdx);
      }
      if (typeof msg.subIdx === "number" && msg.subIdx >= 0 && msg.subMode && msg.subMode !== "off") {
        player.setSubtitleTrack(msg.subIdx, msg.subMode);
      }
      if (
        typeof msg.dualSubIdx === "number" &&
        msg.dualSubIdx >= 0 &&
        msg.dualSubMode &&
        msg.dualSubMode !== "off"
      ) {
        player.setDualSubtitleTrack(msg.dualSubIdx, msg.dualSubMode);
      }
    }, 350);
  };

  if (msg.sourceType) {
    player.setAttribute("source-type", msg.sourceType);
  } else {
    player.removeAttribute("source-type");
  }
  if (msg.title) player.setAttribute("video-title", msg.title);
  if (msg.thumbnailsVtt) player.setAttribute("thumbnails-vtt", msg.thumbnailsVtt);
  if (msg.skipIntro) player.setAttribute("skip-intro", `${msg.skipIntro.start},${msg.skipIntro.end}`);
  if (msg.skipOutro) player.setAttribute("skip-outro", `${msg.skipOutro.start},${msg.skipOutro.end}`);
  if (msg.sources?.length) {
    player.setAttribute("sources", JSON.stringify(msg.sources));
  } else {
    player.removeAttribute("sources");
  }
  if (msg.subtitles?.length) {
    player.setAttribute("subtitles", JSON.stringify(msg.subtitles));
  } else {
    player.removeAttribute("subtitles");
  }
  if (msg.audioTracks?.length) {
    player.setAttribute("audio-tracks", JSON.stringify(msg.audioTracks));
  } else {
    player.removeAttribute("audio-tracks");
  }

  player.addEventListener("bunkai:metadata", applyTracksOnce, { once: true });

  if (msg.isStealth || msg.sessionEndpoint || msg.keyGateway) {
    void player
      .loadSecureStream({
        src: msg.src,
        metadataUrl: msg.metadataUrl || undefined,
        prefix: msg.prefix || undefined,
        sessionEndpoint: msg.sessionEndpoint || undefined,
        pageTicket: msg.pageTicket || undefined,
        ticketHeader: msg.ticketHeader || "X-Bunkai-Ticket",
        keyGateway: msg.keyGateway || undefined,
        authToken: msg.authToken || undefined,
        autoplay: msg.autoplay !== false,
      })
      .catch((err) => {
        setSplashVisible(true, `Stream error: ${String(err)}`);
      });
  } else {
    if (msg.metadataUrl) player.setAttribute("metadata", msg.metadataUrl);
    if (msg.autoplay !== false) player.setAttribute("autoplay", "true");
    void player.load(msg.src, msg.metadataUrl || undefined).catch((err) => {
      setSplashVisible(true, `Stream error: ${String(err)}`);
    });
  }
}

function bootstrapReceiver() {
  const player = getPlayer();
  const win = window as any;
  const castFw = win.cast?.framework;
  if (!castFw?.CastReceiverContext) {
    // Allow standalone preview testing via query params when opened outside Chromecast
    const q = new URLSearchParams(location.search);
    const previewSrc = q.get("src");
    if (previewSrc) {
      applyReceiverPayload(player, {
        type: "LOAD",
        src: previewSrc,
        metadataUrl: q.get("metadata") || undefined,
        autoplay: q.get("autoplay") !== "false",
      });
    }
    return;
  }

  const context = castFw.CastReceiverContext.getInstance();
  const playerManager = context.getPlayerManager();

  const broadcastState = (detail: {
    currentTime?: number;
    duration?: number;
    paused?: boolean;
    muted?: boolean;
  }) => {
    try {
      const meta = player.getMetadata();
      context.sendCustomMessage(CAST_NAMESPACE, undefined, {
        type: "STATE",
        currentTime: detail.currentTime ?? 0,
        duration: detail.duration ?? 0,
        paused: Boolean(detail.paused),
        muted: Boolean(detail.muted),
        title: meta?.title || "",
      });
    } catch { /* ignore when no senders connected */ }
  };

  player.addEventListener("bunkai:state", (ev: Event) => {
    const d = (ev as CustomEvent<{
      currentTime?: number;
      duration?: number;
      paused?: boolean;
      muted?: boolean;
    }>).detail;
    if (d) broadcastState(d);
  });

  context.addCustomMessageListener(CAST_NAMESPACE, (event: any) => {
    const data: CastLoadMessage | null =
      typeof event?.data === "string"
        ? (() => {
            try {
              return JSON.parse(event.data) as CastLoadMessage;
            } catch {
              return null;
            }
          })()
        : (event?.data as CastLoadMessage | null);
    if (!data?.type) return;

    switch (data.type) {
      case "LOAD":
        applyReceiverPayload(player, data);
        break;
      case "PLAY":
        void player.play();
        break;
      case "PAUSE":
        player.pause();
        break;
      case "SEEK":
        if (typeof data.time === "number") player.seek(data.time);
        break;
      case "SET_AUDIO":
        if (typeof data.index === "number") player.setAudioTrack(data.index);
        break;
      case "SET_SUBTITLE":
        if (typeof data.index === "number") {
          if (data.target === "dual") {
            player.setDualSubtitleTrack(data.index, data.mode);
          } else {
            player.setSubtitleTrack(data.index, data.mode);
          }
        }
        break;
      case "STOP":
        player.pause();
        setSplashVisible(true, "Ready to cast");
        break;
      default:
        break;
    }
  });

  // Intercept standard CAF LoadRequest messages so default Cast senders also use <bunkai-player>
  if (castFw.messages?.MessageType?.LOAD) {
    playerManager.setMessageInterceptor(castFw.messages.MessageType.LOAD, (loadRequestData: any) => {
      const custom = loadRequestData?.media?.customData?.bunkai as Partial<CastLoadMessage> | undefined;
      const contentUrl = loadRequestData?.media?.contentUrl || loadRequestData?.media?.contentId || "";
      if (custom?.src || contentUrl) {
        applyReceiverPayload(player, {
          type: "LOAD",
          src: custom?.src || contentUrl,
          sourceType: custom?.sourceType,
          sources: custom?.sources,
          subtitles: custom?.subtitles,
          audioTracks: custom?.audioTracks,
          skipIntro: custom?.skipIntro,
          skipOutro: custom?.skipOutro,
          thumbnailsVtt: custom?.thumbnailsVtt,
          title: custom?.title,
          metadataUrl: custom?.metadataUrl,
          isStealth: custom?.isStealth ?? /\.bin(\?|$)/i.test(custom?.src || contentUrl),
          prefix: custom?.prefix,
          sessionEndpoint: custom?.sessionEndpoint,
          pageTicket: custom?.pageTicket,
          ticketHeader: custom?.ticketHeader,
          keyGateway: custom?.keyGateway,
          authToken: custom?.authToken,
          currentTime: custom?.currentTime ?? loadRequestData?.currentTime ?? 0,
          autoplay: loadRequestData?.autoplay !== false,
          audioIdx: custom?.audioIdx,
          subMode: custom?.subMode,
          subIdx: custom?.subIdx,
          dualSubMode: custom?.dualSubMode,
          dualSubIdx: custom?.dualSubIdx,
          logoOverlay: custom?.logoOverlay,
          watermark: custom?.watermark,
          accent: custom?.accent,
        });
        return null; // Handled natively by <bunkai-player>
      }
      return loadRequestData;
    });
  }

  const options = new castFw.CastReceiverOptions();
  options.disableIdleTimeout = false;
  options.customNamespaces = {
    [CAST_NAMESPACE]: castFw.system.MessageType.JSON,
  };
  context.start(options);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootstrapReceiver);
} else {
  bootstrapReceiver();
}
