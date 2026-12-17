# Studio Mosaic Whiteboard: Frontend Architecture Plan
Brief: fa-dev-08

## Executive summary

Studio Mosaic is a browser whiteboard for design workshops: up to 50 people edit one board of up to 20,000 objects, on desktop browsers and iPad Safari.

The plan is a client-rendered React single-page app. Board objects live in a conflict-free replicated document held in the browser, so offline edits merge later. A canvas renderer draws the scene outside React.

Targets at the 75th percentile on desktop: LCP 2.0 s, INP 200 ms, CLS 0.1.

Key decisions:
- AD-01: a client-rendered app with an installed shell for the board.
- AD-02: a local-first replicated document with per-user undo.
- AD-03: a canvas renderer with a spatial index, not SVG.

The biggest risk is offline editing on iPad Safari, where storage can be evicted (Assumption 5).

## Context and quality targets

Workshop facilitators and participants use the board on laptops and desktops, joining from offices, homes and trains. The team is 6 frontend developers, 2 of whom know graphics programming. The existing prototype draws everything as SVG and becomes unusable above 3,000 objects. The board list, sharing settings and billing are ordinary create, read, update and delete screens that need no special treatment.

Hard constraints from the brief:
- Up to 50 simultaneous editors and 20,000 objects per board.
- Other people's cursors and edits visible within 200 ms.
- Undo reverts only the current person's own actions.
- Offline editing with a merge afterwards.
- Desktop Chrome, Edge, Safari and Firefox; iPad Safari for viewing and light editing.
- Beta in 7 months with 6 frontend developers.

| ID | Attribute | Target | Source |
|---|---|---|---|
| QT-01 | Collaboration latency | Remote cursors and edits visible within 200 ms for 50 editors in one region | Brief |
| QT-02 | Scale and smoothness | 20,000 objects; panning and zooming keep frames under 16.7 ms at the 95th percentile on a 2020 laptop | Assumption 1 |
| QT-03 | Web vitals | LCP 2.0 s, INP 200 ms and CLS 0.1 or better at the 75th percentile on desktop | Assumption 2 |
| QT-04 | Accessibility conformance | WCAG 2.2 Level AA for every screen, with an accessible alternative to canvas-only actions | Assumption 3 |
| QT-05 | Browser and device support | Latest two versions of desktop Chrome, Edge, Safari and Firefox; iPad Safari for view and light editing | Brief |
| QT-06 | Offline | Edits made offline are kept and merged without loss when the connection returns | Brief |
| QT-07 | Undo | Undo and redo touch only the actions of the person who presses them | Brief |
| QT-08 | Delivery | Beta in 7 months with 6 frontend developers | Brief |

## Rendering strategy

| ID | Route | Rendering | Data | Caching | Auth |
|---|---|---|---|---|---|
| RT-01 | /boards | CSR | DQ-01, DQ-02, DQ-06 | Shell from the CDN; API data in the client query cache | Signed in |
| RT-02 | /boards/{boardId} | Native shell | DQ-02, DQ-03, DQ-04 | Service-worker cached shell; document replica in IndexedDB | Signed in, edit role |
| RT-03 | /boards/{boardId}/share | CSR | DQ-03 | Client query cache | Board owner |
| RT-04 | /settings/billing | CSR | DQ-02, DQ-05 | Client query cache | Account owner |
| RT-05 | /sign-in | SSG | None | Pre-built HTML on the CDN | Public |
| RT-06 | /v/{token} (view-only link) | CSR | DQ-07, DQ-04 | Shell from the CDN; document streamed, not persisted | Link token |

**Board (RT-02)** is an installed-style app shell. The page is a drawing tool, search engines have nothing to index, and the whole value is in the first interaction and in working without a network (QT-06). A service worker keeps the shell and the board's replica available offline, and a server-rendered page would add nothing here. Rendering on the server would also push work onto a layer that cannot draw to a canvas (QT-02).

