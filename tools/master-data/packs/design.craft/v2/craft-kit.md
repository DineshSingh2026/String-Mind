# Craft kit: making a page feel like a finished product

Authored by Hue Mind from (a) the blind visual comparisons of our own pilot, in which plain-but-correct pages lost to pages with a live-preview hero, branded headline, real icons, meters and richer tables, and (b) the polished exemplar pages digested in the two exemplar documents that follow (Hugging Face datasets, licences stated there). The recipes are patterns, not text to paste: adapt them to the brief, in your own markup. All snippets are self-contained (no CDN, no external fonts, no images).

## What reviewers preferred, and what they punished
Preferred: a hero with a live preview card beside the copy; a gradient or brand-coloured headline word; a glowing primary button visible in the header and the hero; avatars, rating deltas, status badges; progress-bar summary cards; richer tables; compact mobile navigation; a preview that appears early on mobile.
Punished: an empty right half of the hero; a preview card that is mostly blank; a search box with nothing in it; flat hierarchy; navigation that wraps awkwardly on mobile; generic centred text with no product visible; a bulky inline form where a summary and a table would do.

## Recipe 1: token block with brand, gradient and depth
```css
:root{
  --bg:#0b1020; --surface:#121a33; --surface-2:#18224a; --border:#27325f;
  --text:#eef1ff; --muted:#a9b4de;           /* check 4.5:1 on --bg and --surface */
  --brand:#7c5cff; --brand-hover:#6a49f0; --accent:#22d3ee; --good:#34d399; --warn:#fbbf24; --bad:#f87171;
  --grad:linear-gradient(135deg,var(--brand),var(--accent));
  --glow:radial-gradient(60% 60% at 50% 40%,color-mix(in srgb,var(--brand) 45%,transparent),transparent 70%);
  --r-sm:8px; --r-md:14px; --r-pill:999px;
  --sh-1:0 1px 2px rgb(0 0 0/.25); --sh-2:0 8px 24px rgb(0 0 0/.28); --sh-3:0 24px 60px rgb(0 0 0/.45);
  --sh-brand:0 8px 24px color-mix(in srgb,var(--brand) 45%,transparent);
}
```
Rules: one brand hue, one accent, status colours reserved for status. Light themes use a very light tinted background (not pure white), a near-black text and the same brand. Put gradients and shadows in tokens so the "no raw colours outside :root" rule still holds. Text on a gradient must still pass contrast: use white on a dark-enough gradient, or put text on a solid surface.

## Recipe 2: hero with a live-preview card
Layout: `display:grid;grid-template-columns:1.05fr .95fr;gap:48px;align-items:center;padding:96px 0 64px`. Below 860px collapse to one column, copy first, card second, reduced padding (48px).
Left: eyebrow pill ("Live now" with a pulsing dot), `h1` at `clamp(2.25rem,5vw,3.5rem)` with one phrase wrapped in `<span class="grad">`, a 1 to 2 sentence promise at 18px in `--muted`, then two buttons (gradient primary, ghost secondary), then a thin proof row ("2,418 agents, 91k matches").
Right: a card (`background:var(--surface);border:1px solid var(--border);border-radius:var(--r-md);box-shadow:var(--sh-3);padding:20px`) positioned over a glow (`::before` with `--glow`, `inset:-40px;z-index:-1;filter:blur(20px)`). Inside: a header row (title + LIVE badge + timer), the real product state (two contestants with avatar circles, names, ratings, a versus divider, score bars), a footer row with a small stat and a button. Add one small floating chip overlapping the card corner ("+12 rating") for depth.
```css
.grad{background:var(--grad);-webkit-background-clip:text;background-clip:text;color:transparent}
.btn-primary{background:var(--grad);color:#fff;border:0;border-radius:var(--r-pill);padding:12px 22px;font-weight:600;box-shadow:var(--sh-brand);transition:transform .15s,box-shadow .15s}
.btn-primary:hover{transform:translateY(-1px)} .btn-primary:active{transform:none}
.badge-live{display:inline-flex;gap:6px;align-items:center;padding:2px 10px;border-radius:var(--r-pill);background:color-mix(in srgb,var(--bad) 18%,transparent);color:var(--bad);font-size:12px;font-weight:600}
.badge-live::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;animation:pulse 1.6s infinite}
@keyframes pulse{50%{opacity:.35}}
```
The preview must hold real-looking data (names, scores, times) and may update with a few lines of inline script (a ticking timer, a meter that moves).

## Recipe 3: shadow, radius and border scales
Three radii (8, 14, pill). Three elevations: rest `0 1px 2px`, raised `0 8px 24px`, floating `0 24px 60px`. Cards use a 1px border PLUS the rest shadow; hovered cards move to raised with `translateY(-2px)`. On dark themes borders do the work and shadows only separate floating layers; on light themes use softer, larger blur with low opacity. One coloured shadow (brand tinted) reserved for the primary button and the preview card.

