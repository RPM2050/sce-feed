// Isolated TEST server for the real intake worker code (tests only; G-RPM-1221-PILOT-02): node dev-intake-server.mjs PORT
// In-memory store, ENV_NAME "pilot-test", synthetic read key. Never touches the live rpm-intake worker, its KV, the Sheet or RPM.
import http from "node:http"; import { handle } from "./worker.js";
const m = new Map(); const CK = { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k),
  list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) };
const env = { CK, ENV_NAME: "pilot-test", INTAKE_TOKEN: "pilot-" + "c".repeat(40) };
let posts = 0;
http.createServer(async (q, s) => {
  if (q.method === "OPTIONS") { s.writeHead(204, { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type, authorization" }); return s.end(); }
  if (q.url === "/_posts") { s.writeHead(200, { "content-type": "application/json" }); return s.end(JSON.stringify({ posts })); }
  let b = ""; for await (const c of q) b += c; if (q.method === "POST" && q.url.startsWith("/intake")) posts++;
  const r = await handle(new Request("https://pilot.test" + q.url, { method: q.method, headers: q.headers, body: q.method === "POST" ? b : undefined }), env);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(await r.text());
}).listen(Number(process.argv[2] || 8798));
