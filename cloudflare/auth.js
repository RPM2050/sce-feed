// RPM shared customer sign-in (Rob Dec 16 01:11: "a reusable customer authentication system that can eventually support all
// RPM business websites while keeping customer records and permissions appropriately separated").
//
// One module, many brands. Each brand is a separate tenant:
//  * Customer IDs are per brand: sub = sha256("<brand>:" + email). The same person at SCE406 and Timber406 gets two unrelated IDs,
//    so one site's records can't be read or joined from another site. Only RPM (holding the plain email) could link them.
//  * Every KV key is prefixed a:<brand>: – codes, sessions, accounts, consents, rate limits.
//  * A session belongs to one brand and carries scopes (e.g. "garage"). A Timber406 session is refused by SCE406 routes.
//  * Login emails are transactional only. Marketing consent is a separate record, never sent from the login address.
// Sign-in = email + 6-digit one-time code: stored only as a hash, 10-minute expiry, 5 tries, one use. Sessions 30 days,
// token stored only as a hash; "sign out everywhere" revokes every session of that account at that brand.
// Email delivery (env.AUTH_EMAIL_MODE): "off" (default) | "owner-test" (only env.MAIL_TO via the locked send_email binding) |
// "customers" – only when env.CUSTOMER_EMAIL_APPROVED === "yes" (Rob's approval) AND a provider is configured
// (env.AUTH_PROVIDER = "resend" with secret RESEND_API_KEY, or "cloudflare" with the SEND_EMAIL binding). Sandbox shows the code.

const enc = s => new TextEncoder().encode(s);
export const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc(String(s))))].map(b => b.toString(16).padStart(2, "0")).join("");
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
export const normEmail = e => String(e || "").trim().toLowerCase();
export const okEmail = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
const DAY = 86400000;

// Brand registry. "from" is the production login sender per brand (needs that domain verified with the provider).
export const BRANDS = {
  sce406:     { name: "SCE406",              product: "SCE406 Garage",  from: "login@mail.sce406.com",     footer: "Sweeney Creek Equipment · Florence, Montana · 406-646-6225", scopes: ["garage", "orders"] },
  timber406:  { name: "Timber406",           product: "Timber406",      from: "login@mail.timber406.com",  footer: "Timber406 · Florence, Montana", scopes: ["projects"] },
  trading406: { name: "406 Trading Company", product: "406 Trading",    from: "login@mail.trading406.com", footer: "406 Trading Company · Florence, Montana", scopes: ["orders"] },
};

export function loginEmail(brand, code) {
  const B = BRANDS[brand];
  return { subject: "Your " + B.product + " sign-in code", text: ["Your " + B.product + " sign-in code is:", "", "    " + code, "",
    "It works once and expires in 10 minutes.",
    "If you didn't ask to sign in, ignore this email – nobody can get in without this code.",
    B.name + " will never ask you for this code by phone or text.", "", B.footer,
    "(This is a sign-in email only. We never send promotions from this address.)"].join("\r\n") };
}

// One provider call, used by owner-test (Rob only) and customers mode. Resend = sending-only key stored as a Worker SECRET
// (RESEND_API_KEY) – never in the repo, the Hub, a log or chat.
async function viaProvider(env, brand, to, m) {
  const B = BRANDS[brand];
  if (env.AUTH_PROVIDER === "cloudflare" && env.SEND_EMAIL) { await env.SEND_EMAIL.send({ to: [{ email: to }], from: { email: B.from, name: B.product }, subject: m.subject, text: m.text }); return true; }
  if (env.AUTH_PROVIDER === "resend" && env.RESEND_API_KEY) {
    const r = await (env.__fetch || fetch)("https://api.resend.com/emails", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ from: B.product + " <" + B.from + ">", to: [to], subject: m.subject, text: m.text, headers: { "Auto-Submitted": "auto-generated" } }) });
    if (!r.ok) throw new Error("provider " + r.status); return true;
  }
  return false;   // no provider configured
}

