// Local test server for the Garage worker code (tests only): node dev-garage-server.mjs PORT
import http from "node:http"; import { garage, sha } from "./garage.js";
const m = new Map(); const CK = { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k) };
const KEY = "b".repeat(64); const env = { CK, ENV_NAME: "sandbox", INTAKE_TOKEN_SHA256: await sha(KEY) };
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type, authorization" };
await garage(new Request("http://x/admin/passport", { method: "POST", headers: { authorization: "Bearer " + KEY }, body: JSON.stringify({ code: "GC42S-TEST01", family: "cart-gc42s", title: "Creekside 6 (TEST)", saleDate: "2026-12-01", ownerEmailHash: await sha("owner@example.com"),
  schedule: [{ id: "check", task: "Brake, steering and suspension check (TEST interval)", everyMonths: 6 }, { id: "tires", task: "Tire pressure check (TEST interval)", everyHours: 20, firstAtHours: 10 }] }) }), env, new URL("http://x/admin/passport"), CORS);
http.createServer(async (q, s) => { if (q.method === "OPTIONS") { s.writeHead(204, CORS); return s.end(); }
  let b = ""; for await (const c of q) b += c; const url = "http://localhost" + q.url;
  const r = await garage(new Request(url, { method: q.method, headers: q.headers, body: q.method === "POST" ? b : undefined }), env, new URL(url), CORS);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text()); }).listen(Number(process.argv[2] || 8799));
