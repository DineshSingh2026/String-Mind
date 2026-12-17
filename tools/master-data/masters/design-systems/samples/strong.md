# Stitchwork: Design System Specification
Brief: ds-dev-12

## Executive summary

Stitchwork is a two-person marketplace where sellers list handmade textile goods and buyers pay by card, built as a Tailwind CSS website. This specification gives the founders one small, maintainable system that targets WCAG 2.2 AA, keeps the plum logo colour #7B2D6B unchanged and covers the first task, "list a new item for sale".

Key decisions:
- DD-01: Tailwind configuration is the single token source, with no separate tooling.
- DD-02: plum carries buttons and links; the pale plum tint never carries text.
- DD-03: photos can be reordered with buttons as well as dragging.
- DD-04: sixteen components, built in order of the listing flow.

The biggest risk is time: four part-time weeks for two people (Question 1).

## Context and goals

**Users.** Sellers are makers who list items from a laptop or a phone, often with photos taken minutes earlier. Buyers browse and pay with a card. Both use the website only; there is no native app.

**Inputs from the brief:**
- Platform: one website built with Tailwind CSS.
- Brand: logo colour plum #7B2D6B. Theme: light only.
- Team: two founders who maintain the system themselves. Nothing enterprise.
- Deadline: 4 weeks, part-time.

**First task to design:** "list a new item for sale": add photos, describe the item, set price and postage, review and publish.

| ID | Goal | Measure | Source |
|---|---|---|---|
| G-01 | Colour pairings in the shop pass the WCAG 2.2 AA contrast limits | Each pairing a component uses is a Pass row in the contrast table | Assumption 1 |
| G-02 | A seller can list an item without help | A first-time seller publishes a listing in under 10 minutes in a 5-person test (target) | Assumption 2 |
| G-03 | The system stays small enough for two people | No more than 16 components and 7 spacing steps; one token file | Brief |
| G-04 | The plum brand colour is used unchanged where it passes | #7B2D6B appears in the tokens and passes every pairing it is used in | Brief |
| G-05 | Photo ordering works without dragging | Every photo can be moved with buttons using a keyboard only | Assumption 3 |
| G-06 | The system is ready within the deadline | Tokens, 15 components and the listing flow are signed off in 4 part-time weeks | Brief |

## Colour tokens

Primitives hold the raw values: a plum ramp built around the logo colour, warm greys and two status hues. Semantic tokens sit above them and are named for the job they do. A second theme would add rows with a new Theme value and leave every name as it is.

| Token | Hex | Notes |
|---|---|---|
| color.plum.50 | #F6ECF4 | Tint for selected rows and the brand banner |
| color.plum.100 | #EBD3E6 | Tint for hover on tinted surfaces |
| color.plum.700 | #7B2D6B | Brand (brief) |
| color.plum.800 | #5F2252 | Hover |
| color.plum.900 | #461A3D | Pressed |
| color.neutral.0 | #FFFFFF | White |
| color.neutral.50 | #F7F6F5 | Page background |
| color.neutral.200 | #E0DCD9 | Dividers |
| color.neutral.400 | #9A928D | Disabled controls only |
| color.neutral.600 | #5E5753 | Secondary text and input borders |
| color.neutral.900 | #211D1B | Primary text |
| color.red.50 | #FDF1EF | Error surface |
| color.red.700 | #B3261E | Error text and icons |
| color.green.50 | #EAF5EC | Success surface |
| color.green.800 | #1E6B33 | Success text and icons |
| color.blue.700 | #1A56C4 | Focus ring |

| Token | Theme | Value | Primitive | Use |
|---|---|---|---|---|
| color.text.primary | Light | #211D1B | color.neutral.900 | Body text and headings |
| color.text.secondary | Light | #5E5753 | color.neutral.600 | Hints, captions and photo counts |
| color.text.on-action | Light | #FFFFFF | color.neutral.0 | Text on primary buttons |
| color.text.link | Light | #7B2D6B | color.plum.700 | Links, always underlined |
| color.text.error | Light | #B3261E | color.red.700 | Error messages |
| color.text.success | Light | #1E6B33 | color.green.800 | Success messages |
| color.text.disabled | Light | #9A928D | color.neutral.400 | Labels inside disabled controls only |
| color.surface.default | Light | #FFFFFF | color.neutral.0 | Cards, fields and the page |
| color.surface.subtle | Light | #F7F6F5 | color.neutral.50 | Page background behind cards |
| color.surface.brand-tint | Light | #F6ECF4 | color.plum.50 | Selected items and the seller banner |
| color.border.default | Light | #E0DCD9 | color.neutral.200 | Decorative dividers only |
| color.border.input | Light | #5E5753 | color.neutral.600 | Field, checkbox and upload outlines |
| color.border.focus | Light | #1A56C4 | color.blue.700 | Focus ring |
| color.action.primary | Light | #7B2D6B | color.plum.700 | Primary button fill |
| color.action.primary-hover | Light | #5F2252 | color.plum.800 | Primary button hover |
| color.action.primary-pressed | Light | #461A3D | color.plum.900 | Primary button pressed |
| color.status.error-surface | Light | #FDF1EF | color.red.50 | Error alert background |
| color.status.success-surface | Light | #EAF5EC | color.green.50 | Success alert background |

