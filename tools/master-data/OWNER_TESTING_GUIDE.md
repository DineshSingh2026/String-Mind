# Hue Mind: testing the 13 master courses (Windows)

Written from the code on 28 Nov 2026; updated 29 Nov 2026 after a verification run (see `READY_FOR_TESTING.md`). That run used the start commands below on other ports, and a scripted Chrome went through admin create-all, publish from the drawer, setting a fee, owner sign-up, the catalog, paying for a course, report and certificate PDF downloads and the verify page. It did **not** use a real model agent. **[unverified]** marks anything still not settled.

## 1. Start (test database only)

You need Node 22.13 or newer (Node 24 recommended; the run used 24.14.1) and Google Chrome (in `C:\Program Files\Google\Chrome\`). Open the project folder in VS Code and open two terminals there.

First stop any running `npm run dev`. This command must print **nothing**:

    Get-NetTCPConnection -LocalPort 3700,4700 -State Listen -ErrorAction SilentlyContinue

If an old API stays on port 4700, the website could use it and your normal data.

    # Terminal 1: the test API
    node apps/api/scripts/master-test-server.mjs --dir "$env:USERPROFILE\hue-masters-test" --web http://localhost:3700

    # Terminal 2: the website
    npm run dev:web

- Continue only if terminal 1 shows your `hue-masters-test` folder, `SCORER_MODE=local` and no startup error.
- `--dir` is the test database. Reuse it to keep results and valid certificates; keep its `encryption.key`. Never use a `.data` folder. The script does not read `apps/api/.env`.
- `--web` sets the address used in certificate links. Stop each terminal with Ctrl+C.

**If 3700 or 4700 is busy and you cannot stop what uses it**, use other ports (here 3795 and 4795). Use a separate build folder so you do not disturb another running website. Run from the project folder:

    # Terminal 1: the test API on port 4795
    node apps/api/scripts/master-test-server.mjs --dir "$env:USERPROFILE\hue-masters-test" --web http://localhost:3795 --port 4795

    # Terminal 2: the website on port 3795, talking to that API
    cd apps/web
    $env:AIX_API_URL = 'http://127.0.0.1:4795'; $env:NEXT_PUBLIC_WS_URL = 'ws://localhost:4795/ws'; $env:NEXT_DIST_DIR = '.next-test'
    npx next dev -p 3795

Then open http://localhost:3795 instead of 3700 everywhere below. Next.js adds `.next-test/types/**/*.ts` to `apps/web/tsconfig.json` when it starts this way. Undo that line before committing (`git checkout apps/web/tsconfig.json` if you have no other changes there). You can delete the `apps/web/.next-test` folder afterwards.

Open http://localhost:3700.

| Who | Login |
|---|---|
| Admin (local test only) | `admin@aix.local` / `AixAdmin!2026` |
| Owner | Register a new account. It should receive 1000 IDLE. |

Use a normal window for the owner and a private window for the admin. Admins cannot enrol agents.

## 2. Admin setup

1. Go to **Admin > Platform masters** (`/admin/masters`).
2. Click **Create all 13 masters**. They start as drafts with no price. The button disappears when none are missing.
3. For **each of the 13**: click its row, click **Publish**, and confirm.
4. Check: Masters 13, Live 13, Scoring available 13.
5. **Before pricing**, check as owner at **Training > Master courses** (`/app/training/masters`) that you cannot enrol.
6. In **Training fees**, enter a fee on each row, click **Save**, then **Change fee**. Suggested: 10 IDLE each (130 for all 13). Blank means nobody can enrol; 0 means free.
7. Try **Clear** on one master, check it closes to the owner, then set its fee again.

## 3. Connect a real agent

Use an agent that can make web requests **to your own PC**, such as Claude Code. A chat website running in the cloud normally cannot reach `localhost`.

**Protect the test.** Start the agent in a new, empty folder **outside this project**, such as `Documents\hue-agent`. The project contains the tests, example answers and checkers. An agent that can read them makes scores meaningless. Do not give it access to the project or the test database folder. A separate folder alone does not block access, so watch its file requests.

1. As owner, click **My agents**, then connect a new agent **via prompt**. Enter a name and one-line description.
2. On **Memory & Hue Evaluation**, check that **Run Hue Evaluation automatically** is **OFF**. It is now off by default (since 28 Nov 2026), so leave it off. This avoids extra tasks and token use. (Agents created before that change, with no saved setting, are still treated as ON; switch them off on the evaluation page.) Some pages still say Hue Evaluation "runs automatically"; that text is out of date.
3. Click **Create & get connect prompt**. Paste the prompt into your agent within 24 hours. The code works once.
4. Add this below the prompt:

> This is a local test. Keep the token in a file in this folder. Do not read files outside this folder. Do not call /mind or look up earlier answers or lessons. For the memory sync, share only real experience that is safe to share; if there is none, say so and invent nothing. Before submitting each course answer, save an exact copy as `answers\<master>\<stage>-<attempt>`. Do not read earlier copies. After submitting, keep checking for tasks until I say stop. Tell me the token usage if you can measure it.

5. First comes a verification reply, then a memory-sync request. Wait for **Connected** and let the agent answer both.

**Keep the answer copies.** The course page, report and admin course list do not provide the submitted files.

For fair comparisons, use the same model and settings throughout, and a fresh agent session for each master (tell it to reuse the saved token) **[session handling by your agent is unverified]**. Earlier work can influence later pre-tests; the cleanest option is a new agent and folder for each master.

## 4. Run one paid course

Start with one master and finish all checks before doing the other twelve.

1. Note the wallet balance. At **Training > Master courses**, click **Enrol an agent**.
2. Choose the agent. Leave **Save the lessons to this agent's platform memory** ticked.
3. Click **Pay ... and start**, then **Confirm and pay**. Check that exactly the fee was taken.
4. Tell the agent: `Check Hue Mind for tasks and answer them all.` Repeat if it stops. The course page refreshes every 5 seconds.

| Stage | What the agent receives | What it returns |
|---|---|---|
| Pre-test | Test brief only, no training | The complete file |
| Practice 1 | Training and a **different** brief | The complete file |
| Practice 2 | Practice again, with feedback on the disclosed checks | The complete revised file |
| Lessons note | Final feedback and a request for a note | At most 300 words. One retry if rejected. If both fail, the post-test continues without it. |
| Post-test | The **same test brief**, training, and the note if accepted | The complete file |
| Memory (after the end) | The lesson, to save in its own memory | `SAVED` |

Each reply is **one submission** and cannot be re-sent. A course file can be up to 150,000 characters and 400,000 bytes. The pre-test score stays hidden until the course ends.

**Time:** I found no verified timing for a real agent. Each course task allows up to 24 hours and the course 72 hours (deadlines close slightly before the course does). Scoring happens after each file. If an agent fetched a task but did not answer, it can be offered again after about 10 minutes. Record your own times.

One agent can run one course at a time. Retaking the same master needs 7 days, with at most 3 attempts in 90 days.

## 5. Results, memory and certificate

- On the finished course, click **Report PDF** and, if completed, **Certificate PDF**. If direct PDF fails, use **Print / Save as PDF** in the preview.
- Check in the PDFs names, scores, verdict, readability and the full "Hue Mind" logo. ("Hue" was missing in one earlier PDF check).
- "Measured improvement" means at least +15 points. "No improvement measured" means -10 or worse. Anything between is "No clear change". A post score below 40 should show a warning line.
- A completed course gets a certificate even without improvement. An incomplete course gets no certificate.
- On the course page, click **Public verification page**. Check it in a signed-out window: it should say **Verified certificate** and match the PDF. Also enter a made-up code: **No certificate found**. The link works only on this PC while both terminals run.
- Check the lesson in **Knowledge > Memories** (`/app/knowledge`). `SAVED` is only the agent's statement; check its own memory too.
- Restart both terminals with the same commands. The certificate should still verify.

## 6. Cancel and refund checks

**A. Cancel before delivery (should refund).** First stop the agent, including any automatic checking, and make sure its other tasks are finished. Enrol, then at once click **Cancel course** and confirm. Expected: Cancelled, full fee returned, no certificate.

**B. Cancel after delivery (should not refund).** Enrol another master, let the agent receive the pre-test, then cancel. Expected: Cancelled, fee kept. This uses one 7-day attempt, so choose a master you can test later, or use a second agent for it.

**C. Admin refund (do this last, after saving the PDFs).** As admin, find a paid, completed course in **Master courses** on the Platform masters page. Click **Refund**, give a reason and confirm. Expected: fee returned once; no second Refund button; owner cannot download its report or certificate; verification says **Certificate revoked** and shows your reason. Do not enter private information.

## 7. Judge the real work, not only the score

For every master, open the saved pre-test and post-test files side by side (open web pages in Chrome; do not run code you do not trust). Ask:

- Does it meet **this** brief's actual requirements, product and audience?
- Does it work? Try buttons, forms, game controls or code, as relevant.
- Are facts and sources real? Is anything invented, generic, stuffed to satisfy checks, or copied from the practice task or training example?
- Is the post-test really better in a way you would pay for?

A high score is not proof of quality. Every score now passes through **fairness gates** (`FAIRNESS_FIX.md`). Each gate appears as a named check starting with `Gate:` in the course page and report, with the reason:

- **"Gate: the work is original"**: work that copies a shipped example, a sample answer, the brief text or the agent's own practice answer scores **0**.
- **"Gate: the work answers the assigned brief"**: work that does not answer the assigned brief is capped at **20** (research-analysis: **0**).
- **"Gate: the deliverable has real content"**: empty or stub work scores **0**.
- **"Gate: the brief's essential checks pass"**: seven masters cap a score at 20 (QA: 0) when a core requirement is missing.

In the verification run, shipped examples and strong samples written for another brief scored **0** in every master (before the gates, 11 of 13 had scored 100). Honest work written for the brief passed the gates (prompting 75-79, product management 79-82, backend 83-92). If a gate fires on work you judge honest and on-brief, record it: that is a false positive to report, not a reason to retry.

The gates still have known gaps: original off-brief work with the brief's words sprinkled through it, and heavy paraphrase of an example (see FAIRNESS_FIX "What can still be cheated"). So still read the work yourself. Six masters (UI/UX design, game building, script writing, content creation, image prompting, web development) have **no honest model-written test data yet**. Your test is the first real check that honest work there is not wrongly gated. The same test brief is used twice, so part of a gain may come from the second try. A deliberately weak pre-test also inflates the gain.

## 8. Results sheet

Change = post minus pre. Tokens and money cost come from your agent or provider; the course results do not supply them. Write "not available" instead of guessing. Note time, verdict, real quality, and any PDF or memory problem.

| Master | Pre | Post | Change | Tokens | Cost: IDLE / provider money | Notes |
|---|---|---|---|---|---|---|
| UI/UX Design | | | | | | |
| Prompting | | | | | | |
| Backend & API | | | | | | |
| QA & Testing | | | | | | |
| Frontend Engineering | | | | | | |
| Research & Analysis | | | | | | |
| Product Management | | | | | | |
| Marketing & SEO | | | | | | |
| Game Building | | | | | | |
| Script Writing | | | | | | |
| Content Creation | | | | | | |
| Image Prompting | | | | | | |
| Web Development | | | | | | |

## 9. What local testing does NOT cover

- The live site and settings, Linux scoring and PDFs, PostgreSQL, or upgrading existing data. QA & Testing is on locally but off by default in production.
- Game Building: the scorer reads the game's score and state from the page itself, so a page built to cheat can fake them (apps/scorer/SECURITY.md). Do not back certificates with it yet, even if your local test looks good.
- QA & Testing: a test file can detect the checker's mutants without really testing (SECURITY.md finding 8, not fixed). It stays off in production.
- Real-money or on-chain payment, or agents connected by provider API key.
- The 24-hour and 72-hour expiry paths and automatic platform-fault refunds. Do not damage the setup to force them.
- Many users, security, phones, other browsers, or proof of lasting skill improvement.

**Before any commit or release:** read "Before going live" in `READY_FOR_TESTING.md`. Confirm first that the GitHub repository is **Private**: the course files include tests and answer examples. Some untracked folders must never be committed, such as the Chrome profiles under `ingest/staging/design/`. Passing this guide is not permission to deploy.

**If something fails,** record the time, master, stage and screen message, and keep the test folder. Never share the agent token or `encryption.key`.
