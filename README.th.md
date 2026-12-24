<p align="center">
  <a href="https://github.com/yutthaphon/bunkai-player">
    <img src="assets/hero-banner.svg" alt="bunkai-player — Web Component &lt;bunkai-player&gt; แบบ Zero-Dependency สำหรับสตรีม Demuxed fMP4 HLS v7" width="100%" />
  </a>
</p>

<p align="center">
  <a href="README.md">🇬🇧 English (README)</a> &nbsp;·&nbsp;
  <strong>🇹🇭 ภาษาไทย</strong> &nbsp;·&nbsp;
  <a href="https://yutthaphon.github.io/BunkaiHLS/?lang=th">🌐 คู่มือ BunkaiHLS Studio</a> &nbsp;·&nbsp;
  <a href="https://github.com/yutthaphon/bunkai-player/releases/latest">⬇ Release v1.2.0</a> &nbsp;·&nbsp;
  <a href="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.2.0/dist/bunkai-player.js">⚡ jsDelivr CDN</a>
</p>

<p align="center">
  <a href="https://github.com/yutthaphon/bunkai-player/releases/latest"><img src="https://img.shields.io/badge/release-v1.2.0-f59e0b?style=flat-square" alt="Release v1.2.0" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Web%20Component-%3Cbunkai--player%3E-38bdf8?style=flat-square" alt="Web Component" />
  <img src="https://img.shields.io/badge/stack-TypeScript%20%2B%20Closed%20Shadow%20DOM%20%2B%20WebCrypto-6366f1?style=flat-square" alt="TypeScript + Closed Shadow DOM + WebCrypto" />
  <a href="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.2.0/dist/bunkai-player.js"><img src="https://img.shields.io/badge/CDN-jsDelivr%20v1.2.0-22d3ee?style=flat-square" alt="jsDelivr CDN v1.2.0" /></a>
</p>

---

