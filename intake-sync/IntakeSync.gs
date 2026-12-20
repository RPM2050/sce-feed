/**
 * RPM website intake → intake Sheet (runs inside Rob's own Google account; free; no AI).
 * Pulls new website requests (SCE406, Timber406, 406 Trading, Passport/My Garage) from the live intake every 10 minutes
 * and APPENDS them as rows. Existing rows are never changed or deleted. Columns are matched by header name.
 *
 * Install (once): Extensions › Apps Script in the intake Sheet → paste this file → Save → choose function "setup" → Run →
 * allow access. setup() creates a read-only key that stays in this script's private properties and shows only its
 * fingerprint (SHA-256) in the "Intake sync" tab. Give Claude that fingerprint (not secret). Turn off: run "stop".
 */
var INTAKE_URL = "https://rpm-intake.rob-e21.workers.dev/intake";
var SHEET_NAME = "Sheet1";

function setup() {
  var P = PropertiesService.getScriptProperties();
  var key = P.getProperty("SYNC_KEY");
  if (!key) { key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""); P.setProperty("SYNC_KEY", key); }
  var fp = sha256hex_(key);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "syncIntake") ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("syncIntake").timeBased().everyMinutes(10).create();
  health_({ fingerprint: fp, installedAt: iso_(), enabled: "yes", lastResult: "waiting – Claude enables the key", consecutiveFailures: 0 });
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "syncIntake") ScriptApp.deleteTrigger(t); });
  health_({ enabled: "no", stoppedAt: iso_() });
}

function syncIntake() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  var H = { lastAttemptAt: iso_() };
  try {
    var key = PropertiesService.getScriptProperties().getProperty("SYNC_KEY"); if (!key) throw new Error("no key – run setup");
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
    var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var idCol = header.indexOf("requestId") + 1; if (idCol < 1) throw new Error("no requestId column");
    var n = sh.getLastRow(), ids = n > 1 ? sh.getRange(2, idCol, n - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var res = UrlFetchApp.fetch(INTAKE_URL, { headers: { authorization: "Bearer " + key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error("intake answered " + res.getResponseCode());
    var reqs = JSON.parse(res.getContentText()).requests || [];
    var rows = newRows(header, ids, reqs);
    if (rows.length) sh.getRange(n + 1, 1, rows.length, header.length).setValues(rows);
    var stCol = header.indexOf("status") + 1, last = sh.getLastRow();
    var all = last > 1 ? sh.getRange(2, idCol, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var st = stCol > 0 && last > 1 ? sh.getRange(2, stCol, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var S = summarize(reqs, all, st);
    H.lastSuccessAt = iso_(); H.lastResult = "ok"; H.lastError = ""; H.consecutiveFailures = 0;
    H.heldByIntake = S.held; H.addedLastRun = rows.length; H.missingAfterSync = S.missing; H.newInSheet = S.newCount;
  } catch (e) {
    var f = Number(health_get_("consecutiveFailures") || 0) + 1;
    H.lastResult = "error"; H.lastError = String(e).slice(0, 200); H.consecutiveFailures = f;
  } finally { health_(H); lock.releaseLock(); }
}

// ---- pure helpers (unit-tested in node: intake-sync/test.mjs) ----
function siteOf(r) {
  var t = (r.source || "") + " " + (r.origin || "");
  return /passport|garage/i.test(t) ? "SCE406 Passport" : /sce406/i.test(t) ? "SCE406" : /trading/i.test(t) ? "406 Trading" : /timber/i.test(t) ? "Timber406" : "Website";
}
function toRow(header, r) {
  var v = {};
  for (var k in r) v[k] = r[k];
  v.receivedAt = r.receivedAt || r.receivedAtServer || "";
  v.source = r.source ? (r.source.indexOf(siteOf(r).split(" ")[0]) >= 0 ? r.source : siteOf(r) + " – " + r.source) : siteOf(r);
  v.kind = r.kind || r.requestType || "";
  v.requestType = r.requestType || r.kind || "";
  v.status = r.status || "new";
  return header.map(function (h) { var x = v[h]; if (x === undefined || x === null) return ""; x = typeof x === "object" ? JSON.stringify(x) : x;
    return typeof x === "string" && /^[=+\-@]/.test(x) ? "'" + x : x; });   // never let customer text become a formula
}
function newRows(header, existingIds, reqs) {
  var seen = {}; existingIds.forEach(function (i) { seen[i] = 1; });
  return reqs.filter(function (r) { if (!r.requestId || seen[r.requestId]) return false; seen[r.requestId] = 1; return true; })
             .map(function (r) { return toRow(header, r); });
}
// counts for RPM's Operational health: held = requests the intake holds; missing = intake requests not in the Sheet after
// this run (should be 0); newCount = Sheet rows still status "new" (pending for Rob).
function summarize(reqs, sheetIds, statuses) {
  var have = {}; sheetIds.forEach(function (i) { have[i] = 1; });
  return { held: reqs.length, missing: reqs.filter(function (r) { return r.requestId && !have[r.requestId]; }).length,
           newCount: statuses.filter(function (x) { return x === "new"; }).length };
}
function iso_() { return new Date().toISOString(); }
function sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}
// "Intake sync" tab = fixed key/value block RPM reads by code (column A key, B value, C plain meaning). Never touched by hand.
var HEALTH_KEYS = [["fingerprint", "read-key fingerprint (not secret)"], ["enabled", "yes / no"], ["installedAt", "setup run"], ["stoppedAt", "stop run"],
  ["lastAttemptAt", "last try (UTC)"], ["lastSuccessAt", "last successful sync (UTC)"], ["lastResult", "ok / error"], ["lastError", "error text"],
  ["consecutiveFailures", "failures in a row"], ["heldByIntake", "requests the intake holds (90 days)"], ["addedLastRun", "rows added last run"],
  ["missingAfterSync", "intake requests not in the Sheet (should be 0)"], ["newInSheet", "rows still status new (pending)"]];
function healthSheet_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Intake sync");
  if (!sh) { sh = ss.insertSheet("Intake sync"); sh.getRange(1, 1, HEALTH_KEYS.length, 3).setValues(HEALTH_KEYS.map(function (k) { return [k[0], "", k[1]]; })); }
  return sh;
}
function health_get_(key) { var i = HEALTH_KEYS.map(function (k) { return k[0]; }).indexOf(key); return i < 0 ? "" : healthSheet_().getRange(i + 1, 2).getValue(); }
function health_(obj) {
  var sh = healthSheet_();
  HEALTH_KEYS.forEach(function (k, i) { if (k[0] in obj) sh.getRange(i + 1, 2).setValue(obj[k[0]]); });
}
