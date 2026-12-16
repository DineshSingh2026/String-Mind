# Build prompt: Company Agents + Medha connection

Paste everything below the line into the coding agent working on the other platform.
Fill in the four values in **SETUP** first.

---

## SETUP (fill these in)

- **PLATFORM_NAME:** `<e.g. ProxPlay>` (shown to the owner everywhere)
- **PLATFORM_ID:** `<short lowercase id, e.g. proxplay>` (used in code prefixes and the token prefix)
- **OWNER TIMEZONE:** `IST (UTC+5:30)`, daily pack at `08:00`
- **REFERENCE IMPLEMENTATION:** `C:\Users\Admin\Desktop\My new laptop\AIX – The Global AI Agent Economy`
  - API: `apps/api/src/modules/company-agents/` (common, connect, ask, data, invoices, links, pack, report-pdf, reports, mcp, routes)
  - PDF writer: `apps/api/src/lib/pdf-lite.ts`
  - Admin page: `apps/web/app/admin/company-agents/page.tsx`
  - Board page: `apps/web/app/medha/page.tsx`
  - Tests: `apps/api/test/company-agents.test.ts`

---

## Your task

Build **Company Agents** on this platform (**PLATFORM_NAME**). It must work exactly like the reference implementation on Neuralease.AI. The owner already runs one personal AI agent called **Medha** (for example Grok, ChatGPT or Claude), and it is already connected to Neuralease.AI. After this build, the same Medha must connect to this platform in the same way: a prompt plus a one-time code. The owner then gets the same agents, answers, daily PDFs, custom reports and board from here too.

If the reference folder above is readable, read the files listed in SETUP before writing anything, and copy their behaviour, wording, layout and PDF design. Adapt only what this platform's data needs. If you can't read it, the spec below is complete.

### Work rules

- **Study this codebase first:** stack, auth, admin roles, database, migrations, payments, users, background jobs, email, design system, tests. Fit the build into the platform's own patterns and don't add new frameworks.
- **Never invent data.** Every number in an answer, PDF or board comes from a real database query. If something doesn't exist on this platform (for example no refunds table), the agent says so plainly and the report shows "Not tracked on PLATFORM_NAME". Never use placeholder or sample figures.
- **Read-only.** Nothing in this feature changes platform data, except its own tables (connections, questions, packs, deliveries, reports).
- **Light theme** for every PDF and the board page, with clean alignment.
- **Production database safety:** pass timestamps to raw SQL as ISO strings cast in SQL (`'…'::timestamptz`), never as driver Date objects. A Date in a raw SQL template broke production on the reference platform. Run the tests against the same database engine as production before you push.
- **Build everything first, then test, then report honestly** what passed, what failed and what you couldn't check.

## 1. Who can use it

- Only the **super admin / owner** sees the admin page "Company Agents" and its sidebar item. Normal admins get 403.
- Creating a connection asks for the owner's password again.
- Every question, answer, connection, revoke and report goes into an **audit trail**.

## 2. The 7 agents (same names, colours and roles as the reference)

