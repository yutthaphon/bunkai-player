<p align="center">
  <a href="https://yutthaphon.github.io/bunkai-player/?lang=th">
    <img src="assets/hero-banner.svg" alt="bunkai-player — Web Component &lt;bunkai-player&gt; ครบทั้ง Demuxed HLS v7 และลิงก์ตรง MP4 / WebM / MKV" width="100%" />
  </a>
</p>

<p align="center">
  <a href="README.md">🇬🇧 English (README)</a> &nbsp;·&nbsp;
  <strong>🇹🇭 ภาษาไทย</strong> &nbsp;·&nbsp;
  <a href="https://yutthaphon.github.io/bunkai-player/?lang=th">🎮 ทดลองเล่นสด (MP4 + HLS)</a> &nbsp;·&nbsp;
  <a href="https://yutthaphon.github.io/BunkaiHLS/?lang=th">🌐 คู่มือ BunkaiHLS Studio</a> &nbsp;·&nbsp;
  <a href="https://github.com/yutthaphon/bunkai-player/releases/latest">⬇ Release v1.3.0</a>
</p>

<p align="center">
  <a href="https://github.com/yutthaphon/bunkai-player/releases/latest"><img src="https://img.shields.io/badge/release-v1.3.0-f59e0b?style=flat-square" alt="Release v1.3.0" /></a>
  <a href="https://yutthaphon.github.io/bunkai-player/?lang=th"><img src="https://img.shields.io/badge/demo-Live%20Playground-10b981?style=flat-square" alt="Live Demo" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Web%20Component-%3Cbunkai--player%3E-38bdf8?style=flat-square" alt="Web Component" />
  <a href="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"><img src="https://img.shields.io/badge/CDN-jsDelivr%20v1.3.0-22d3ee?style=flat-square" alt="jsDelivr CDN v1.3.0" /></a>
</p>

---

