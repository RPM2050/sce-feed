// My SCE406 Garage – SANDBOX (Rob Dec 15 23:34: "Build secure customer Garage registration and authentication in the sandbox").
// Sign-in = email + one-time 6-digit code (no passwords to store or leak). In the SANDBOX the code is returned on screen,
// clearly marked TEST, because sending email to customers needs Rob's approval (live: Cloudflare Email Routing / provider).
// Privacy: emails are stored only as SHA-256 hashes; codes and session tokens are stored only as hashes; a machine's service
// history is visible only to its CONFIRMED owner. Ownership is confirmed when the email matches the buyer email hash that
// RPM (Eng 01) seeds for the passport via POST /admin/passport; otherwise the registration waits for SCE406 to confirm.
// KV keys (all with TTLs where temporary): gcode:<eh>  gsess:<th>  gown:<eh>  ghist:<code>  pp:<code>  grl:<ip|eh>:<hour>

const enc = s => new TextEncoder().encode(s);
export const sha = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc(String(s))))].map(b => b.toString(16).padStart(2, "0")).join("");
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(b => b.toString(16).padStart(2, "0")).join("");
const normEmail = e => String(e || "").trim().toLowerCase();
const okEmail = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
const CODE_RE = /^[A-Z0-9]{2,8}-[A-Z0-9]{4,8}$/;
const DAY = 86400000;
import { makeAuth, loginEmail } from "./auth.js";

// ---------- service recommendations (pure; unit-tested) ----------
// schedule item: {id, task, everyHours?, everyMonths?, firstAtHours?, source, verified}
// history entry: {date:"YYYY-MM-DD", hours?:number, done?:[taskId], note?}
export function recommend(schedule, saleDate, history, now = new Date()) {
  const hist = [...(history || [])].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const hoursNow = hist.reduce((m, h) => (typeof h.hours === "number" && h.hours > m ? h.hours : m), 0);
  const lastHoursDate = [...hist].reverse().find(h => typeof h.hours === "number");
  const out = [];
  for (const s of schedule || []) {
    if (!s || !s.id || !s.task) continue;
    const last = [...hist].reverse().find(h => (h.done || []).includes(s.id));
    const baseDate = new Date(last ? last.date : saleDate), baseHours = last && typeof last.hours === "number" ? last.hours : 0;
    let status = "ok", why = [];
    if (s.everyHours || s.firstAtHours) {
      const at = last ? baseHours + (s.everyHours || 0) : (s.firstAtHours || s.everyHours);
      if (at) { const left = at - hoursNow;
        if (left <= 0) { status = "due"; why.push("due at " + at + " h – machine shows " + hoursNow + " h"); }
        else if (left <= Math.max(5, at * 0.1)) { if (status !== "due") status = "soon"; why.push("in about " + left + " h (at " + at + " h)"); }
        else why.push("next at " + at + " h"); }
    }
    if (s.everyMonths && !isNaN(baseDate)) {
      const dueOn = new Date(baseDate); dueOn.setMonth(dueOn.getMonth() + s.everyMonths);
      const days = Math.round((dueOn - now) / DAY);
      if (days <= 0) { status = "due"; why.push("due since " + dueOn.toISOString().slice(0, 10)); }
      else if (days <= 14) { if (status !== "due") status = "soon"; why.push("due " + dueOn.toISOString().slice(0, 10)); }
      else why.push("next by " + dueOn.toISOString().slice(0, 10));
    }
    out.push({ id: s.id, task: s.task, status, why: why.join(" · "), lastDone: last ? last.date : null, source: s.source || "", verified: !!s.verified });
  }
  const rank = { due: 0, soon: 1, ok: 2 };
  out.sort((a, b) => rank[a.status] - rank[b.status]);
  return { hoursNow, hoursAsOf: lastHoursDate ? lastHoursDate.date : null, items: out };
}

// Login email + delivery now live in the shared RPM sign-in module (auth.js); kept here as a re-export for compatibility.
export function loginEmailText(code) { return loginEmail("sce406", code).text; }

