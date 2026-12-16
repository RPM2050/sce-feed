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
// --- security: expiry, lockout, session expiry, marketing separate ---
env.ENV_NAME = "sandbox";
[s, b] = await call("/garage/start", { method: "POST", body: { email: "exp@example.org" }, ip: "7.7.7.1" }); const ce = b.sandboxCode;
const ek = "a:sce406:code:" + await sha("sce406:exp@example.org"); const rec = JSON.parse(env.CK.m.get(ek)); rec.exp = Date.now() - 1; env.CK.m.set(ek, JSON.stringify(rec));
[s, b] = await call("/garage/verify", { method: "POST", body: { email: "exp@example.org", code: ce } }); T("expired code refused (10-minute limit)", s === 401 && b.reason === "expired");
[s, b] = await call("/garage/start", { method: "POST", body: { email: "lock@example.org" }, ip: "7.7.7.2" }); const cl = b.sandboxCode;
for (let i = 0; i < 5; i++) await call("/garage/verify", { method: "POST", body: { email: "lock@example.org", code: cl === "111111" ? "222222" : "111111" } });
[s, b] = await call("/garage/verify", { method: "POST", body: { email: "lock@example.org", code: cl } }); T("after 5 wrong tries even the right code is refused", s === 401);
[s, b] = await call("/garage/start", { method: "POST", body: { email: owner }, ip: "7.7.7.3" }); [s, b] = await call("/garage/verify", { method: "POST", body: { email: owner, code: b.sandboxCode } }); const tok3 = b.token;
const sk = "a:sce406:sess:" + await sha(tok3); const sv = JSON.parse(env.CK.m.get(sk)); sv.exp = Date.now() - 1; env.CK.m.set(sk, JSON.stringify(sv));
[s, b] = await call("/garage/me", { token: tok3 }); T("expired session refused", s === 401);
const regs = [...env.CK.m.entries()].filter(([k]) => k.startsWith("req:R-G")).map(([, v]) => JSON.parse(v)); T("marketing opt-in is separate and defaults to no", regs.length && regs.every(r => r.marketingOptIn === "no"));
// --- live owner-test mode (email locked to the owner's own address) ---
const sent = []; class FakeMsg { constructor(f, t, r) { this.f = f; this.t = t; this.r = r; } }
Object.assign(env, { ENV_NAME: "live", GARAGE_EMAIL_MODE: "owner-test", MAIL_TO: "Rob.Test@Example.com", LOGIN_FROM: "garage@timber406.com", __EmailMessage: FakeMsg, MAIL: { send: async m => sent.push(m) } });
[s, b] = await call("/garage/start", { method: "POST", body: { email: "someone.else@example.org" }, ip: "8.8.8.1" });
T("owner-test: any other address refused, nothing sent", s === 403 && sent.length === 0 && !env.CK.m.get("a:sce406:code:" + await sha("sce406:someone.else@example.org")));
[s, b] = await call("/garage/start", { method: "POST", body: { email: "rob.test@example.com" }, ip: "8.8.8.2" });
T("owner-test: owner gets ONE email, code NOT returned to the browser", s === 200 && b.sent && !b.sandboxCode && sent.length === 1 && sent[0].t === "rob.test@example.com");
const body = sent[0].r, mcode = (body.match(/\n\s{4}(\d{6})\r/) || [])[1];
T("login email: code, 10-minute expiry, ignore-if-not-you, no links or promotions", /^\d{6}$/.test(mcode || "") && /expires in 10 minutes/.test(body) && /ignore this email/.test(body) && !/https?:\/\//.test(body) && /never send promotions/.test(body) && /Subject: Your SCE406 Garage sign-in code/.test(body));
[s, b] = await call("/garage/verify", { method: "POST", body: { email: "rob.test@example.com", code: mcode } }); T("owner signs in with the emailed code", s === 200 && /^[0-9a-f]{64}$/.test(b.token || ""));
env.GARAGE_EMAIL_MODE = "off"; [s, b] = await call("/garage/start", { method: "POST", body: { email: "rob.test@example.com" }, ip: "8.8.8.3" }); T("mode off: nothing sent", s === 503 && sent.length === 1);
// account controls: marketing separate, sign out everywhere
{ env.ENV_NAME = "sandbox"; delete env.GARAGE_EMAIL_MODE;
  let [, a] = await call("/garage/start", { method: "POST", body: { email: "acct@example.org" }, ip: "6.6.6.1" }); let [, v] = await call("/garage/verify", { method: "POST", body: { email: "acct@example.org", code: a.sandboxCode } }); const t1 = v.token;
  [, a] = await call("/garage/start", { method: "POST", body: { email: "acct@example.org" }, ip: "6.6.6.2" }); [, v] = await call("/garage/verify", { method: "POST", body: { email: "acct@example.org", code: a.sandboxCode } }); const t2 = v.token;
  let [s1, m1] = await call("/garage/account", { token: t1 }); T("account: marketing off by default", s1 === 200 && m1.marketing === false);
  await call("/garage/marketing", { method: "POST", token: t1, body: { optIn: true } }); let [, m2] = await call("/garage/account", { token: t2 }); T("account: opt-in saved (seen from 2nd device)", m2.marketing === true);
  await call("/garage/marketing", { method: "POST", token: t1, body: { optIn: false } }); let [, m3] = await call("/garage/account", { token: t1 }); T("account: opt-out works", m3.marketing === false);
  let [so] = await call("/garage/signout-all", { method: "POST", token: t1 }); let [x1] = await call("/garage/me", { token: t1 }), [x2] = await call("/garage/me", { token: t2 });
  T("sign out on all devices ends both sessions", so === 200 && x1 === 401 && x2 === 401); }
const fail = ok.filter(x => !x[1]); for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.length - fail.length + "/" + ok.length); process.exit(fail.length ? 1 : 0);
