// BunkaiHLS Production Key Gateway v3 (Bun Standalone / Docker)
// - ECDH P-256 `POST /api/session` sealing (`BUNKAI_SESSION_V3`, never returns plaintext ep_key)
// - Server-side BNKK1 v2 (`0x02`) unwrap -> 115-byte `BNKW3\x01` ECDH-wrapped AES-128 key
// - Supports Private S3/R2/MinIO Vault via AWS SigV4 OR authenticated `x-bunkai-internal` fetch
// - Bounded rate limiter, TRUST_PROXY IP handling, constant-time HMAC verification, nonce replay cap

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT || 8787);
const S3_BASE = (process.env.BUNKAI_S3_BASE || "").replace(/\/+$/, "");
const SECRET = process.env.BUNKAI_GATEWAY_SECRET || "";
const INTERNAL_R2_SECRET = process.env.BUNKAI_INTERNAL_R2_SECRET || "";
const TICKET_HEADER = (process.env.BUNKAI_TICKET_HEADER || "X-Bunkai-Ticket").trim();
const TRUST_PROXY = process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true";

// Optional AWS SigV4 private vault bucket config (recommended for SeaweedFS / MinIO / R2 / S3)
const VAULT_ENDPOINT = (process.env.BUNKAI_VAULT_S3_ENDPOINT || "").replace(/\/+$/, "");
const VAULT_BUCKET = (process.env.BUNKAI_VAULT_BUCKET || "").trim();
const VAULT_REGION = (process.env.BUNKAI_VAULT_REGION || "auto").trim();
const VAULT_ACCESS_KEY = (process.env.BUNKAI_VAULT_ACCESS_KEY || "").trim();
const VAULT_SECRET_KEY = (process.env.BUNKAI_VAULT_SECRET_KEY || "").trim();
const VAULT_PATH_STYLE = process.env.BUNKAI_VAULT_PATH_STYLE !== "false";

if (!S3_BASE && !VAULT_BUCKET) throw new Error("BUNKAI_S3_BASE or BUNKAI_VAULT_BUCKET is required");
if (!SECRET) throw new Error("BUNKAI_GATEWAY_SECRET is required");

const ALLOWED_ORIGINS: string[] = (process.env.BUNKAI_ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const TTL_SEC = Number(process.env.TOKEN_TTL_SEC || 90);

const ENC = new TextEncoder();
const RATE_BUCKETS = new Map<string, number[]>();
const NONCE_USES = new Map<string, { uses: number; exp: number }>();

const sha256 = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const sha256Hex = (s: string | Uint8Array) => createHash("sha256").update(s).digest("hex");
const hmacBuf = (key: string | Buffer, msg: string) => createHmac("sha256", key).update(msg).digest();
const cat = (...p: Uint8Array[]) => {
  const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) { o.set(x, i); i += x.length; }
  return o;
};
const b64urlToBytes = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));
const bytesToB64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");
const signBound = (prefix: string, exp: number, nonce: string, ip: string, uaHash: string, pubThumb: string) =>
  createHmac("sha256", SECRET).update(`${prefix}:${exp}:${nonce}:${ip}:${uaHash}:${pubThumb}`).digest("hex");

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
  if (list.length >= limit) { RATE_BUCKETS.set(key, list); return false; }
  list.push(now);
  RATE_BUCKETS.set(key, list);
  return true;
}

function consumeNonce(nonce: string, maxUses: number, expSec: number): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  if (NONCE_USES.size > 4000) for (const [k, v] of NONCE_USES) if (v.exp < nowSec) NONCE_USES.delete(k);
  const cur = NONCE_USES.get(nonce) || { uses: 0, exp: expSec };
  if (cur.uses >= maxUses) return false;
  cur.uses += 1;
  NONCE_USES.set(nonce, cur);
  return true;
}

function unsealVault(buf: ArrayBuffer): string | null {
  if (buf.byteLength !== 64) return null;
  const b = new Uint8Array(buf);
  if (b[0] !== 0x42 || b[1] !== 0x4e || b[2] !== 0x4b || b[3] !== 0x56 || b[4] !== 0x32 || b[5] !== 0x01) return null;
  const salt16 = b.slice(8, 24);
  const gw = sha256(Buffer.from(SECRET, "utf8"));
  const mask = sha256(cat(gw, Buffer.from("VAULTWRAP"), salt16));
  const ep = new Uint8Array(32);
  for (let i = 0; i < 32; i++) ep[i] = b[24 + i] ^ mask[i];
  const mac = sha256(cat(gw, Buffer.from("VAULTMAC"), salt16, ep)).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[56 + i] !== mac[i]) return null;
  return Buffer.from(ep).toString("hex");
}

