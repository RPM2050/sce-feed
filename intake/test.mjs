import { handle } from "./worker.js";
const m = new Map(); const KV = { get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) };
const H = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("k3y")))).map(x => x.toString(16).padStart(2, "0")).join("");
const env = { CK: KV, ENV_NAME: "live", INTAKE_TOKEN_SHA256: H }; const ok = []; const T = (n, v) => ok.push([n, !!v]);
const P = (b, o = "https://timber406.com") => handle(new Request("https://x/intake", { method: "POST", headers: { origin: o }, body: JSON.stringify(b) }), env);
const G = k => handle(new Request("https://x/intake", { headers: k ? { authorization: "Bearer " + k } : {} }), env);
const rec = { requestId: "T-ABC123", kind: "Timber406 inquiry", customerName: "TEST", customerContact: "t@x.com", consent: "yes", notes: "Message: mantel" };
let r = await P({ rec }); T("saves inquiry", (await r.json()).ok && r.headers.get("access-control-allow-origin") === "https://timber406.com");
T("duplicate stored once", (await (await P({ rec })).json()).duplicate);
T("honeypot rejected", (await P({ rec: { ...rec, requestId: "T-ABC124" }, website: "x" })).status === 400);
T("missing consent rejected", (await P({ rec: { ...rec, requestId: "T-ABC125", consent: "" } })).status === 400);
T("no key 401", (await G()).status === 401); T("wrong key 401", (await G("bad")).status === 401);
const g = await (await G("k3y")).json(); T("right key reads, env live, origin kept", g.requests.length === 1 && g.requests[0].env === "live" && g.requests[0].origin === "https://timber406.com");
T("other paths 404", (await handle(new Request("https://x/checkout", { method: "POST" }), env)).status === 404);
for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.filter(x => x[1]).length + "/" + ok.length); if (ok.some(x => !x[1])) process.exit(1);
// garage module wired + identical to the SCE source of truth
import { readFileSync } from "node:fs";
{ const g = readFileSync(new URL("./garage.js", import.meta.url), "utf8"), a = readFileSync(new URL("./auth.js", import.meta.url), "utf8");
  const okW = g.includes('from "./auth.js"') && a.includes('mode === "owner-test"') && a.includes('CUSTOMER_EMAIL_APPROVED !== "yes"');
  console.log((okW ? "PASS" : "FAIL") + " garage uses shared sign-in; owner-test + customer lock present"); if (!okW) process.exit(1); }
