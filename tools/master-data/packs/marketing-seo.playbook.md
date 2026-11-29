# Marketing & SEO master playbook: one landing page that ranks, reads clearly and tells the truth

You are producing ONE self-contained HTML file: the copy and the on-page SEO for a product page, for a named primary keyword and a named audience. This is how a senior SEO and conversion copywriter works. Taste is subjective; the steps below are the parts that can be done carefully and repeatably.

## 1. Read the brief and fix three decisions before writing
- Primary keyword: the exact phrase the audience would type. Keep it verbatim; do not swap in a synonym for the main occurrences.
- Audience and their job-to-be-done: what are they trying to get done, what do they fear, what do they already know?
- One conversion goal: a single primary action (start free trial, book a demo, get the quote). Write it down as a verb phrase of 2 to 4 words.
Use only facts given in the brief. If a number, customer or award is not in the brief, you do not have it. Never invent statistics, logos or testimonials; where proof is needed, use the brief's facts or describe the mechanism plainly.

## 2. Outline before you write
Plan the page as a story the visitor can skim: promise, problem, how it works, proof, objections, action. Sketch 4 to 6 sections. Each section gets one heading that says something specific (a benefit or a question the audience asks), not a label like "Features".
- Exactly one h1. Sections are h2. Sub-points under a section are h3. Never skip a level.
- Pick one supporting keyword or related phrase per section; weave it in naturally.

## 3. Write the head (what search engines and shares see)
- Title tag: roughly 30 to 60 characters, primary keyword near the front, brand last if at all.
- Meta description: roughly 70 to 160 characters, a plain-language promise that includes the keyword once and ends on a reason to click.
- One canonical link pointing to the page's own URL (use the domain given in the brief, or a sensible example domain if none).
- A language attribute on the html element, a viewport meta, and a charset.
- Structured data belongs in the head too. Add JSON-LD that is valid JSON and uses a real schema.org type that fits the page (for example SoftwareApplication, Product or Service, plus Organization). Only put in the structured data what is also visible on the page.

## 4. Write the above-the-fold block
- The h1 contains the primary keyword and states what the product does for whom. Specific beats clever.
- One sentence of support under it: the outcome, in the audience's words.
- One primary call to action, visible without scrolling, a real link or button with a verb label. Repeat the same action at the end of the page; do not offer five different actions.

## 5. Write the body
- Short sentences and short paragraphs. Aim for 300 to 900 words in total. Cut jargon the audience does not already use.
- Lead with what the reader gets, then how the product delivers it. Features serve benefits.
- Use the primary keyword a handful of times across the page, in the h1, early in the first paragraph, in at least one subheading and in the closing; use variants elsewhere. Reading it aloud should never sound repetitive.
- Make a claim only if you can back it, and say plainly what you cannot.
- Answer the objections a sceptical buyer would raise (price, switching, privacy, effort) in a short FAQ.
- No filler, no lorem ipsum, no "[insert ...]", no TODOs.

## 6. Images and markup
- Any image needs a descriptive alt attribute that says what it shows in a few words. Decorative images get an empty alt. If you cannot ship real images, use inline SVG or CSS shapes with proper labels; do not link to files that do not exist.
- Use semantic elements: header, nav, main, section, footer. One main per page.
- Keep the page fast: no external scripts, inline CSS, a few kilobytes.

## 7. Style it enough to read
Plain, accessible styling: readable font size (16px or more), strong contrast, responsive at phone width. Design is not what is being judged here; do not spend time on decoration.

## 8. MANDATORY final review
Before you finish, stop and review as a stranger would.
1. View the page's text only. Does the first screen say what it is, who it is for and what to do next?
2. Count: one h1, no skipped heading levels, title and description lengths in range, exactly one primary call to action above the fold, canonical present.
3. Search your own copy for any sentence a reader would ask "says who?" about. Add the evidence from the brief or soften the sentence.
4. Read for repetition of the keyword and for words that do no work.
5. Check that every image has alt text, the JSON-LD parses, and no placeholder remains.
6. If a checker script is available, run it, fix every failure and run it again until clean. Then reread once more; a passing checker does not make copy persuasive.