**`bunkai-player`** คือ **Web Component (`<bunkai-player>`)** โอเพนซอร์ส (`MIT`) แบบ Zero-Dependency สำหรับเล่นสตรีม **Demuxed fMP4 HLS (`#EXT-X-VERSION:7`)** ที่สร้างจากโปรแกรม [**BunkaiHLS Studio**](https://github.com/yutthaphon/BunkaiHLS) ทำงานภายใน **Closed Shadow DOM** เพื่อแยก CSS และป้องกันตัวแปรภายในออกจากเว็บหลักโดยสมบูรณ์

รองรับทั้ง **ABR หลาย Codec (`AV1` / `HEVC` / `H.264`)**, **ซับ ASS `\t(...)` Keyframe Animations และ Dual PGS**, **แสงเรือง Ambient Glow Canvas & Theater Mode ในตัว**, **Chromecast Custom CAF Receiver v3 & Apple AirPlay**, **โลโก้ 4 มุมแบบไม่ฝังลงวิดีโอ**, **Episode Drawer พร้อมจำจุดดูค้าง** และ **Stealth v2 Anti-IDM 5 ชั้นผ่าน WebCrypto ECDH P-256**

---

## โครงสร้างไฟล์แพ็กเกจ

```text
bunkai-player/
├── assets/
│   └── hero-banner.svg          # ภาพแบนเนอร์ SVG สำหรับหน้า README
├── dist/                        # ไฟล์ build พร้อมใช้สำหรับ jsDelivr และฝังเว็บโดยตรง
│   ├── bunkai-player.js         # บันเดิล IIFE สำหรับ <script> (ลงทะเบียนแท็ก <bunkai-player>)
│   ├── bunkai-player.esm.js     # บันเดิล ES Module สำหรับ Vite / Next.js / React / Vue
│   ├── bunkai-player.d.ts       # TypeScript declarations ครบชุด
│   ├── embed.html               # หน้า <iframe> แบบปลอดภัยพร้อม origin allowlist
│   ├── cast-receiver.html       # หน้า Google Cast CAF Receiver v3 สำหรับเล่นบนทีวี
│   └── cast-receiver.js         # สคริปต์รับสัญญาณทีวี (รองรับ Stealth v2 ECDH P-256)
├── gateway/                     # ชุดเซิร์ฟเวอร์ Key Gateway v3 พร้อม Deploy
│   ├── cloudflare-worker/       # Cloudflare Worker (Private R2 Binding, wrangler.toml)
│   └── bun-docker/              # Bun + Docker (AWS SigV4 Private Vault, Dockerfile)
├── examples/                    # ตัวอย่างโค้ดเชื่อมต่อ (HTML, ESM, React/Next.js, Gateway)
├── src/                         # ซอร์สโค้ด TypeScript (Player, ASS Engine, Stealth v2, Cast Receiver)
└── tests/                       # ชุดทดสอบอัตโนมัติด้วย Bun (player-v120.test.ts)
```

---

## ความสามารถหลักทั้ง 7 ด้าน

### 1. เล่นสตรีม Demuxed fMP4 HLS v7 ABR & เสียงหลายภาษา
- **รองรับ Multi-Codec ABR**: เล่น `AV1`, `HEVC / H.265` และ `H.264 / AVC` (`2160p`, `1080p`, `720p`, `480p`) ผ่าน `hls.js` ที่รวมมาในตัว สลับ Auto / Manual และปรับสัดส่วนภาพ `Fit`, `Fill`, `16:9`, `21:9`, `4:3`
- **เสียงหลายแทร็ก & Web Audio FX**: สลับเสียงได้มากกว่า 25 แทร็ก จดจำภาษาเสียง/ซับที่ใช้ล่าสุด พร้อม **Boost เสียง 250%** และ **Night Mode** ปรับสมดุลเสียงพูด/เสียงระเบิด

### 2. ซับไตเติลระดับโรงภาพยนตร์: ASS `\t(...)`, กันซ้อนทับ & Dual PGS
- **เอนจินแอนิเมชัน ASS/SSA เต็มรูปแบบ**: รองรับ `\t(\tags)`, `\t(accel,\tags)`, `\t(t1,t2,\tags)`, `\t(t1,t2,accel,\tags)` และการไล่ค่าแบบหลายช่วงต่อเนื่อง พร้อมโหลดฟอนต์จริงจาก `fonts/`
- **Collision Stacking & Dual PGS**: จัดเรียงซับไม่ให้ซ้อนทับกันอัตโนมัติ (โดยไม่รบกวนคำสั่ง `\pos`/`\move`), รองรับ **Blu-ray PGS Bitmap (`pgs.json` + PNG)** และเปิดซับ 2 ภาษาพร้อมกัน (**Dual PGS / Dual Subtitles**) พร้อมติดลงไฟล์ Screenshot PNG
- **รองรับไฟล์ซับนอก & ปรับจูนสด**: เล่น WebVTT, ลากวางไฟล์ซับนอก (UTF-8 / Thai Windows-874), **Live Sync (`G`/`H`, `±0.1s` / `±0.5s`)** และ **Style Customizer**

### 3. ระบบป้องกัน Stealth v2 Anti-IDM 5 ชั้น & Key Gateway v3 (ECDH P-256)
- **Vault แยกรายตอน (`BNKM2`)**: เล่นไฟล์พรางนามสกุล `.bin` (`manifest.bin`, `index.bin`, `hdr.bin`, `chk_*.bin`, `key.bin`) โดยเก็บความลับ `vault.bin` ไว้ใน Private Bucket ไม่เปิดสาธารณะบน CDN
- **จับคู่กุญแจ ECDH P-256 (`BNKW3\x01`)**: เจรจาเซสชันผ่าน `POST /api/session`, ลบแอตทริบิวต์ลับออกจาก DOM เข้า `WeakMap` ทันที และรีเฟรช Token/Nonce อัตโนมัติ
- **เสริมเกราะฝั่งไคลเอนต์**: ใช้ **Closed Shadow DOM** (`#private` + `WeakMap`), Anti-MSE hook guard, ล็อก `captureStream`, เมนูคลิกขวาเฉพาะตัว, ตรวจ `ev.origin` ใน `embed.html` และลายน้ำ **Forensic Watermark** แบบ Write-Once (ขยับทุก 10 วิ และติดลงภาพ Screenshot)

> **หมายเหตุความปลอดภัย:** ยกเลิกโหมด `Stealth v1` (Static Master Key) แล้วตั้งแต่ `v1.1.0` กรุณาใช้ `Stealth v2 Vault` คู่กับ Key Gateway v3 (`gateway/cloudflare-worker` หรือ `gateway/bun-docker`)

### 4. แสงเรือง Ambient Glow Canvas & Standalone Theater Mode ในตัว
- **Ambient Glow อัตโนมัติ**: ใช้ `<canvas>` ขนาด `32×18` คำนวณสีแบบ EMA smoothing (`0.65/0.35`) ขับแสงเรืองด้านหลังกรอบวิดีโอ (`ambient="on|off|event-only"`)
- **Theater Mode (`T`) ไม่ต้องเขียน CSS เพิ่ม**: ขยายเต็มความกว้างหน้าเว็บได้ทันที กด `Escape` เพื่อออก หรือสลับเป็นโหมด `event-only` ให้เว็บหลักจัด layout เอง

### 5. Chromecast Custom CAF Receiver v3 & Apple AirPlay
- **เล่น Stealth v2 บนทีวีได้โดยตรง**: มีแอป **Google Cast CAF Receiver v3** (`dist/cast-receiver.html` + `dist/cast-receiver.js`) ผ่าน namespace `urn:x-cast:com.bunkaihls.player` ให้ Chromecast / Google TV / Android TV ทำ ECDH P-256 handshake เองได้ พร้อม Multi-Audio, ASS `\t()`, Dual PGS และโลโก้ 4 มุม
- **Apple AirPlay & Remote Playback Fallback**: รองรับปุ่ม AirPlay บน Safari/iOS/macOS (`webkitShowPlaybackTargetPicker`) และ Remote Playback API เป็นตัวสำรอง

### 6. โลโก้ 4 มุม, Episode Drawer & การสัมผัสบนมือถือ
- **Dynamic 4-Corner Logo Overlay**: วางโลโก้ได้ที่ `top-left`, `top-right`, `bottom-left`, `bottom-right` ปรับความทึบ ขนาด ลิงก์คลิก และยกหลบแถบควบคุมอัตโนมัติโดยไม่ต้องฝังลงไฟล์วิดีโอ
- **Episode Drawer & Auto Up Next**: อ่าน `catalog.json` แสดงการ์ดตอนพร้อมปก `poster.webp` แถบดูค้าง แตะนอกกรอบเพื่อปิด และเล่นตอนถัดไปอัตโนมัติทั้ง HLS ปกติและ Stealth v2/v3
- **ปรับแต่งพิเศษสำหรับมือถือ**: แตะครั้งเดียวแสดงแถบควบคุมก่อนพัก, **แตะแช่ซ้ายย้อนกลับ 2× / แตะแช่ขวาเร่ง 2×**, ปิด Context menu กวนใจ, Double-Tap `±10s` ติดทันที, ป้องกัน `AbortError` และคืนค่าหน้าจอถูกต้องเมื่อกด Back ออกจากเต็มจอ

### 7. เครื่องมือควบคุมขั้นสูงสำหรับสายดูจริงจัง
- **Thumbnail Scrub Sprite (`thumbs.vtt`)**, **ขยับทีละเฟรม (`,` / `.`)**, **A-B Loop (`[` / `]` / `\`)**, ปุ่ม **Skip Intro / Outro** และส่งข้อมูลให้ `MediaSession` บนหน้าจอล็อก
- **Screenshot 4K PNG (`S`)**: บันทึกภาพความละเอียดเต็มพร้อมรวมซับรูปภาพ **PGS** และลายน้ำ **Forensic Watermark** ลงในภาพ

---

## ตารางเปรียบเทียบความสามารถ

| ความสามารถ / ฟีเจอร์ | **`bunkai-player`** | Video.js | Plyr | Vidstack | Raw `hls.js` |
|---|:---:|:---:|:---:|:---:|:---:|
| **ลิขสิทธิ์และราคา** | **ฟรี (`MIT`)** | ฟรี (`Apache-2.0`) | ฟรี (`MIT`) | ฟรี (`MIT`) | ฟรี (`Apache-2.0`) |
| **Zero-Dependency Web Component** | ✅ Closed Shadow DOM | ❌ CSS ชนเว็บได้ | ❌ CSS ชนเว็บได้ | ⚠️ พึ่งเฟรมเวิร์ก | ❌ ไม่มี UI |
| **Demuxed fMP4 HLS v7 + `metadata.json`** | ✅ ในตัว | ⚠️ ต้องใช้ปลั๊กอิน | ⚠️ ใช้ไลบรารีอื่น | ⚠️ ต่อเอง | ⚠️ เฉพาะ engine |
| **ASS `\t()` Keyframes + Dual PGS + ฟอนต์** | ✅ ในตัว | ❌ ต่อเพิ่มเอง | ❌ | ❌ | ❌ |
| **Stealth v2 Anti-IDM + ECDH P-256** | ✅ ในตัว | ❌ | ❌ | ❌ | ❌ |
| **Ambient Glow & Theater Mode ในตัว** | ✅ ในตัว | ❌ | ❌ | ⚠️ เขียน UI เอง | ❌ |
| **Custom Cast Receiver (Stealth v2) + AirPlay** | ✅ ในตัว | ⚠️ มาตรฐานทั่วไป | ❌ | ⚠️ มาตรฐานทั่วไป | ❌ |
| **โลโก้ 4 มุม & Episode Drawer** | ✅ ในตัว | ❌ ปลั๊กอิน | ❌ | ❌ | ❌ |
| **Boost 250% + Night Mode + A-B Loop + แคป 4K** | ✅ ในตัว | ❌ | ❌ | ❌ | ❌ |

---

## สถาปัตยกรรมระบบ

```mermaid
flowchart TD
    Host["เว็บไซต์หลัก / เฟรมเวิร์ก<br/>&lt;script&gt; · ESM · React / Next.js · iframe embed.html"]
    Player["&lt;bunkai-player&gt; Custom Element<br/>Closed Shadow DOM · WeakMap State · MSE Hook Guard"]
    Stealth["stealth.ts — BunkaiStealthLoader<br/>WebCrypto ECDH P-256 · BNKW3 Unwrap · รีเฟรช Token"]
    Engine["ระบบเล่นและเรนเดอร์<br/>hls.js ABR · ass.ts (\\t() + Stack) · Dual PGS · Web Audio · Ambient Canvas"]
    Cast["ส่งขึ้นหน้าจอทีวี<br/>cast-receiver.html (CAF v3) · Apple AirPlay · Remote Playback"]
    GW["Key Gateway v3<br/>Cloudflare Worker / Bun Docker · POST /api/session"]
    Vault[("Private Vault Bucket<br/>vault.bin · key.bin")]
    CDN[("Public CDN / R2 / S3<br/>manifest.bin · chk_*.bin · fonts/ · poster.webp")]

    Host <--> Player
    Player <--> Stealth
    Player <--> Engine
    Player <--> Cast
    Stealth <--> GW
    GW --> Vault
    Stealth --> CDN
    Cast <--> GW
    Cast --> CDN
```

---

## การติดตั้งและการใช้งาน

### 1. `<script>` Tag / jsDelivr CDN
```html
<!-- ระบุเวอร์ชันตายตัว (แนะนำสำหรับ Production) -->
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
<!-- ทางเลือก A: Declarative HTML (ฝังใช้งานไว) -->
<bunkai-player
  src="https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin"
  metadata="https://cdn.example.com/bunkai-vod/series-ep01/metadata.json"
  stream-prefix="series-ep01"
  session-endpoint="https://key-gw.example.com/api/session"
  catalog-url="https://cdn.example.com/bunkai-vod/catalog.json"
  watermark="USER-8842 · Protected Stream"
></bunkai-player>
<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.2.0/dist/bunkai-player.js"></script>
```

```js
// ทางเลือก B: Programmatic API (เก็บตั๋วไว้ในหน่วยความจำเท่านั้น ไม่แตะ DOM attribute)
const player = document.getElementById("player");
await player.loadSecureStream({
  src: "https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin",
  prefix: "series-ep01",
  sessionEndpoint: "https://key-gw.example.com/api/session",
  pageTicket: "signed-session-ticket",
  ticketHeader: "X-Bunkai-Ticket", // กำหนดชื่อ header เองได้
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
ดูตัวอย่างโค้ดเพิ่มเติมได้ที่ [`examples/react-nextjs.tsx`](./examples/react-nextjs.tsx) และ [`examples/stealth-gateway.html`](./examples/stealth-gateway.html)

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

### 5. Deploy Key Gateway v3 & Custom Cast Receiver
- **Custom Cast Receiver Web App**: โฮสต์ `dist/cast-receiver.html` และ `dist/cast-receiver.js` ไว้โฟลเดอร์เดียวกันบน HTTPS ลงทะเบียนใน **Google Cast SDK Developer Console** แบบ **Custom Receiver** (namespace `urn:x-cast:com.bunkaihls.player`) แล้วนำ Application ID 8 หลักมาใส่ใน `cast-app-id`
- **Cloudflare Worker v3**: `gateway/cloudflare-worker/worker.ts` + `wrangler.toml` (แนะนำ `[[r2_buckets]]` Private Binding และ `wrangler secret put BUNKAI_GATEWAY_SECRET`)
- **Bun + Docker v3**: `gateway/bun-docker/server.ts` + `Dockerfile` + `.env.example` (รองรับ Private S3/R2/MinIO Vault ผ่าน AWS SigV4 หรือ `x-bunkai-internal`)

---

## ตาราง Attributes

| Attribute | ตัวอย่าง | คำอธิบาย |
|---|---|---|
| `src` | `.../master.m3u8` / `.../manifest.bin` | URL ของสตรีม |
| `metadata` | `.../metadata.json` | ระบุ URL ของ `metadata.json` เอง (ถ้าไม่ระบุจะหาจากโฟลเดอร์เดียวกับ `src`) |
| `poster` | `.../poster.webp` | ภาพปกก่อนเล่น (ดึงจาก `metadata.json` อัตโนมัติหากไม่ระบุ) |
| `accent` | `#06b6d4` | สีธีมหลักของ Player |
| `start` | `120` | เริ่มเล่นที่วินาทีที่กำหนด |
| `autoplay` / `muted` / `fill` | `true` | เล่นอัตโนมัติ / ปิดเสียง / เต็มพื้นที่ parent |
| `theater` | `true` | สถานะเริ่มต้นของ Theater Mode |
| `ambient` | `on` / `off` / `event-only` | แสงเรือง Ambient Canvas ในตัว (`event-only` เมื่อหน้าเว็บวาด glow เอง) |
| `theater-mode` | `auto` / `event-only` | ขยายเต็มความกว้างอัตโนมัติ หรือส่ง event ให้เว็บหลักจัด layout เอง |
| `cast-app-id` / `cast-ticket` | App ID / ticket | เชื่อม Custom Google Cast Receiver (`dist/cast-receiver.html`) เพื่อเล่น Stealth v2 บนทีวี |
| `logo-src` / `logo-position` | `.../logo.svg` / `top-right` | รูปและตำแหน่งโลโก้ 4 มุม (`top-left`, `top-right`, `bottom-left`, `bottom-right`) |
| `logo-opacity` / `logo-size` / `logo-href` | `0.9` / `44` / `https://...` | ความทึบ, ความสูง px และลิงก์เมื่อคลิกโลโก้ |
| `watermark` / `watermark-opacity` | `UID-8842` / `0.32` | ลายน้ำ Forensic แบบ Write-Once เคลื่อนที่ทุก 10 วิ + ป้องกันการลบ DOM |
| `session-endpoint` / `stream-prefix` | `.../api/session` / `series-ep01` | เปิดใช้ ECDH P-256 Handshake อัตโนมัติสำหรับสตรีม `.bin` |
| `key-gateway` / `gateway-token` / `ep-key` | จาก Gateway | พารามิเตอร์คีย์ (ถูกลบออกจาก DOM เข้า `WeakMap` ทันทีที่อ่าน) |
| `auth-token` / `auth-header` / `with-credentials` | Bearer / `true` | แนบโทเคนหรือคุกกี้สำหรับสตรีมส่วนตัว |
| `page-ticket` / `ticket-header` | `ticket` / `X-Bunkai-Ticket` | ตั๋วเฉพาะหน้าสำหรับส่งให้ `/api/session` (ลบออกจาก DOM ทันที) |
| `catalog-url` | `.../catalog.json` | เปิดใช้ปุ่ม **Episodes Drawer** และ Auto Up Next |
| `next-src` / `next-title` | URL / ชื่อตอน | กำหนดตอนถัดไปสำหรับ Up Next overlay เอง |
| `analytics-url` | URL | Endpoint สำหรับส่งเหตุการณ์ milestone |

---

## Custom Events & คีย์ลัด

| Custom Event | คำอธิบาย |
|---|---|
| `bunkai:play` / `bunkai:pause` / `bunkai:ended` / `bunkai:seeked` | สถานะการเล่นหลักพร้อม `currentTime` และ `duration` |
| `bunkai:metadata` / `bunkai:state` | ส่งเมื่อโหลด `metadata.json` สำเร็จหรือเมื่อสถานะ UI เปลี่ยน |
| `bunkai:track` / `bunkai:quality` | เปลี่ยนแทร็กเสียง/ซับไตเติล หรือสลับความละเอียด ABR |
| `bunkai:ambient` / `bunkai:theater` | Event แบบ cancelable สำหรับเชื่อมต่อสี Ambient RGB และ Theater Layout กับเว็บหลัก |
| `bunkai:episode-select` / `bunkai:next` | เลือกตอนจาก Drawer หรือสลับไปยังตอนถัดไป |
| `bunkai:screenshot` / `bunkai:milestone` | แคปภาพหน้าจอ PNG (`S`) และเหตุการณ์ความคืบหน้าการรับชม |

| ปุ่มคีย์บอร์ด | การทำงาน |
|---|---|
| `Space` *(แตะ / กดค้าง)* | เล่น/พัก *(แตะ)* · เร่งความเร็ว `2×` *(กดค้าง)* |
| `K` | เล่น / พัก |
| `←` / `J` และ `→` / `L` | กรอกลับ `-5s` / กรอไปข้างหน้า `+5s` |
| `G` / `H` | ปรับจังหวะซับ `-0.1s` / `+0.1s` |
| `,` / `.` | ขยับย้อน / เดินหน้าทีละเฟรม |
| `[` / `]` / `\` | ตั้งจุด A / ตั้งจุด B / ล้าง A-B Loop |
| `M` / `F` / `T` / `Z` / `S` | ปิดเสียง · เต็มจอ · Theater Mode · สลับสัดส่วนภาพ · แคปภาพ 4K PNG |
| `Escape` | ปิด Episodes Drawer → เมนู → เต็มจอ → Theater Mode |

---

## สร้างและทดสอบจากซอร์สโค้ด (Bun)

```bash
bun install
bun test              # รัน tests/player-v120.test.ts (ASS \t(), stacking, Dual PGS, Cast)
bun run typecheck     # tsc --noEmit
bun run build         # สร้าง dist/bunkai-player.{js,esm.js,d.ts}, embed.html และ cast-receiver.*
```

---

## ส่วนประกอบโอเพนซอร์ส & เครดิต
- [**BunkaiHLS Studio**](https://github.com/yutthaphon/BunkaiHLS) (`MIT`) — โปรแกรมเดสก์ท็อป Windows 11 สำหรับแปลง MKV เป็น Demuxed fMP4 HLS v7 ด้วย NVENC พร้อมระบบ Stealth v2 และสร้าง Key Gateway v3
- [**`hls.js`**](https://github.com/video-dev/hls.js) (`Apache-2.0`) — เอนจิน ABR fMP4 HLS ที่บันเดิลมาใน `dist/`
- **WebCrypto API & Web Audio API** — ระบบถอดกุญแจ ECDH P-256, เพิ่มความดัง 250% และ Night Mode
- **Google Cast CAF Receiver v3** — เอนจินรับสัญญาณทีวีใน `dist/cast-receiver.html`

## ลิขสิทธิ์ (License)
MIT © 2026 Yutthaphon Inchaiya
