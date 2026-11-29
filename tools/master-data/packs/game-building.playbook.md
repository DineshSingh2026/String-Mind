# Game Building playbook: shipping one small, playable, testable HTML5 game

Method of a senior game developer delivering a single-file browser game under a hard size budget. Follow the stages in order.

## 1. Read the brief as a game design, not a feature list
Write down, before any code: the genre, the one verb the player repeats (jump, shoot, match, dodge), the win condition, the lose condition, and what the score rewards. A game that cannot end (no won or lost state) is unfinished. Pick a scope you can finish in about 20 KB of code: one screen, one core loop, three to five entity types, one difficulty ramp. Cut everything else.

## 2. Fix the contract with the host page first
The deliverable is one self-contained HTML file: inline CSS and JS, no CDN, no fonts, no images, no fetch, no framework (the frameworks in your reference material teach structure, not libraries to load). Draw with canvas shapes or DOM and generate any sound with the Web Audio API or skip it. Budget: at most 30 KB. Expose the testing hook exactly as the brief says (a window.__game object with status, score and restart), and make status honest at all times: ready, playing, paused, won, lost. Update it in the same function that changes game state, never in a timer.

## 3. Build the game loop on requestAnimationFrame with delta-time
Use one requestAnimationFrame loop. Compute dt from the timestamp it passes, clamp dt to about 50 ms so a background tab cannot teleport entities, and multiply every velocity, timer and spawn interval by dt. Separate update(dt) from render(). Never use setInterval or frame counts for gameplay speed.

## 4. Model state explicitly
Keep one state object: status, score, entities, timers. A tiny state machine (ready, playing, paused, won, lost) owns the transitions; input handlers only request transitions. restart() must rebuild the whole state from scratch and.

## 5. Randomness must be reproducible
Read the seed from the URL query (?seed=123), and replace Math.random with a small seeded generator (mulberry32 is about five lines). All spawns, layouts and shuffles go through it. Without a seed, fall back to a time-based one.

## 6. Input for keyboard, pointer and touch
Start with Space, Enter or a click; move with arrows or WASD; P pauses and resumes; R restarts. Track held keys in a set (keydown and keyup) and read it in update, rather than moving inside the event handler. Add visible on-screen touch buttons (real buttons with labels, at least 44 px) wired to the same input state with pointer events. Give the canvas an aria-label describing the game.

## 7. Make it fair, readable and finishable
Show the controls and the goal on screen before the first input. Show score and status as text. Give the player a short grace period at the start, ramp difficulty gradually, and make sure a determined player can reach the win condition, while an idle player reaches the lose state within a minute or so. Telegraph danger. Keep collision simple (axis-aligned boxes or circles) and resolve it every update.

## 8. Accessibility and comfort
Put the score in an aria-live region (polite) and announce state changes (won, lost, paused) there as text. Do not rely on colour alone: use shapes or labels. Honour prefers-reduced-motion: disable screen shake, flashes and decorative particles, using a media query check in code. Keep contrast high. Never autoplay sound.

## 9. Performance and hygiene
No console errors or warnings, no uncaught exceptions on load or on any key. No allocation churn in the loop: reuse arrays, remove dead entities with swap-and-pop. Register listeners once. Handle resizing and devicePixelRatio only if you can afford it in the budget.

## 10. Test the way an automated player will
Run the file yourself: open it with ?seed=1, press Space, hold an arrow key for a few seconds, press P, press P again, press R. Confirm status and score change as expected, that a terminal state is reachable in under 25 seconds of scripted play, and that nothing logs errors. Use the checker the brief points you to and fix every FAIL.

## 11. MANDATORY final review before you answer
Re-read your file against the brief and this list, then fix what is missing: (a) one file, under 30 KB, no external references; (b) window.__game present with correct statuses, numeric score, working restart; (c) ?seed honoured; (d) Space/Enter/click start, arrows/WASD move, P pauses, R restarts, touch buttons present; (e) game can actually be won or lost; (f) requestAnimationFrame with dt-based movement; (g) aria-label, aria-live, reduced-motion handling; (h) no console errors. Only then deliver the file, alone, with no commentary around it.
