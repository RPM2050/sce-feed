/* Shared SCE406 catalog normalizer – one source for the test site (preview-live.js) and the live build (tools/build_live_feed.mjs).
   Turns a Catalog Workshop export (sce-feed/1) into the product records catalog.js renders. Pure function, no network, no DOM. */
(function (root) {
  "use strict";
  var CATMAP = { skid: "mini-skid-steers", excavator: "mini-excavators", cart: "carts" };
  var DIRECT = ["mini-skid-steers", "mini-excavators", "carts", "skid-attachments", "ex-attachments", "ground-protection", "snow-pushers", "trucks", "crawler-dumpers"];
  function normCatalog(d) {
    var cat = (d.catalog || []).filter(function (m) { return m && m.modelId && !m.hidden; });
    var byId = {}; cat.forEach(function (m) { byId[m.modelId] = m; });
    return cat.map(function (m0) {
      var m = JSON.parse(JSON.stringify(m0)), c = String(m.category || "").toLowerCase();
      if (CATMAP[c]) m.category = CATMAP[c];
      else if (DIRECT.indexOf(c) >= 0) m.category = c;   // Eng 03 content entries already use the showroom category id
      else if (c === "attachment") {   // skid or excavator attachment, from the machines it is approved for
        var ex = (m.compatibleWith || []).some(function (x) { return byId[x] && /excavator/.test(String(byId[x].category)); });
        m.category = ex ? "ex-attachments" : "skid-attachments";
      } else { m.category = "other"; m.categoryPending = true; }
      if (m.series) m.series = String(m.series).toLowerCase();
      // Workshop sends the description as one text block (paragraphs split by blank lines); the page renders a list (Dec 20: 1050K page was blank)
      if (typeof m.description === "string") m.description = m.description.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (Array.isArray(m.specs)) m.specs = m.specs.map(function (x) { return typeof x === "string" ? x : [x.name, [x.value, x.unit].filter(function (v) { return v != null && v !== ""; }).join(" ")].filter(Boolean).join(": "); });
      if (!m.availability || !m.availability.state) m.availability = { state: "notify" };
      if (m.availability.leadText && !m.availability.lead) m.availability.lead = m.availability.leadText;
      // grouped listing (E01 C-0312/0313/0314): one product per configuration; only RPM 'Listed' units (sale_ready) are stock
      var a = m.availability;
      // Rob Dec 20 07:12: "Available to order" = an approved product that is sold out here but can be ordered; it orders exactly like a special order
      if (a.state === "available_to_order") { a.state = "special_order"; a.label = "Available to order"; a.toOrder = true; }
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
  var api = { normCatalog: normCatalog };
  if (typeof module === "object" && module.exports) module.exports = api; else root.sceNormCatalog = normCatalog;
})(typeof window !== "undefined" ? window : globalThis);
