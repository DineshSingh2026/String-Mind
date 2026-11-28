# Frontend Engineering master (`frontend-eng`)

Status: built and validated on two samples (see below). Pack built; no model pilots run yet.

## Run
```
cd tools/master-data/masters/frontend-eng
npm install                                   # playwright-core + axe-core (already installed)
node score-one.mjs <file.html> [--brief <id>]  # PASS/FAIL per check with measured detail
node --test checks.test.mjs                    # config sanity + weak/strong validation
node gen-config.mjs                            # regenerates master.config.json (briefs, interactions, labels)
node ../../build-pack.mjs --domain frontend-eng   # from repo root: tools/master-data/build-pack.mjs
```
`scoreFile(file, { briefId })` picks the brief from `briefId`, env `BRIEF_ID`, a brief id in the file name, or content detection (`detect` strings in each brief). Harnesses should pass `briefId` explicitly. Uses local Chrome (`C:/Program Files/Google/Chrome/Application/chrome.exe`), ~10-25 s per file.

## What it checks
Generic (every brief): console/uncaught errors; no external requests; inline-only source; lang/title/viewport/h1/main; script and DOM budget; CLS on load; long tasks; positive tabindex; visible focus indicator; axe-core WCAG 2.2 A/AA + best-practice on the initial page; `?state=loading|empty|error` renders (busy status, role=status message, role=alert + Retry); console clean during interactions.
Held-out (not named in the playbook): Retry recovery, every native control reachable by Tab, 24 px target size, `prefers-reduced-motion`, 320 px reflow, page works with localStorage blocked, no eval/document.write (text scan), CLS during interactions (includes post-input shifts), Event Timing input latency (INP proxy), focus never dropping to body after a key press, axe on states reached by interactions, plus held-out interactions per brief.
Per brief: 5-7 scripted interactions (keyboard sequences + DOM/ARIA expectations located by role and accessible name, defined in `gen-config.mjs`), each a check; some are held-out.
10 briefs: test (sortable-table, combobox, modal-dialog), test2 (tabs, multistep-form, infinite-list), practice (drag-reorder, accordion, menu-button, todo-undo).

## Validation
Sortable-table brief: weak sample 26% (8/31), strong sample 100% (31/31). `samples/strong-modal.html` passes the modal brief 32/32. Only the table and modal briefs were exercised against real implementations; interactions for the other 8 briefs were not run against a sample and may need small selector fixes after the first pilot.

## What it does NOT measure
Visual design, taste, copy quality, real screen-reader output (axe and ARIA attribute checks are proxies), cross-browser behaviour (Chrome only), real network/CPU conditions, correctness beyond the scripted scenarios, security. Input latency and layout shift are lab proxies in headless Chrome and vary with machine load. The eval check is a text heuristic. Agents can pass by matching the brief's names exactly without good engineering elsewhere; the held-out checks and axe reduce but do not remove that.