**`bunkai-player`** คือ **Web Component (`<bunkai-player>`)** โอเพนซอร์ส (`MIT`) แบบ Zero-Dependency ที่รวมทั้ง **การเล่นลิงก์วิดีโอตรงทั่วไป (`MP4` / `WebM` / `MKV` / `MOV` / `OGV` / `blob:`)** และ **สตรีม Demuxed fMP4 HLS (`#EXT-X-VERSION:7`)** ที่สร้างจาก [**BunkaiHLS Studio**](https://github.com/yutthaphon/BunkaiHLS) ไว้ในตัวเดียวภายใต้ **Closed Shadow DOM**

รองรับครบทั้ง **สลับความละเอียดลิงก์ตรงผ่าน `<source>`**, **เสียงพากย์แยกไฟล์แบบซิงก์อัตโนมัติ (`.m4a`/`.aac`/`.opus`)**, **ABR หลาย Codec (`AV1` / `HEVC` / `H.264`)**, **ซับ ASS `\t(...)` Keyframe Animations & Dual PGS**, **แสงเรือง Ambient Glow Canvas & Theater Mode**, **Chromecast Custom CAF Receiver v3 & Apple AirPlay**, **โลโก้ 4 มุม**, **ลากไฟล์วิดีโอ+ซับในเครื่องมาเล่นได้ทันที**, **Episode Drawer พร้อมจำจุดดูค้าง** และ **Stealth v2 Anti-IDM 5 ชั้นผ่าน ECDH P-256**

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
│   └── cast-receiver.js         # สคริปต์รับสัญญาณทีวี (รองรับทั้ง HLS Stealth v2 & Direct MP4/WebM)
├── docs/                        # หน้า Live Demo บน GitHub Pages (EN/TH, Sintel MP4 + BBB HLS v7)
│   ├── index.html               # หน้าทดลองใช้งาน 3 โหมดแบบ Interactive
│   └── demo-media/              # วิดีโอตัวอย่าง CC BY 3.0 จาก Blender Foundation
├── gateway/                     # ชุดเซิร์ฟเวอร์ Key Gateway v3 พร้อม Deploy
│   ├── cloudflare-worker/       # Cloudflare Worker (Private R2 Binding, wrangler.toml)
│   └── bun-docker/              # Bun + Docker (AWS SigV4 Private Vault, Dockerfile)
├── examples/                    # ตัวอย่างโค้ดเชื่อมต่อ (HTML, ESM, React/Next.js, Gateway)
├── src/                         # ซอร์สโค้ด TypeScript (player, direct.ts, ass.ts, stealth.ts, Cast)
└── tests/                       # ชุดทดสอบอัตโนมัติด้วย Bun (player-v120 + player-v130)
```

---

## ความสามารถหลักทั้ง 7 ด้าน

### 1. เอนจินรวมทั้งลิงก์ตรง (`MP4`/`WebM`/`MKV`) & สตรีม Demuxed fMP4 HLS v7
- **ตรวจจับอัตโนมัติ & Fallback อัจฉริยะ**: เล่นไฟล์ `.mp4`, `.m4v`, `.webm`, `.mkv`, `.mov`, `.ogv`, `blob:` และ `data:video/` ผ่าน Native `<video>` รองรับ HTTP `206` Byte-Range และ retry แบบไม่ใส่ `crossorigin` อัตโนมัติหากเซิร์ฟเวอร์ปลายทางไม่มี CORS ส่วนลิงก์ที่ไม่มีนามสกุลในโหมด `source-type="auto"` หากไม่ใช่เพลย์ลิสต์ HLS จะสลับมาเล่นแบบ Direct ให้อัตโนมัติทันที
- **สลับความละเอียดสำหรับลิงก์ตรง**: ระบุหลายไฟล์ (`1080p`, `720p`, `480p`) ผ่านแท็ก `<source>`, `sources` JSON หรือ `player.setSources([...])` สลับใน **Settings → Quality** โดยจำวินาทีเดิม สถานะเล่น/พัก ความเร็ว ซับ และเสียงพากย์แยกไว้ครบ
- **เสียงหลายแทร็ก 2 รูปแบบ & Web Audio FX**: รองรับเสียงหลายแทร็กบน HLS (25+ ภาษา), **ไฟล์เสียงพากย์แยก (`audio-tracks` `.m4a`/`.aac`/`.opus`)** ซิงก์เวลาอัตโนมัติ (`drift < 0.18s`) และ native `video.audioTracks` พร้อมส่งเข้า **Boost เสียง 250%** และ **Night Mode** ตัวเดียวกัน

### 2. ซับไตเติลระดับโรงภาพยนตร์: ASS `\t(...)`, กันซ้อนทับ & Dual PGS
- **ใช้งานได้เหมือนกันทั้ง HLS และลิงก์ตรง**: โหลดจาก `metadata.json`, แท็ก `<track>`, `subtitles` JSON หรือ `player.setSubtitles([...])` รองรับ UTF-8 และไทย Windows-874
- **เอนจินแอนิเมชัน ASS/SSA เต็มรูปแบบ**: รองรับ `\t(\tags)`, `\t(accel,\tags)`, `\t(t1,t2,\tags)`, `\t(t1,t2,accel,\tags)` และการไล่ค่าหลายช่วงต่อเนื่อง พร้อมฟอนต์จาก `fonts`
- **Collision Stacking & Dual PGS**: จัดเรียงซับไม่ให้ซ้อนทับอัตโนมัติ (ไม่รบกวน `\pos`/`\move`), รองรับ **Blu-ray PGS Bitmap (`pgs.json` + PNG)**, **ซับคู่ 2 ภาษา**, **Live Sync (`G`/`H`, `±0.1s` / `±0.5s`)** และ **Style Customizer**

### 3. ระบบป้องกัน Stealth v2 Anti-IDM 5 ชั้น & Key Gateway v3 (ECDH P-256)
- **Vault แยกรายตอน (`BNKM2`)**: เล่นไฟล์พราง `.bin` คู่กับ Private `vault.bin` และจับคู่กุญแจ **ECDH P-256 (`BNKW3\x01`)** ผ่าน `POST /api/session` โดยเก็บความลับไว้ใน `WeakMap` ไม่แตะ DOM attribute
- **เสริมเกราะฝั่งไคลเอนต์**: **Closed Shadow DOM**, Anti-MSE hook guard, ล็อก `captureStream`, เมนูคลิกขวาเฉพาะตัว, ตรวจ `ev.origin` ใน `embed.html` และลายน้ำ **Forensic Watermark** แบบ Write-Once (ติดลงภาพ Screenshot ด้วย) *(สำหรับลิงก์ตรง `.mp4` แนะนำใช้คู่กับ Signed Expiring URL)*

> **หมายเหตุความปลอดภัย:** ยกเลิกโหมด `Stealth v1` (Static Master Key) แล้วตั้งแต่ `v1.1.0` กรุณาใช้ `Stealth v2 Vault` คู่กับ Key Gateway v3 (`gateway/cloudflare-worker` หรือ `gateway/bun-docker`)

### 4. แสงเรือง Ambient Glow Canvas & Standalone Theater Mode ในตัว
- **Ambient Glow อัตโนมัติ**: `<canvas>` ขนาด `32×18` คำนวณสีแบบ EMA smoothing (`0.65/0.35`) ขับแสงเรืองด้านหลังกรอบ (`ambient="on|off|event-only"`)
- **Theater Mode (`T`) ไม่ต้องเขียน CSS เพิ่ม**: ขยายเต็มความกว้างหน้าเว็บ กด `Escape` ออก หรือส่ง event แบบ cancelable (`theater-mode="auto|event-only"`)

### 5. Chromecast Custom CAF Receiver v3 & Apple AirPlay
- **รองรับทั้ง Direct MP4/WebM และ Stealth v2 บนทีวี**: แก้ MIME type (`inferMediaMimeType`) ให้ Default Receiver ถูกต้อง และส่งต่อ `sources`, `subtitles`, `audioTracks`, `skipIntro`, โลโก้ และ ECDH session ไปยัง `dist/cast-receiver.html` (`urn:x-cast:com.bunkaihls.player`)
- **Apple AirPlay & Remote Playback Fallback**: ปุ่ม AirPlay ในตัวบน Safari/iOS/macOS พร้อม Remote Playback API เป็นตัวสำรอง

### 6. โลโก้ 4 มุม, Episode Drawer & ลากไฟล์ในเครื่องมาเล่น
- **Dynamic 4-Corner Logo Overlay**: วางโลโก้ได้ที่ `top-left`, `top-right`, `bottom-left`, `bottom-right` ปรับความทึบ ขนาด ลิงก์คลิก และยกหลบแถบควบคุมอัตโนมัติ
- **Episode Drawer & Auto Up Next**: อ่าน `catalog.json` ผสมตอนแบบ HLS และ Direct MP4 ในลิสต์เดียวกันได้ พร้อมปก `poster.webp` และแถบดูค้าง
- **Local Video + Subtitle Drag-and-Drop**: ลากไฟล์ `.mp4`/`.webm`/`.mkv`/`.mov` คู่กับ `.ass`/`.srt`/`.vtt` วางเล่นในเครื่องผ่าน `blob:` ได้ทันที (`allow-file-drop="true"` เมื่อไม่ได้อยู่ในโหมด Stealth)

### 7. การสัมผัสบนมือถือ & เครื่องมือควบคุมขั้นสูง
- **ปรับแต่งสำหรับมือถือ**: แตะแสดงแถบควบคุมก่อนพัก, **แตะแช่ซ้ายย้อน 2× / แตะแช่ขวาเร่ง 2×**, Double-Tap `±10s`, ป้องกัน `AbortError` และคืนค่าหน้าจอเมื่อกด Back ออกจากเต็มจอ
- **Pro Tools**: Thumbnail Scrub Sprite (`thumbs.vtt`), **Frame Step (`,` / `.`)**, **A-B Loop (`[` / `]` / `\`)**, ปุ่ม **Skip Intro / Outro**, `MediaSession` และ **Screenshot 4K PNG (`S`)** ที่ติดซับ PGS และลายน้ำ Forensic

---

## ตารางเปรียบเทียบความสามารถ

| ความสามารถ / ฟีเจอร์ | **`bunkai-player`** | Video.js | Plyr | Vidstack | Raw `hls.js` |
|---|:---:|:---:|:---:|:---:|:---:|
| **ลิขสิทธิ์และราคา** | **ฟรี (`MIT`)** | ฟรี (`Apache-2.0`) | ฟรี (`MIT`) | ฟรี (`MIT`) | ฟรี (`Apache-2.0`) |
| **Zero-Dependency Web Component** | ✅ Closed Shadow DOM | ❌ CSS ชนเว็บได้ | ❌ CSS ชนเว็บได้ | ⚠️ พึ่งเฟรมเวิร์ก | ❌ ไม่มี UI |
| **Direct MP4/WebM/MKV + สลับความละเอียด** | ✅ `<source>` + Fallback | ⚠️ ปลั๊กอิน | ⚠️ พื้นฐาน | ✅ | ❌ HLS เท่านั้น |
| **เสียงพากย์แยกไฟล์ซิงก์อัตโนมัติ (`.m4a`)** | ✅ + Boost 250% | ❌ | ❌ | ❌ | ❌ |
| **ASS `\t()` Keyframes + Dual PGS + ฟอนต์** | ✅ ในตัว | ❌ ต่อเพิ่มเอง | ❌ | ❌ | ❌ |
| **Stealth v2 Anti-IDM + ECDH P-256** | ✅ ในตัว | ❌ | ❌ | ❌ | ❌ |
| **Ambient Glow & Theater Mode ในตัว** | ✅ ในตัว | ❌ | ❌ | ⚠️ เขียน UI เอง | ❌ |
| **Custom Cast Receiver + AirPlay** | ✅ HLS + Direct | ⚠️ มาตรฐานทั่วไป | ❌ | ⚠️ มาตรฐานทั่วไป | ❌ |
| **ลากไฟล์+ซับเล่นในเครื่อง & Episode Drawer** | ✅ ในตัว | ❌ | ❌ | ❌ | ❌ |

---

## สถาปัตยกรรมระบบ

```mermaid
flowchart TD
    Host["เว็บไซต์หลัก / ลากไฟล์ในเครื่อง<br/>&lt;script&gt; · ESM · React / Next.js · iframe embed.html"]
    Player["&lt;bunkai-player&gt; Custom Element<br/>Closed Shadow DOM · WeakMap Vault · MSE Hook Guard"]
    Router["Source Router (direct.ts)<br/>ตรวจจับอัตโนมัติ · Fallback จาก HLS · Multi-Quality &lt;source&gt;"]
    Direct["Native Direct Engine<br/>MP4 / WebM / MKV / blob: · Sidecar Audio Sync · native audioTracks"]
    Stealth["HLS + Stealth v2 Loader (stealth.ts)<br/>hls.js ABR · ECDH P-256 · BNKW3 Unwrap · รีเฟรช Token"]
    FX["ระบบเรนเดอร์และเอฟเฟกต์<br/>ass.ts (\\t() + Stack) · Dual PGS · Web Audio 250% · Ambient Canvas"]
    Cast["ส่งขึ้นหน้าจอทีวี<br/>cast-receiver.html (CAF v3) · Apple AirPlay · Remote Playback"]

    Host <--> Player
    Player --> Router
    Router --> Direct
    Router --> Stealth
    Direct --> FX
    Stealth --> FX
    Player <--> Cast
```

---

## การติดตั้งและการใช้งาน

### 1. ลิงก์ตรงหลายความละเอียด (`<source>` + `<track>` + เสียงพากย์แยกไฟล์)
```html
<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"></script>

<bunkai-player
  poster="https://cdn.example.com/sintel/poster.webp"
  video-title="Sintel — Animated Short"
  skip-intro="0,7"
  thumbnails-vtt="https://cdn.example.com/sintel/thumbs.vtt"
  audio-tracks='[{"label":"Original AAC","language":"eng","is_default":true},{"src":"https://cdn.example.com/sintel/cinema-dub.m4a","label":"Cinema Boost (M4A)","language":"cin"}]'
  logo-src="https://example.com/logo.svg"
  logo-position="top-right"
  watermark="USER-8842"
>
  <source src="https://cdn.example.com/sintel/1080p.mp4" label="1080p" data-height="1080" type="video/mp4" default />
  <source src="https://cdn.example.com/sintel/720p.mp4"  label="720p"  data-height="720"  type="video/mp4" />
  <source src="https://cdn.example.com/sintel/480p.mp4"  label="480p"  data-height="480"  type="video/mp4" />
  <track kind="subtitles" src="https://cdn.example.com/sintel/th.ass" srclang="tha" label="ไทย (ASS)" default />
  <track kind="subtitles" src="https://cdn.example.com/sintel/en.vtt" srclang="eng" label="English" />
</bunkai-player>
```

### 2. ลิงก์เดี่ยวหรือ URL ไม่มีนามสกุล (Auto-Fallback)
```html
<script src="https://cdn.jsdelivr.net/gh/yutthaphon/bunkai-player@v1.3.0/dist/bunkai-player.js"></script>

<bunkai-player
  src="https://cdn.example.com/stream?id=42"
  source-type="auto"
  allow-file-drop="true"
  accent="#06b6d4"
></bunkai-player>
```

### 3. Demuxed fMP4 HLS v7 / Stealth v2 + ECDH P-256 Key Gateway v3
```html
<!-- HLS v7 มาตรฐาน -->
<bunkai-player
  src="https://cdn.example.com/vod/ep01/master.m3u8"
  metadata="https://cdn.example.com/vod/ep01/metadata.json"
  catalog-url="https://cdn.example.com/vod/catalog.json"
></bunkai-player>

<!-- Stealth v2 + ECDH P-256 (Declarative) -->
<bunkai-player
  src="https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin"
  stream-prefix="series-ep01"
  session-endpoint="https://key-gw.example.com/api/session"
  watermark="USER-8842 · Protected Stream"
></bunkai-player>
```

```js
// Programmatic API (เก็บตั๋วในหน่วยความจำเท่านั้น ไม่แตะ DOM attribute)
await player.loadSecureStream({
  src: "https://cdn.example.com/bunkai-vod/series-ep01/manifest.bin",
  prefix: "series-ep01",
  sessionEndpoint: "https://key-gw.example.com/api/session",
  pageTicket: "signed-session-ticket",
  ticketHeader: "X-Bunkai-Ticket",
});
```

### 4. ESM Import (React / Next.js / Vue / Vite)
```ts
import { BunkaiPlayer } from "bunkai-player";

const player = BunkaiPlayer.mount("#player-root", {
  sources: [
    { src: "/videos/ep01-1080p.mp4", label: "1080p", height: 1080, is_default: true },
    { src: "/videos/ep01-720p.mp4", label: "720p", height: 720 },
  ],
  audioTracks: [
    { label: "Original", language: "jpn", is_default: true },
    { src: "/videos/ep01-th.m4a", label: "Thai Dub", language: "tha" },
  ],
  subtitles: [
    { src: "/videos/ep01-th.ass", label: "ไทย (ASS)", language: "tha", is_default: true },
  ],
  logoSrc: "/logo.svg",
  logoPosition: "top-right",
});
```
ดูตัวอย่างโค้ดเพิ่มเติมได้ที่ [`examples/react-nextjs.tsx`](./examples/react-nextjs.tsx) และ [`examples/stealth-gateway.html`](./examples/stealth-gateway.html)

### 5. `<iframe>` Standalone Embed & Key Gateway v3
```html
<iframe
  src="https://cdn.example.com/embed.html?src=https%3A%2F%2Fcdn.example.com%2Fvideo.mp4&source_type=video&skip_intro=0,7&allowed_origins=https%3A%2F%2Fyour-site.com"
  style="width:100%;aspect-ratio:16/9;border:0;border-radius:12px;background:#000"
  allow="autoplay; fullscreen; picture-in-picture"
  allowfullscreen
></iframe>
```
- **Custom Cast Receiver Web App**: โฮสต์ `dist/cast-receiver.html` + `dist/cast-receiver.js` บน HTTPS ลงทะเบียนใน Google Cast SDK Developer Console แบบ **Custom Receiver** (`urn:x-cast:com.bunkaihls.player`) แล้วใส่ `cast-app-id`
- **Key Gateway v3**: ชุดพร้อม Deploy ใน `gateway/cloudflare-worker/` (Private R2 Binding) และ `gateway/bun-docker/` (AWS SigV4 Private Vault)

---

## ตาราง Attributes

| Attribute | ตัวอย่าง | คำอธิบาย |
|---|---|---|
| `src` | `.../master.m3u8` / `.../ep01.mp4` | URL ของสตรีมหรือไฟล์วิดีโอตรง (ไม่ต้องใส่ได้ถ้ามี `<source>` หรือ `sources`) |
| `source-type` | `auto` / `hls` / `video` | เลือกโหมดเล่น (`auto` ตรวจนามสกุลและ fallback จาก HLS ให้อัตโนมัติ) |
| `sources` | JSON array | รายการความละเอียดลิงก์ตรง (`src`, `label`, `height`, `bitrate_kbps`, `type`, `is_default`) |
| `subtitles` | JSON array | รายการไฟล์ซับภายนอก (`.ass`, `.vtt`, `.srt`, `pgs.json`) |
| `audio-tracks` | JSON array | รายการไฟล์เสียงพากย์แยก (`.m4a`, `.aac`, `.opus`; ไม่ใส่ `src` คือเสียงต้นฉบับในไฟล์ภาพ) |
| `fonts` | JSON array | ฟอนต์เสริมสำหรับซับ ASS |
| `video-title` | `Sintel Trailer` | ชื่อวิดีโอโดยไม่ต้องมี `metadata.json` |
| `skip-intro` / `skip-outro` | `0,7` / `01:20,01:55` | ช่วงเวลาปุ่มข้าม (`start,end` วินาที หรือ `MM:SS`) |
| `chapters` / `thumbnails-vtt` | JSON array / URL | กำหนด Chapters และภาพพรีวิว Seekbar VTT แยกอิสระ |
| `allow-file-drop` | `true` / `false` | เปิด/ปิดการลากไฟล์วิดีโอ+ซับในเครื่องวางเล่น (ปิดอัตโนมัติในโหมด Stealth) |
| `metadata` / `poster` / `accent` | URL / URL / `#06b6d4` | พาธ `metadata.json`, ภาพปก และสีธีมหลัก |
| `start` / `autoplay` / `muted` / `fill` | `120` / `true` | วินาทีเริ่มต้น, เล่นอัตโนมัติ, ปิดเสียง, ขยายเต็มกรอบ |
| `ambient` / `theater` / `theater-mode` | `on` / `true` / `auto` | แสง Ambient Canvas (`on|off|event-only`) และ Theater Mode (`auto|event-only`) |
| `cast-app-id` / `cast-ticket` | App ID / ticket | เชื่อม Custom Google Cast CAF Receiver |
| `logo-src` / `logo-position` / `logo-opacity` / `logo-size` / `logo-href` | URL / `top-right` / `0.9` / `44` | โลโก้ 4 มุมแบบไม่ฝังลงวิดีโอ |
| `watermark` / `watermark-opacity` | `UID-8842` / `0.32` | ลายน้ำ Forensic แบบ Write-Once |
| `session-endpoint` / `stream-prefix` / `page-ticket` / `ticket-header` | Gateway config | การจับคู่กุญแจ Stealth v2 ECDH P-256 |
| `catalog-url` / `next-src` / `next-title` / `analytics-url` | URL / title | Episode Drawer, Auto Up Next และ analytics beacon |

---

## Custom Events & คีย์ลัด

| Custom Event | คำอธิบาย |
|---|---|
| `bunkai:play` / `bunkai:pause` / `bunkai:ended` / `bunkai:seeked` | สถานะการเล่นหลักพร้อม `currentTime` และ `duration` |
| `bunkai:metadata` / `bunkai:state` | ส่งเมื่อโหลดข้อมูลหรือเมื่อสถานะ UI เปลี่ยน |
| `bunkai:track` / `bunkai:quality` | เปลี่ยนแทร็กเสียง/ซับไตเติล หรือความละเอียด (ทั้ง HLS & Direct) |
| `bunkai:ambient` / `bunkai:theater` | Event แบบ cancelable สำหรับเชื่อมต่อสี Ambient RGB และ Theater Layout |
| `bunkai:episode-select` / `bunkai:next` | เลือกตอนจาก Drawer หรือสลับไปตอนถัดไป |
| `bunkai:screenshot` / `bunkai:milestone` | แคปภาพหน้าจอ PNG (`S`) และเหตุการณ์ความคืบหน้าการรับชม |

| ปุ่มคีย์บอร์ด | การทำงาน |
|---|---|
| `Space` *(แตะ / กดค้าง)* | เล่น/พัก *(แตะ)* · เร่งความเร็ว `2×` *(กดค้าง)* |
| `K` | เล่น / พัก |
| `←` / `J` และ `→` / `L` | กรอกลับ `-5s` / กรอไปข้างหน้า `+5s` |
| `G` / `H` | ปรับจังหวะซับ `-0.1s` / `+0.1s` |
| `,` / `.` | ขยับย้อน / เดินหน้าทีละเฟรม |
| `[` / `]` / `\` | ตั้งจุด A / ตั้งจุด B / ล้าง A-B Loop |
| `M` / `F` / `T` / `Z` / `S` | ปิดเสียง · เต็มจอ · Theater Mode · สลับสัดส่วน · แคปภาพ 4K PNG |
| `Escape` | ปิด Episodes Drawer → เมนู → เต็มจอ → Theater Mode |

---

## สร้างและทดสอบจากซอร์สโค้ด (Bun)

```bash
bun install
bun test              # รัน player-v120 + player-v130 tests (8 pass, 48 expect())
bun run typecheck     # tsc --noEmit
bun run build         # สร้าง dist/* และซิงก์ docs/bunkai-player.js
```

## เครดิตวิดีโอตัวอย่าง
หน้าทดลองเล่นสดบน [GitHub Pages](https://yutthaphon.github.io/bunkai-player/?lang=th) ใช้เทรลเลอร์ภาพยนตร์แอนิเมชันโอเพนซอร์ส (*Sintel* และ *Big Buck Bunny*) © **Blender Foundation** (`durian.blender.org` / `peach.blender.org`) ภายใต้สัญญาอนุญาต **Creative Commons Attribution 3.0 (CC BY 3.0)**

## ลิขสิทธิ์ (License)
MIT © 2026 Yutthaphon Inchaiya
