// Shared RPM sign-in tests: node test-auth.mjs
import { authRoutes, makeAuth, sha, BRANDS, loginEmail } from "./auth.js";
const KV = () => { const m = new Map(); return { m, get: async k => m.get(k) ?? null, put: async (k, v) => m.set(k, v), delete: async k => m.delete(k) }; };
const kv = KV(); const env = { ENV_NAME: "sandbox" }; const CORS = {};
const call = async (path, { method = "GET", body, token, ip = "1.1.1.1" } = {}) => { const h = { "cf-connecting-ip": ip }; if (token) h.authorization = "Bearer " + token;
  const r = await authRoutes(new Request("https://w.example" + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env, new URL("https://w.example" + path), CORS, kv);
  return r ? [r.status, await r.json()] : [0, null]; };
const ok = []; const T = (n, v, x) => ok.push([n + (v ? "" : " :: " + JSON.stringify(x ?? "")), v]);
const signIn = async (brand, email, scopes, ip) => { let [, b] = await call("/auth/" + brand + "/start", { method: "POST", body: { email }, ip }); [, b] = await call("/auth/" + brand + "/verify", { method: "POST", body: { email, code: b.sandboxCode, scopes } }); return b.token; };

T("three brands registered", ["sce406", "timber406", "trading406"].every(b => BRANDS[b]));
let [s, b] = await call("/auth/nope/start", { method: "POST", body: { email: "a@b.co" } }); T("unknown site → 404", s === 404);
[s, b] = await call("/elsewhere"); T("non-auth path is ignored (null)", s === 0);
const tS = await signIn("sce406", "Pat@Example.com", ["garage", "admin"], "2.2.2.1");
const tT = await signIn("timber406", "pat@example.com", ["projects"], "2.2.2.2");
T("same person signs in at two brands", /^[0-9a-f]{64}$/.test(tS || "") && /^[0-9a-f]{64}$/.test(tT || ""));
const subS = await sha("sce406:pat@example.com"), subT = await sha("timber406:pat@example.com");
T("customer IDs differ per brand (records can't be joined across sites)", subS !== subT && kv.m.has("a:sce406:acct:" + subS) && kv.m.has("a:timber406:acct:" + subT));
T("every key is brand-prefixed; no plain email stored", [...kv.m.keys()].every(k => /^a:(sce406|timber406|trading406):/.test(k)) && ![...kv.m.entries()].some(([k, v]) => /example\.com/i.test(k + v)));
[s, b] = await call("/auth/sce406/me", { token: tT }); T("Timber406 session refused at SCE406", s === 401);
[s, b] = await call("/auth/timber406/me", { token: tS }); T("SCE406 session refused at Timber406", s === 401);
[s, b] = await call("/auth/sce406/me", { token: tS }); T("scopes limited to the brand's list ('admin' dropped)", s === 200 && b.scopes.join() === "garage", b);
const A = makeAuth(env, kv, "sce406"); const rq = t => new Request("https://w", { headers: { authorization: "Bearer " + t } });
T("scope check: garage yes, orders no", !!(await A.session(rq(tS), "garage")) && !(await A.session(rq(tS), "orders")));
T("browser never receives the email hash", !JSON.stringify(b).includes(await sha("pat@example.com")));
// marketing separate
T("marketing defaults to no", b.marketing === false);
[s, b] = await call("/auth/sce406/marketing", { method: "POST", token: tS, body: { optIn: true } }); [s, b] = await call("/auth/sce406/me", { token: tS });
T("marketing opt-in recorded separately with date", b.marketing === true && JSON.parse(kv.m.get("a:sce406:mkt:" + subS)).at);
[s, b] = await call("/auth/timber406/me", { token: tT }); T("opt-in at SCE406 doesn't opt in at Timber406", b.marketing === false);
// sign out everywhere
const tS2 = await signIn("sce406", "pat@example.com", ["garage"], "2.2.2.3");
[s, b] = await call("/auth/sce406/signout-all", { method: "POST", token: tS2 });
const [a1] = await call("/auth/sce406/me", { token: tS }), [a2] = await call("/auth/sce406/me", { token: tS2 }), [a3] = await call("/auth/timber406/me", { token: tT });
T("sign out everywhere ends all SCE406 sessions, not Timber406's", s === 200 && a1 === 401 && a2 === 401 && a3 === 200);
// email content
const m = loginEmail("timber406", "123456"); T("brand-specific login email, no links or promotions", /Timber406 sign-in code/.test(m.subject) && !/https?:/.test(m.text) && /never send promotions/.test(m.text));
// live delivery locks
const sent = []; const fakeFetch = async (url, o) => { sent.push({ url, o }); return { ok: true, status: 200 }; };
Object.assign(env, { ENV_NAME: "live", AUTH_EMAIL_MODE: "customers", AUTH_PROVIDER: "resend", RESEND_API_KEY: "test-key-not-real", __fetch: fakeFetch });
[s, b] = await call("/auth/sce406/start", { method: "POST", body: { email: "cust@example.org" }, ip: "3.3.3.1" });
T("customers mode WITHOUT Rob's approval flag: nothing sent", s === 503 && sent.length === 0 && !b.sandboxCode, b);
env.CUSTOMER_EMAIL_APPROVED = "yes";
[s, b] = await call("/auth/sce406/start", { method: "POST", body: { email: "cust@example.org" }, ip: "3.3.3.2" });
const p = sent[0] && JSON.parse(sent[0].o.body);
T("approved + provider: one email via provider, from login@mail.sce406.com, code not in reply", s === 200 && b.sent && !b.sandboxCode && sent.length === 1 && /login@mail\.sce406\.com/.test(p.from) && p.to[0] === "cust@example.org", p);
env.__fetch = async () => ({ ok: false, status: 500 });
[s, b] = await call("/auth/sce406/start", { method: "POST", body: { email: "cust2@example.org" }, ip: "3.3.3.3" });
T("provider failure → 502, code discarded, error logged", s === 502 && !kv.m.has("a:sce406:code:" + await sha("sce406:cust2@example.org")) && [...kv.m.keys()].some(k => k.startsWith("a:sce406:mailerr:")));
env.AUTH_EMAIL_MODE = "off"; [s, b] = await call("/auth/trading406/start", { method: "POST", body: { email: "x@example.org" }, ip: "3.3.3.4" }); T("mode off: refused", s === 503);
// owner-test through Resend: Rob's address only, real brand sender
{ const got = []; Object.assign(env, { AUTH_EMAIL_MODE: "owner-test", AUTH_PROVIDER: "resend", RESEND_API_KEY: "test-key-not-real", MAIL_TO: "Rob@Example.net", CUSTOMER_EMAIL_APPROVED: undefined, __fetch: async (u, o) => { got.push(JSON.parse(o.body)); return { ok: true, status: 200 }; } });
  let [s1] = await call("/auth/sce406/start", { method: "POST", body: { email: "customer@example.org" }, ip: "4.4.4.1" });
  T("owner-test + Resend: customer address refused, nothing sent", s1 === 403 && got.length === 0);
  let [s2, b2] = await call("/auth/sce406/start", { method: "POST", body: { email: "rob@example.net" }, ip: "4.4.4.2" });
  T("owner-test + Resend: Rob gets one email from login@mail.sce406.com via Resend", s2 === 200 && got.length === 1 && got[0].to[0] === "rob@example.net" && /login@mail\.sce406\.com/.test(got[0].from) && !b2.sandboxCode, got);
  delete env.RESEND_API_KEY; env.MAIL = undefined; let [s3] = await call("/auth/sce406/start", { method: "POST", body: { email: "rob@example.net" }, ip: "4.4.4.3" });
  T("owner-test without key or binding: refused, nothing sent", s3 === 403 && got.length === 1); }
const fail = ok.filter(x => !x[1]); for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.length - fail.length + "/" + ok.length); process.exit(fail.length ? 1 : 0);
