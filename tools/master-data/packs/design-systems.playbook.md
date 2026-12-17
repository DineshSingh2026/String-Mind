# Playbook: writing a design-system specification

Follow these stages in order. Each stage produces part of the document and a check you run before moving on.

## 1. Read the brief twice

On the first read, find the product, users, platforms and the core task. On the second, copy out every hard input: brand colours (hex), fonts, platforms, existing components, legacy styles, team size, deadline and any law or standard named. Mark conflicts, for example a brand colour that cannot meet contrast on white, or "match the old look" next to "meet WCAG 2.2 AA".

Check: you can list the brief's numbers and hex values from memory of your notes, unchanged.

## 2. Set goals

Write 5 to 8 goals with measures you could test: "all text pairings pass 4.5:1", "every interactive target at least 44 by 44 px on the kiosk", "a new screen built from existing components in under a day (team estimate)". Source each goal to the brief or to a numbered assumption.

Check: no goal is an adjective without a measure.

## 3. Build the colour system

Start from the brand colours. Build tonal ramps (for example 50 to 900) for the brand hue, a neutral grey ramp and status hues (error, warning, success, info). These are the primitives.

Then map roles to primitives: text (primary, secondary, on-action, disabled where needed), surfaces (default, raised, sunken), borders (default, strong, focus), actions (default, hover, pressed), status (error, success, warning). Repeat for each theme the brief needs. Semantic names describe the role, never the colour.

Check: every semantic Value is copied from its primitive's hex.

## 4. Compute contrast before you commit

For each text token, compute its contrast against each surface it sits on; for the focus ring and input borders, compute against their adjacent surface. Use the WCAG 2.2 formula in the deliverable spec. Truncate to 2 decimals; never round up a ratio that falls just short.

If a brand colour fails for text, do not hide it: use it for large text or non-text only, or pick a darker step for text and say so. Write a Fail row when you want to forbid a tempting pairing, followed by the sentence that forbids it.

Check: recompute three rows by hand; each Result agrees with its requirement.

## 5. Type, spacing, radius and elevation

Choose a type scale that fits the platforms (for example a 1.2 or 1.25 ratio from a 16 px body). Give each style size, line height and weight. Say how text scales: rem units on the web, Dynamic Type on iOS, sp on Android. Use a 4 px or 8 px spacing base with strictly increasing steps; few radii; elevation as shadows in light themes and lighter surfaces in dark themes.

Check: body text is not smaller than the platform default without a stated reason.

## 6. Component inventory

List the components the core task needs before adding nice-to-haves. For each, give variants, states, minimum target, tokens and the WAI-ARIA Authoring Practices pattern. Interactive components always have focus-visible and a target of at least 24 by 24 CSS px; raise it for touch-first, gloved, older or young users (44 or 48 px is common platform guidance).

Check: every token named in the inventory exists; every colour pairing a component uses passes in the contrast table.

## 7. User flow

Draw the brief's core task as 6 to 12 steps with at least one error or recovery path. Name the components used at each step. Keep the Mermaid diagram and the table built from one list so the IDs match.

Check: diagram node IDs equal table IDs.

## 8. Interaction and motion

Define 3 to 5 motion tokens (short durations, standard easing). Write rules for feedback timing, focus visibility, error presentation, touch versus pointer, and reduced motion: when the user asks for reduced motion, replace movement with fades or instant changes. Nothing flashes more than three times per second; anything that moves on its own for more than 5 seconds can be paused.

Check: each rule names the components it applies to and, where relevant, a real WCAG 2.2 criterion.

## 9. Accessibility, governance and decisions

Write at least 8 AX rows tied to components or tokens, including the new 2.2 criteria that matter here (target size, focus not obscured, dragging movements, consistent help, redundant entry, accessible authentication). Describe token delivery (format, naming layers, versioning, deprecation, contribution, ownership). Record 3 to 5 decisions with a rejected alternative each, tied to a goal.

Check: no AAA criterion is cited as a requirement; 4.1.1 is not cited; any law is hedged as not legal advice.

## 10. Self-review

Run through the rubric. Recompute every contrast ratio from the hex values. Confirm IDs have no gaps and every mentioned ID exists. Confirm the executive summary matches the body and is at most 150 words. List assumptions and open questions last, so they catch everything the earlier stages guessed.