**Board list, sharing and billing (RT-01, RT-03, RT-04)** sit behind sign-in, so nobody needs them indexed. They are client-rendered from a small static shell, which keeps hosting cheap and lets 6 developers share one mental model (QT-08, QT-03). **Sign-in (RT-05)** is the only page a stranger can reach, so it is pre-built at deploy time and loads in one round trip. **The view-only link (RT-06)** is the same viewer code without the editing tools, tuned for iPad Safari (QT-05).

Framework: Vite with React and React Router in its library (single-page) mode. There is no server rendering and no server components, so every component is client-side; there is no hydration step to budget for. The application shell is a static file set on a CDN. The collaborative document uses the Yjs CRDT library; the sync service and the REST API are the backend team's work (Assumption 4).

## Component tree

```mermaid
flowchart TD
  CMP01["CMP-01 AppShell"] --> CMP02["CMP-02 TopBar"]
  CMP01 --> CMP03["CMP-03 BoardListPage"]
  CMP03 --> CMP04["CMP-04 BoardCard"]
  CMP01 --> CMP05["CMP-05 BoardPage"]
  CMP05 --> CMP06["CMP-06 CanvasHost"]
  CMP06 --> CMP09["CMP-09 PresenceLayer"]
  CMP06 --> CMP11["CMP-11 TextEditorOverlay"]
  CMP05 --> CMP07["CMP-07 ObjectInspector"]
  CMP05 --> CMP08["CMP-08 Toolbar"]
  CMP05 --> CMP10["CMP-10 PresenceBar"]
  CMP05 --> CMP12["CMP-12 ConnectionBanner"]
  CMP05 --> CMP19["CMP-19 UndoRedoControls"]
  CMP01 --> CMP13["CMP-13 SharePage"]
  CMP13 --> CMP14["CMP-14 MemberList"]
  CMP13 --> CMP18["CMP-18 Dialog"]
  CMP01 --> CMP15["CMP-15 BillingPage"]
  CMP01 --> CMP16["CMP-16 SignInPage"]
  CMP02 --> CMP17["CMP-17 Button"]
  CMP08 --> CMP17
```

| ID | Component | Kind | Responsibility | Route |
|---|---|---|---|---|
| CMP-01 | AppShell | Layout | Router outlet, error boundary, session provider and skip link | All |
| CMP-02 | TopBar | Shared | Product mark, account menu, help link in a fixed position | All |
| CMP-03 | BoardListPage | Page | Lists boards with search and sort taken from the URL | RT-01 |
| CMP-04 | BoardCard | Shared | Thumbnail, title and last edit of one board; preloads the editor chunk on hover | RT-01 |
| CMP-05 | BoardPage | Page | Opens the document, creates the stores and wires the editor parts together | RT-02, RT-06 |
| CMP-06 | CanvasHost | Feature | Owns the canvas element, the render loop, hit testing and pointer input | RT-02, RT-06 |
| CMP-07 | ObjectInspector | Feature | Edits colour, text size and layer order of the selection | RT-02 |
| CMP-08 | Toolbar | Feature | Tool choice, shape and sticky-note presets | RT-02 |
| CMP-09 | PresenceLayer | Feature | Draws remote cursors and selections on a second canvas above the scene | RT-02, RT-06 |
| CMP-10 | PresenceBar | Feature | Avatars of the people on the board, with a polite join and leave message | RT-02, RT-06 |
| CMP-11 | TextEditorOverlay | Feature | A real text field placed over a note being edited, for input methods and screen readers | RT-02 |
| CMP-12 | ConnectionBanner | Shared | Shows offline, syncing and conflict-free states and the count of unsent changes | RT-02 |
| CMP-13 | SharePage | Page | Invite people, set roles and create or revoke view-only links | RT-03 |
| CMP-14 | MemberList | Feature | Table of members with a role selector for each | RT-03 |
| CMP-15 | BillingPage | Page | Current plan, seat count and invoices | RT-04 |
| CMP-16 | SignInPage | Page | Sign in with passkey, password manager friendly fields and a paste-friendly code field | RT-05 |
| CMP-17 | Button | Primitive | Accessible button with a 24 pixel minimum target | All |
| CMP-18 | Dialog | Primitive | Modal dialog with focus trap and return of focus | All |
| CMP-19 | UndoRedoControls | Feature | Undo and redo buttons and keyboard shortcuts for the current person | RT-02 |