// ---------- HTTP ----------
export async function garage(req, env, u, CORS) {
  const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS } });
  const body = async () => { try { return await req.json(); } catch (e) { return null; } };
  const sandbox = (env.ENV_NAME || "sandbox") === "sandbox";
  const limit = async (key, max) => { const k = "grl:" + key + ":" + new Date().toISOString().slice(0, 13); const n = Number(await env.CK.get(k) || 0);
    if (n >= max) return false; await env.CK.put(k, String(n + 1), { expirationTtl: 3700 }); return true; };
  const ip = req.headers.get("cf-connecting-ip") || "x";
  const A = makeAuth(env, env.CK, "sce406");   // shared sign-in, SCE406 tenant, scope "garage"
  const session = () => A.session(req, "garage");
  const owned = async eh => JSON.parse(await env.CK.get("gown:" + eh) || "[]");

  // RPM seeds a passport (machine facts it may share + buyer email HASH + maintenance schedule). Auth = RPM's intake read key.
  if (u.pathname === "/admin/passport" && req.method === "POST") {
    const given = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    if (!given || !env.INTAKE_TOKEN_SHA256 || await sha(given) !== env.INTAKE_TOKEN_SHA256) return J({ ok: false, reason: "unauthorized" }, 401);
    const b = await body(); if (!b || !CODE_RE.test(String(b.code || ""))) return J({ ok: false, reason: "bad request" }, 400);
    const rec = { code: b.code, family: String(b.family || "").slice(0, 40), title: String(b.title || "").slice(0, 120), saleDate: String(b.saleDate || "").slice(0, 10),
      ownerEmailHash: /^[0-9a-f]{64}$/.test(b.ownerEmailHash || "") ? b.ownerEmailHash : null,
      schedule: (Array.isArray(b.schedule) ? b.schedule : []).slice(0, 40).map(s => ({ id: String(s.id || "").slice(0, 40), task: String(s.task || "").slice(0, 200),
        everyHours: Number(s.everyHours) || undefined, everyMonths: Number(s.everyMonths) || undefined, firstAtHours: Number(s.firstAtHours) || undefined,
        source: String(s.source || "").slice(0, 120), verified: !!s.verified })), env: env.ENV_NAME || "sandbox", at: new Date().toISOString() };
    await env.CK.put("pp:" + b.code, JSON.stringify(rec)); return J({ ok: true, code: b.code });
  }

  // 1) ask for a sign-in code  2) exchange it for a session  – both via the shared module (auth.js)
  const out = r => J(Object.fromEntries(Object.entries(r).filter(([k]) => k !== "status")), r.status || 200);
  if (u.pathname === "/garage/start" && req.method === "POST") {
    const b = await body(); if (!b || b.website) return J({ ok: false, reason: "email" }, 400);
    return out(await A.start(b.email, ip));
  }
  if (u.pathname === "/garage/verify" && req.method === "POST") { const b = await body() || {}; return out(await A.verify(b.email, b.code, ["garage"])); }
  if (u.pathname === "/garage/signout" && req.method === "POST") return out(await A.signout(req));
  if (u.pathname === "/garage/signout-all" && req.method === "POST") return out(await A.signoutAll(req));
  const s = await session(); if (!s) return J({ ok: false, reason: "sign in" }, 401);

  // account: marketing preference (separate, dated consent – never implied by sign-in or registration of a machine)
  if (u.pathname === "/garage/account" && req.method === "GET") return J({ ok: true, marketing: (await A.getMarketing(s)).optIn });
  if (u.pathname === "/garage/marketing" && req.method === "POST") { const b = await body() || {}; await A.setMarketing(s, b.optIn === true, "garage account"); return J({ ok: true, marketing: b.optIn === true }); }
  // 3) register a machine by its passport code
  if (u.pathname === "/garage/register" && req.method === "POST") {
    const b = await body(); const code = String(b && b.passport || "").toUpperCase().trim();
    if (!CODE_RE.test(code) || !b || b.consent !== "yes") return J({ ok: false, reason: "bad request" }, 400);
    const pp = await env.CK.get("pp:" + code); if (!pp) return J({ ok: false, reason: "unknown passport" }, 404);
    const P = JSON.parse(pp), confirmed = !!P.ownerEmailHash && P.ownerEmailHash === s.eh;
    const list = (await owned(s.eh)).filter(x => x.code !== code); list.push({ code, status: confirmed ? "confirmed" : "pending", at: new Date().toISOString() });
    await env.CK.put("gown:" + s.eh, JSON.stringify(list.slice(-20)));
    if (b.marketing === "yes") await A.setMarketing(s, true, "garage registration");
    const rid = "R-G" + rnd(3).toUpperCase();   // RPM sees every registration once, without the email (hash only)
    await env.CK.put("req:" + rid, JSON.stringify({ requestId: rid, requestType: "Garage registration", kind: "Garage registration", source: "SCE406 Passport – My Garage", passport: code, status: confirmed ? "confirmed" : "pending owner check",
      customerName: String(b.name || "").slice(0, 80), ownerEmailHash: s.eh, consent: "yes", marketingOptIn: b.marketing === "yes" ? "yes" : "no", env: env.ENV_NAME || "sandbox", receivedAtServer: new Date().toISOString() }), { expirationTtl: 90 * 86400 });
    return J({ ok: true, code, status: confirmed ? "confirmed" : "pending" });
  }
  // 4) my machines
  if (u.pathname === "/garage/me" && req.method === "GET") {
    const out = []; for (const m of await owned(s.eh)) { const P = JSON.parse(await env.CK.get("pp:" + m.code) || "null"); out.push({ code: m.code, status: m.status, title: P ? P.title : "" }); }
    return J({ ok: true, machines: out, sandbox });
  }
  // 5) one machine: recommendations + history (confirmed owner only)
  const mm = u.pathname.match(/^\/garage\/machine\/([A-Z0-9-]{7,17})$/);
  if (mm && req.method === "GET") {
    const m = (await owned(s.eh)).find(x => x.code === mm[1]); if (!m) return J({ ok: false, reason: "not yours" }, 403);
    const P = JSON.parse(await env.CK.get("pp:" + m.code) || "null"); if (!P) return J({ ok: false, reason: "unknown passport" }, 404);
    if (m.status !== "confirmed") return J({ ok: true, code: m.code, title: P.title, status: "pending", note: "SCE406 will confirm you own this machine; service history unlocks then." });
    const hist = JSON.parse(await env.CK.get("ghist:" + m.code) || "[]");
    return J({ ok: true, code: m.code, title: P.title, status: "confirmed", saleDate: P.saleDate, history: hist.slice(-50), rec: recommend(P.schedule, P.saleDate, hist) });
  }
  // 6) log hours / service (confirmed owner only)
  if (u.pathname === "/garage/log" && req.method === "POST") {
    const b = await body(); const code = String(b && b.passport || "");
    const m = (await owned(s.eh)).find(x => x.code === code && x.status === "confirmed"); if (!m) return J({ ok: false, reason: "not yours" }, 403);
    const hours = b.hours === "" || b.hours == null ? undefined : Number(b.hours);
    if (hours !== undefined && (!isFinite(hours) || hours < 0 || hours > 100000)) return J({ ok: false, reason: "hours" }, 400);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || "") ? b.date : new Date().toISOString().slice(0, 10);
    const hist = JSON.parse(await env.CK.get("ghist:" + code) || "[]");
    const prevMax = hist.reduce((x, h) => (typeof h.hours === "number" && h.hours > x ? h.hours : x), 0);
    if (hours !== undefined && hours < prevMax) return J({ ok: false, reason: "hours lower than last reading (" + prevMax + ")" }, 400);
    hist.push({ date, hours, done: (Array.isArray(b.done) ? b.done : []).map(String).slice(0, 10), note: String(b.note || "").slice(0, 300), by: "owner" });
    await env.CK.put("ghist:" + code, JSON.stringify(hist.slice(-200)));
    return J({ ok: true });
  }
  return J({ ok: false, reason: "not found" }, 404);
}