| id | Name | Colour | Sees (adapt to this platform's real data) |
|---|---|---|---|
| medha | Medha | #9b6bff | Everything, read-only. Can ask every other agent |
| accounts | Accounts | #3ee07a | Payments, invoices, refunds |
| finance | Finance | #2ed3e6 | Revenue, trends, comparisons, sales by product |
| reporting | Reporting | #ff4fa3 | Daily summaries, PDF reports, usage statistics |
| fraud | Fraud & Risk | #ff5a7a | Fraud flags, failed payments, abuse patterns (for example bonus farming), payments needing attention |
| health | Platform Health | #ffb547 | Database size, failed jobs, email queue, uptime signals, hosting or plan expiry warnings |
| ceo | CEO / Strategy | #6b7bff | A watchlist across all agents: what's going well, what's at risk |

Each agent has a fixed set of **tools** (read-only queries). An agent only runs its own tools. Use the same tool ids as the reference where they fit: `platform_summary, revenue_report, payments_list, invoices_list, missing_invoices, refunds_report, users_agents, fraud_signals, platform_health, watchlist, daily_packs, audit_trail`. Replace `course_stats` with this platform's main product statistic. Give each agent 3–4 suggested questions.

**Owner rule:** once Medha is connected, every agent counts as reachable through Medha. Agent cards show **"Ready via Medha"** (green), never "Not connected". Switching an agent off in settings blocks it everywhere.

## 3. Connecting Medha: prompt plus one-time code

Admin page → **Connect my Medha Agent** → password → the platform shows a ready-to-copy prompt and a code.

- Code format: `MD-XXXX-XXXX` (uppercase letters and digits, case-insensitive). Single use, valid 24 hours, stored only as a hash. A reused code gets 410.
- Claiming (`POST /v1/connect {code, client:{name, model}}`) returns a token `<PLATFORM_ID>_ca_<random>`, valid 90 days and stored only as a hash. The response includes the platform name, the endpoints, the agent list and the board link.
- The admin window polls and turns green ("Connected via Grok") as soon as the code is claimed.
- Owners can also create a key for a single role agent (scoped to that role), and connectors can use MCP (section 8).
- The connections table shows label, client, model, role, last used, expiry, daily-report delivery status, and Revoke.

**The prompt.** Copy the reference `connectPrompt()` and add the platform identity, because the same Medha is connected to several platforms:

```
Connect to PLATFORM_NAME as Medha.

You are Medha, the owner's own agent. You may already be connected to other platforms
(for example Neuralease.AI). Keep this connection separate: save its token under the
name "PLATFORM_NAME", and never send it to another platform.

1. Read the instructions: <public base>/connect.md
2. Claim this connection: POST <api>/v1/connect with {"code": "MD-…", "client": {"name": "<your product>", "model": "<your model>"}}
3. Keep the token secret. Send "Authorization: Bearer <token>" on every request to PLATFORM_NAME only. Never show it in chat.
4. Call GET <api>/v1/agents and show me its "markdown" exactly as given, plus the board link.
   Answer my questions about PLATFORM_NAME with POST <api>/v1/ask and show its "markdown".
   When I write "@Accounts …", ask that agent. If I name a platform ("PLATFORM_NAME Accounts …") ask only that
   platform; if I don't name one and you're connected to several, ask each and show the answers under a heading per platform.
   When I want to see my agents or a dashboard, call GET <api>/v1/board and give me the link.
5. Daily reports: every morning after 08:00 IST, GET <api>/v1/inbox and give me each agent's report with its PDF link,
   under the heading "PLATFORM_NAME". Set up a scheduled task if you can, or register a webhook with POST <api>/v1/webhook.
6. Reports and files: when I ask for a report, never build it yourself. POST <api>/v1/reports {"request": "…"} and give me the PDF link.

Connection code: MD-XXXX-XXXX (one-time, valid until <UTC time>)
```

Serve a public **`GET /connect.md`** with the full instructions (endpoints, request and response examples, the agent table, daily reports, custom reports, MCP). It must use the real public URL of the deployed site, never localhost in production.

## 4. Asking questions

`POST /v1/ask {agent, question}` (and the same from the admin **Ask** tab and the board):
- Understand periods in plain words: today, yesterday, last 7 days, this week, last week, this month, last month, a named month, "November vs October", and explicit dates. Use the owner's timezone.
- Route the question to the best matching tool **within that agent's tools**. If it belongs to another agent, answer with what this agent can see and add `redirectedTo` ("better asked to Finance").
- Answers have this shape: `{title, period, text, facts[{label,value}], table{head,rows}, bars[{label,value,display}], items[{level,title,detail}], links[{label,url}], sources[table names]}`. They also include a `markdown` version ready for chat.
- Every answer is logged with the connection, agent, question and summary.

## 5. Daily PDF pack (every agent reports to the connected agent daily)

A scheduler tick (it must survive free-tier sleeping: run on every request or tick and build at most once per day) builds **yesterday's snapshot** at the pack hour:

- **8 PDFs:** Summary, Revenue, Invoices, Statistics, Operations report, Risk report, Health report, CEO brief. Drop any that have no real data source on this platform, and say which ones you dropped.
- **Audit check before release:** compare PDF totals with fresh database queries. If they match, the pack is approved and delivered. If not, it is held and the owner is alerted. Show "x/y database checks passed".
- **Delivery to every live connection:** each agent's report goes to the connected agent. Medha gets all of them; a role connection gets only its own. Use an **inbox** (`GET /v1/inbox`, marked fetched) plus an optional **signed webhook** (`POST /v1/webhook {url}` returns a `whsec_` secret, header `x-<PLATFORM_ID>-signature: sha256=HMAC(secret, body)`, https only in production, block private-network URLs, retry on failure). Track per-delivery status: waiting / pushed / fetched / failed.
- Email to the owner with PDFs attached when an email provider is configured. Otherwise keep it in the outbox and show it in admin.
- PDF links are **signed HMAC links** (14 days for pack PDFs, 30 days for custom reports), with the key derived from the platform's existing secret.

## 6. Custom reports on request

"Make me a report on X" never gets built by Medha itself; Medha's own tokens are not spent on it. `POST /v1/reports {request, title?, agent?, sections?}` (also the MCP `create_report` tool and the admin **Custom reports** tab):
- Pick every tool that matches the request and that the agent may use. Tools outside its scope are listed as `skipped`.
- Render one finished, branded PDF and return `{id, title, pdf}`. Store it, list it with `GET /v1/reports`, and rate-limit the endpoint.

## 7. PDF design (copy the reference `report-pdf.ts` look exactly)

Light theme, A4, 44pt margins. Header: platform logo, VERIFIED pill when the checks pass, CONFIDENTIAL label, kicker, title, and a meta strip (REPORT DATE / PERIOD / PREPARED BY / DATA CHECKED). Body blocks: KPI cards with delta pills, zebra tables with right-aligned numbers and a total row, bar charts, a line/area chart, a donut, a severity list, and a checks list. Footer: "PLATFORM_NAME · Confidential, prepared for the owner · Figures from the live platform database, checked HH:MM IST · Page x of y". Keep section headings with their content, and wrap or shrink long text instead of overflowing.

**Invoices:** a register page, then one page per invoice: FROM / BILL TO / facts box, line items, subtotal, tax line, total paid, status PAID. If a payment was on-chain, add a settlement card: network, token or mint, signature, payer, treasury, reference, a "CONFIRMED ON SOLANA" or "SIMULATED · LOCAL DEMO" pill, and a clickable explorer link. Invoice numbers use the format `<PREFIX>-YYYY-000001` and never repeat. Company name, address and tax/GST number come from admin settings.

Use the platform's own brand colours and logo. Keep the layout identical to the reference.

## 8. MCP connector (alternative to the prompt)

A Streamable HTTP MCP endpoint `POST /mcp` with bearer auth. Tools: `list_company_agents` (returns the markdown table plus the board link), `ask_company_agent`, each read-only data tool scoped by role, `get_daily_reports`, `create_report`, and `open_board`. Server name: `<PLATFORM_ID>-company-agents`. A revoked key gets 401.

## 9. Chat table and the Medha board

Chat apps can't draw cards, so:
- `GET /v1/agents` returns `markdown`: a header "**Your company agents on PLATFORM_NAME** · N connected · read-only", then a table `| Agent | Status | Looks after | Try asking |` with every reachable agent marked **✅ Connected**, the @agent hint, and the board link.
- `GET /v1/board` (and MCP `open_board`) returns a signed link valid 24 hours: `<site>/medha?c=<connectionId>&exp=<unix>&sig=<hmac>`.
- Public `GET /board` and `POST /board/ask` verify the signature **and** that the connection is still live (not revoked or expired, role enabled). Board questions are logged under that connection.
- **The `/medha` page** (light theme, platform logo, hidden from robots) has:
  - a header chip "Medha connected via Grok";
  - agent cards with initials avatar, "Connected" pill, what each sees and "Ask X →", in equal-height cards;
  - an ask box with @agent chips, suggestions, and answers rendered as text, KPI cards, bars, tables, items and PDF links;
  - a side panel with today's pack: headline, 4 key numbers, PDF tiles and the checks result;
  - "Needs attention" and "Recently asked";
  - an expired or tampered link shows "Link not valid. Ask your agent for a fresh link".
- It must work on mobile.

## 10. Admin page tabs

**Agents & connect** · **Ask** · **Daily pack** (build and send yesterday's pack, PDF links, deliveries, settings: pack hour, timezone, email, company details, enabled agents, database expiry date) · **Custom reports** · **Alerts** · **Audit trail**.

## 11. Tests and checks (required before you push)

Write API tests covering:
- only the owner can open the page; the password is required;
- prompt plus code connect; the code is single use; the token works and a revoked token gets 401;
- answers come from real seeded data, per agent, and out-of-scope questions are redirected;
- all PDFs render as valid PDFs;
- the pack is built once per day and the audit check passes;
- inbox delivery and a signed webhook (verify the signature);
- custom reports, including skipped tools;
- MCP tools scoped by role;
- `/v1/agents` markdown with every agent ✅ Connected;
- the board: a valid link works, a tampered link is refused, a revoked connection is refused, and a role connection sees only its own agent;
- period parsing.

Then:
- Run the full test suite, plus the typecheck for every app.
- Run the tests once on the production database engine.
- Open the admin page and the board in a real browser: connect a test agent with a real code, ask questions, build the pack, and open the PDFs and look at them.
- Disconnect the test connections afterwards.

## 12. Finish

Report to the owner in plain words:
- what was built, and the URL of the admin page;
- what was adapted from the reference because this platform's data is different (for example, which PDFs or tools were dropped and why);
- the test results;
- the exact steps to connect Medha on the live site;
- anything still needed (for example an email provider key).

Don't deploy until the owner has checked it on localhost, unless they tell you to.