export async function deliver(env, brand, to, code) {
  const mode = env.AUTH_EMAIL_MODE || env.GARAGE_EMAIL_MODE || "off", m = loginEmail(brand, code);
  if (mode === "owner-test") {
    // Only Rob's own address, whatever the provider. With the Resend key installed the email comes from the brand's real
    // login sender (login@sce406.com) through Resend; without it, the locked Cloudflare binding (interim sender).
    if (!env.MAIL_TO || to !== normEmail(env.MAIL_TO)) return { ok: false, status: 403, reason: "not open yet" };
    if (await viaProvider(env, brand, to, m)) return { ok: true, via: env.AUTH_PROVIDER };
    if (!env.MAIL) return { ok: false, status: 403, reason: "not open yet" };
    const { EmailMessage } = env.__EmailMessage ? { EmailMessage: env.__EmailMessage } : await import("cloudflare:email");
    const from = env.LOGIN_FROM || env.MAIL_FROM, id = "<" + rnd(12) + "@" + from.split("@")[1] + ">";
    const raw = ["From: " + BRANDS[brand].product + " <" + from + ">", "To: <" + to + ">", "Subject: " + m.subject, "Message-ID: " + id,
      "Date: " + new Date().toUTCString(), "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "Auto-Submitted: auto-generated", "", m.text].join("\r\n");
    await env.MAIL.send(new EmailMessage(from, to, raw)); return { ok: true, via: "cloudflare-binding" };
  }
  if (mode === "customers") {
    if (env.CUSTOMER_EMAIL_APPROVED !== "yes") return { ok: false, status: 503, reason: "not open yet" };   // second lock: Rob's approval flag
    if (await viaProvider(env, brand, to, m)) return { ok: true, via: env.AUTH_PROVIDER };
    return { ok: false, status: 503, reason: "not open yet" };
  }
  return { ok: false, status: 503, reason: "not open yet" };
}

export function makeAuth(env, kv, brand) {
  if (!BRANDS[brand]) throw new Error("unknown brand");
  const P = "a:" + brand + ":", sandbox = (env.ENV_NAME || "sandbox") === "sandbox";
  const sub = email => sha(brand + ":" + email);
  const limit = async (key, max) => { const k = P + "rl:" + key + ":" + new Date().toISOString().slice(0, 13); const n = Number(await kv.get(k) || 0);
    if (n >= max) return false; await kv.put(k, String(n + 1), { expirationTtl: 3700 }); return true; };
  return {
    brand, sandbox,
    async start(email, ip) {
      email = normEmail(email); if (!okEmail(email)) return { ok: false, status: 400, reason: "email" };
      const s = await sub(email);
      if (!await limit("ip:" + ip, 20) || !await limit("e:" + s, 5)) return { ok: false, status: 429, reason: "slow down" };
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      await kv.put(P + "code:" + s, JSON.stringify({ h: await sha(s + ":" + code), exp: Date.now() + 10 * 60000, tries: 0 }), { expirationTtl: 900 });
      if (sandbox) return { ok: true, sandboxCode: code, note: "SANDBOX: no email is sent – the code is shown here for testing only." };
      let r; try { r = await deliver(env, brand, email, code); }
      catch (e) { await kv.delete(P + "code:" + s); await kv.put(P + "mailerr:" + Date.now(), String(e).slice(0, 300), { expirationTtl: 7 * 86400 }); return { ok: false, status: 502, reason: "email failed" }; }
      if (!r.ok) { await kv.delete(P + "code:" + s); return r; }
      return { ok: true, sent: true };
    },
    async verify(email, code, scopes) {
      email = normEmail(email); code = String(code || "").replace(/\D/g, "");
      if (!okEmail(email) || code.length !== 6) return { ok: false, status: 400, reason: "bad request" };
      const s = await sub(email), raw = await kv.get(P + "code:" + s); if (!raw) return { ok: false, status: 401, reason: "expired" };
      const c = JSON.parse(raw);
      if (c.exp < Date.now() || c.tries >= 5) { await kv.delete(P + "code:" + s); return { ok: false, status: 401, reason: "expired" }; }
      if (c.h !== await sha(s + ":" + code)) { c.tries++; await kv.put(P + "code:" + s, JSON.stringify(c), { expirationTtl: 900 }); return { ok: false, status: 401, reason: "wrong code", left: 5 - c.tries }; }
      await kv.delete(P + "code:" + s);
      const allowed = (scopes || []).filter(x => BRANDS[brand].scopes.includes(x));
      const token = rnd(32), th = await sha(token);
      // eh = plain email hash, kept server-side only, so RPM-seeded ownership (sha256(email)) can be matched. Never returned to the browser.
      await kv.put(P + "sess:" + th, JSON.stringify({ brand, sub: s, eh: await sha(email), scopes: allowed, exp: Date.now() + 30 * DAY }), { expirationTtl: 30 * 86400 });
      const list = JSON.parse(await kv.get(P + "sl:" + s) || "[]").filter(Boolean); list.push(th); await kv.put(P + "sl:" + s, JSON.stringify(list.slice(-10)));
      const acct = JSON.parse(await kv.get(P + "acct:" + s) || "null") || { created: new Date().toISOString() };
      acct.lastSignIn = new Date().toISOString(); await kv.put(P + "acct:" + s, JSON.stringify(acct));
      return { ok: true, token, sandbox };
    },
    async session(req, scope) {
      const t = (req.headers.get("authorization") || "").replace(/^Bearer /, ""); if (!/^[0-9a-f]{64}$/.test(t)) return null;
      const raw = await kv.get(P + "sess:" + await sha(t)); if (!raw) return null;
      const o = JSON.parse(raw); if (o.brand !== brand || !(o.exp > Date.now())) return null;
      if (scope && !(o.scopes || []).includes(scope)) return null;
      return o;
    },
    async signout(req) { const t = (req.headers.get("authorization") || "").replace(/^Bearer /, ""); if (/^[0-9a-f]{64}$/.test(t)) await kv.delete(P + "sess:" + await sha(t)); return { ok: true }; },
    async signoutAll(req) {
      const o = await this.session(req); if (!o) return { ok: false, status: 401, reason: "sign in" };
      for (const th of JSON.parse(await kv.get(P + "sl:" + o.sub) || "[]")) await kv.delete(P + "sess:" + th);
      await kv.delete(P + "sl:" + o.sub); return { ok: true };
    },
    // Marketing is a separate, explicit, dated consent – never implied by signing in.
    async setMarketing(o, yes, source) { await kv.put(P + "mkt:" + o.sub, JSON.stringify({ optIn: !!yes, at: new Date().toISOString(), source: String(source || "").slice(0, 40) })); return { ok: true }; },
    async getMarketing(o) { return JSON.parse(await kv.get(P + "mkt:" + o.sub) || '{"optIn":false}'); },
  };
}

// Generic routes: /auth/<brand>/start | verify | signout | signout-all | me | marketing
export async function authRoutes(req, env, u, CORS, kv) {
  const m = u.pathname.match(/^\/auth\/([a-z0-9]+)\/(start|verify|signout|signout-all|me|marketing)$/); if (!m) return null;
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
  if (!BRANDS[m[1]]) return J({ ok: false, reason: "unknown site" }, 404);
  const A = makeAuth(env, kv, m[1]), ip = req.headers.get("cf-connecting-ip") || "x";
  const body = async () => { try { return await req.json(); } catch (e) { return {}; } };
  const out = r => J(Object.fromEntries(Object.entries(r).filter(([k]) => k !== "status")), r.status || 200);
  if (req.method === "POST" && m[2] === "start") { const b = await body(); if (b.website) return J({ ok: false, reason: "email" }, 400); return out(await A.start(b.email, ip)); }
  if (req.method === "POST" && m[2] === "verify") { const b = await body(); return out(await A.verify(b.email, b.code, b.scopes)); }
  if (req.method === "POST" && m[2] === "signout") return out(await A.signout(req));
  if (req.method === "POST" && m[2] === "signout-all") return out(await A.signoutAll(req));
  const o = await A.session(req); if (!o) return J({ ok: false, reason: "sign in" }, 401);
  if (req.method === "GET" && m[2] === "me") return J({ ok: true, brand: o.brand, scopes: o.scopes, marketing: (await A.getMarketing(o)).optIn });
  if (req.method === "POST" && m[2] === "marketing") { const b = await body(); return out(await A.setMarketing(o, b.optIn === true, "account page")); }
  return J({ ok: false, reason: "not found" }, 404);
}
