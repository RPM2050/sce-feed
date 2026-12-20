// node intake-sync/test.mjs – tests the pure parts of IntakeSync.gs (same code, loaded as text)
import { readFileSync } from "fs"; import vm from "vm"; import { createHash } from "crypto";
const ctx = { Utilities: { computeDigest: (_a, s) => [...createHash("sha256").update(s).digest()].map(b => b > 127 ? b - 256 : b), DigestAlgorithm: {}, Charset: {} } };
vm.createContext(ctx); vm.runInContext(readFileSync(new URL("./IntakeSync.gs", import.meta.url), "utf8"), ctx);
const ok = []; const T = (n, v) => ok.push([n, !!v]);
const H = ["requestId","receivedAt","env","kind","productName","customerName","customerContact","notes","source","status","requestType","passport","part","itemId","lines"];
const reqs = [
  { requestId: "T-1", receivedAtServer: "2026-12-16T10:00:00Z", kind: "Custom project inquiry", customerName: "A", customerContact: "a@x.com", origin: "https://timber406.com", notes: "=HYPERLINK(\"evil\")" },
  { requestId: "R-GAB12", receivedAt: "2026-12-16T11:00:00Z", requestType: "Garage registration", kind: "Garage registration", source: "SCE406 Passport – My Garage", passport: "GC42S-ROBTEST" },
  { requestId: "R-P1", requestType: "Parts request", source: "SCE406 Passport", passport: "FT323-TEST02", part: "Air filter", customerName: "B", customerContact: "406", lines: [{ a: 1 }] },
  { requestId: "A-1", source: "Trading406", customerName: "C", customerContact: "c@x.com" },
  { requestId: "T-1", customerName: "dup" }, { customerName: "no id" } ];
const rows = ctx.newRows(H, ["O-TEST01"], reqs);
T("4 new rows (duplicate + missing id skipped)", rows.length === 4);
T("row width = header", rows.every(r => r.length === H.length));
const col = n => H.indexOf(n);
T("receivedAt falls back to server time", rows[0][col("receivedAt")] === "2026-12-16T10:00:00Z");
T("formula injection neutralised", rows[0][col("notes")].startsWith("'="));
T("site names: Timber406 / SCE406 Passport / 406 Trading", rows[0][col("source")] === "Timber406" && /SCE406 Passport/.test(rows[1][col("source")]) && /406 Trading|Trading406/.test(rows[3][col("source")]));
T("Garage registration → kind + requestType + passport", rows[1][col("kind")] === "Garage registration" && rows[1][col("requestType")] === "Garage registration" && rows[1][col("passport")] === "GC42S-ROBTEST");
T("Parts request → part + passport; lines JSON", rows[2][col("part")] === "Air filter" && rows[2][col("kind")] === "Parts request" && rows[2][col("lines")] === '[{"a":1}]');
T("status defaults to new", rows.every(r => r[col("status")] === "new"));
T("existing ids never re-added", ctx.newRows(H, ["T-1", "R-GAB12", "R-P1", "A-1"], reqs).length === 0);
T("fingerprint = sha256 hex", ctx.sha256hex_("abc") === createHash("sha256").update("abc").digest("hex"));
const S = ctx.summarize([{ requestId: "A" }, { requestId: "B" }, { requestId: "C" }], ["A", "B"], ["new", "done"]);
T("summary: held 3, missing 1, pending 1", S.held === 3 && S.missing === 1 && S.newCount === 1);
T("health keys fixed (13, unique)", ctx.HEALTH_KEYS.length === 13 && new Set(ctx.HEALTH_KEYS.map(k => k[0])).size === 13);
for (const [n, v] of ok) console.log((v ? "PASS " : "FAIL ") + n); console.log(ok.filter(x => x[1]).length + "/" + ok.length); process.exit(ok.every(x => x[1]) ? 0 : 1);
