# bunkai-player

Zero-dependency **Web Component (`<bunkai-player>`)** สำหรับเล่นสตรีม **Demuxed fMP4 HLS (`#EXT-X-VERSION:7`)** ที่สร้างจาก **BunkaiHLS** พร้อม Shadow DOM แยก CSS ออกจากเว็บหลัก

## ความสามารถหลัก (Features)
- **Adaptive Bitrate (ABR)** รองรับ `H.264`, `HEVC`, `AV1` (4K / 1080p / 720p / 480p) พร้อมสลับเสียงหลายภาษา
- **Rich Subtitles:** WebVTT, **ASS/SSA** พร้อมฟอนต์จาก `fonts/`, **Blu-ray PGS Bitmap (`pgs.json` + PNG)**, **Dual Subtitles**, ลากวางไฟล์ซับนอก (UTF-8 / Thai Windows-874), **Live Sync (`G`/`H`, `±0.1s` / `±0.5s`)** และ **Style Customizer**
- **Dynamic 4-Corner Logo Overlay:** แสดงโลโก้ซ้อนทับโดยไม่ฝังลงวิดีโอ เลือกตำแหน่ง `top-left` (บนซ้าย), `top-right` (บนขวา), `bottom-left` (ล่างซ้าย), `bottom-right` (ล่างขวา) ปรับความทึบและขนาดได้ และยกหลบแถบควบคุมอัตโนมัติ
- **In-Player Episode Drawer:** เลือกตอนพร้อมปก `poster.webp` และแถบดูค้าง (ทำงานใน Fullscreen และ `<iframe>`)
- **Stealth Anti-IDM Protection (5 Layers):** รองรับ `.bin` camouflage (`manifest.bin`, `index.bin`, `hdr.bin`, `chk_*.bin`, `key.bin`), **Per-Episode Dynamic Secret v2 (`BNKM2` + `vault.bin`)**, Anti-MSE hook guard, custom context menu และ **Forensic Watermark** พร้อม `MutationObserver`
- **Pro Playback Tools:** Thumbnail Scrub Sprite (`thumbs.vtt`), Hold-for-2× Speed, Double-Tap ±10s, Web Audio Boost 250% + Night Mode, 4K PNG Screenshot (`S`), Frame Step (`,` / `.`), A-B Loop (`[` / `]` / `\`), Theater Mode (`T`), Ambient Light Glow, Sticky Mini-Player, `MediaSession`, Cast/AirPlay

---

## การติดตั้งและการใช้งาน (Installation & Usage)

### 1. `<script>` Tag / jsDelivr CDN (ง่ายที่สุด)
```html
<!-- Pinned version (recommended for production) -->
<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.0.0/dist/bunkai-player.js"></script>
<!-- Or floating major version: https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@1/dist/bunkai-player.js -->

<bunkai-player
  src="https://cdn.example.com/vod/ep01/master.m3u8"
  poster="https://cdn.example.com/vod/ep01/poster.webp"
  accent="#06b6d4"
  logo-src="https://example.com/logo.svg"
  logo-position="top-right"
  logo-opacity="0.9"
  logo-size="44"
  watermark="USER-8842"
  catalog-url="https://cdn.example.com/vod/catalog.json"
></bunkai-player>
```

### 2. Stealth Anti-IDM v2 (`manifest.bin` + `vault.bin` + Key Gateway)
> **หมายเหตุสำคัญสำหรับ Public GitHub Repo:** เปิด `Per-Ep Secret v2 (vault.bin)` ใน BunkaiHLS เสมอ คีย์ลับของแต่ละตอนจะถูกห่อด้วย `BUNKAI_GATEWAY_SECRET` ฝั่ง Server/Worker เท่านั้น ไม่ได้ฝังตายตัวในซอร์สโค้ด JavaScript

```html
<bunkai-player id="player"></bunkai-player>
<script src="./dist/bunkai-player.js"></script>
<script>
  const S3_BASE = "https://cdn.example.com/bunkai-vod";
  const GATEWAY = "https://key-gw.example.com";
  const PREFIX = "bakugan-s01e12-av1-stealthv2";

  const sess = await (await fetch(`${GATEWAY}/api/session?prefix=${encodeURIComponent(PREFIX)}`)).json();
  const player = document.getElementById("player");
  player.setAttribute("key-gateway", sess.key_gateway);
  player.setAttribute("stream-prefix", PREFIX);
  player.setAttribute("gateway-token", sess.token);
  if (sess.ep_key) player.setAttribute("ep-key", sess.ep_key);
  player.setAttribute("catalog-url", `${S3_BASE}/catalog.json`);
  player.setAttribute("session-endpoint", `${GATEWAY}/api/session`);
  player.setAttribute("src", `${S3_BASE}/${PREFIX}/manifest.bin`);
</script>
```

### 3. ESM Import (React / Next.js / Vue / Vite)
```ts
import { BunkaiPlayer } from "bunkai-player";

const player = BunkaiPlayer.mount("#player-root", {
  src: "https://cdn.example.com/vod/ep01/master.m3u8",
  logoSrc: "/logo.svg",
  logoPosition: "bottom-left",
  logoOpacity: 0.9,
  logoSize: 42,
  watermark: "UID-8842",
});

player.setLogoOverlay({ uri: "/logo.svg", position: "bottom-right", opacity: 0.85, size_px: 40 });
player.addEventListener("bunkai:milestone", (ev) => console.log(ev.detail));
```
ดูตัวอย่าง React/Next.js ได้ที่ [`examples/react-nextjs.tsx`](./examples/react-nextjs.tsx)

### 4. `<iframe>` Standalone Embed
```html
<iframe
  src="https://cdn.example.com/embed.html?src=https%3A%2F%2Fcdn.example.com%2Fep01%2Fmaster.m3u8&logo=https%3A%2F%2Fexample.com%2Flogo.svg&logo_pos=bottom-left&wm=UID-8842"
  style="width:100%;aspect-ratio:16/9;border:0;border-radius:12px;background:#000"
  allow="autoplay; fullscreen; picture-in-picture"
  allowfullscreen
></iframe>
```

---

## Attributes Reference
| Attribute | ตัวอย่าง | คำอธิบาย |
|---|---|---|
| `src` | `.../master.m3u8` หรือ `.../manifest.bin` | URL ของสตรีม |
| `poster` | `.../poster.webp` | ภาพปกก่อนเล่น (ดึงจาก `metadata.json` อัตโนมัติหากไม่ระบุ) |
| `accent` | `#06b6d4` | สีธีมหลักของ Player |
| `start` | `120` | เริ่มเล่นที่วินาทีที่กำหนด |
| `autoplay` / `muted` / `fill` | `true` | ตั้งค่าเล่นอัตโนมัติ / ปิดเสียง / เต็มพื้นที่ parent |
| `logo-src` | `.../logo.svg` | URL หรือ Data URL ของโลโก้ |
| `logo-position` | `top-left` \| `top-right` \| `bottom-left` \| `bottom-right` | ตำแหน่งโลโก้ 4 มุม |
| `logo-opacity` / `logo-size` / `logo-href` | `0.9` / `44` / `https://...` | ความทึบ, ความสูง px, ลิงก์เมื่อคลิกโลโก้ |
| `watermark` / `watermark-opacity` | `UID-8842` / `0.32` | ลายน้ำ Forensic เคลื่อนที่ทุก 10 วิ + ป้องกันการลบ DOM |
| `key-gateway` / `gateway-token` / `ep-key` / `stream-prefix` | จาก `/api/session` | พารามิเตอร์สำหรับ Stealth Anti-IDM v1/v2 |
| `catalog-url` / `session-endpoint` | `.../catalog.json` / `.../api/session` | เปิดใช้ปุ่ม **Episodes Drawer** ในตัว Player |

## Deploy Key Gateway
ดูไฟล์พร้อม Deploy ในโฟลเดอร์ [`gateway/`](./gateway/):
- **Cloudflare Worker:** `gateway/cloudflare-worker/worker.ts` + `wrangler.toml` (`wrangler secret put BUNKAI_GATEWAY_SECRET`)
- **Bun + Docker:** `gateway/bun-docker/server.ts` + `Dockerfile` + `.env.example`

## Build From Source (Bun)
```bash
bun install
bun run typecheck
bun run build
```

## License
MIT © 2026 Yutthaphon Inchaiya
