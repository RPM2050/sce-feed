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
  status_([["Fingerprint (give this to Claude – not secret)", fp], ["Installed", new Date()], ["Last sync", "waiting for Claude to enable the key"]]);
}

function stop() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === "syncIntake") ScriptApp.deleteTrigger(t); });
  status_([["Stopped", new Date()]]);
}

function syncIntake() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(20000)) return;
  try {
    var key = PropertiesService.getScriptProperties().getProperty("SYNC_KEY"); if (!key) return;
    var sh = SpreadsheetApp.getActive().getSheetByName(SHEET_NAME);
    var header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    var idCol = header.indexOf("requestId") + 1; if (idCol < 1) throw new Error("no requestId column");
    var n = sh.getLastRow(), ids = n > 1 ? sh.getRange(2, idCol, n - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
    var res = UrlFetchApp.fetch(INTAKE_URL, { headers: { authorization: "Bearer " + key }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) { status_([["Last sync", new Date()], ["Result", "intake answered " + res.getResponseCode()]]); return; }
    var reqs = JSON.parse(res.getContentText()).requests || [];
    var rows = newRows(header, ids, reqs);
    if (rows.length) sh.getRange(n + 1, 1, rows.length, header.length).setValues(rows);
    status_([["Last sync", new Date()], ["Result", rows.length + " new request(s) added; " + reqs.length + " held by the intake"]]);
  } catch (e) { status_([["Last sync", new Date()], ["Result", "error: " + String(e).slice(0, 200)]]); }
  finally { lock.releaseLock(); }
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
function sha256hex_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ((b + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}
function status_(pairs) {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName("Intake sync") || ss.insertSheet("Intake sync");
  pairs.forEach(function (p) {
    var f = sh.createTextFinder(p[0]).matchEntireCell(true).findNext();
    var row = f ? f.getRow() : sh.getLastRow() + 1; sh.getRange(row, 1, 1, 2).setValues([p]);
  });
}
