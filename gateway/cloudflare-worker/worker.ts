// BunkaiHLS Production Key Gateway (Cloudflare Worker)
// Supports BNKV2 per-episode dynamic vault unsealing + Domain Lock + HMAC-SHA256 120s tokens.

export interface Env {
  BUNKAI_S3_BASE: string;
  BUNKAI_GATEWAY_SECRET: string;
  BUNKAI_ALLOWED_ORIGINS: string; // comma-separated exact origins
  TOKEN_TTL_SEC?: string;
}

const ENC = new TextEncoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    ENC.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  return toHex(await crypto.subtle.sign("HMAC", key, ENC.encode(msg)));
}

function matchOrigin(req: Request, allowRaw: string): string | null {
  const raw = req.headers.get("Origin") || req.headers.get("Referer") || "";
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const origin = `${u.protocol}//${u.host}`;
    const list = allowRaw
      .split(",")
      .map((s) => s.trim().replace(/\/+$/, ""))
      .filter(Boolean);
    return list.includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

async function unsealVault(buf: ArrayBuffer, gatewaySecret: string): Promise<string | null> {
  if (buf.byteLength !== 64) return null;
  const b = new Uint8Array(buf);
  const magic = String.fromCharCode(...b.slice(0, 6));
  if (magic !== "BNKV2\x01") return null;
  const salt16 = b.slice(8, 24);
  const gwHash = await sha256(ENC.encode(gatewaySecret));
  const mask = await sha256(concatBytes(gwHash, ENC.encode("VAULTWRAP"), salt16));
  const epSecret = new Uint8Array(32);
  for (let i = 0; i < 32; i++) epSecret[i] = b[24 + i] ^ mask[i];
  const mac = (await sha256(concatBytes(gwHash, ENC.encode("VAULTMAC"), salt16, epSecret))).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[56 + i] !== mac[i]) return null;
  return toHex(epSecret);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const s3Base = env.BUNKAI_S3_BASE.replace(/\/+$/, "");
    const ttl = Number(env.TOKEN_TTL_SEC || "120") || 120;
    const origin = matchOrigin(req, env.BUNKAI_ALLOWED_ORIGINS);

    if (req.method === "OPTIONS") {
      if (!origin) return new Response("Forbidden", { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Cache-Control": "no-store",
        },
      });
    }

    if (!origin) {
      return new Response(JSON.stringify({ error: "Forbidden: Domain Locked" }), {
        status: 403,
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      });
    }

    const prefix = (url.searchParams.get("prefix") || "").replace(/^\/+|\/+$/g, "");
    if (!prefix || prefix.includes("..")) {
      return new Response(JSON.stringify({ error: "Invalid prefix" }), { status: 400 });
    }

    if (url.pathname === "/api/session") {
      const exp = Math.floor(Date.now() / 1000) + ttl;
      const sig = await hmacHex(env.BUNKAI_GATEWAY_SECRET, `${prefix}:${exp}`);
      const body: Record<string, unknown> = {
        token: `${exp}.${sig}`,
        expires_in: ttl,
        key_gateway: `${url.origin}/api/key`,
      };
      const vr = await fetch(`${s3Base}/${prefix}/vault.bin`, { cf: { cacheTtl: 0 } } as RequestInit);
      if (vr.ok) {
        const epKey = await unsealVault(await vr.arrayBuffer(), env.BUNKAI_GATEWAY_SECRET);
        if (epKey) body.ep_key = epKey;
      }
      return new Response(JSON.stringify(body), {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Access-Control-Allow-Origin": origin,
          "Cache-Control": "no-store",
        },
      });
    }

    if (url.pathname === "/api/key") {
      const token = url.searchParams.get("token") || "";
      const parts = token.split(".");
      const exp = Number(parts[0]);
      if (parts.length !== 2 || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
        return new Response("Forbidden: Expired token", {
          status: 403,
          headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
        });
      }
      const expected = await hmacHex(env.BUNKAI_GATEWAY_SECRET, `${prefix}:${exp}`);
      if (parts[1] !== expected) {
        return new Response("Forbidden: Invalid signature", {
          status: 403,
          headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
        });
      }
      const kr = await fetch(`${s3Base}/${prefix}/key.bin`);
      if (!kr.ok) {
        return new Response("Key not found", {
          status: kr.status,
          headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
        });
      }
      return new Response(await kr.arrayBuffer(), {
        status: 200,
        headers: {
          "Content-Type": "application/octet-stream",
          "Access-Control-Allow-Origin": origin,
          "Cache-Control": "no-store",
        },
      });
    }

    return new Response("Not found", { status: 404 });
  },
};
