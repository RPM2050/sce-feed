/* TEST SITE ONLY (added by the sandbox build, never on sce406.com) – Rob Dec 17: "preview edited products".
   The page normally reads the feed.json baked in at deploy time. Here every read of feed.json gets RPM's CURRENT published feed
   (the same file sce406.com uses, refreshed from RPM every 10 minutes), so an edit made in RPM shows on the test site without a redeploy.
   - RPM feed has `catalog` (Rob's selected products from the RPM editor) -> used as-is.
   - Otherwise the baked stand-in catalog is synced to RPM: units, prices, special-order terms, inventory and sourcing from RPM.
   If RPM's feed can't be read, the baked copy is used and a note says so. Read-only: nothing is written anywhere. */
(function () {
  "use strict";
  var LIVE = ["https://raw.githubusercontent.com/RPM2050/sce-feed/main/feed.json", "https://sce406.com/feed.json"];   // RPM's published feed (main), then the live site copy
  var of = window.fetch.bind(window), cache = null;
  function merge(baked, live) {
    // a full RPM catalog (product records) is used as-is; a fit-only/sparse list never replaces product records (ChatGPT 778)
    var full = Array.isArray(live.catalog) && live.catalog.length && live.catalog.every(function (m) { return m && m.modelId && m.category && m.availability; });
    if (full) { live.catalogSource = "rpm"; return live; }
    var inv = {}; (live.inventory || []).forEach(function (i) { if (i.availability === "in_stock") inv[i.item] = i; });
    var so = {}; (live.sourcing || []).forEach(function (f) { if (typeof f.specialOrderPrice === "number") so[f.specialOrderPrice] = 1; });
    var cat = (baked.catalog || []).map(function (m0) {
      var m = JSON.parse(JSON.stringify(m0)), st = (m.availability || {}).state;
      if (m.inStock && m.inStock.length) {
        m.inStock = m.inStock.filter(function (u) { return inv[u]; });
        var p = m.inStock.map(function (u) { return inv[u].price; }).filter(function (x) { return typeof x === "number"; });
        if (p.length) m.price = Math.min.apply(null, p);
        if (st === "available_now" && !m.inStock.length) { m.availability = { state: "notify" }; m.price = null; }
      }
      if (st === "special_order" && !so[m.price]) { m.availability = { state: "notify" }; m.price = null; }
      return m;
    });
    var out = JSON.parse(JSON.stringify(baked)); out.catalog = cat; out.catalogSource = "stand-in synced to RPM (live)";
    ["inventory", "sourcing", "generated"].forEach(function (k) { if (live[k] !== undefined) out[k] = live[k]; });
    return out;
  }
  /* ---- TEST data switch (Eng 01 C-0308/C-0309): ?feed=test reads the Catalog Workshop's 'TEST catalog' tab directly (read-only,
     link-shared hand-off Sheet). Never on sce406.com, never used by the live pull. B4.. = JSON chunks; rev/at come from the JSON. ---- */
  var SHEET = "1LOVoO4w71L2DGJ0xly3-MYo7CQDzy6oiMWcUyhSLbOs", TAB = "TEST catalog";
  var qs = (location.search || "").match(/[?&]feed=(test|live)\b/);
  try { if (qs) sessionStorage.setItem("sce-feed-mode", qs[1]); } catch (e) {}
  var TESTMODE = (function () { try { return (qs ? qs[1] : sessionStorage.getItem("sce-feed-mode")) === "test"; } catch (e) { return !!qs && qs[1] === "test"; } })();
  window.sceTestMode = TESTMODE;
  function csvCol(t) { var out = [], cell = "", q = false, i, c;   // first column of a CSV, quotes and embedded newlines handled
    for (i = 0; i < t.length; i++) { c = t[i];
      if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true; else if (c === "\n") { out.push(cell); cell = ""; } else if (c !== "\r") cell += c; }
    if (cell || t.length) out.push(cell); return out; }
  window.sceCsvCol = csvCol;
  var CATMAP = { skid: "mini-skid-steers", excavator: "mini-excavators", cart: "carts" };
  function normTest(d) {
    var cat = (d.catalog || []).filter(function (m) { return m && m.modelId && !m.hidden; });
    var byId = {}; cat.forEach(function (m) { byId[m.modelId] = m; });
    return cat.map(function (m0) {
      var m = JSON.parse(JSON.stringify(m0)), c = String(m.category || "").toLowerCase();
      if (CATMAP[c]) m.category = CATMAP[c];
      else if (c === "attachment") {   // skid or excavator attachment, from the machines it is approved for
        var ex = (m.compatibleWith || []).some(function (x) { return byId[x] && /excavator/.test(String(byId[x].category)); });
        m.category = ex ? "ex-attachments" : "skid-attachments";
      } else { m.category = "other"; m.categoryPending = true; }
      if (m.series) m.series = String(m.series).toLowerCase();
      if (Array.isArray(m.specs)) m.specs = m.specs.map(function (x) { return typeof x === "string" ? x : [x.name, [x.value, x.unit].filter(function (v) { return v != null && v !== ""; }).join(" ")].filter(Boolean).join(": "); });
      if (!m.availability || !m.availability.state) m.availability = { state: "notify" };
      if (m.availability.leadText && !m.availability.lead) m.availability.lead = m.availability.leadText;
      // grouped listing (E01 C-0312/0313/0314): one product per configuration; only RPM 'Listed' units (sale_ready) are stock
      var a = m.availability;
      if (Array.isArray(m.units)) m.inStock = m.units.filter(function (u) { return u && (u.state ? u.state === "sale_ready" : u.available === true); }).map(function (u) { return String(u.unit); });
      if (a.state === "available_now" && m.inStock && !m.inStock.length && !(a.quantity > 0)) m.availability = a = { state: "notify" };
      if (a.state === "available_now" && Array.isArray(m.units)) a.quantity = m.inStock.length;   // never more than the Listed units we can link
      if (a.state === "upcoming_sourcing" && a.incoming > 0) { a.state = "arriving"; m.incomingOnly = true; delete m.order; }   // units already bought, on the way: Coming soon + non-binding notify (ChatGPT 805)            // units awaiting pickup: Coming soon, no add-to-request
      var FIN = { sold: "Sold", discontinued: "Discontinued", parts_only: "Parts & service only" };   // Eng 01 C-0318: shown, no price/quote/request
      if (FIN[a.state]) { m.unavailLabel = FIN[a.state]; m.finalState = a.state; }
      if (["pending", "sold", "not_for_sale", "unavailable", "kept", "missing", "discontinued", "parts_only"].indexOf(a.state) >= 0) { m.availability = a = { state: "notify" }; m.unavailable = true; m.price = null; m.retail = null; delete m.order; m.inStock = []; }
      if (typeof m.price !== "number" && typeof m.priceFrom === "number") { m.price = m.priceFrom; m.fromPrice = true; }
      m.inStock = m.inStock || []; m.photos = m.photos || [];
      m.draft = m.status === "draft";
      return m;
    });
  }
  function loadTest() {
    var u = "https://docs.google.com/spreadsheets/d/" + SHEET + "/gviz/tq?tqx=out:csv&headers=0&sheet=" + encodeURIComponent(TAB) + "&range=B4:B2000&t=" + Date.now();
    return of(u, { cache: "no-store", credentials: "omit" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.text(); }).then(function (t) {
      var parts = csvCol(t), js = "";
      for (var i = 0; i < parts.length && parts[i] !== ""; i++) js += parts[i];
      if (!js) throw new Error("nothing sent yet");
      var d = JSON.parse(js);
      if (!/^sce-feed\/1/.test(String(d.format || "")) || d.test !== true || !Array.isArray(d.catalog)) throw new Error("not a TEST catalog");
      return d;
    });
  }
  function load() {
    if (cache) return cache;
    if (TESTMODE) {
      cache = Promise.all([loadBase(), loadTest().catch(function (e) { return { error: e.message || String(e) }; })]).then(function (a) {
        var base = a[0], t = a[1];
        if (t.error) { window.sceTestFeed = { error: t.error }; return base; }
        var out = JSON.parse(JSON.stringify(base)); out.catalog = normTest(t); out.catalogSource = "TEST"; out.testFeed = { rev: t.rev, at: t.at };
        window.sceTestFeed = { rev: t.rev, at: t.at, n: out.catalog.length };
        return out;
      });
      return cache;
    }
    return loadBase();
  }
  var baseP = null;
  function loadBase() {
    if (baseP) return baseP;
    baseP = Promise.all([
      of("feed.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
      LIVE.reduce(function (p, u) { return p.then(function (got) { return got || of(u + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return null; }); }); }, Promise.resolve(null))
    ]).then(function (a) {
      var d = a[1] ? merge(a[0], a[1]) : a[0];
      window.scePreviewSource = a[1] ? ("RPM live feed " + (a[1].generated || "")) : "copy baked at deploy (RPM feed not reachable)";
      return d;
    });
    return baseP;
  }
  window.fetch = function (u, o) {
    var s = typeof u === "string" ? u : (u && u.url) || "";
    if (/(^|\/)feed\.json(\?|$)/.test(s) && !/raw\.githubusercontent\.com|sce406\.com/.test(s)) {
      return load().then(function (d) { return new Response(JSON.stringify(d), { status: 200, headers: { "Content-Type": "application/json" } }); });
    }
    return of(u, o);
  };
  // Owner shortcut on the TEST site only: open the matching record in RPM to edit it (RPM is where edits are made; this page only reads).
  var RPM = "https://claude.ai/artifact/QrftBgo3ky6Fg7pzcxjmAQ";
  window.SCE_EDIT = function (m) {
    var esc = function (x) { return String(x == null ? "" : x).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
    var units = (m.inStock || []).map(function (u) { return '<a href="' + RPM + '#inventory?item=' + encodeURIComponent(u) + '" target="_blank" rel="noopener">Item ' + esc(u) + '</a>'; }).join(" · ");
    return '<div class="pvedit" style="margin:18px 0;padding:12px 14px;border:1.5px dashed #3d6b8a;border-radius:12px;font-size:14px;background:#f1f6f9">' +
      '<b>Owner · test site only</b> – edit in RPM: ' + (units || '<a href="' + RPM + '#websites" target="_blank" rel="noopener">Websites › catalog</a>') +
      ' <span style="color:#56646e">(model ' + esc(m.modelId) + '). Changes show here after RPM\'s next refresh (about 10 minutes); reload this page.</span></div>';
  };
  document.addEventListener("DOMContentLoaded", function () {
    load().then(function () {
      var b = document.createElement("div"); b.id = "pvsrc";
      b.setAttribute("style", "background:#1d2a33;color:#e8eef2;font:600 12px/1.4 system-ui;padding:4px 10px;text-align:center");
      var tf = window.sceTestFeed, mt = function (x) { try { return new Date(x).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " MT"; } catch (e) { return x; } };
      if (TESTMODE) {
        b.setAttribute("style", "background:#ff6d01;color:#1a0d00;font:700 13px/1.4 system-ui;padding:6px 10px;text-align:center");
        b.innerHTML = tf && !tf.error ? "TEST data – Catalog Workshop rev " + tf.rev + ", sent " + mt(tf.at) + " · drafts, not live · <a href=\"?feed=live\" style=\"color:inherit\">Normal test site</a>"
          : "TEST data could not be read (" + String(tf && tf.error || "unknown").replace(/[<>&]/g, "") + ") – showing the normal test site · <a href=\"?feed=live\" style=\"color:inherit\">Normal test site</a>";
      } else b.textContent = "Test site · products from " + window.scePreviewSource;
      var top = document.querySelector(".sbx"); (top && top.parentNode ? top.parentNode.insertBefore(b, top.nextSibling) : document.body.insertBefore(b, document.body.firstChild));
    });
  });
})();
