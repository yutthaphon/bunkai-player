// BunkaiHLS Production Key Gateway v3 (Cloudflare Worker)
// - Supports private R2 Bucket Binding (`R2_BUCKET`) OR authenticated `x-bunkai-internal` fetch
// - Supports ECDH P-256 `POST /api/session` sealing (`BUNKAI_SESSION_V3`, never returns plaintext ep_key)
// - Unwraps BNKK1 v2 (`0x02`) server-side and returns 115-byte `BNKW3\x01` ECDH-wrapped AES-128 key
// - Enforces Origin lock, bounded rate limiting, constant-time HMAC verification, and nonce replay cap

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  get(key: string): Promise<R2ObjectBodyLike | null>;
}

export interface Env {
  BUNKAI_S3_BASE: string;
  BUNKAI_GATEWAY_SECRET: string;
  BUNKAI_INTERNAL_R2_SECRET?: string;
  BUNKAI_ALLOWED_ORIGINS: string; // comma-separated exact origins
  BUNKAI_TICKET_HEADER?: string;
  TOKEN_TTL_SEC?: string;
  R2_BUCKET?: R2BucketLike; // private R2 binding (recommended for zero public key/vault exposure)
}

const ENC = new TextEncoder();
const RATE_BUCKETS = new Map<string, number[]>();
const NONCE_USES = new Map<string, { uses: number; exp: number }>();

function checkRate(bucket: string, ip: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (RATE_BUCKETS.size > 4000) {
    for (const [k, list] of RATE_BUCKETS) {
      const fresh = list.filter((t) => now - t < windowMs);
      if (fresh.length === 0) RATE_BUCKETS.delete(k);
      else RATE_BUCKETS.set(k, fresh);
    }
  }
  const key = `${bucket}:${ip}`;
  const list = (RATE_BUCKETS.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    RATE_BUCKETS.set(key, list);
    return false;
  }
  list.push(now);
  RATE_BUCKETS.set(key, list);
  return true;
}

function consumeNonce(nonce: string, maxUses: number, expSec: number): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (NONCE_USES.size > 4000) {
    for (const [k, v] of NONCE_USES) if (v.exp < nowSec) NONCE_USES.delete(k);
  }
  const cur = NONCE_USES.get(nonce) || { uses: 0, exp: expSec };
  if (cur.uses >= maxUses) return false;
  cur.uses += 1;
  NONCE_USES.set(nonce, cur);
  return true;
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlToBytes(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of parts) { out.set(p, pos); pos += p.length; }
  return out;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", ENC.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, ENC.encode(msg)));
}

function matchOrigin(req: Request, allowRaw: string): string | null {
  const raw = req.headers.get("Origin") || req.headers.get("Referer") || "";
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const origin = `${u.protocol}//${u.host}`;
    const list = allowRaw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
    return list.includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

async function fetchPrivateObject(env: Env, key: string): Promise<ArrayBuffer | null> {
  if (env.R2_BUCKET) {
    const obj = await env.R2_BUCKET.get(key);
    return obj ? obj.arrayBuffer() : null;
  }
  const s3Base = env.BUNKAI_S3_BASE.replace(/\/+$/, "");
  const headers: Record<string, string> = {};
  if (env.BUNKAI_INTERNAL_R2_SECRET) headers["x-bunkai-internal"] = env.BUNKAI_INTERNAL_R2_SECRET;
  const r = await fetch(`${s3Base}/${key}`, { headers, cf: { cacheTtl: 0 } } as RequestInit);
  return r.ok ? r.arrayBuffer() : null;
}

async function unsealVault(buf: ArrayBuffer, gatewaySecret: string): Promise<string | null> {
  if (buf.byteLength !== 64) return null;
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.slice(0, 6)) !== "BNKV2\x01") return null;
  const salt16 = b.slice(8, 24);
  const gwHash = await sha256(ENC.encode(gatewaySecret));
  const mask = await sha256(concatBytes(gwHash, ENC.encode("VAULTWRAP"), salt16));
  const epSecret = new Uint8Array(32);
  for (let i = 0; i < 32; i++) epSecret[i] = b[24 + i] ^ mask[i];
  const mac = (await sha256(concatBytes(gwHash, ENC.encode("VAULTMAC"), salt16, epSecret))).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[56 + i] !== mac[i]) return null;
  return toHex(epSecret);
}

async function unwrapBnkk2(buf: ArrayBuffer, epKeyHex?: string): Promise<Uint8Array | null> {
  if (buf.byteLength !== 48) return null;
  const b = new Uint8Array(buf);
  if (String.fromCharCode(...b.slice(0, 5)) !== "BNKK1" || b[5] !== 0x02) return null;
  if (!epKeyHex || epKeyHex.length !== 64) return null;
  const keyBytes = hexToBytes(epKeyHex);
  const salt16 = b.slice(8, 24);
  const mask16 = (await sha256(concatBytes(keyBytes, ENC.encode("KEYWRAP"), salt16))).slice(0, 16);
  const cek = new Uint8Array(16);
  for (let i = 0; i < 16; i++) cek[i] = b[24 + i] ^ mask16[i];
  const tag = (await sha256(concatBytes(keyBytes, ENC.encode("KEYMAC"), salt16, cek))).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[40 + i] !== tag[i]) return null;
  return cek;
}