All components are client-side. CMP-06 and CMP-09 are the only two that draw outside the React tree: they hold canvas contexts and read the scene directly, and React re-renders them only when the board identity changes.

## State ownership

| ID | State | Category | Owner | Source of truth | Lifetime |
|---|---|---|---|---|---|
| ST-01 | Board objects: notes, shapes, connectors, images, strokes | Shared | BoardDoc store, provided by CMP-05 | The replicated document, saved by the sync service; the browser holds a replica in IndexedDB | While the board exists |
| ST-02 | Viewport: pan offset and zoom | Local | CMP-06 | A mutable value read by the render loop, not React state | Until the board closes |
| ST-03 | Active tool and drawing style | Local | CMP-08 | Component state | Until the board closes |
| ST-04 | Selection: ids of selected objects | Shared | SelectionStore, provided by CMP-05 | The store itself | Until selection changes |
| ST-05 | Presence: remote cursors, names, colours and selections | Shared | PresenceStore, provided by CMP-05 | The awareness channel of the sync connection | While connected |
| ST-06 | Board list and board metadata | Server cache | DQ-01 | REST API | 30 s |
| ST-07 | Sharing settings and members of a board | Server cache | DQ-03 | REST API | 60 s |
| ST-08 | Plan, seats and invoices | Server cache | DQ-05 | Billing API behind our backend | 5 min |
| ST-09 | Search text and sort order of the board list | URL | CMP-03 | Query string of RT-01 | Until changed; shareable |
| ST-10 | Open board id and view or edit mode | URL | CMP-05 | Path of RT-02 or RT-06 | Until navigation |
| ST-11 | Undo and redo stacks of the current person | Local | CMP-05 | A per-person undo manager attached to the document | Until the board closes |
| ST-12 | Draft text in a note being edited | Local | CMP-11 | The text field, committed to ST-01 on blur | While editing |
| ST-13 | Connection status and number of unsent changes | Shared | ConnectionStore, provided by CMP-05 | The sync client | While the board is open |
| ST-14 | Signed-in person and plan | Server cache | DQ-02 | REST API | 5 min |

Rules for new state:
1. If a person would expect a link or the back button to restore it, put it in the URL and name the component that writes it.
2. If the server owns the fact, read it through a DQ and never keep a second version in a store. The one deliberate exception is the board document ST-01: it is a replicated document with its own merge rules, and it is the only copy the editor reads.
3. If only one component needs it, keep it local. Lift it to the nearest common parent when a sibling needs it.
4. Shared client state is for things that many parts of the editor must read at frame rate or without a render: the document, selection, presence and connection status.
5. Anything that changes per pointer move lives outside React state and is read by the render loop.

## Data fetching and caching

| ID | Data | Source | Fetched on | Cache key | Stale time | Invalidated by |
|---|---|---|---|---|---|---|
| DQ-01 | Boards of the signed-in person | REST: list boards | Client | boards:{sort}:{query} | 30 s | M1, M2, M3 |
| DQ-02 | Signed-in person and plan | REST: current account | Client | me | 5 min | Sign-out, M5 |
| DQ-03 | Members and roles of one board | REST: board members | Client | members:{boardId} | 60 s | M3, M4 |
| DQ-04 | Document state of one board | Sync service over a WebSocket | Client | doc:{boardId} | 0 s (live subscription) | Never; updates arrive as a stream |
| DQ-05 | Plan, seats and invoices | REST: billing summary | Client | billing | 5 min | M5 |
| DQ-06 | Board thumbnails | Image CDN | Client | thumb:{boardId}:{revision} | 1 h | A new revision number |
| DQ-07 | Resolution of a view-only link | REST: resolve link | Client | link:{token} | 60 s | M4 |

