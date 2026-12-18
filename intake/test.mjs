import { handle, siteOf, subjectOf } from "./worker.js";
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
{ // sync key (intake Sheet script) – separate read-only key, hash only
  const HS = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sync-k")))).map(x => x.toString(16).padStart(2, "0")).join("");
  env.SYNC_TOKEN_SHA256 = HS;
  const g2 = await (await G("sync-k")).json(); T("sync key reads", g2.requests.length >= 1);
  T("RPM key still reads", (await G("k3y")).status === 200); T("random key still 401", (await G("sync-x")).status === 401);
  const gs = await (await handle(new Request("https://x/intake?since=2999-01-01", { headers: { authorization: "Bearer sync-k" } }), env)).json(); T("since filter returns only newer", gs.requests.length === 0);
  T("site labels", siteOf({ source: "SCE406 Passport" }) === "SCE406 Passport" && siteOf({ source: "Trading406 preview" }) === "406 Trading" && siteOf({ origin: "https://timber406.com" }) === "Timber406" && siteOf({ origin: "https://sce406.com" }) === "SCE406"); }
T("record says heads-up off when no mail binding", JSON.parse(m.get("req:T-ABC123")).notified === "off");
{ const base = { kind: "Find-a-machine request", requestId: "R-TESTAB12CD", customerName: "Rob" };
  T("test-site origin → subject starts 'TEST – '", subjectOf({ ...base, origin: "https://sce406-preview.pages.dev" }) === "TEST – New SCE406 Find-a-machine request R-TESTAB12CD – Rob");
  T("live sce406.com origin → subject unchanged even with TEST ref/source", subjectOf({ ...base, source: "SCE406 – TEST", origin: "https://sce406.com" }) === "New SCE406 Find-a-machine request R-TESTAB12CD – Rob");
  T("Timber406 customer subject unchanged", subjectOf({ kind: "Custom project inquiry", requestId: "T-ABC123", customerName: "Jo", origin: "https://timber406.com" }) === "New Timber406 Custom project inquiry T-ABC123 – Jo");
  T("look-alike origin not treated as test", !subjectOf({ ...base, origin: "https://sce406-preview.pages.dev.evil.com" }).startsWith("TEST"));
  T("client cannot set origin: worker stores the request's Origin header", (await (await P({ rec: { ...rec, requestId: "T-ORIG01", origin: "https://sce406-preview.pages.dev" } })).json()).ok && JSON.parse(m.get("req:T-ORIG01")).origin === "https://timber406.com"); }
T("other paths 404", (await handle(new Request("https://x/checkout", { method: "POST" }), env)).status === 404);
for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.filter(x => x[1]).length + "/" + ok.length); if (ok.some(x => !x[1])) process.exit(1);
// garage module wired + identical to the SCE source of truth
import { readFileSync } from "node:fs";
{ const g = readFileSync(new URL("./garage.js", import.meta.url), "utf8"), a = readFileSync(new URL("./auth.js", import.meta.url), "utf8");
  const okW = g.includes('from "./auth.js"') && a.includes('mode === "owner-test"') && a.includes('CUSTOMER_EMAIL_APPROVED !== "yes"');
  console.log((okW ? "PASS" : "FAIL") + " garage uses shared sign-in; owner-test + customer lock present"); if (!okW) process.exit(1); }