async function sealForClient(clientPubB64: string, prefix: string, infoTag: string, pt: Uint8Array) {
  const srv = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const cliKey = await crypto.subtle.importKey("raw", b64urlToBytes(clientPubB64), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: cliKey }, srv.privateKey, 256));
  const keyMat = await sha256(concatBytes(shared, ENC.encode(`${infoTag}:${prefix}`)));
  shared.fill(0);
  const aes = await crypto.subtle.importKey("raw", keyMat, { name: "AES-GCM" }, false, ["encrypt"]);
  keyMat.fill(0);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, pt));
  const srvPub = new Uint8Array(await crypto.subtle.exportKey("raw", srv.publicKey));
  return { srvPub, iv, ct };
}

function jsonResp(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const ttl = Number(env.TOKEN_TTL_SEC || "90") || 90;
    const ticketHeader = (env.BUNKAI_TICKET_HEADER || "X-Bunkai-Ticket").trim();
    const origin = matchOrigin(req, env.BUNKAI_ALLOWED_ORIGINS);
    const ip = req.headers.get("CF-Connecting-IP") || "unknown";

    if (req.method === "OPTIONS") {
      if (!origin) return new Response("Forbidden", { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": `Content-Type, Authorization, X-Bunkai-Pub, ${ticketHeader}`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (!origin) {
      return jsonResp({ error: "Forbidden: Domain Locked" }, 403, null);
    }

    if (url.pathname === "/api/session") {
      if (req.method !== "POST") {
        return jsonResp({ error: "Use POST ECDH session handshake" }, 403, origin);
      }
      if (!checkRate("sess", ip, 25, 60_000)) {
        return jsonResp({ error: "Too many requests" }, 429, origin);
      }
      const bodyIn = (await req.json().catch(() => ({}))) as { prefix?: string; client_pub?: string };
      const prefix = String(bodyIn.prefix || "").replace(/^\/+|\/+$/g, "");
      const clientPub = String(bodyIn.client_pub || "");
      if (!prefix || prefix.includes("..") || !clientPub) {
        return jsonResp({ error: "Invalid handshake payload" }, 400, origin);
      }
      const exp = Math.floor(Date.now() / 1000) + ttl;
      const nonce = toHex(crypto.getRandomValues(new Uint8Array(8)));
      const pubThumb = toHex((await sha256(b64urlToBytes(clientPub))).slice(0, 8));
      const uaHash = toHex((await sha256(ENC.encode(req.headers.get("User-Agent") || ""))).slice(0, 8));
      const sig = await hmacHex(env.BUNKAI_GATEWAY_SECRET, `${prefix}:${exp}:${nonce}:${ip}:${uaHash}:${pubThumb}`);

      let epKey: string | undefined;
      const vBuf = await fetchPrivateObject(env, `${prefix}/vault.bin`);
      if (vBuf) epKey = (await unsealVault(vBuf, env.BUNKAI_GATEWAY_SECRET)) || undefined;
      const sealed = await sealForClient(clientPub, prefix, "BUNKAI_SESSION_V3", ENC.encode(JSON.stringify({ ep_key: epKey })));

      return jsonResp(
        {
          v: 3,
          server_pub: bytesToB64url(sealed.srvPub),
          iv: bytesToB64url(sealed.iv),
          sealed: bytesToB64url(sealed.ct),
          token: `${exp}.${nonce}.${sig}`,
          expires_in: ttl,
          key_gateway: `${url.origin}/api/key`,
        },
        200,
        origin
      );
    }

    if (url.pathname === "/api/key") {
      if (!checkRate("key", ip, 40, 60_000)) {
        return new Response("Too many requests", { status: 429, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      }
      const prefix = (url.searchParams.get("prefix") || "").replace(/^\/+|\/+$/g, "");
      const token = url.searchParams.get("token") || "";
      const clientPub = url.searchParams.get("pub") || req.headers.get("X-Bunkai-Pub") || "";
      const parts = token.split(".");
      const exp = Number(parts[0]);
      if (!prefix || prefix.includes("..") || parts.length !== 3 || !clientPub || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
        return new Response("Forbidden: Expired or invalid token", { status: 403, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      }
      const nonce = parts[1];
      const pubThumb = toHex((await sha256(b64urlToBytes(clientPub))).slice(0, 8));
      const uaHash = toHex((await sha256(ENC.encode(req.headers.get("User-Agent") || ""))).slice(0, 8));
      const expected = await hmacHex(env.BUNKAI_GATEWAY_SECRET, `${prefix}:${exp}:${nonce}:${ip}:${uaHash}:${pubThumb}`);
      if (!timingSafeEqualStr(parts[2], expected) || !consumeNonce(nonce, 6, exp)) {
        return new Response("Forbidden: Invalid signature or replay", { status: 403, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      }

      const kBuf = await fetchPrivateObject(env, `${prefix}/key.bin`);
      if (!kBuf) return new Response("Key not found", { status: 404, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      const vBuf = await fetchPrivateObject(env, `${prefix}/vault.bin`);
      const epKey = vBuf ? (await unsealVault(vBuf, env.BUNKAI_GATEWAY_SECRET)) || undefined : undefined;
      const cek = await unwrapBnkk2(kBuf, epKey);
      if (!cek) return new Response("Key unwrap failed (Stealth v2 vault required)", { status: 500, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      const sealed = await sealForClient(clientPub, prefix, "BUNKAI_CEK_V3", cek);
      cek.fill(0);
      const out = concatBytes(ENC.encode("BNKW3\x01"), sealed.srvPub, sealed.iv, sealed.ct);
      return new Response(out, {
        status: 200,
        headers: { "Content-Type": "application/octet-stream", "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
      });
    }

    return new Response("Not found", { status: 404, headers: { "Access-Control-Allow-Origin": origin } });
  },
};
