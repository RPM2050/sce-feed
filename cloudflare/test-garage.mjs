// Garage (sandbox) tests: node test-garage.mjs
import { garage, recommend, sha } from "./garage.js";
const KV = () => { const m = new Map(); return { m, get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k), list: async ({ prefix }) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })) }) }; };
const KEY = "a".repeat(64);
const env = { CK: KV(), ENV_NAME: "sandbox", INTAKE_TOKEN_SHA256: await sha(KEY) };
const CORS = { "access-control-allow-origin": "*" };
const call = async (path, { method = "GET", body, token, ip = "1.1.1.1" } = {}) => { const h = { "cf-connecting-ip": ip }; if (token) h.authorization = "Bearer " + token;
  const r = await garage(new Request("https://w.example" + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, new URL("https://w.example" + path), CORS); return [r.status, await r.json()]; };
const ok = []; const T = (n, v, x) => ok.push([n + (v ? "" : " :: " + JSON.stringify(x ?? "")), v]);
// recommendations (pure)
const sch = [{ id: "oil", task: "Change engine oil", everyHours: 50, firstAtHours: 10 }, { id: "insp", task: "Brake check", everyMonths: 6 }, { id: "x", task: "Hours only", everyHours: 100 }];
let R = recommend(sch, "2026-01-01", [{ date: "2026-02-01", hours: 12 }], new Date("2026-08-01"));
T("rec: first service due at 10 h when machine shows 12 h", R.items.find(i => i.id === "oil").status === "due", R);
T("rec: 6-month check overdue after 7 months", R.items.find(i => i.id === "insp").status === "due");
T("rec: 100 h item fine at 12 h", R.items.find(i => i.id === "x").status === "ok");
R = recommend(sch, "2026-01-01", [{ date: "2026-02-01", hours: 12, done: ["oil"] }, { date: "2026-03-01", hours: 58 }], new Date("2026-03-02"));
T("rec: after oil done at 12 h, next at 62 h → 'soon' at 58 h", R.items.find(i => i.id === "oil").status === "soon" && /62 h/.test(R.items.find(i => i.id === "oil").why), R.items);
T("rec: due items listed first", R.items[0].status !== "ok");
T("rec: hours now = highest reading", R.hoursNow === 58);
// admin seed
let [s, b] = await call("/admin/passport", { method: "POST", body: { code: "GC42S-TEST01" } });
T("seed without key → 401", s === 401);
const owner = "Owner@Example.com";
[s, b] = await call("/admin/passport", { method: "POST", token: KEY, body: { code: "GC42S-TEST01", family: "cart-gc42s", title: "Creekside 6 (TEST)", saleDate: "2026-12-01", ownerEmailHash: await sha("owner@example.com"), schedule: sch } });
T("seed with RPM key → ok", s === 200 && b.ok, b);
const stored = env.CK.m.get("pp:GC42S-TEST01"); T("no plain email stored in passport record", !/example\.com/i.test(stored));
// sign-in
[s, b] = await call("/garage/me"); T("no session → 401", s === 401);
[s, b] = await call("/garage/start", { method: "POST", body: { email: "not-an-email" } }); T("bad email → 400", s === 400);
[s, b] = await call("/garage/start", { method: "POST", body: { email: owner, website: "spam" } }); T("honeypot → 400", s === 400);
[s, b] = await call("/garage/start", { method: "POST", body: { email: owner } }); const code = b.sandboxCode;
T("sandbox start → code shown + marked sandbox", s === 200 && /^\d{6}$/.test(code) && /SANDBOX/.test(b.note), b);
T("code stored only as a hash", ![...env.CK.m.values()].some(v => String(v).includes('"' + code + '"')) && ![...env.CK.m.keys()].some(k => k.includes("example")));
[s, b] = await call("/garage/verify", { method: "POST", body: { email: owner, code: code === "123456" ? "654321" : "123456" } }); T("wrong code → 401 with tries left", s === 401 && b.left === 4, b);
[s, b] = await call("/garage/verify", { method: "POST", body: { email: owner, code } }); const tok = b.token;
T("right code → 64-hex session token", s === 200 && /^[0-9a-f]{64}$/.test(tok), b);
[s, b] = await call("/garage/verify", { method: "POST", body: { email: owner, code } }); T("code works once only", s === 401);
// register + recommendations
[s, b] = await call("/garage/register", { method: "POST", token: tok, body: { passport: "ZZ-NOPE1", consent: "yes" } }); T("unknown passport → 404", s === 404);
[s, b] = await call("/garage/register", { method: "POST", token: tok, body: { passport: "GC42S-TEST01", name: "TEST Owner" } }); T("consent required", s === 400);
[s, b] = await call("/garage/register", { method: "POST", token: tok, body: { passport: "gc42s-test01", name: "TEST Owner", consent: "yes" } });
T("buyer email matches → confirmed owner", s === 200 && b.status === "confirmed", b);
T("RPM gets one registration request (no email in it)", [...env.CK.m.entries()].filter(([k]) => k.startsWith("req:R-G")).length === 1 && ![...env.CK.m.entries()].some(([k, v]) => k.startsWith("req:") && /example/i.test(v)));
[s, b] = await call("/garage/me", { token: tok }); T("my machines lists it", b.machines && b.machines[0].code === "GC42S-TEST01" && b.machines[0].status === "confirmed", b);
[s, b] = await call("/garage/log", { method: "POST", token: tok, body: { passport: "GC42S-TEST01", hours: 12, date: "2026-12-10" } }); T("log hours", s === 200);
[s, b] = await call("/garage/log", { method: "POST", token: tok, body: { passport: "GC42S-TEST01", hours: 5 } }); T("hours can't go backwards", s === 400);
[s, b] = await call("/garage/machine/GC42S-TEST01", { token: tok }); T("machine view: recommendations from sale date + hours", s === 200 && b.rec && b.rec.hoursNow === 12 && b.rec.items.find(i => i.id === "oil").status === "due", b);
// another person
[s, b] = await call("/garage/start", { method: "POST", body: { email: "stranger@example.org" } }); const c2 = b.sandboxCode;
[s, b] = await call("/garage/verify", { method: "POST", body: { email: "stranger@example.org", code: c2 } }); const tok2 = b.token;
[s, b] = await call("/garage/machine/GC42S-TEST01", { token: tok2 }); T("stranger can't see owner's history", s === 403);
[s, b] = await call("/garage/register", { method: "POST", token: tok2, body: { passport: "GC42S-TEST01", name: "X", consent: "yes" } }); T("stranger's claim stays pending", b.status === "pending");
[s, b] = await call("/garage/machine/GC42S-TEST01", { token: tok2 }); T("pending claim: no history shown", s === 200 && b.status === "pending" && !b.history, b);
[s, b] = await call("/garage/log", { method: "POST", token: tok2, body: { passport: "GC42S-TEST01", hours: 99 } }); T("pending claim can't log", s === 403);
// sign out + rate limit + live mode
[s, b] = await call("/garage/signout", { method: "POST", token: tok2 }); [s, b] = await call("/garage/me", { token: tok2 }); T("signed out → 401", s === 401);
let last; for (let i = 0; i < 6; i++) last = await call("/garage/start", { method: "POST", body: { email: "flood@example.org" }, ip: "9.9.9." + i }); T("5 codes per email per hour", last[0] === 429);
env.ENV_NAME = "live"; [s, b] = await call("/garage/start", { method: "POST", body: { email: "x@example.org" } }); T("live: never shows a code; email sending off until approved", s === 503 && !b.sandboxCode);
const fail = ok.filter(x => !x[1]); for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.length - fail.length + "/" + ok.length); process.exit(fail.length ? 1 : 0);