function unwrapBnkk2(buf: ArrayBuffer, epKeyHex?: string): Uint8Array | null {
  if (buf.byteLength !== 48) return null;
  const b = new Uint8Array(buf);
  if (b[0] !== 0x42 || b[1] !== 0x4e || b[2] !== 0x4b || b[3] !== 0x4b || b[4] !== 0x31 || b[5] !== 0x02) return null;
  if (!epKeyHex || epKeyHex.length !== 64) return null;
  const keyBytes = Buffer.from(epKeyHex, "hex");
  const salt16 = b.slice(8, 24);
  const mask16 = sha256(cat(keyBytes, Buffer.from("KEYWRAP"), salt16)).slice(0, 16);
  const cek = new Uint8Array(16);
  for (let i = 0; i < 16; i++) cek[i] = b[24 + i] ^ mask16[i];
  const tag = sha256(cat(keyBytes, Buffer.from("KEYMAC"), salt16, cek)).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[40 + i] !== tag[i]) return null;
  return cek;
}

async function sealForClient(clientPubB64: string, prefix: string, infoTag: string, pt: Uint8Array) {
  const srv = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const cliKey = await crypto.subtle.importKey("raw", b64urlToBytes(clientPubB64), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: cliKey }, srv.privateKey, 256));
  const keyMat = sha256(cat(shared, ENC.encode(`${infoTag}:${prefix}`)));
  shared.fill(0);
  const aes = await crypto.subtle.importKey("raw", keyMat, { name: "AES-GCM" }, false, ["encrypt"]);
  keyMat.fill(0);
  const iv = randomBytes(12);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, aes, pt));
  const srvPub = new Uint8Array(await crypto.subtle.exportKey("raw", srv.publicKey));
  return { srvPub, iv, ct };
}

function sigv4EncodePath(p: string): string {
  return p.split("/").map((seg) => encodeURIComponent(seg).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)).join("/");
}

async function fetchPrivateObject(key: string): Promise<ArrayBuffer | null> {
  if (VAULT_BUCKET && VAULT_ACCESS_KEY && VAULT_SECRET_KEY) {
    const ep = VAULT_ENDPOINT || `https://s3.${VAULT_REGION}.amazonaws.com`;
    const base = new URL(ep);
    const encKey = sigv4EncodePath(key.replace(/^\/+/, ""));
    const url = VAULT_PATH_STYLE
      ? `${base.protocol}//${base.host}/${VAULT_BUCKET}/${encKey}`
      : `${base.protocol}//${VAULT_BUCKET}.${base.host}/${encKey}`;
    const u = new URL(url);
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex("");
    const canonical = `GET\n${u.pathname}\n\nhost:${u.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n\nhost;x-amz-content-sha256;x-amz-date\n${payloadHash}`;
    const scope = `${dateStamp}/${VAULT_REGION}/s3/aws4_request`;
    const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha256Hex(canonical)}`;
    const kDate = hmacBuf(`AWS4${VAULT_SECRET_KEY}`, dateStamp);
    const kRegion = hmacBuf(kDate, VAULT_REGION);
    const kService = hmacBuf(kRegion, "s3");
    const kSigning = hmacBuf(kService, "aws4_request");
    const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");
    const r = await fetch(url, {
      headers: {
        "x-amz-date": amzDate,
        "x-amz-content-sha256": payloadHash,
        Authorization: `AWS4-HMAC-SHA256 Credential=${VAULT_ACCESS_KEY}/${scope}, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=${signature}`,
      },
      cache: "no-store",
    });
    return r.ok ? r.arrayBuffer() : null;
  }
  const headers: Record<string, string> = INTERNAL_R2_SECRET ? { "x-bunkai-internal": INTERNAL_R2_SECRET } : {};
  const r = await fetch(`${S3_BASE}/${key}`, { headers, cache: "no-store" });
  return r.ok ? r.arrayBuffer() : null;
}

function matchOrigin(req: Request): string | null {
  const raw = req.headers.get("origin") || req.headers.get("referer") || "";
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const o = `${u.protocol}//${u.host}`;
    return ALLOWED_ORIGINS.includes(o) ? o : null;
  } catch {
    return null;
  }
}

function getClientIp(req: Request, srv: { requestIP?: (r: Request) => { address: string } | null }): string {
  if (TRUST_PROXY) {
    const cf = req.headers.get("cf-connecting-ip");
    if (cf) return cf.trim();
    const xff = req.headers.get("x-forwarded-for");
    if (xff) return xff.split(",")[0].trim();
  }
  return srv.requestIP?.(req)?.address || "unknown";
}

