/* RPM 2050 privacy-first counter (preview). No cookies, no IDs. Respects Global Privacy Control and Do Not Track.
   Use: <script defer src="/a.js" data-site="sce406" data-endpoint="https://…/e"></script>
   Custom event: window.rpmA && rpmA("trail_view", "bass-creek")                                   */
(function () {
  var me = document.currentScript, S = me && me.dataset.site, E = me && me.dataset.endpoint;
  if (!S || !E) return;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === "1" || window.doNotTrack === "1") { window.rpmA = function () {}; return; }
  var ls; try { ls = window.localStorage; ls.setItem("rpmA_t", "1"); ls.removeItem("rpmA_t"); } catch (e) { ls = null; }
  // D1 (Eng 05): when the browser blocks storage, keep the stamps in memory for this page load only, so one person
  // browsing several pages counts as one visitor (not one per page). Nothing is written anywhere.
  var mem = {};
  function get(k) { if (!ls) return mem[k] || null; try { return ls.getItem(k); } catch (e) { return mem[k] || null; } }
  function set(k, v) { mem[k] = v; if (ls) { try { ls.setItem(k, v); } catch (e) {} } }
  function send(o) {
    o.s = S; var b = JSON.stringify(o);
    if (navigator.sendBeacon) { try { navigator.sendBeacon(E, new Blob([b], { type: "text/plain" })); return; } catch (e) {} }
    try { fetch(E, { method: "POST", body: b, keepalive: true, credentials: "omit", mode: "cors" }); } catch (e) {}
  }
  function stamp(k, v) { if (get(k) === v) return 0; set(k, v); return 1; }   // 1 = first time in this period on this device
  function week(d) { var t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
    var y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return t.getUTCFullYear() + "-W" + Math.ceil(((t - y) / 864e5 + 1) / 7); }
  var standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  var last = "";
  function view() {
    var p = location.pathname + (location.hash || "").split("?")[0];
    if (p === last) return; last = p;
    var now = new Date(), day = now.toISOString().slice(0, 10);
    var first = get("rpmA_seen") ? 0 : 1; if (first) set("rpmA_seen", "1");
    var r = document.referrer; try { if (r && new URL(r).host === location.host) r = ""; } catch (e) { r = ""; }
    send({ t: "pageview", p: p.slice(0, 120), r: r ? new URL(r).origin : "",
           d: stamp("rpmA_d", day), w: stamp("rpmA_w", week(now)), m: stamp("rpmA_m", day.slice(0, 7)),
           f: first, a: standalone ? 1 : 0 });
  }
  window.rpmA = function (t, k) { send({ t: String(t), k: k == null ? "" : String(k).slice(0, 60) }); };
  window.addEventListener("appinstalled", function () { window.rpmA("install"); });
  window.addEventListener("hashchange", view);
  window.addEventListener("popstate", view);
  if (document.readyState === "complete" || document.readyState === "interactive") view(); else document.addEventListener("DOMContentLoaded", view);
})();