All REST calls go through TanStack Query. The document connection is not a query: it is a long-lived subscription managed by the sync client, and DQ-04 documents it so that the table covers every data source.

**Mutations**
- **M1 Create a board:** pessimistic. The request returns the new board id, and only then does the app navigate to RT-02. If it fails, the dialog stays open with a retry. It invalidates DQ-01.
- **M2 Rename or delete a board:** optimistic, because failure is rare and rollback is cheap. The card changes at once; on error the previous list snapshot is restored and a message explains it. It invalidates DQ-01 when it settles.
- **M3 Change a member's role or invite someone:** pessimistic, because permissions must never look granted when they are not. On failure the selector returns to its old value. It invalidates DQ-03 and DQ-01.
- **M4 Create or revoke a view-only link:** pessimistic. On failure the link stays as it was. It invalidates DQ-03 and DQ-07.
- **M5 Change plan:** pessimistic and handed to the billing provider's hosted page; the app waits for the return and shows the old plan if the return fails. It invalidates DQ-02 and DQ-05.
- **Editing the board** is not a REST mutation. Every edit is applied to the local replica first, which is optimistic by construction; the sync client sends it when it can. There is nothing to roll back, because the merge rules accept every edit; this is the reason for AD-02.

**Loading, empty and error states**
- RT-01 shows a skeleton list with fixed card height, which protects PB-03. An empty list offers one button to create a first board. A failed request shows an inline error with a retry button, and queries retry twice with backoff.
- RT-02 paints the toolbar at once, then the canvas with a progress bar while DQ-04 loads. If the replica is already in IndexedDB, the board opens from it and syncs afterwards. If the connection fails, CMP-12 says so and editing continues.

**Waterfalls**
- The route loader for RT-02 starts DQ-02, DQ-03 and DQ-04 in parallel, and the editor chunk is preloaded when a person hovers or focuses a BoardCard, so the chunk and the data arrive together.

## Performance budget

| ID | Metric | Target | Condition | Measured by |
|---|---|---|---|---|
| PB-01 | LCP on RT-01 | 2.0 s | 75th percentile, desktop on broadband, field data | Real-user monitoring with the web-vitals library |
| PB-02 | INP | 200 ms | 75th percentile, desktop, all routes including the canvas | Real-user monitoring with the web-vitals library |
| PB-03 | CLS | 0.1 | 75th percentile, desktop and iPad, all routes | Real-user monitoring with the web-vitals library |
| PB-04 | JavaScript on the RT-02 first load | 300 KB | Compressed (gzip), excluding code loaded on demand for export and billing | Bundle analyser and a size check in CI |
| PB-05 | Time for a remote edit to appear | 200 ms | 95th percentile, 50 editors, 20,000 objects, same region | Synthetic load test with scripted clients |
| PB-06 | Frame time while panning and zooming | 16.7 ms | 95th percentile, 20,000 objects, 2020 laptop | Performance marks in a lab run and a sampled field metric |
| PB-07 | Time until a 20,000-object board is editable | 3.0 s | 75th percentile, desktop on broadband, replica not cached | Custom performance mark sent with real-user monitoring |

LCP breakdown for RT-01 (the first board thumbnail is the LCP element):

| Phase | Budget (ms) |
|---|---|
| Time to First Byte | 200 |
| Resource load delay | 300 |
| Resource load duration | 800 |
| Element render delay | 400 |
| Total | 1700 |

The total of 1,700 ms leaves 300 ms under PB-01. The thumbnail load assumes a 25 KB image over about 10 Mbps of effective throughput (Assumption 6).

