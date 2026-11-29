# Image prompting: worked example and common defects

Source: hue-mind-authored (written for this master; illustrative, not extracted; the settings are unverified hints)
Licence: CC0-1.0 (authored)

## Example brief

Project: a small bakery launching online ordering. Palette: #7A2E3A (berry), #F2C6C2 (blush), #FFF6EC (flour), #4A5D3F (olive). Placements: site hero, category headers, wholesale leaflet cover, shop-window poster.

## Step 1: shared decisions (written once)

- Style tokens: `warm morning window light`, `tactile flour dust`, `soft film grain`.
- Avoid: glossy factory bread, plastic-looking food, cartoon chefs.
- People: hands and generic bakers only, no identifiable faces.
- Lens or medium: photographs on 50mm or 85mm lenses, one papercut collage for the poster.

## Step 2: one image row

```
id: hero-counter
purpose: Ordering-site hero with space for a headline
aspect_ratio: 16:9, 1344 x 768
positive_prompt: A baker lifting a tray of golden sourdough loaves onto a pale wooden counter inside a small neighbourhood bakery, wide shot with the tray on the left third and open space on the right for a headline overlay, warm morning window light, tactile flour dust, soft film grain, shot on a 50mm lens, flour #FFF6EC dust over berry #7A2E3A aprons with a hint of olive #4A5D3F in the background
negative_prompt: blurry, extra fingers, distorted hands, watermark, lettering, glossy factory bread, plastic food, cartoon chef
model_hints: sdxl, 30 steps, cfg 6, DPM++ 2M Karras (unverified hint)
alt_text: A baker lifts a tray of golden sourdough loaves onto a pale wooden counter in a bright neighbourhood bakery.
usage_note: Hero for the ordering site; headline is added in the layout tool; crop to 4:3 for mobile from the left.
safety_notes: Generic baker, no identifiable face; no brand marks; text is added afterwards because generated lettering is unreliable.
```

Why it works: first clause is a concrete subject; setting, lighting, composition, lens and colours are all explicit; the colours come from the palette with their roles; two of the three shared tokens appear verbatim; the negative prompt has failure modes plus brand avoids and no term that also appears in the positive prompt.

## Common defects (what weak packs do)

1. Keyword soup: `bakery, bread, warm, cozy, 8k, masterpiece`. Fix: one scene in sentence-like clauses.
2. Hex values invented or drifting between images. Fix: copy the palette from the brief, check every prompt against it.
3. Different look per image because style phrases were paraphrased. Fix: shared tokens word for word.
4. Negative prompt empty, or contradicting the positive prompt (`hands` wanted, `hands` negated).
5. Banner or hero asks the model to render a slogan. Fix: leave empty space, add text in a layout tool.
6. Artist or brand names used as a shortcut for style. Fix: describe light, texture, palette, composition.
7. Every image the same crop: five 16:9 wide shots. Fix: match aspect ratio and composition to the placement and vary subjects.
8. Alt text that is a keyword list or a slogan. Fix: one factual sentence.
9. Model settings stated as facts. Fix: label as hints.

## Final review (do it as a separate pass)

Read each prompt as the model would: does it describe one picture? Compare every prompt against the brief palette and the shared tokens; compare positive against negative for repeated terms; check that sizes match the ratios; check every purpose is different from the others; read the alt texts aloud. Fix and recheck.
