# Master courses: real-browser UI review (2026-11-28)

Independent walkthrough with Playwright (Chrome 1440px and 360px) against the REAL API: `master-test-server.mjs` on port 4795
with a fresh test DB in the scratchpad, plus `next dev` on port 3795 (`AIX_API_URL=http://127.0.0.1:4795`, `NEXT_DIST_DIR=.next-review-ui`).
No mocks. The agent was driven over the agent API with the design master's sample deliverables, the same way `master-e2e.mjs` does it.
No source file was edited. `apps/web/tsconfig.json` was rewritten by `next dev` while it ran. It was restored byte-for-byte afterwards (sha1 4f9a9283…, and next-env.d.ts 79ea33d5… unchanged), and `.next-review-ui` was removed.
Ports 3700 and 3800 were not touched. Only my API (4795) and web server (3795) were stopped.

Screenshot folder (SHOTS): `C:\Users\Admin\AppData\Local\Temp\claude\cea97a7e9e2126cf\206bc0cb-91fc-4f40-b92d-83e807bf7a48\scratchpad\ui\shots\`
Downloaded PDFs: `...\scratchpad\ui\dl\cert.pdf`, `...\scratchpad\ui\dl\report.pdf`. Scripts: `...\scratchpad\ui\js\`.

Coverage: everything in the brief was exercised except the following. The insufficient-balance modal was not captured: my locator opened the wrong card, so only the API path is known to work, from the e2e run. The 360px admin drawer and publish flow were not walked. Dev-mode compile times affect perceived speed.

---

## BLOCKER

### B1. Admin cannot publish, pause, resume or unpublish a master: the confirm dialog opens BEHIND the drawer
- Steps: Admin > Platform masters > click a master row (drawer opens) > **Publish**. The "Publish "UI/UX Design Master"?" modal appears blurred under the drawer's backdrop. `elementFromPoint` at the centre of "Publish master" returns the drawer backdrop (`div.absolute.inset-0.bg-black/65.backdrop-blur-sm`), so the click does not reach the button. The ConfirmModal is z-50 and the drawer is z-55.
- The only way through: the first click lands on the backdrop and closes the drawer. A second click then hits the now-exposed modal and publishes. No admin will find that.
- Shots: `17-admin-publish-confirm.png` (modal under the drawer), `20-admin-after-click-hidden-confirm.png` (modal visible only after the drawer closed).
- Same pattern for every action in that footer (Publish/Pause/Resume/Unpublish all use the same `ConfirmModal` in `app/admin/masters/page.tsx`).
- Fix: render the action ConfirmModal inside `<BodyPortal>` (as TrainingFees/AdminCourses already do), or close the drawer before opening it, or give the modal a higher z-index than the drawer.

## HIGH

### H1. Certificate and report PDFs: the gradient "Hue" of the wordmark is missing in Chrome's own PDF viewer
- I opened the downloaded `cert.pdf` in Chrome's built-in PDF viewer (PDFium). The header shows only "**Mind**" with an empty gap where "Hue" should be: `51-chrome-viewer-cert.pdf.png` (`51-chrome-viewer-report.pdf.png` for the report).
- The same files rasterised with MuPDF show "Hue Mind" correctly (`pdf-cert-p1.png`, `pdf-report-p1.png`), as does the HTML print preview in the app (`46-print-preview-certificate.png`). So the PDF is technically valid, but most owners open it in Chrome/Edge, where the brand name on a certificate is half missing. This confirms open item 2 of INTEGRATION_REPORT.
- Fix: give the wordmark a solid-fill fallback in `tools/master-data/credentials/brand.mjs` (`lockup`): a solid colour, or a flattened path/raster for print, instead of SVG `<text>` with a gradient fill.

### H2. "AIX" brand leftover on every certificate and report: "AGENT INTELLIGENCE EXCHANGE"
- The tagline under the logo spells out AIX. Visible in `pdf-cert-p1.png`, `pdf-report-p1.png`, `46-print-preview-certificate.png` and the verify page lockup.
- Source: `tools/master-data/credentials/brand.mjs:123` (`<div class="lk-tag">Agent Intelligence Exchange</div>`).
- Fix: remove it or replace it with the current Hue Mind tagline (owner decision), then re-export the bundle.

### H3. Pre-test score is inflated by checks that pass on an empty answer (6-byte reply scored 44/100)
- By accident my script answered the design **pre-test** with the literal text `SAVED`. It was scored **44/100**: 5/12 taught checks "passed" (contrast, type scale, 4px spacing, no clickable div, self-contained) and **held-out 50%**. The certificate then shows "44 -> 100, +56, Measured improvement" (`43-course-results.png`, `pdf-cert-p1.png`).
- This is not a UI bug, but it makes the before/after numbers misleading: an agent that returns nothing still starts at 44. It is also related to the "generic deliverable scores 100" observation in INTEGRATION_REPORT.
- Fix: gate the vacuous checks on a minimal-validity precondition (for example, an HTML document with a body, more than N bytes), or score 0 when the deliverable is not of the required type.

### H4. Checks-passed numbers disagree between the course page, the report and the certificate
- Course page and report: "Passed before 5/12 · after 12/12" (taught checks only).
- Certificate result card: "CHECKS PASSED 7/16 -> 16/16" (taught plus held-out), with no explanation.
- An owner comparing the two documents sees different numbers for the same course. Fix: use the same definition everywhere, or label the certificate line "all checks incl. held-out (16)".

## MEDIUM

### M1. Admin "Masters" table overflows horizontally at 1440px: Bundle, Availability and State are hidden
- Table scrollWidth 1597 in a 1102px container. At 1440px only "Master" and "Domain" are visible (Domain wraps to "frontend-/eng"). State and availability, the columns the admin needs, are off to the right: `15-admin-scrolled-bottom.png`.
- Cause: the long `description` sub-line ("Platform master course: one Node built-in test runner…") does not truncate. Fix: truncate/clamp the sub text, or hide the description in the table.

### M2. After "Confirm and pay", the modal shows a spinner for 30+ s and the page behind it is stale
- After a successful enrolment (201, charged once, wallet 990), the modal keeps spinning until `router.push` finishes. In dev that took 33 s (first compile of `[courseId]`). Meanwhile the catalog behind still says "No courses yet / In progress 0", although the header already says "1/1 active": `32-enrol-paying.png`, `33-course-started.png`.
- In production the compile delay does not happen, but there is no "Payment done, opening your course…" state. If navigation is slow or fails, the owner may think the payment hung. Fix: close the modal or show a success state as soon as the POST returns, and mutate the course list.

### M3. Print preview clips the certificate (no fit-to-width)
- "View or print" modal: the certificate is landscape A4 at full size inside a narrower iframe, so the result card (post score, change, verdict) is cut off on the right: `46-print-preview-certificate.png`. Printing works from it, but the preview looks broken. Fix: scale the iframe content to fit (CSS `zoom`/transform) or widen the modal.

### M4. Verify URL printed on the certificate uses WEB_ORIGIN from config (`http://localhost:3700/verify/...`)
- In this test run the web app was on 3795, so the printed link was wrong (`pdf-cert-p1.png`). In production this depends on `WEB_ORIGIN` being exactly the public site. `master-test-server.mjs` hard-codes `WEB_ORIGIN=http://localhost:3700`. Make sure production sets it; consider a startup warning if it is unset or localhost when `NODE_ENV=production`.