JavaScript budget for RT-02 (compressed, planning estimates to confirm with the bundle analyser):

| Chunk | Size (KB) |
|---|---|
| React and React DOM | 45 |
| Router and application shell | 30 |
| Canvas engine: renderer, spatial index and input | 85 |
| Replicated document library and sync client | 60 |
| Toolbar and inspector | 40 |
| Design-system primitives | 20 |
| Real-user monitoring snippet | 5 |
| Page-specific code | 10 |
| Total | 295 |

The total of 295 KB is under PB-04 by 5 KB, which is a thin margin; the first sprint measures the real sizes.

Techniques:
- **PB-01:** thumbnails are generated at three widths on the server when a board changes, served as WebP with explicit width and height, and the first row of cards is not lazy-loaded.
- **PB-03:** fonts are self-hosted with a size-adjusted fallback and `font-display: swap`. Skeletons and the toolbar reserve their final size, and the canvas fills a container whose size is fixed before first paint.
- **PB-04:** the editor, export and billing code are separate chunks split by route. There are no third-party scripts on RT-02; analytics and support chat load only on RT-01 and RT-04, after the page is idle.
- **PB-02:** pointer events are handled outside React and coalesced once per frame. Hit testing uses the spatial index, and heavy work such as export or text layout of very large boards runs in a worker so no task passes 50 ms.
- **PB-05:** edits are batched into one message per animation frame, and cursor positions are throttled to about 30 updates a second.
- **PB-06:** the renderer draws only objects whose bounds meet the viewport, merges draws of the same style, and redraws only changed regions while a person is editing.
- **PB-07:** the board opens from the IndexedDB replica when one exists, and otherwise loads the document as one compressed snapshot, not as a long list of changes.

Enforcement:
- CI fails a pull request when the RT-02 chunk total passes PB-04, and runs a lab check on a throttled laptop profile.
- A nightly load test with scripted clients checks PB-05 and PB-06 against a 20,000-object board.
- Field data comes from real-user monitoring segmented by route and browser, reviewed every week.

## Accessibility

The target is WCAG 2.2 Level AA (QT-04). A drawing surface cannot be read by assistive technology, so every object also exists as a row in an accessible outline of the board, and every canvas action has a keyboard path. Complex widgets follow the WAI-ARIA Authoring Practices Guide:
- CMP-08 follows the Toolbar pattern, with one tab stop and arrow-key movement between tools.
- CMP-18 and the share dialog follow the Dialog (Modal) pattern.
- CMP-14's role selector follows the Listbox pattern inside a Menu Button pattern for the row actions.

| ID | Requirement | WCAG 2.2 SC | Applies to | Verified by |
|---|---|---|---|---|
| AX-01 | Every drawing action (create, select, move, resize, connect, delete) can be done by keyboard through the board outline and arrow-key nudging | 2.1.1 | CMP-06, CMP-07, CMP-08 | Manual keyboard pass and end-to-end tests |
| AX-02 | Moving an object has a non-dragging alternative: select it, then use arrow keys or type exact coordinates in the inspector | 2.5.7 | CMP-06, CMP-07 | Component tests and a manual pass |
| AX-03 | Toolbar buttons, avatars and dialog controls are at least 24 by 24 CSS pixels | 2.5.8 | CMP-08, CMP-10, CMP-17 | Design token check and visual review |
| AX-04 | The focused control is never hidden behind the toolbar, the inspector or the banner | 2.4.11 | CMP-07, CMP-08, CMP-12 | Manual keyboard pass |
| AX-05 | Single-letter tool shortcuts can be turned off or remapped | 2.1.4 | CMP-08 | Component tests |
| AX-06 | Sign-in works with a passkey or a password manager, and never asks for a puzzle or a transcription | 3.3.8 | CMP-16 | End-to-end test and manual check |
| AX-07 | Billing details already entered, such as company name, are not asked for twice in one flow | 3.3.7 | CMP-15 | End-to-end test |
| AX-08 | The help link appears in the same place in the top bar on every screen | 3.2.6 | CMP-02 | Design review |
| AX-09 | People joining or leaving, a lost connection and a finished sync are announced in a polite status region | 4.1.3 | CMP-10, CMP-12 | Screen-reader pass with NVDA and VoiceOver |
| AX-10 | Text and controls meet contrast of 4.5:1 and 3:1, and remote cursors differ by shape as well as colour | 1.4.3, 1.4.11, 1.4.1 | CMP-09, CMP-10, CMP-17 | Token contrast check and axe-core |
| AX-11 | Dialogs trap focus, close with Escape and return focus to the control that opened them | 2.4.3, 4.1.2 | CMP-18 | Component tests |