`color.border.default` is decorative and never marks the boundary of a control. Controls use `color.border.input`. `color.text.disabled` appears only inside controls that are disabled, and never carries information on its own.

## Contrast

Each ratio below was calculated from the two hex values with the WCAG 2.2 luminance formula, then cut (not rounded) to two decimals. The rows start with the pairings most likely to be misused.

| ID | Theme | Foreground | Background | Ratio | Requirement | Result |
|---|---|---|---|---|---|---|
| CR-01 | Light | color.border.focus | color.surface.default | 6.62:1 | 3:1 non-text (1.4.11) | Pass |
| CR-02 | Light | color.text.disabled | color.surface.default | 3.05:1 | 4.5:1 text (1.4.3) | Fail |
| CR-03 | Light | color.text.link | color.surface.default | 8.64:1 | 4.5:1 text (1.4.3) | Pass |
| CR-04 | Light | color.text.error | color.status.error-surface | 5.91:1 | 4.5:1 text (1.4.3) | Pass |
| CR-05 | Light | color.text.on-action | color.action.primary | 8.64:1 | 4.5:1 text (1.4.3) | Pass |
| CR-06 | Light | color.border.default | color.surface.default | 1.36:1 | 3:1 non-text (1.4.11) | Fail |
| CR-07 | Light | color.text.primary | color.surface.default | 16.71:1 | 4.5:1 text (1.4.3) | Pass |
| CR-08 | Light | color.text.success | color.status.success-surface | 5.85:1 | 4.5:1 text (1.4.3) | Pass |
| CR-09 | Light | color.text.primary | color.surface.subtle | 15.48:1 | 4.5:1 text (1.4.3) | Pass |
| CR-10 | Light | color.text.primary | color.surface.brand-tint | 14.50:1 | 4.5:1 text (1.4.3) | Pass |
| CR-11 | Light | color.text.secondary | color.surface.default | 7.08:1 | 4.5:1 text (1.4.3) | Pass |
| CR-12 | Light | color.text.secondary | color.surface.subtle | 6.56:1 | 4.5:1 text (1.4.3) | Pass |
| CR-13 | Light | color.text.on-action | color.action.primary-hover | 11.43:1 | 4.5:1 text (1.4.3) | Pass |
| CR-14 | Light | color.text.on-action | color.action.primary-pressed | 14.23:1 | 4.5:1 text (1.4.3) | Pass |
| CR-15 | Light | color.text.link | color.surface.subtle | 8.00:1 | 4.5:1 text (1.4.3) | Pass |
| CR-16 | Light | color.text.error | color.surface.default | 6.53:1 | 4.5:1 text (1.4.3) | Pass |
| CR-17 | Light | color.text.success | color.surface.default | 6.55:1 | 4.5:1 text (1.4.3) | Pass |
| CR-18 | Light | color.border.input | color.surface.default | 7.08:1 | 3:1 non-text (1.4.11) | Pass |
| CR-19 | Light | color.border.focus | color.surface.subtle | 6.13:1 | 3:1 non-text (1.4.11) | Pass |

**Forbidden pairings:**
- CR-02 fails, so `color.text.disabled` is not allowed for any text that a seller must read. A disabled button keeps its visible label in `color.text.secondary` and adds an explanation next to it instead.
- CR-06 fails, so `color.border.default` is not allowed as the outline of a field, checkbox or upload area. Those use `color.border.input` (CR-18).

The plum brand colour passes as text and as a button fill (CR-05, CR-03), so it stays the main brand signal. Every component in the inventory uses only pairings marked Pass.

## Typography