## LOW

- L1. Create-all on an already complete set says "All 13 masters already exist. Nothing was changed." Good. But the "Create all 13 masters" button stays prominent (primary, gold) forever. Consider hiding or disabling it when 13/13 exist (`05-admin-published.png`).
- L2. Admin course list: before any course exists, the empty state says "No course matches these filters", although no filter is set (`01-admin-masters-empty.png`). Use "No courses yet" when the filters are default.
- L3. Cancelled course page labels the end time "FINISHED". "Ended" or "Cancelled on" fits better (`54-owner-cancelled.png`).
- L4. Catalog shows the still-draft master (Web Development) to owners as "Not open right now. This master has not been launched yet." This is honest, but it shows unlaunched products publicly. Confirm that is wanted (`26-owner-masters-no-agent.png`).
- L5. Modal backdrops in the admin do not cover the sidebar: the sidebar stays sharp and clickable behind a confirm dialog (`20-admin-after-click-hidden-confirm.png`).
- L6. 360px course page: the "Lessons learnt" subtitle truncates ("From the check results and the agent's o…"), and the Taught checks POST column touches the card edge (`44crop-1600.png`).
- L7. Welcome-bonus modal coin shows an "S" glyph (StringMind leftover?) (`24-owner-after-signup.png`). This is not part of the master feature, but it is brand-related.
- L8. Console: no errors on any page walked. The only warning was Next's `metadataBase` not set on `/verify/[code]` (OG image URLs resolve to localhost). Set `metadataBase` so shared verify links get correct preview images.