Automated checks find only part of the problems, so each release also has a manual keyboard and screen-reader pass over the board outline and the share dialog.

## Testing approach

| Layer | Tool | Scope | Share of tests | Runs |
|---|---|---|---|---|
| Static analysis | TypeScript strict mode and ESLint with the jsx-a11y plugin | All code | n/a | Every commit |
| Unit | Vitest | Spatial index, hit testing, viewport maths, undo scoping, export layout | 40% | Every commit |
| Component | Vitest with Testing Library | CMP-08, CMP-11, CMP-14, CMP-18 behaviour and keyboard handling | 20% | Pull request |
| Integration | Vitest with several simulated clients | Convergence of edits from many replicas, offline merge and per-person undo | 15% | Pull request |
| End-to-end | Playwright on Chromium, WebKit and Firefox | The journeys below | 15% | Pull request; nightly on all browsers |
| Accessibility | axe-core through Playwright | RT-01, RT-02, RT-03 and RT-04 | 10% | Pull request |
| Performance | Scripted clients and Lighthouse CI | PB-01, PB-04, PB-05 and PB-06 | n/a | Nightly |

Critical journeys, each with an end-to-end test:
- (a) Sign in on RT-05, open a board from RT-01, draw and see a second browser receive the edit (RT-02).
- (b) Go offline on RT-02, edit, reconnect and check that both people's changes remain.
- (c) Share from RT-03, open the view-only link on RT-06 in iPad Safari.
- (d) Change plan on RT-04 and confirm the new plan on RT-01.

## Architecture decisions

### AD-01 Client-rendered React app with an installed shell, not a server-rendered framework
- Context: QT-05 and QT-08 favour one well-known stack for 6 developers. QT-06 needs the board to open without a network, and QT-02 needs the canvas, not HTML, to carry the work.
- Decision: Vite, React and React Router in single-page mode, with a service worker that caches the shell for RT-02 and a pre-built sign-in page.
- Rejected: (a) Next.js with the App Router. Server rendering gives no benefit for a signed-in drawing tool, and its caching rules would be one more thing for the team to learn. (b) A native or hybrid app. It would double the platforms to build inside the 7 months of QT-08.
- Consequences: There is no server-side first paint, so the shell must stay small (PB-01, PB-04). Marketing pages, if added later, will be a separate static site.

### AD-02 Local-first replicated document with per-person undo
- Context: QT-01 needs edits seen within 200 ms, QT-06 needs offline edits to merge, and QT-07 needs undo limited to one person's actions.
- Decision: Keep board objects in a Yjs conflict-free replicated document. Every edit applies to the local replica at once and syncs in the background, and an undo manager tracks only the changes made by the current client.
- Rejected: (a) A server that decides the order of every edit with last-write-wins. It would lose offline work and make every edit wait for a round trip. (b) Operational transformation. It needs a central server to order operations, which fights the offline requirement.
- Consequences: The document grows with its history, so the sync service must compact it, and undo after a long offline merge can surprise people. Both are listed as open questions, and the integration tests cover convergence.

