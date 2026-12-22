// BunkaiHLS 5-Layer Stealth Anti-IDM / Anti-Downloader Client Module
// Wire spec matches src-tauri/src/stealth.rs byte-for-byte.

const STEALTH_MASTER_KEY_STR = "BunkaiHLS_Stealth_Shield_2026_v1";
const ENC = new TextEncoder();
const DEC = new TextDecoder();
const MASTER_KEY = ENC.encode(STEALTH_MASTER_KEY_STR);
const TAG_MANIFEST = ENC.encode("MANIFEST");
const TAG_MMAC = ENC.encode("MMAC");
const TAG_KEYWRAP = ENC.encode("KEYWRAP");
const TAG_KEYMAC = ENC.encode("KEYMAC");
const TAG_SEG0 = ENC.encode("SEG0");
const TAG_SEG1 = ENC.encode("SEG1");

// FIPS 180-4 SHA-256 (synchronous, zero external deps, works offline & cross-origin)
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export function sha256(msg: Uint8Array): Uint8Array {
  const len = msg.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const paddedLen = Math.ceil((len + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg);
  padded[len] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(paddedLen - 8, bitLenHi, false);
  dv.setUint32(paddedLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const ror = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let off = 0; off < paddedLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const odv = new DataView(out.buffer);
  odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
  odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
  odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
  odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToHex(b: Uint8Array): string {
  let s = "";
  for (let i = 0; i < b.length; i++) s += b[i].toString(16).padStart(2, "0");
  return s;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function isBnkm1Manifest(text: string): boolean {
  const s = text.trimStart();
  return s.startsWith("BNKM1.") || s.startsWith("BNKM2.");
}

export function decryptManifestBnkm1(wire: string, epKeyHex?: string): string {
  const trimmed = wire.trim();
  const parts = trimmed.split(".");
  if (parts.length < 4 || (parts[0] !== "BNKM1" && parts[0] !== "BNKM2")) {
    throw new Error("Invalid BNKM1/BNKM2 manifest envelope");
  }
  const keyBytes =
    parts[0] === "BNKM2"
      ? (() => {
          if (!epKeyHex || epKeyHex.length !== 64) {
            throw new Error("Missing dynamic ep_key for BNKM2 manifest");
          }
          return hexToBytes(epKeyHex);
        })()
      : MASTER_KEY;
  const nonce8 = hexToBytes(parts[1]);
  const macHex = parts[2].toLowerCase();
  const ct = base64ToBytes(parts.slice(3).join("."));
  const expectedMac = bytesToHex(sha256(concatBytes(keyBytes, TAG_MMAC, nonce8, ct)).slice(0, 8));
  if (expectedMac !== macHex) {
    throw new Error(`${parts[0]} manifest MAC mismatch`);
  }

  const plain = new Uint8Array(ct.length);
  const ctrBuf = new Uint8Array(4);
  const ctrDv = new DataView(ctrBuf.buffer);
  for (let off = 0, counter = 0; off < ct.length; off += 32, counter++) {
    ctrDv.setUint32(0, counter, true);
    const block = sha256(concatBytes(keyBytes, TAG_MANIFEST, nonce8, ctrBuf));
    const take = Math.min(32, ct.length - off);
    for (let i = 0; i < take; i++) plain[off + i] = ct[off + i] ^ block[i];
  }
  return DEC.decode(plain);
}

export function isBnkk1Key(buf: ArrayBuffer): boolean {
  if (buf.byteLength !== 48) return false;
  const b = new Uint8Array(buf);
  return (
    b[0] === 0x42 && b[1] === 0x4e && b[2] === 0x4b && b[3] === 0x4b &&
    b[4] === 0x31 && (b[5] === 0x01 || b[5] === 0x02)
  );
}

export function unwrapKeyBnkk1(buf: ArrayBuffer, epKeyHex?: string): ArrayBuffer {
  if (!isBnkk1Key(buf)) throw new Error("Invalid BNKK1 key envelope");
  const b = new Uint8Array(buf);
  const isV2 = b[5] === 0x02;
  const keyBytes = isV2
    ? (() => {
        if (!epKeyHex || epKeyHex.length !== 64) {
          throw new Error("Missing dynamic ep_key for BNKK1 v2 key");
        }
        return hexToBytes(epKeyHex);
      })()
    : MASTER_KEY;
  const salt16 = b.slice(8, 24);
  const mask16 = sha256(concatBytes(keyBytes, TAG_KEYWRAP, salt16)).slice(0, 16);
  const cek = new Uint8Array(16);
  for (let i = 0; i < 16; i++) cek[i] = b[24 + i] ^ mask16[i];
  const expectedTag = sha256(concatBytes(keyBytes, TAG_KEYMAC, salt16, cek)).slice(0, 8);
  for (let i = 0; i < 8; i++) {
    if (b[40 + i] !== expectedTag[i]) throw new Error("BNKK1 key tag mismatch");
  }
  return cek.buffer;
}

export function isBnks1Segment(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 12) return false;
  const b = new Uint8Array(buf);
  return (
    b[0] === 0x42 && b[1] === 0x4e && b[2] === 0x4b && b[3] === 0x53 &&
    b[4] === 0x31 && (b[5] === 0x01 || b[5] === 0x02)
  );
}

export function unscrambleSegmentBnks1(buf: ArrayBuffer, epKeyHex?: string): ArrayBuffer {
  if (!isBnks1Segment(buf)) throw new Error("Invalid BNKS1 segment envelope");
  const b = new Uint8Array(buf);
  const isV2 = b[5] === 0x02;
  const keyBytes = isV2
    ? (() => {
        if (!epKeyHex || epKeyHex.length !== 64) {
          throw new Error("Missing dynamic ep_key for BNKS1 v2 segment");
        }
        return hexToBytes(epKeyHex);
      })()
    : MASTER_KEY;
  const nonce6 = b.slice(6, 12);
  const m0 = sha256(concatBytes(keyBytes, TAG_SEG0, nonce6));
  const m1 = sha256(concatBytes(keyBytes, TAG_SEG1, nonce6));
  const out = b.slice(12);
  const n = Math.min(64, out.length);
  for (let i = 0; i < n; i++) {
    out[i] ^= i < 32 ? m0[i] : m1[i - 32];
  }
  return out.buffer;
}

// Layer 4: Anti-MSE Hook Guard (locks native addSourceBuffer & appendBuffer before extensions patch them)
let mseGuardInstalled = false;
let nativeAppendRef: ((data: BufferSource) => void) | null = null;
let nativeAddBufRef: ((type: string) => SourceBuffer) | null = null;

export function installMseHookGuard(): void {
  if (mseGuardInstalled) return;
  mseGuardInstalled = true;
  if (typeof MediaSource === "undefined" || typeof SourceBuffer === "undefined") return;
  try {
    nativeAddBufRef = MediaSource.prototype.addSourceBuffer;
    nativeAppendRef = SourceBuffer.prototype.appendBuffer;
    Object.defineProperty(MediaSource.prototype, "addSourceBuffer", {
      value: nativeAddBufRef,
      writable: false,
      configurable: false,
    });
    Object.defineProperty(SourceBuffer.prototype, "appendBuffer", {
      value: nativeAppendRef,
      writable: false,
      configurable: false,
    });
  } catch {
    // Property may already be locked or non-configurable
  }
}

export function isMseTampered(): boolean {
  if (typeof SourceBuffer === "undefined") return false;
  try {
    const fn = SourceBuffer.prototype.appendBuffer;
    if (nativeAppendRef && fn !== nativeAppendRef) return true;
    const src = Function.prototype.toString.call(fn);
    return !src.includes("[native code]");
  } catch {
    return false;
  }
}

export interface StealthLoaderOptions {
  keyGateway?: string;
  streamPrefix?: string;
  authToken?: string;
  gatewayToken?: string;
  epKey?: string;
  applyAuthToUrl?: (url: string) => string;
  onStealthDetected?: (version?: 1 | 2) => void;
}

export function createBunkaiHlsLoader(
  HlsClass: any,
  getOpts: () => StealthLoaderOptions = () => ({})
): any {
  const BaseLoader = HlsClass.DefaultConfig.loader;
  return class BunkaiStealthLoader extends BaseLoader {
    load(context: any, config: any, callbacks: any) {
      const opts = getOpts();
      const rawUrl = String(context.url || "");
      const cleanPath = rawUrl.split("?")[0];

      // Preserve the original context object untouched because hls.js KeyLoader
      // indexes keyLoaderInfo by the original manifest URI (e.g. "../key.bin").
      let netUrl = rawUrl;
      // Layer 5: Redirect /key.bin fetches through Signed Key Gateway when configured
      if (opts.keyGateway && /\/key\.bin$/i.test(cleanPath)) {
        const sep = opts.keyGateway.includes("?") ? "&" : "?";
        const qp = new URLSearchParams();
        if (opts.streamPrefix) qp.set("prefix", opts.streamPrefix);
        const tok = opts.gatewayToken || opts.authToken;
        if (tok) qp.set("token", tok);
        netUrl = `${opts.keyGateway}${sep}${qp.toString()}`;
      } else if (opts.applyAuthToUrl && !/\/key\.bin$/i.test(cleanPath)) {
        netUrl = opts.applyAuthToUrl(rawUrl);
      }
      const netContext = netUrl === rawUrl ? context : { ...context, url: netUrl };

      const origOnSuccess = callbacks.onSuccess;
      const origOnError = callbacks.onError;
      const origOnTimeout = callbacks.onTimeout;
      const origOnAbort = callbacks.onAbort;
      const wrappedCallbacks = {
        ...callbacks,
        // Disable progressive partial-chunk delivery so BNKS1 header XOR unscrambles cleanly on full segment
        onProgress: undefined,
        onSuccess: (response: any, stats: any, _ctx: any, networkDetails: any) => {
          try {
            if (typeof response.data === "string" && isBnkm1Manifest(response.data)) {
              const isV2 = response.data.trimStart().startsWith("BNKM2.");
              response.data = decryptManifestBnkm1(response.data, opts.epKey);
              opts.onStealthDetected?.(isV2 ? 2 : 1);
            } else if (response.data instanceof ArrayBuffer) {
              if (isBnkk1Key(response.data)) {
                const isV2 = new Uint8Array(response.data)[5] === 0x02;
                const unwrapped = unwrapKeyBnkk1(response.data, opts.epKey);
                response.data = unwrapped;
                stats.loaded = 16;
                stats.total = 16;
                opts.onStealthDetected?.(isV2 ? 2 : 1);
              } else if (isBnks1Segment(response.data)) {
                const isV2 = new Uint8Array(response.data)[5] === 0x02;
                const unscrambled = unscrambleSegmentBnks1(response.data, opts.epKey);
                response.data = unscrambled;
                stats.loaded = unscrambled.byteLength;
                stats.total = unscrambled.byteLength;
                opts.onStealthDetected?.(isV2 ? 2 : 1);
              }
            }
            origOnSuccess(response, stats, context, networkDetails);
          } catch (err) {
            origOnError?.(
              { code: 0, text: `Stealth decode failed: ${String(err)}` },
              context,
              networkDetails,
              stats
            );
          }
        },
        ...(origOnError
          ? {
              onError: (response: any, _ctx: any, networkDetails: any, stats: any) =>
                origOnError(response, context, networkDetails, stats),
            }
          : {}),
        ...(origOnTimeout
          ? {
              onTimeout: (stats: any, _ctx: any, networkDetails: any) =>
                origOnTimeout(stats, context, networkDetails),
            }
          : {}),
        ...(origOnAbort
          ? {
              onAbort: (stats: any, _ctx: any, networkDetails: any) =>
                origOnAbort(stats, context, networkDetails),
            }
          : {}),
      };

      super.load(netContext, config, wrappedCallbacks);
    }
  };
}
