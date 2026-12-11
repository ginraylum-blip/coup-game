// Entry point: serves the static site from /public and routes /api/* to rooms.
import { DurableObject } from "cloudflare:workers";
export { Room } from "./room.js";

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O, so codes are easy to read aloud
const newCode = () =>
  Array.from(
    { length: 4 },
    () => LETTERS[crypto.getRandomValues(new Uint8Array(1))[0] % LETTERS.length],
  ).join("");
const room = (env, code) => env.ROOMS.get(env.ROOMS.idFromName(code));

// Per-IP limits, so nobody can script thousands of rooms or scan for room codes.
const LIMITS = { create: [6, 60_000], lookup: [40, 60_000] }; // [requests, per ms]

export class Limiter extends DurableObject {
  hits = {};
  async fetch(req) {
    const kind = new URL(req.url).searchParams.get("k");
    const [max, windowMs] = LIMITS[kind] || [30, 60_000];
    const now = Date.now();
    const recent = (this.hits[kind] || []).filter((t) => now - t < windowMs);
    if (recent.length >= max) return new Response("slow down", { status: 429 });
    recent.push(now);
    this.hits[kind] = recent;
    return new Response("ok");
  }
}

async function allowed(req, env, kind) {
  const ip = req.headers.get("CF-Connecting-IP") || "local";
  const res = await env.LIMITER.get(env.LIMITER.idFromName(ip)).fetch("https://limiter/?k=" + kind);
  return res.ok;
}
const tooMany = () => new Response("Too many requests, wait a minute and try again.", { status: 429 });

export default {
  async fetch(req, env) {
    const url = new URL(req.url);

    if (url.pathname === "/api/create" && req.method === "POST") {
      if (!(await allowed(req, env, "create"))) return tooMany();
      for (let i = 0; i < 10; i++) {
        const code = newCode();
        const res = await room(env, code).fetch("https://room/init?code=" + code);
        if (res.ok) return Response.json({ code });
      }
      return new Response("Could not find a free room code, try again.", { status: 503 });
    }

    const m = url.pathname.match(/^\/api\/room\/([A-Z]{4})\/(exists|ws)$/);
    if (m) {
      if (!(await allowed(req, env, "lookup"))) return tooMany();
      return room(env, m[1]).fetch(new Request("https://room/" + m[2], req));
    }

    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404 });
    return env.ASSETS.fetch(req);
  },
};
