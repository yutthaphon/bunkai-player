// BunkaiHLS Production Key Gateway (Bun Standalone / Docker)
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const PORT = Number(process.env.PORT || 8787);
const S3_BASE = (process.env.BUNKAI_S3_BASE || "").replace(/\/+$/, "");
const SECRET = process.env.BUNKAI_GATEWAY_SECRET || "";
if (!S3_BASE) throw new Error("BUNKAI_S3_BASE is required");
if (!SECRET) throw new Error("BUNKAI_GATEWAY_SECRET is required");

const ALLOWED_ORIGINS: string[] = (process.env.BUNKAI_ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
const TTL_SEC = Number(process.env.TOKEN_TTL_SEC || 120);

const sha256 = (b: Uint8Array) => new Uint8Array(createHash("sha256").update(b).digest());
const cat = (...p: Uint8Array[]) => {
  const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
  let i = 0;
  for (const x of p) { o.set(x, i); i += x.length; }
  return o;
};
const sign = (prefix: string, exp: number) =>
  createHmac("sha256", SECRET).update(`${prefix}:${exp}`).digest("hex");

function verify(prefix: string, token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const exp = Number(parts[0]);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const a = Buffer.from(parts[1], "utf8");
  const b = Buffer.from(sign(prefix, exp), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function unsealVault(buf: ArrayBuffer): string | null {
  if (buf.byteLength !== 64) return null;
  const b = new Uint8Array(buf);
  if (b[0] !== 0x42 || b[1] !== 0x4e || b[2] !== 0x4b || b[3] !== 0x56 || b[4] !== 0x32 || b[5] !== 0x01) {
    return null;
  }
  const salt16 = b.slice(8, 24);
  const gw = sha256(Buffer.from(SECRET, "utf8"));
  const mask = sha256(cat(gw, Buffer.from("VAULTWRAP"), salt16));
  const ep = new Uint8Array(32);
  for (let i = 0; i < 32; i++) ep[i] = b[24 + i] ^ mask[i];
  const mac = sha256(cat(gw, Buffer.from("VAULTMAC"), salt16, ep)).slice(0, 8);
  for (let i = 0; i < 8; i++) if (b[56 + i] !== mac[i]) return null;
  return Buffer.from(ep).toString("hex");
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

Bun.serve({
  hostname: "0.0.0.0",
  port: PORT,
  async fetch(req) {
    const url = new URL(req.url);
    const origin = matchOrigin(req);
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
      return new Response("Forbidden: Domain Locked", { status: 403, headers: { "Cache-Control": "no-store" } });
    }
    const prefix = (url.searchParams.get("prefix") || "").replace(/^\/+|\/+$/g, "");
    if (!prefix || prefix.includes("..")) return new Response("Invalid prefix", { status: 400 });

    if (url.pathname === "/api/session") {
      const exp = Math.floor(Date.now() / 1000) + TTL_SEC;
      const body: Record<string, unknown> = {
        token: `${exp}.${sign(prefix, exp)}`,
        expires_in: TTL_SEC,
        key_gateway: `${url.origin}/api/key`,
      };
      try {
        const vr = await fetch(`${S3_BASE}/${prefix}/vault.bin`, { cache: "no-store" });
        if (vr.ok) {
          const ep = unsealVault(await vr.arrayBuffer());
          if (ep) body.ep_key = ep;
        }
      } catch {
        // v1 stream without vault.bin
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
      if (!verify(prefix, url.searchParams.get("token") || "")) {
        return new Response("Forbidden: Invalid token", {
          status: 403,
          headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
        });
      }
      const kr = await fetch(`${S3_BASE}/${prefix}/key.bin`);
      if (!kr.ok) {
        return new Response("Key not found", {
          status: kr.status,
          headers: { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store" },
        });
      }
      return new Response(await kr.arrayBuffer(), {
        headers: {
          "Content-Type": "application/octet-stream",
          "Access-Control-Allow-Origin": origin,
          "Cache-Control": "no-store",
        },
      });
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(`BunkaiHLS Key Gateway listening on :${PORT}`);