### AD-03 Canvas renderer with a spatial index instead of SVG or DOM nodes
- Context: QT-02 requires 20,000 objects and smooth panning, and the SVG prototype fails above 3,000 objects. Two developers have graphics experience.
- Decision: Draw the scene on a 2D canvas with an R-tree style spatial index for culling and hit testing, inside CMP-06, and keep text editing in a real DOM field (CMP-11).
- Rejected: (a) SVG or DOM nodes, which is what failed in the prototype. (b) A WebGL engine from the start. It scales further, but costs more to build and to make accessible, and the team can move to it behind the same scene interface if PB-06 is missed.
- Consequences: Drawing code is written by hand and must have its own accessibility outline (AX-01). The renderer is an isolated module so that WebGL can replace it later.

### AD-04 Scene state outside React, server data in a query cache
- Context: QT-02 and PB-02 need pointer movement and remote updates to avoid React renders, while QT-08 needs ordinary screens that are quick to build.
- Decision: The document, viewport and presence are read by the render loop directly; React reads them through narrow subscriptions only for the toolbar, inspector and avatars. REST data is read through TanStack Query.
- Rejected: One global Redux store for everything. It would copy server data, push every cursor move through React, and give two sources of truth for the same board.
- Consequences: Two state styles exist in one app. The rules in State ownership decide which applies, and code review checks new state against them.

## Assumptions

1. The brief gives no frame-time target. We assume 16.7 ms at the 95th percentile on a 2020 laptop, which is one frame at 60 Hz, as the meaning of "usable" (QT-02).
2. The brief gives no web-vitals targets. We use the usual "good" thresholds: LCP 2.0 s for the board list (tighter than 2.5 s because it is the first screen), INP 200 ms and CLS 0.1 at the 75th percentile on desktop (QT-03).
3. WCAG 2.2 Level AA is assumed as the accessibility target; the brief names none. This is a target, not a legal statement.
4. A backend exists or is built in parallel: a REST API for boards, members, links and billing, and a sync service speaking a Yjs-compatible protocol with compaction. The brief says only that the rest of the app is ordinary CRUD.
5. Conflict in the brief: it asks for offline editing but also lists iPad Safari. Safari can remove stored site data for sites that are not used for a while. Reading chosen: offline editing is guaranteed on desktop browsers; on iPad it is best effort, with a warning in CMP-12 and a prompt to reconnect before long absences.
6. The 200 ms collaboration budget is measured within one region, with a good network. Throughput of about 10 Mbps is assumed for the LCP breakdown. These are estimates to confirm with measurements.
7. Conflict in the brief: "undo only your own actions" and "merge later" can disagree when someone else has changed the same object. Reading chosen: undo reverts the person's own change on that object even if others have edited it since, and a message says so.
8. JavaScript chunk sizes are planning estimates from comparable single-page apps and are to be measured in the first sprint.
9. "Light editing" on iPad means moving, creating and editing notes with touch and Apple Pencil; connectors and bulk operations are desktop only for the beta.

## Open questions

1. Backend lead: Can the sync service compact documents and cap their size, and what is the target maximum size of a 20,000-object board? This affects ST-01, DQ-04, PB-07 and AD-02.
2. Product owner: Is "best effort" offline editing on iPad (Assumption 5) acceptable for the beta? This affects QT-06, RT-06 and AD-01.
3. Design lead: May undo after a merge revert a change that others have since edited (Assumption 7), or should the person be asked first? This affects QT-07, ST-11 and CMP-19.
4. Customer success: Do any customers use assistive technology on the board itself, so that the board outline in AX-01 needs earlier priority? This affects QT-04, AX-01 and CMP-06.

## References

- Web Vitals, web.dev: https://web.dev/articles/vitals
- Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation, 12 December 2024: https://www.w3.org/TR/WCAG22/
- ARIA Authoring Practices Guide, W3C WAI: https://www.w3.org/WAI/ARIA/apg/
- Yjs documentation, shared types and undo manager: https://docs.yjs.dev/