The font stack is `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. It is Tailwind's default sans stack, so there is nothing to host and nothing to load. The brief names no brand font (Assumption 4).

| Token | Font family | Size (px) | Line height | Weight | Use |
|---|---|---|---|---|---|
| type.display | System UI stack | 32 | 1.25 | 700 | Shop and landing headlines |
| type.heading-1 | System UI stack | 28 | 1.3 | 700 | Page titles |
| type.heading-2 | System UI stack | 22 | 1.35 | 600 | Subheads and dialog headings |
| type.price | System UI stack | 24 | 1.3 | 700 | Item prices on cards and the item page |
| type.body | System UI stack | 16 | 1.5 | 400 | Reading text, field values and item descriptions |
| type.body-strong | System UI stack | 16 | 1.5 | 600 | Item names and emphasis |
| type.label | System UI stack | 16 | 1.25 | 600 | Button and field labels |
| type.caption | System UI stack | 14 | 1.45 | 400 | Hints and photo counts; never the only place for essential information |

**Scaling.** Sizes are written in rem (16 px equals 1 rem), so text follows the browser's default font size and zoom. Line height is a unitless ratio, and no component has a fixed height. Labels wrap rather than truncate, so the text-spacing overrides in 1.4.12 do not clip text. Pages stay usable at 200% text size (G-01 and G-06 depend on it).

## Spacing, radius and elevation

The spacing base is 4 px. The scale is the Tailwind default steps that the system actually uses.

| Token | Value (px) | Use |
|---|---|---|
| space.1 | 4 | Space between an icon and its text |
| space.2 | 8 | Label to field distance |
| space.3 | 12 | Inside a button, top and bottom |
| space.4 | 16 | Card padding and mobile gutters |
| space.5 | 24 | Gap between form groups |
| space.6 | 32 | Between page sections |
| space.7 | 48 | Above each page title |

| Token | Value (px) | Use |
|---|---|---|
| radius.sm | 4 | Inputs, checkboxes and tags |
| radius.md | 8 | Buttons, alerts and item cards |
| radius.lg | 16 | Dialogs and the photo drop area |

| Token | Shadow | Use |
|---|---|---|
| elevation.0 | none | Content that sits on the page |
| elevation.1 | 0 1px 2px rgba(33, 29, 27, 0.12) | Item cards and the sticky action bar |
| elevation.2 | 0 4px 12px rgba(33, 29, 27, 0.16) | Dialogs and menus |

Elevation never carries meaning alone: cards also have a `color.border.default` outline. A dark theme is out of scope for launch. If one is added later, elevation will be shown with lighter surface steps rather than shadows, because shadows are barely visible on dark backgrounds.

## Component inventory

All interactive components have a 44 by 44 px minimum target, above the 24 px AA minimum, because sellers often work on a phone. Where the visible element is smaller, such as a 20 px checkbox, the clickable area extends to 44 px.

| ID | Component | Variants | States | Min target (px) | Tokens | Pattern |
|---|---|---|---|---|---|---|
| CMP-01 | Button | Primary, secondary, tertiary | default, hover, focus-visible, pressed, disabled, loading | 44 | color.action.primary, color.action.primary-hover, color.action.primary-pressed, color.text.on-action, color.border.focus, type.label, radius.md | Button |
| CMP-02 | Text field | Single line, with hint | default, hover, focus-visible, error, disabled, read-only | 44 | color.surface.default, color.border.input, color.border.focus, color.text.primary, color.text.secondary, color.text.error, type.body, radius.sm | None |
| CMP-03 | Text area | Description, with character count | default, focus-visible, error, disabled | 44 | color.surface.default, color.border.input, color.border.focus, color.text.error, type.body, radius.sm | None |
| CMP-04 | Price field | Pounds and pence | default, focus-visible, error | 44 | color.border.input, color.border.focus, color.text.error, type.price, radius.sm | None |
| CMP-05 | Category select | Single choice | default, hover, focus-visible, expanded, disabled | 44 | color.surface.default, color.border.input, color.border.focus, color.text.primary, elevation.2, radius.sm | Combobox |
| CMP-06 | Checkbox | Single, with hint | default, hover, focus-visible, checked, disabled, error | 44 | color.border.input, color.action.primary, color.text.on-action, color.text.error, radius.sm | Checkbox |
| CMP-07 | Photo upload area | Empty, with photos | default, hover, focus-visible, loading, error, empty | 44 | color.border.input, color.border.focus, color.surface.subtle, color.text.secondary, radius.lg, type.caption | None |
| CMP-08 | Photo tile | Cover, other | default, focus-visible, loading, error | 44 | color.border.default, color.border.focus, color.surface.default, color.text.primary, radius.md, type.caption | None |
| CMP-09 | Move and remove buttons | Move earlier, move later, remove | default, hover, focus-visible, pressed, disabled | 44 | color.text.primary, color.border.focus, color.surface.default, radius.sm | Button |
| CMP-10 | Inline alert | Error, success, information | default | n/a | color.status.error-surface, color.status.success-surface, color.text.error, color.text.success, color.text.primary, radius.md | Alert |
| CMP-11 | Item card | Shop grid, seller list | default, hover, focus-visible, selected | 44 | color.surface.default, color.border.default, color.text.primary, color.text.secondary, type.body-strong, type.price, elevation.1, radius.md | None |
| CMP-12 | Step indicator | Four steps | default | n/a | color.text.secondary, color.action.primary, type.caption | None |
| CMP-13 | Confirm dialog | Publish, discard | default, focus-visible | 44 | color.surface.default, color.text.primary, elevation.2, radius.lg, motion.duration.base | Dialog (Modal) |
| CMP-14 | Top navigation | Desktop bar, mobile menu | default, hover, focus-visible, expanded | 44 | color.text.link, color.border.focus, color.surface.default, type.label | Disclosure |
| CMP-15 | Help link | Header link, inline link | default, hover, focus-visible | 44 | color.text.link, color.border.focus, type.body | Link |
| CMP-16 | Progress indicator | Spinner with text | default | n/a | color.action.primary, color.text.secondary, type.caption, motion.duration.slow | None |

Notes:
- **CMP-02, CMP-03 and CMP-04** show errors as text above the field with an icon, in addition to the `color.text.error` colour. Colour alone never signals an error (1.4.1).
- **CMP-07** accepts a tap or click to choose files, and also accepts dropped files. Drag and drop is never the only way.
- **CMP-14** uses Disclosure only for the mobile menu button. The desktop bar is plain navigation.

## User flow

"List a new item for sale", on a phone or a laptop.

```mermaid
flowchart TD
  F01["F-01 Choose Sell an item"] --> F02["F-02 Add photos"]
  F02 -->|Photo too large or wrong type| F07["F-07 Photo problem"]
  F07 -->|Choose another photo| F02
  F02 --> F03["F-03 Describe the item"]
  F03 --> F04["F-04 Set price and postage"]
  F04 --> F05["F-05 Review the listing"]
  F05 -->|Edit| F03
  F05 --> F06["F-06 Publish"]
  F06 -->|Publishing failed| F05
  F06 --> F08["F-08 Listing is live"]
