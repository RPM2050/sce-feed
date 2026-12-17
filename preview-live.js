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
    if (Array.isArray(live.catalog) && live.catalog.length) { live.catalogSource = "rpm"; return live; }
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
  function load() {
    if (cache) return cache;
    cache = Promise.all([
      of("feed.json", { cache: "no-store" }).then(function (r) { return r.json(); }),
      LIVE.reduce(function (p, u) { return p.then(function (got) { return got || of(u + "?t=" + Date.now(), { cache: "no-store" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).catch(function () { return null; }); }); }, Promise.resolve(null))
    ]).then(function (a) {
      var d = a[1] ? merge(a[0], a[1]) : a[0];
      window.scePreviewSource = a[1] ? ("RPM live feed " + (a[1].generated || "")) : "copy baked at deploy (RPM feed not reachable)";
      return d;
    });
    return cache;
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
  window.SCE_OWNER = true;   // owner-only extras (attachment suggestions) – test site only
  window.SCE_FITLINK = function (m) {
    var u = (m.inStock || [])[0];
    return '<a href="' + RPM + (u ? '#inventory?item=' + encodeURIComponent(u) : '#websites') + '" target="_blank" rel="noopener">Open in RPM</a>';
  };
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
      b.textContent = "Test site · products from " + window.scePreviewSource;
      var top = document.querySelector(".sbx"); (top && top.parentNode ? top.parentNode.insertBefore(b, top.nextSibling) : document.body.insertBefore(b, document.body.firstChild));
    });
  });
})();