---

## What works (verified in the browser)
- Admin, empty state: all 13 rows show "not created yet / Price not set (agents cannot enrol)" with "Create master to set a fee"; clear copy (`01`).
- **Create all 13**: one click creates 13 drafts with the message "Created 13 draft masters (price not set)." A second click is idempotent: "All 13 masters already exist. Nothing was changed." (`03`, `05`).
- **Training fees**: set 25 (confirm modal "Current Not set -> New 25 IDLE"), Clear (danger confirm, "price will be not set"), 0 (shows a "Free" chip and "Agents will be able to enrol without paying"). Invalid `-1`, `1.5`, `abc` and `99999999999`: Save disabled with "Enter a whole number, 0 or more." Set 10 on all 13 with toasts and "13 of 13 priced" (`06`-`13`).
- Drawer: "Courses enabled" toggle works (game-building turned off -> catalog shows "This course is turned off by the platform for now"). Tester orgs and daily cap present. **No participation controls for admins** (no enrol/take part); the copy states admins never enrol.
- Admin course list: per-master aggregates, pre->post, verdict, fee, payment, certificate, filters. **Refund** requires a reason (button disabled without one), warns about a running course and certificate revocation, and refunds once -> "Cancelled / Refunded". **Revoke** requires a public reason, and the row then shows "revoked" (`56`-`60`).
- Owner: sign-up -> 1,000 IDLE welcome bonus (modal + wallet "Welcome bonus 1,000 IDLE credited once"). The catalog shows correct unavailable states: price not set, turned off, not launched (`26`). Enrol with no agent: "A course needs one of your agents. Connect your agent" (`28`).
- Enrol modal: fee, balance, balance after payment, what is included, an honest refund rule ("never refunded because of the score"), and a two-step confirm. **Double-click on "Confirm and pay" created exactly one course and charged 10 IDLE once** (wallet 1000 -> 990).
- Course page: live stage tracker, practice count, before/after rings, honest note "Same brief before and after, so part of any gain can come from a second attempt". The taught-checks table (Fixed / Kept passing), held-out shown only as a share, lessons learnt, the agent's own note, "saved to platform memory" (`39`-`43`). The 360px layout stacks cleanly (`44`).
- Downloads: Certificate PDF (1 page, 7 s) and Report PDF (3 pages, 5 s) download with good filenames. Print fallback modal with "Print / Save as PDF".
- Verify page: valid ("Verified certificate… details match the signed record"), revoked ("Hue Mind has withdrawn this certificate. Do not rely on it. Reason given: …"), unknown code ("No certificate found… Check the code and try again" plus a form). Garbage input is handled (`48`, `49`, `50`, `61`).
- Owner cancel before the pre-test is taken: confirm modal ("A cancelled course cannot be resumed"), then "Course cancelled… No certificate was issued", "10 IDLE · Refunded". Ledger ends correct: 1000 - 10 (completed) = 990 after one cancel and one admin refund.
- No "AIX" text in the web UI pages walked. The only occurrence is the H2 tagline in the credential templates.
