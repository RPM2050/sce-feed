# Website intake – end-to-end test (run by Eng 02 right after Rob installs IntakeSync)
Every test request is marked "E2E TEST – ignore", contact test@example.com, ids prefixed E2E so they are easy to find.

| # | Site / request type | How it is sent | Expect in Sheet (once) | Expect in RPM | Expect notification |
|---|---|---|---|---|---|
| 1 | Timber406 – custom project inquiry | POST /intake, origin timber406.com, id T-E2E… | 1 row, source Timber406 | Websites › Timber406 request, opens request record | heads-up email "New Timber406 …" to Rob |
| 2 | SCE406 – quote request | POST, origin sce406.com, id R-E2E…, catalogId SCE-002, rpmItemIds 26-042 | 1 row, source SCE406 | opens request → inventory 26-042 | heads-up "New SCE406 …" |
| 3 | SCE406 – order request (pickup, no payment) | POST, origin sce406.com, id O-E2E…, lines JSON | 1 row, lines kept | request → item(s) | heads-up |
| 4 | Passport – parts request | POST, source "SCE406 Passport", passport FT323-TEST02, part | 1 row, requestType Parts request | request → unit (passport) | heads-up "New SCE406 Passport …" |
| 5 | My Garage – registration | Rob's owner test (GC42S-ROBTEST) | 1 row, requestType Garage registration, no plain email | request → unit; owner confirmed | none (registration is silent by design) – sign-in code email only |
| 6 | 406 Trading – early list | NOT testable live yet: trading406.com is not an allowed origin until the launch CORS change (Rob's launch OK) | – | – | – |
| 7 | Duplicate send of #1 | same requestId again | still 1 row | still 1 record | no 2nd email |

Checks after each sync (≤10 min): Sheet row count per id = 1 (Sheets read); "Intake sync" tab lastResult ok, missingAfterSync 0;
Gmail: one heads-up per request (#1–#4), none for #7; RPM: each request opens its record (Chrome, Rob's page).
Clean-up: test rows stay (append-only, never deleted); Rob may mark them done/dismissed in RPM. Nothing is sent to customers.