function jsonResp(body: unknown, status: number, origin: string | null): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(req, server) {
    const url = new URL(req.url);
    const origin = matchOrigin(req);
    const ip = getClientIp(req, server);

    if (req.method === "OPTIONS") {
      if (!origin) return new Response("Forbidden", { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": `Content-Type, Authorization, X-Bunkai-Pub, ${TICKET_HEADER}`,
          "Cache-Control": "no-store",
        },
      });
    }
    if (!origin) {
      return jsonResp({ error: "Forbidden: Domain Locked" }, 403, null);
    }

    if (url.pathname === "/api/session") {
      if (req.method !== "POST") return jsonResp({ error: "Use POST ECDH session handshake" }, 403, origin);
      if (!checkRate("sess", ip, 25, 60_000)) return jsonResp({ error: "Too many requests" }, 429, origin);
      const bodyIn = (await req.json().catch(() => ({}))) as { prefix?: string; client_pub?: string };
      const prefix = String(bodyIn.prefix || "").replace(/^\/+|\/+$/g, "");
      const clientPub = String(bodyIn.client_pub || "");
      if (!prefix || prefix.includes("..") || !clientPub) return jsonResp({ error: "Invalid handshake payload" }, 400, origin);
      const exp = Math.floor(Date.now() / 1000) + TTL_SEC;
      const nonce = randomBytes(8).toString("hex");
      const pubThumb = Buffer.from(sha256(b64urlToBytes(clientPub))).subarray(0, 8).toString("hex");
      const uaHash = Buffer.from(sha256(ENC.encode(req.headers.get("user-agent") || ""))).subarray(0, 8).toString("hex");
      const sig = signBound(prefix, exp, nonce, ip, uaHash, pubThumb);

      const vBuf = await fetchPrivateObject(`${prefix}/vault.bin`).catch(() => null);
      const epKey = vBuf ? unsealVault(vBuf) || undefined : undefined;
      const sealed = await sealForClient(clientPub, prefix, "BUNKAI_SESSION_V3", ENC.encode(JSON.stringify({ ep_key: epKey })));

      return jsonResp(
        {
          v: 3,
          server_pub: bytesToB64url(sealed.srvPub),
          iv: bytesToB64url(sealed.iv),
          sealed: bytesToB64url(sealed.ct),
          token: `${exp}.${nonce}.${sig}`,
          expires_in: TTL_SEC,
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
      const clientPub = url.searchParams.get("pub") || req.headers.get("x-bunkai-pub") || "";
      const parts = token.split(".");
      const exp = Number(parts[0]);
      if (!prefix || prefix.includes("..") || parts.length !== 3 || !clientPub || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
        return new Response("Forbidden: Invalid token", { status: 403, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      }
      const nonce = parts[1];
      const pubThumb = Buffer.from(sha256(b64urlToBytes(clientPub))).subarray(0, 8).toString("hex");
      const uaHash = Buffer.from(sha256(ENC.encode(req.headers.get("user-agent") || ""))).subarray(0, 8).toString("hex");
      const expected = Buffer.from(signBound(prefix, exp, nonce, ip, uaHash, pubThumb), "utf8");
      const actual = Buffer.from(parts[2], "utf8");
      if (expected.length !== actual.length || !timingSafeEqual(expected, actual) || !consumeNonce(nonce, 6, exp)) {
        return new Response("Forbidden: Invalid signature or replay", { status: 403, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      }
      const kBuf = await fetchPrivateObject(`${prefix}/key.bin`);
      if (!kBuf) return new Response("Key not found", { status: 404, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      const vBuf = await fetchPrivateObject(`${prefix}/vault.bin`).catch(() => null);
      const epKey = vBuf ? unsealVault(vBuf) || undefined : undefined;
      const cek = unwrapBnkk2(kBuf, epKey);
      if (!cek) return new Response("Key unwrap failed (Stealth v2 vault required)", { status: 500, headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" } });
      const sealed = await sealForClient(clientPub, prefix, "BUNKAI_CEK_V3", cek);
      cek.fill(0);
      return new Response(cat(ENC.encode("BNKW3\x01"), sealed.srvPub, sealed.iv, sealed.ct), {
        headers: { "Content-Type": "application/octet-stream", "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
      });
    }
    return new Response("Not found", { status: 404, headers: { "Access-Control-Allow-Origin": origin } });
  },
});

console.log(`BunkaiHLS Key Gateway v3 listening on :${PORT}`);
