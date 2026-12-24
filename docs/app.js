(() => {
  const player = document.getElementById("demo-player");
  const codeBox = document.getElementById("live-snippet");
  const pgPanel = document.getElementById("playground-panel");
  const pgUrl = document.getElementById("custom-url-input");
  const pgLoadBtn = document.getElementById("custom-load-btn");
  const pgFileInput = document.getElementById("local-video-input");
  const pgPickBtn = document.getElementById("pick-local-btn");
  const copyBtn = document.getElementById("copy-snippet-btn");
  const langBtn = document.getElementById("lang-toggle-btn");
  const ambToggleBtn = document.getElementById("btn-ambient");
  const theaterBtn = document.getElementById("btn-theater");
  const dualBtn = document.getElementById("btn-dual-sub");
  const modeTabs = Array.from(document.querySelectorAll(".mode-tab"));
  const logoBtns = Array.from(document.querySelectorAll("[data-logo-pos]"));

  let lang = new URLSearchParams(location.search).get("lang") === "th" ? "th" : "en";
  let currentMode = "direct";
  let ambientOn = true;
  let dualOn = false;
  let logoPos = "top-right";

  const DIRECT_CONFIG = {
    title: "Sintel — Official Animated Short Trailer (Direct Multi-Quality MP4)",
    poster: "demo-media/direct/sintel-poster.webp",
    sources: [
      { src: "demo-media/direct/sintel-1080p.mp4", label: "1080p Full HD", height: 1080, bitrate_kbps: 1400, type: "video/mp4", is_default: true },
      { src: "demo-media/direct/sintel-720p.mp4", label: "720p HD", height: 720, bitrate_kbps: 750, type: "video/mp4" },
      { src: "demo-media/direct/sintel-480p.mp4", label: "480p SD", height: 480, bitrate_kbps: 420, type: "video/mp4" },
    ],
    audioTracks: [
      { label: "Original Stereo (AAC)", language: "eng", is_default: true },
      { src: "demo-media/direct/sintel-cinema-dub.m4a", label: "Cinema Boost (Sidecar M4A)", language: "cin" },
    ],
    subtitles: [
      { src: "demo-media/direct/sintel.th.ass", label: "ไทย (Styled ASS \\t())", language: "tha", format: "ass", is_default: true },
      { src: "demo-media/direct/sintel.en.vtt", label: "English (WebVTT)", language: "eng", format: "vtt" },
    ],
    thumbnailsVtt: "demo-media/direct/sintel-thumbs.vtt",
    skipIntro: "0,7",
    chapters: [
      { id: 0, title: "Title & Journey", start: 0, end: 13 },
      { id: 1, title: "The Young Dragon", start: 13, end: 29 },
      { id: 2, title: "Quest & Credits", start: 29, end: 53 },
    ],
  };

  function applyLanguage() {
    document.documentElement.lang = lang;
    if (langBtn) langBtn.textContent = lang === "th" ? "🌐 ภาษาไทย (TH)" : "🌐 English (EN)";
    document.querySelectorAll("[data-en]").forEach((el) => {
      const txt = el.getAttribute(lang === "th" ? "data-th" : "data-en");
      if (txt !== null) el.textContent = txt;
    });
    updateSnippet();
  }

  function updateSnippet() {
    if (!codeBox) return;
    if (currentMode === "direct") {
      codeBox.textContent = `<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"></script>

<bunkai-player
  poster="demo-media/direct/sintel-poster.webp"
  logo-src="demo-media/bunkai-logo.svg"
  logo-position="${logoPos}"
  ambient="${ambientOn ? "on" : "off"}"
  skip-intro="0,7"
  thumbnails-vtt="demo-media/direct/sintel-thumbs.vtt"
>
  <source src="demo-media/direct/sintel-1080p.mp4" label="1080p" data-height="1080" type="video/mp4" default />
  <source src="demo-media/direct/sintel-720p.mp4"  label="720p"  data-height="720"  type="video/mp4" />
  <source src="demo-media/direct/sintel-480p.mp4"  label="480p"  data-height="480"  type="video/mp4" />
  <track kind="subtitles" src="demo-media/direct/sintel.th.ass" srclang="tha" label="ไทย (ASS)" default />
  <track kind="subtitles" src="demo-media/direct/sintel.en.vtt" srclang="eng" label="English" />
</bunkai-player>`;
    } else if (currentMode === "hls") {
      codeBox.textContent = `<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"></script>

<bunkai-player
  src="demo-media/hls/bbb/master.m3u8"
  metadata="demo-media/hls/bbb/metadata.json"
  catalog-url="demo-media/catalog.json"
  logo-src="demo-media/bunkai-logo.svg"
  logo-position="${logoPos}"
  ambient="${ambientOn ? "on" : "off"}"
></bunkai-player>`;
    } else {
      const sample = (pgUrl?.value || "https://example.com/movie.mp4").trim();
      codeBox.textContent = `<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"></script>

<bunkai-player
  src="${sample}"
  source-type="auto"
  allow-file-drop="true"
  logo-src="demo-media/bunkai-logo.svg"
  logo-position="${logoPos}"
  ambient="${ambientOn ? "on" : "off"}"
></bunkai-player>`;
    }
  }

  function applyCommonChrome() {
    player.setAttribute("accent", "#06b6d4");
    player.setAttribute("ambient", ambientOn ? "on" : "off");
    player.setAttribute("catalog-url", "demo-media/catalog.json");
    player.setLogoOverlay({
      uri: "demo-media/bunkai-logo.svg",
      position: logoPos,
      opacity: 0.9,
      size_px: 34,
      href: "https://github.com/yutthaphon/bunkai-player",
    });
  }

  function loadDirectDemo() {
    currentMode = "direct";
    dualOn = false;
    dualBtn?.classList.remove("active");
    pgPanel?.classList.remove("open");
    modeTabs.forEach((b) => b.classList.toggle("active", b.dataset.mode === "direct"));

    player.setAttribute("poster", DIRECT_CONFIG.poster);
    player.setAttribute("video-title", DIRECT_CONFIG.title);
    player.setAttribute("source-type", "video");
    player.setAttribute("skip-intro", DIRECT_CONFIG.skipIntro);
    player.setAttribute("thumbnails-vtt", DIRECT_CONFIG.thumbnailsVtt);
    player.setAttribute("chapters", JSON.stringify(DIRECT_CONFIG.chapters));
    player.setAttribute("sources", JSON.stringify(DIRECT_CONFIG.sources));
    player.setAttribute("audio-tracks", JSON.stringify(DIRECT_CONFIG.audioTracks));
    player.setAttribute("subtitles", JSON.stringify(DIRECT_CONFIG.subtitles));
    player.removeAttribute("metadata");
    applyCommonChrome();
    void player.load(DIRECT_CONFIG.sources[0].src);
    updateSnippet();
  }

  function loadHlsDemo() {
    currentMode = "hls";
    dualOn = false;
    dualBtn?.classList.remove("active");
    pgPanel?.classList.remove("open");
    modeTabs.forEach((b) => b.classList.toggle("active", b.dataset.mode === "hls"));

    player.removeAttribute("sources");
    player.removeAttribute("audio-tracks");
    player.removeAttribute("subtitles");
    player.removeAttribute("skip-intro");
    player.removeAttribute("chapters");
    player.removeAttribute("thumbnails-vtt");
    player.removeAttribute("video-title");
    player.setAttribute("source-type", "hls");
    player.setAttribute("poster", "demo-media/hls/bbb/poster.webp");
    player.setAttribute("metadata", "demo-media/hls/bbb/metadata.json");
    applyCommonChrome();
    void player.load("demo-media/hls/bbb/master.m3u8", "demo-media/hls/bbb/metadata.json");
    updateSnippet();
  }

  function openPlayground() {
    currentMode = "custom";
    pgPanel?.classList.add("open");
    modeTabs.forEach((b) => b.classList.toggle("active", b.dataset.mode === "custom"));
    updateSnippet();
  }

  modeTabs.forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.mode;
      if (m === "direct") loadDirectDemo();
      else if (m === "hls") loadHlsDemo();
      else openPlayground();
    });
  });

  logoBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      logoPos = btn.dataset.logoPos || "top-right";
      logoBtns.forEach((b) => b.classList.toggle("active", b === btn));
      applyCommonChrome();
      updateSnippet();
    });
  });

  ambToggleBtn?.addEventListener("click", () => {
    ambientOn = !ambientOn;
    ambToggleBtn.classList.toggle("active", ambientOn);
    player.setAmbientEnabled(ambientOn);
    updateSnippet();
  });

  theaterBtn?.addEventListener("click", () => {
    player.toggleTheater();
  });

  dualBtn?.addEventListener("click", () => {
    dualOn = !dualOn;
    dualBtn.classList.toggle("active", dualOn);
    if (dualOn) {
      player.setDualSubtitleTrack(1, "vtt");
    } else {
      player.setDualSubtitleTrack(-1, "off");
    }
  });

  pgLoadBtn?.addEventListener("click", () => {
    const url = (pgUrl?.value || "").trim();
    if (!url) return;
    player.removeAttribute("sources");
    player.removeAttribute("audio-tracks");
    player.removeAttribute("subtitles");
    player.removeAttribute("metadata");
    player.setAttribute("source-type", "auto");
    player.setAttribute("video-title", url.split("/").pop()?.split("?")[0] || "Custom Stream");
    void player.load(url);
    updateSnippet();
  });

  pgPickBtn?.addEventListener("click", () => pgFileInput?.click());
  pgFileInput?.addEventListener("change", () => {
    const files = Array.from(pgFileInput.files || []);
    const vid = files.find((f) => f.type.startsWith("video/") || /\.(mp4|m4v|webm|mkv|mov|ogv|ogg)$/i.test(f.name));
    const subs = files.filter((f) => /\.(srt|ass|ssa|vtt)$/i.test(f.name));
    if (vid) void player.loadLocalVideoFile(vid, subs);
    pgFileInput.value = "";
  });

  copyBtn?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(codeBox.textContent || "");
      const old = copyBtn.textContent;
      copyBtn.textContent = lang === "th" ? "คัดลอกแล้ว!" : "Copied!";
      setTimeout(() => { copyBtn.textContent = old; }, 1600);
    } catch { /* ignore */ }
  });

  langBtn?.addEventListener("click", () => {
    lang = lang === "en" ? "th" : "en";
    applyLanguage();
  });

  customElements.whenDefined("bunkai-player").then(() => {
    applyLanguage();
    loadDirectDemo();
  });
})();
