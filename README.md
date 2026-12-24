# bunkai-player

Zero-dependency **Web Component (`<bunkai-player>`)** สำหรับเล่นสตรีม **Demuxed fMP4 HLS (`#EXT-X-VERSION:7`)** ที่สร้างจาก **BunkaiHLS** พร้อม Closed Shadow DOM แยก CSS ออกจากเว็บหลัก

## ความสามารถหลัก (Features · v1.2.0)
- **Adaptive Bitrate (ABR)** รองรับ `H.264`, `HEVC`, `AV1` (4K / 1080p / 720p / 480p) พร้อมสลับเสียงหลายภาษาและปรับสัดส่วน `Fit` / `Fill` / `16:9` / `21:9` / `4:3`
- **Rich Subtitles + ASS Animations + Dual PGS:** WebVTT, **ASS/SSA** พร้อมฟอนต์จาก `fonts/`, **รองรับ `\t(t1,t2,accel,\tags)` Keyframe Animation เต็มรูปแบบ**, **Collision Stacking** ป้องกันซับทับซ้อน, **Blu-ray PGS Bitmap (`pgs.json` + PNG)**, **Dual PGS / Dual Subtitles** (รวมลง Screenshot PNG ด้วย), ลากวางไฟล์ซับนอก (UTF-8 / Thai Windows-874), **Live Sync (`G`/`H`, `±0.1s` / `±0.5s`)** และ **Style Customizer**
- **Built-in Ambient Glow Canvas & Standalone Theater Mode:** แสงเรือง `<canvas>` แบบ EMA-smoothed ภายในตัว (ปิด/สลับโหมด `event-only` ได้) และปุ่ม **Theater Mode (`T`)** ที่ขยายเต็มความกว้างหน้าเว็บได้เองโดยไม่ต้องเขียน CSS เพิ่ม
- **Chromecast Custom Cast Receiver & Apple AirPlay:** เชื่อมต่อ Google Cast CAF Sender/Receiver v3 (`cast-receiver.html` + `cast-receiver.js` ผ่าน namespace `urn:x-cast:com.bunkaihls.player`) รองรับการสตรีม **Stealth v2 + ECDH P-256** ตรงไปยังทีวี พร้อม Apple AirPlay (`webkitShowPlaybackTargetPicker`) และ Remote Playback API fallback
- **Dynamic 4-Corner Logo Overlay:** แสดงโลโก้ซ้อนทับโดยไม่ฝังลงวิดีโอ เลือกตำแหน่ง `top-left` (บนซ้าย), `top-right` (บนขวา), `bottom-left` (ล่างซ้าย), `bottom-right` (ล่างขวา) ปรับความทึบและขนาดได้ และยกหลบแถบควบคุมอัตโนมัติ
- **In-Player Episode Drawer & Auto Up Next:** เลือกตอนพร้อมปก `poster.webp` แถบดูค้าง (คืนค่าเวลา ภาษาเสียง และซับไตเติล) และเล่นตอนถัดไปอัตโนมัติทั้ง HLS ปกติและ Stealth v2/v3
- **Stealth Anti-IDM v2 + ECDH P-256 Key Gateway v3:** รองรับ `.bin` camouflage (`manifest.bin`, `index.bin`, `hdr.bin`, `chk_*.bin`, `key.bin`), **Per-Episode Dynamic Secret (`vault.bin` + `BNKM2`)**, **ECDH P-256 `POST /api/session` + `BNKW3\x01` key wrap** พร้อมรีเฟรช Session/Token อัตโนมัติ, Anti-MSE hook guard, Closed Shadow DOM, custom context menu และ **Forensic Watermark** (ติดลงในไฟล์ Screenshot PNG ด้วย)
- **Pro Playback Tools:** Thumbnail Scrub Sprite (`thumbs.vtt`), **Hold-Left 2× Rewind / Hold-Right 2× Speed**, Double-Tap ±10s, Web Audio Boost 250% + Night Mode, 4K PNG Screenshot (`S`), Frame Step (`,` / `.`), A-B Loop (`[` / `]` / `\`), `MediaSession`

> หมายเหตุ: เลิกใช้โหมด `Stealth v1` (Static Master Key) แล้วตั้งแต่ `v1.1.0` เพื่อความปลอดภัยสูงสุด กรุณาใช้ `Stealth v2 Vault` ร่วมกับ Key Gateway v3

---

## การติดตั้งและการใช้งาน (Installation & Usage)

### 1. `<script>` Tag / jsDelivr CDN
```html
<!-- Pinned version (recommended for production) -->
<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.2.0/dist/bunkai-player.js"></script>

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

### 2. Stealth v2 + ECDH P-256 Key Gateway v3 (`manifest.bin` + Private `vault.bin`)
ทั้งการวางแท็ก HTML แบบ **Declarative** และแบบเรียกผ่าน **JS API** รองรับการเจรจา `POST /api/session` (ECDH P-256) และรีเฟรช Token/Nonce ให้อัตโนมัติ:

```html
<!-- Option A: Declarative HTML (recommended for quick embeds) -->
<bunkai-player
  src="https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin"
  metadata="https://cdn.example.com/bunkai-vod/series-ep01/metadata.json"
  stream-prefix="series-ep01"
  session-endpoint="https://key-gw.example.com/api/session"
  catalog-url="https://cdn.example.com/bunkai-vod/catalog.json"
  watermark="USER-8842 · Protected Stream"
></bunkai-player>
<script src="./dist/bunkai-player.js"></script>
```

```js
// Option B: Programmatic API (in-memory ticket without touching DOM attributes)
const player = document.getElementById("player");
await player.loadSecureStream({
  src: "https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin",
  prefix: "series-ep01",
  sessionEndpoint: "https://key-gw.example.com/api/session",
  pageTicket: "signed-session-ticket",
  ticketHeader: "X-Bunkai-Ticket", // optional custom header name
});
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
ดูตัวอย่าง React/Next.js ได้ที่ [`examples/react-nextjs.tsx`](./examples/react-nextjs.tsx) และตัวอย่าง Stealth Gateway v3 ได้ที่ [`examples/stealth-gateway.html`](./examples/stealth-gateway.html)

### 4. `<iframe>` Standalone Embed
เมื่อนำไปฝังข้ามโดเมน ให้ส่ง `?allowed_origins=https://your-site.com` เพื่อให้ `postMessage` ทำงานได้ปลอดภัยตาม allowlist:
```html
<iframe
  src="https://cdn.example.com/embed.html?src=https%3A%2F%2Fcdn.example.com%2Fseries-ep01%2Fmanifest.bin&prefix=series-ep01&session_api=https%3A%2F%2Fkey-gw.example.com%2Fapi%2Fsession&allowed_origins=https%3A%2F%2Fyour-site.com&wm=UID-8842"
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
| `metadata` | `.../metadata.json` | ระบุ URL ของ `metadata.json` เอง (ถ้าไม่ระบุจะเดาจากโฟลเดอร์เดียวกับ `src`) |
| `poster` | `.../poster.webp` | ภาพปกก่อนเล่น (ดึงจาก `metadata.json` อัตโนมัติหากไม่ระบุ) |
| `accent` | `#06b6d4` | สีธีมหลักของ Player |
| `start` | `120` | เริ่มเล่นที่วินาทีที่กำหนด |
| `autoplay` / `muted` / `fill` | `true` | เล่นอัตโนมัติ / ปิดเสียง / เต็มพื้นที่ parent |
| `theater` | `true` | สถานะปุ่ม Theater Mode |
| `ambient` | `on` / `off` / `event-only` | แสงเรือง Ambient Canvas ในตัว (`event-only` เมื่อหน้าเว็บวาด glow เอง) |
| `theater-mode` | `auto` / `event-only` | ขยายเต็มจอแนวกว้างอัตโนมัติ หรือส่ง event ให้เว็บหลักจัด layout เอง |
| `cast-app-id` / `cast-ticket` | App ID / ticket | เชื่อม Custom Google Cast Receiver (`dist/cast-receiver.html`) เพื่อเล่น Stealth v2 บนทีวี |
| `logo-src` / `logo-position` | `.../logo.svg` / `top-right` | รูปและตำแหน่งโลโก้ 4 มุม (`top-left`, `top-right`, `bottom-left`, `bottom-right`) |
| `logo-opacity` / `logo-size` / `logo-href` | `0.9` / `44` / `https://...` | ความทึบ, ความสูง px, ลิงก์เมื่อคลิกโลโก้ |
| `watermark` / `watermark-opacity` | `UID-8842` / `0.32` | ลายน้ำ Forensic แบบ Write-Once เคลื่อนที่ทุก 10 วิ + ป้องกันการลบ DOM |
| `session-endpoint` / `stream-prefix` | `.../api/session` / `series-ep01` | เปิดใช้ ECDH P-256 Handshake อัตโนมัติสำหรับสตรีม `.bin` |
| `key-gateway` / `gateway-token` / `ep-key` | จาก Gateway | พารามิเตอร์คีย์ (ถูกลบออกจาก DOM เข้า `WeakMap` ทันทีที่อ่าน) |
| `auth-token` / `auth-header` / `with-credentials` | Bearer / `true` | แนบโทเคนหรือคุกกี้สำหรับสตรีมส่วนตัว |
| `page-ticket` / `ticket-header` | `ticket` / `X-Bunkai-Ticket` | ตั๋วเฉพาะหน้าสำหรับส่งให้ `/api/session` (ลบออกจาก DOM ทันที) |
| `catalog-url` | `.../catalog.json` | เปิดใช้ปุ่ม **Episodes Drawer** และ Auto Up Next |
| `next-src` / `next-title` | URL / ชื่อตอน | กำหนดตอนถัดไปสำหรับ Up Next overlay เอง |
| `analytics-url` | URL | Endpoint สำหรับส่งเหตุการณ์ milestone |

## Deploy Key Gateway v3 & Custom Cast Receiver
- **Custom Cast Receiver Web App:** โฮสต์ `dist/cast-receiver.html` และ `dist/cast-receiver.js` ผ่าน HTTPS แล้วลงทะเบียน URL ใน Google Cast SDK Developer Console เพื่อรับ `cast-app-id` (ใช้ namespace `urn:x-cast:com.bunkaihls.player`)
ดูไฟล์ Key Gateway พร้อม Deploy ในโฟลเดอร์ [`gateway/`](./gateway/):
- **Cloudflare Worker v3:** `gateway/cloudflare-worker/worker.ts` + `wrangler.toml` (รองรับ `[[r2_buckets]]` Private Binding, `wrangler secret put BUNKAI_GATEWAY_SECRET`)
- **Bun + Docker v3:** `gateway/bun-docker/server.ts` + `Dockerfile` + `.env.example` (รองรับ Private S3/R2/MinIO Vault ผ่าน AWS SigV4 หรือ `x-bunkai-internal`)

## Build From Source (Bun)
```bash
bun install
bun run typecheck
bun run build
```

## License
MIT © 2026 Yutthaphon Inchaiya
