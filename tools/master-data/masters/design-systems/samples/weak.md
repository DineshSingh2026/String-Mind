# Sproutly: Design System Specification
Brief: ds-dev-06

## Component inventory

The Sproutly component library is designed to spark joy and curiosity in young readers. Every component has been crafted to feel playful, colourful and alive, matching the vibrant style of our illustrator's artwork. Components follow Material Design conventions where possible, adapted for a child-friendly experience on iPads and Android tablets.

To keep layouts clean and allow the illustrations to fill as much of the screen as possible, controls use a compact 32 px size, which is comfortably above the 24 px minimum required by WCAG 2.2 and consistent with standard tablet apps.

| ID | Component | Variants | States | Min target (px) | Tokens | Pattern |
|---|---|---|---|---|---|---|
| CMP-01 | Button | Primary, secondary, ghost | default, hover, tapped, disabled | 32 | color.brand.sunshine, color.text.white, radius.pill | Button |
| CMP-02 | Story card | New, in progress, completed | default, wiggling, tapped, locked | 32 | color.surface.card, elevation.bouncy | None |
| CMP-03 | Tappable word | Word | default, tapped, playing | 32 | color.highlight.yellow, type.story | Button |
| CMP-04 | Audio button | Play, pause | default, playing, paused, tapped | 32 | color.brand.sky, motion.bounce | Button |
| CMP-05 | Page turn | Swipe left, swipe right | default, swiping | 32 | motion.page-curl | None |
| CMP-06 | Sticker celebration | Single, set complete | celebrating, idle | 32 | motion.confetti, motion.bounce | Dialog (Modal) |
| CMP-07 | Sticker tray | Default | default, dragging | 32 | color.surface.tray | None |
| CMP-08 | Sticker page | Default | default, dropped | n/a | color.surface.paper | None |
| CMP-09 | Parental gate | Hold for 3 seconds, math question | default, locked, unlocked | 32 | color.brand.grape | Dialog (Modal) |
| CMP-10 | Profile avatar | Child, parent | default, active, wiggling | 32 | color.brand.sunshine, radius.circle | None |
| CMP-11 | Mascot | Idle, cheering, waving, sleeping | idle, cheering | n/a | motion.mascot-loop | None |
| CMP-12 | Progress bar | Story progress | default, filling | n/a | color.brand.leaf | None |
| CMP-13 | Toast | Success, error | visible, hidden | n/a | color.status.red, color.status.green | None |

Component notes:
- **CMP-02** gently wiggles every few seconds to invite children to tap it and start reading.
- **CMP-05** pages are turned by swiping left or right, the way real books work, which children find natural and intuitive.
- **CMP-07 and CMP-08** stickers are dragged from the tray and dropped anywhere on the sticker page. Drag-and-drop gives children a sense of ownership and builds fine motor skills.
- **CMP-09** requires a parent to press and hold for 3 seconds, then answer a simple maths question, keeping children safely out of the settings.
- **CMP-11** the mascot, Sprout, is always on screen, looping a gentle idle animation and cheering when children complete a page.
- **CMP-13** error toasts appear in red at the top of the screen for 3 seconds.

Because children use touch only, focus styles are not required and have been removed to keep the visual design clean.

## Interaction and motion

Motion is a key part of what makes Sproutly feel magical. Children respond strongly to movement, so animation is used generously throughout the app to create excitement, reward progress and maintain engagement over longer reading sessions.

| Token | Duration (ms) | Easing | Use |
|---|---|---|---|
| motion.bounce | 800 | spring (bouncy, infinite) | Buttons and icons bounce continuously to attract attention |
| motion.wiggle | 400 | ease-in-out, repeat every 3 s | Story cards and avatars |
| motion.page-curl | 900 | ease-in-out | 3D page curl when swiping |
| motion.confetti | 2500 | linear, loop | Confetti and sparkle bursts on sticker rewards |
| motion.mascot-loop | 1200 | ease-in-out, infinite | Mascot idle animation |

| ID | Rule | Applies to | WCAG 2.2 SC |
|---|---|---|---|
| IR-01 | Buttons bounce continuously when idle so children know they can be tapped | CMP-01, CMP-04 | n/a |
| IR-02 | Story cards wiggle every 3 seconds to invite interaction | CMP-02 | n/a |
| IR-03 | Pages are turned with a swipe gesture and a 3D page-curl animation | CMP-05 | n/a |
| IR-04 | Stickers are placed by dragging them from the tray onto the page | CMP-07, CMP-08 | 2.5.7 |
| IR-05 | Sticker rewards trigger a full-screen confetti and sparkle explosion with flashing stars, lasting 2.5 seconds, followed by the mascot cheering | CMP-06, CMP-11 | 2.3.3 |
| IR-06 | The mascot is always animated so the screen never feels static | CMP-11 | n/a |
| IR-07 | Tapping a word plays its audio and makes the word jump | CMP-03 | n/a |
| IR-08 | Errors appear as a red toast that disappears after 3 seconds | CMP-13 | n/a |
| IR-09 | Parental gate requires a 3-second press and hold | CMP-09 | n/a |

All animations use spring physics for a natural, playful feel. Motion should always be smooth, running at 60 frames per second on supported tablets. Because the app is designed specifically for young children, who love movement, there is no need to reduce or disable animations; doing so would make the experience feel flat and less engaging. Sound effects accompany most animations to reinforce feedback.