```

| ID | Step | Components | Success | Error or exit |
|---|---|---|---|---|
| F-01 | Choose "Sell an item" from the navigation | CMP-14, CMP-01 | The listing form opens at the photo step | Back returns to the shop |
| F-02 | Add one to eight photos and choose the cover | CMP-07, CMP-08, CMP-09, CMP-16 | At least one photo is uploaded | A rejected photo goes to F-07 |
| F-03 | Enter the title, description and category | CMP-02, CMP-03, CMP-05, CMP-12 | Required fields are valid | Field errors appear inline and in CMP-10 |
| F-04 | Enter the price, postage cost and dispatch time | CMP-04, CMP-02, CMP-06, CMP-12 | Values accepted | Price of zero or letters shows an error in CMP-10 |
| F-05 | Review photos, text, price and postage | CMP-11, CMP-01, CMP-12 | The seller confirms | Edit returns to F-03 with every value kept |
| F-06 | Confirm publishing in a dialog | CMP-13, CMP-01, CMP-16 | The listing is saved and published | Failure shows CMP-10 and returns to F-05 |
| F-07 | See why the photo was rejected and choose another | CMP-10, CMP-07, CMP-01 | A valid photo replaces it, back to F-02 | After three failures a help link is offered |
| F-08 | See that the listing is live, with a link to it | CMP-10, CMP-11, CMP-15 | The seller can share the link or list another item | Done returns to the seller's list |

## Interaction and motion

Motion is short and functional. It shows that something changed and never decorates.

| Token | Duration (ms) | Easing | Use |
|---|---|---|---|
| motion.duration.fast | 100 | ease-out | Hover and pressed colour changes |
| motion.duration.base | 200 | ease-in-out | Dialog entry and alert appearance |
| motion.duration.slow | 300 | ease-in-out | Menu opening and photo tile reordering |

| ID | Rule | Applies to | WCAG 2.2 SC |
|---|---|---|---|
| IR-01 | When the user asks for reduced motion (the prefers-reduced-motion setting), dialogs and menus appear with a fade or instantly, and tiles jump to their new place | All | n/a |
| IR-02 | Where keyboard focus lands, a 2 px `color.border.focus` ring with a 2 px offset marks it, and the ring is never switched off | All | 2.4.7 |
| IR-03 | A press gives visual feedback within 100 ms; any action longer than 1 second shows CMP-16 with text saying what is happening | CMP-01, CMP-16 | 4.1.3 |
| IR-04 | Errors appear next to the field as text with an icon, and a summary at the top of the step receives focus on submit | CMP-02, CMP-03, CMP-04, CMP-10 | 3.3.1 |
| IR-05 | Photos can be reordered with the move buttons; dragging is an extra, never the only way | CMP-08, CMP-09 | 2.5.7 |
| IR-06 | Touch and mouse give the same result: hover may tint a control but never holds information that a phone user cannot reach | All | 1.4.13 |
| IR-07 | Nothing flashes more than three times per second; the spinner rotates smoothly and stops when the action ends | CMP-16 | 2.3.1 |
| IR-08 | Anything that moves for more than 5 seconds has a pause control; the listing flow has no auto-playing content | All | 2.2.2 |
| IR-09 | The sticky action bar on phones never covers the focused field; the page scrolls the field into view | CMP-01, CMP-02, CMP-03 | 2.4.11 |
| IR-10 | The drafted listing is saved on every step, so a seller who leaves can come back without re-entering anything | CMP-02, CMP-03 | 3.3.7 |

## Accessibility

The whole website aims at WCAG 2.2 Level AA.

| ID | Requirement | WCAG 2.2 SC | Applies to | Verified by |
|---|---|---|---|---|
| AX-01 | Every text and control colour comes from a Pass row in the contrast table | 1.4.3, 1.4.11 | All | Contrast script in each pull request, plus design review |
| AX-02 | All targets are at least 44 by 44 px, above the 24 px AA minimum | 2.5.8 | CMP-01, CMP-02, CMP-06, CMP-09, CMP-14, CMP-15 | Browser overlay check on each page |
| AX-03 | The sticky action bar never hides the focused element | 2.4.11 | CMP-01, CMP-02, CMP-03 | Manual keyboard pass |
| AX-04 | Photos can be moved and removed with buttons, with no drag needed | 2.5.7 | CMP-08, CMP-09 | Keyboard-only test of F-02 |
| AX-05 | Values entered in earlier steps are kept when the seller edits or returns | 3.3.7 | CMP-02, CMP-03, CMP-04 | End-to-end test of the flow |
| AX-06 | Help is reached from the same spot on all listing steps | 3.2.6 | CMP-15 | Walk-through of every listing step |
| AX-07 | Each field shows a label, exposes a name to assistive technology and links its hint | 1.3.1, 3.3.2, 4.1.2 | CMP-02, CMP-03, CMP-04, CMP-05, CMP-06 | Screen-reader pass with NVDA and VoiceOver, and an automated axe-core run |
| AX-08 | Every photo has a text alternative written by the seller, with a prompt in the form | 1.1.1 | CMP-07, CMP-08 | Content review of the form |
| AX-09 | Errors describe the problem and suggest a fix, for example "Price must be more than 0" | 3.3.1, 3.3.3 | CMP-04, CMP-10 | Content review and component tests |
| AX-10 | Alert and progress updates are read out while focus stays put | 4.1.3 | CMP-10, CMP-16 | Screen-reader pass |
| AX-11 | Pages reflow at 320 CSS px and at 200% text with nothing cut off | 1.4.4, 1.4.10 | All | Hand checks at 200% text and 400% zoom |
| AX-12 | Errors, selection and status never rely on colour by itself | 1.4.1 | CMP-02, CMP-06, CMP-10, CMP-11 | Greyscale pass over every state |

## Token delivery and governance

**Format and build.**
- The source of truth is the Tailwind theme configuration (`tailwind.config.js`), which holds the primitives and the semantic tokens. The same values are exposed as CSS custom properties, so plain CSS can use them.
- If the team later needs a native app, the tokens can be exported to the Design Tokens Community Group JSON format with Style Dictionary. Nothing in the first release depends on it.

**Naming layers.**
- Primitives (`color.plum.700`) hold raw values and are never used directly in components.
- Semantic tokens (`color.action.primary`) alias primitives and describe a role.
- A component token is added only when one component needs a value that differs from the semantic token.

**Versioning and deprecation.**
- The token file follows semantic versioning in the repository tags: a new token is a minor release, a changed value is a minor release with a changelog line, and a renamed or removed token is a major release.
- A deprecated token survives one minor release with a comment naming its replacement, then goes.

**Contribution and review.**
- Either founder can propose a token or component change in a pull request with a screenshot. The other founder reviews it before merging.
- On each pull request a script rebuilds the contrast table from the token values and stops the merge when a Pass row slips below its limit.

**Ownership.** The founder who designs owns the system. The founder who develops owns the build and the release notes. They hold a 30-minute review at the end of every sprint.

## Design decisions

### DD-01 Tailwind configuration as the single token source
- Context: G-03 and G-06 ask for a system two people can maintain in four part-time weeks.
- Decision: Tokens live in the Tailwind theme configuration and are mirrored as CSS custom properties. No separate build pipeline is added.
- Rejected: A Style Dictionary pipeline with token JSON files. It is the right choice for several platforms, but it adds a build step and a second format for a team that ships one website.
- Consequences: Adding a native app later means exporting the tokens once. Until then every change is a single-file pull request.

### DD-02 Plum for actions and links, tint only for surfaces
- Context: G-01 and G-04 need the brand plum #7B2D6B used unchanged and every pairing to pass.
- Decision: Plum is the primary button fill and the link colour (CR-05 at 8.64:1, CR-03 at 8.64:1). The pale tints are surfaces for dark text only (CR-10).
- Rejected: A second, brighter accent colour for calls to action. It would give more visual variety, but it adds a colour to maintain and weakens recognition of the logo colour.
- Consequences: The shop looks restrained. Variety comes from sellers' photos rather than from the interface.

### DD-03 Buttons as the main way to reorder photos
- Context: G-02 and G-05 require sellers to order photos with any input method.
- Decision: Each photo tile has move earlier, move later and remove buttons (CMP-09). Dragging is an optional extra on pointer devices.
- Rejected: Drag-and-drop only. It feels direct with a mouse, but it fails keyboard and switch users (2.5.7) and is awkward on small phones.
- Consequences: Tiles are a little taller because of the buttons. Tests must cover both ways to reorder.

### DD-04 A small inventory built in flow order
- Context: G-03 and G-06 limit the system to what two people can build in four weeks.
- Decision: The first sixteen components are the ones the listing flow needs, built in the order of F-01 to F-08, and the buyer checkout reuses them.
- Rejected: Building a complete component library first. It would feel thorough, but it would leave the listing flow unbuilt at the deadline.
- Consequences: Components outside the listing and checkout flows, such as data tables, wait for a later release.

## Assumptions

1. The accessibility target is WCAG 2.2 AA, chosen by us because the brief names none. It is the current W3C standard and a safe default for a shop that takes card payments.
2. The 10-minute listing time (G-02) is our target, not a measured figure; the brief gives no baseline.
3. Sellers may use keyboards or switch devices, so reordering must not need dragging (G-05).
4. The brief names no brand font, so the system uses the system font stack and loads nothing.
5. Card entry on the buyer side uses the payment provider's hosted fields, so only the fields' surrounding styling is in this system.
6. "Part-time" means about 15 working days across the four weeks; this is an estimate.

## Open questions

1. Founders: Is the buyer checkout part of the four-week scope, or only the seller's listing flow? This affects G-06, CMP-04 and DD-04.
2. Payment provider contact: Can hosted card fields use `color.border.input` and `color.border.focus`, or must they keep the provider's styling? This affects CR-15, CR-16 and CMP-02.
3. Sellers panel: Do sellers need more than eight photos per item? This affects G-02, CMP-07 and F-02.
4. Marketing lead: Is a seller banner in the pale plum tint wanted on the shop home page? This affects DD-02 and CR-03.

## References

- Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation: https://www.w3.org/TR/WCAG22/
- ARIA Authoring Practices Guide, W3C WAI: https://www.w3.org/WAI/ARIA/apg/
- Tailwind CSS documentation, theme configuration: https://tailwindcss.com/docs/theme