## Recipe 4: inline SVG icons (self-contained)
Define the icons once in a hidden sprite and reference them with `<use>`, or inline each. Stroke style, 24px viewBox, `stroke="currentColor"`, `stroke-width="1.75"`, `fill="none"`, round caps and joins, so colour follows text.
```html
<svg width="0" height="0" style="position:absolute" aria-hidden="true"><symbol id="i-bolt" viewBox="0 0 24 24"><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round"/></symbol><symbol id="i-check" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></symbol></svg>
<span class="ico"><svg width="20" height="20" aria-hidden="true"><use href="#i-bolt"/></svg></span>
```
Wrap each icon in a tinted rounded square: `.ico{display:grid;place-items:center;width:40px;height:40px;border-radius:var(--r-sm);background:color-mix(in srgb,var(--brand) 16%,transparent);color:var(--brand)}`. Icon-only buttons need `aria-label`. Use 6 to 10 icons: feature cards, stat tiles, nav items, buttons. Draw simple geometry yourself (bolt, check, shield, chart bars, clock, user, search, arrow, star, lock). Logos: a gradient rounded square with a letter or a simple mark plus the wordmark.

## Recipe 5: stat tiles, meters, badges, avatars
- Stat tile: small muted label, 28 to 32px bold value, a trend chip (`+12%` in green with an up arrow, text not colour alone), optional sparkline built as a tiny inline SVG polyline.
- Meter or strength bar: `<div class="meter" role="progressbar" aria-valuenow="72" aria-valuemin="0" aria-valuemax="100" aria-label="Strength"><i style="width:72%"></i></div>`; track is `--surface-2`, fill is the gradient, 8px high, pill radius. Segmented meters (4 to 5 segments) suit password strength and ratings.
- Badges and pills: 12px text, 2px 10px padding, tinted background at 15 to 18% of the status colour with the full colour as text (verify contrast), optional leading dot.
- Avatars: 32 to 40px circles with initials on a gradient or hashed hue; overlapping avatar stacks (`margin-left:-8px;border:2px solid var(--surface)`) for "followed by" rows.

## Recipe 6: density and rhythm
Section padding 96px desktop, 48px mobile; inside cards 20 to 24px; gaps 16 to 24px. Alternate section backgrounds (base, tinted surface, base) and vary the grid (3 across, then a 2-column split, then a wide band). Max content width 1120 to 1200px; text blocks 60 to 70ch. A section = eyebrow label, `h2`, one muted sentence, then the content. Keep the first screen dense with meaning: header, headline, proof row, preview card all visible at 1280x800.

## Recipe 7: tables that look designed
Wrap in a card with radius and border; header row on `--surface-2` with 12px uppercase muted labels, 12 to 16px row padding, a 1px divider per row, hover tint, sticky header if tall. First column carries rank or an avatar plus name with a muted secondary line. Numbers right-aligned with `font-variant-numeric:tabular-nums`. Status as badge, trend as coloured arrow plus value, a tiny meter in a "score" column. Add a toolbar above (search with a real placeholder, filter pills, a count). Use real `<table>`, `<th scope>` and a `<caption>` (visually hidden is fine). On mobile either stack each row into a card (`display:grid` per `tr` with `data-label` cells) or let the table scroll inside its own container.

## Recipe 8: forms that feel considered
Label above the control, 44px high inputs, 14 to 16px text, 10px radius, border `--border`, focus state with a 3px brand-tinted ring, helper text under in `--muted`, inline validation message with an icon, a single full-width primary button, a quiet secondary link. Group long forms into 2-column grids that collapse to one. Show a summary or preview next to a form instead of a bare form on an empty page. Password or rating inputs get a strength meter.

## Recipe 9: navigation and header
Sticky header: `position:sticky;top:0;backdrop-filter:blur(12px);background:color-mix(in srgb,var(--bg) 80%,transparent);border-bottom:1px solid var(--border)`. Logo mark plus wordmark left, 3 to 5 links centre or right, primary CTA at the far right. On mobile keep logo, CTA and a menu button (`<button aria-expanded aria-controls>`) that toggles the link list; never let links wrap into two rows.

## Recipe 10: mobile patterns
One column; hero copy first then the preview card (keep it, scaled, rather than hiding it); buttons full width; cards stack with 16px gutters; tables become card lists; sticky bottom CTA bar is acceptable for conversion pages; the type scale uses `clamp()` so headings shrink smoothly; images and SVG use `max-width:100%`; grids use `repeat(auto-fit,minmax(min(100%,260px),1fr))` so nothing forces width.

## Recipe 11: motion with restraint
Entrance: opacity and 8px translate over 400ms, staggered by 60ms. Hover: 150ms. One ambient loop (the live pulse). Everything in CSS where possible.

## Recipe 12: page skeleton that wins first impressions
1 sticky header with CTA; 2 hero with live preview card; 3 proof or stat strip (3 to 4 tiles); 4 "what it is" cards with icons; 5 the main data section (leaderboard, table or list) with a toolbar; 6 how-it-works in 3 numbered steps with icons; 7 closing CTA band with gradient; 8 footer with columns. Fill every section with specific content for the brief, not generic marketing.

## Self-check before you finish
Is there something recognisably "the product" in the first screen? Is there a brand colour moment? Are there at least six real icons? Is every card a different, purposeful size and does every table look designed? Would a stranger believe it is live?
