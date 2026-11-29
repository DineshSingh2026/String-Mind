# Image prompting: anatomy of a good prompt pack

Source: hue-mind-authored (written for this master; general practitioner knowledge, not extracted from a licensed corpus; no model was run to verify the numbers)
Licence: CC0-1.0 (authored)

The extracted documents in this pack (Diffusers and InvokeAI docs) explain how prompt, negative prompt, weighting, seeds, schedulers and guidance behave in those tools. They contain very little about writing a coordinated set of prompts for a brand. This document fills that gap. Everything here is guidance, not measured fact.

## 1. A prompt is a scene description, not a bag of tags

Models trained on captioned images respond best to a coherent description of one image. A reliable order is: subject (who or what, doing what), setting (where), lighting, composition (framing, angle, where empty space sits), medium or lens (photograph on a 35mm lens, paper-cut collage, flat vector illustration), then colour. Put the most important idea first. Describe one image per prompt; asking for several scenes in one prompt gives muddled results.

Weak: `office, laptop, nice, modern, blue, professional, 4k, best quality`.
Strong: `A bookkeeper checking a monthly summary on a laptop at a sunlit wooden desk in a small studio, wide shot with the subject on the right third and empty space on the left, soft window light, shot on a 35mm lens, palette of forest green #1F4D3A and cream #F4EFE3`.

Quality boilerplate (masterpiece, 8k, trending on artstation) is folklore that varies by model; at best it adds noise, at worst it pulls toward a generic look. Spend the words on specifics.

## 2. Colour: say it twice

Models do not read hex codes reliably. A hex value alone is weak; a colour name alone is vague. Pair them: `deep forest green #1F4D3A`. Name the role as well (background, accent, shadow) so the model knows where the colour goes. Use the brand palette values verbatim in every image and keep one colour as a small accent so a single hue does not dominate every picture. Treat hex values as a request to the model and also as a brief for whoever colour-corrects afterwards; real colour fidelity needs a check on the generated pixels.

## 3. Negative prompts

A negative prompt lists what must not appear: recurring failure modes (blurry, extra fingers, distorted hands, watermark) and anything the brand avoids. Keep it short and targeted. Never put a term in both the positive and the negative prompt. Broad negatives can suppress neighbouring concepts (negating `green` weakens foliage), so negate specific things. Some model families (distilled or guidance-free variants) ignore or do not support a negative prompt; say so in the notes and put the important exclusions in the positive prompt as positive descriptions (`bare wooden table` rather than `no clutter`).

## 4. Series consistency

A set of images looks like one campaign when these stay fixed: the palette, two or three shared style phrases that appear word for word in every prompt (for example `soft natural window light`, `matte paper texture`, `gentle film grain`), the lens or medium family, and the treatment of people (generic, not identifiable). What may vary: subject, setting, composition and aspect ratio. Record the shared tokens in the pack so anyone regenerating one image can keep it in the family. Seeds make a single image repeatable on one model and version; they do not make different subjects match.

## 5. Sizes and aspect ratios

Diffusion models are trained at particular resolutions. Width and height are normally multiples of 64 (some pipelines require 8 or 16). SDXL-class models are commonly used near 1 megapixel total (1024x1024, 1344x768, 768x1344); Flux-class models tolerate a wider range. These are common conventions, not guarantees; verify on the model you use. Generate near the native size and crop or upscale afterwards rather than asking for 21:9 or 3:1 banners at unusual sizes. Match the ratio to the placement: 16:9 hero, 1:1 social and cards, 21:9 or 3:1 banners, 4:5 portrait feeds, 2:3 posters.

## 6. Hints for model settings

Steps, guidance (cfg) and sampler are tuning knobs, not part of the creative brief. Typical starting points that practitioners report: SDXL-class 25 to 35 steps, cfg 5 to 7, a DPM++ or Euler-family sampler; Flux-class distilled models fewer steps and low guidance (around 3 to 4). All of this is model, version and tool specific and is UNVERIFIED here. Label every value in a pack as a hint to be tuned, and use `generic` when the target model is unknown.

## 7. Text inside images

Current models often misspell or garble words, and logo shapes drift. If a placement needs a headline, tagline, label or logo, ask for clear empty space in the composition and add the real text afterwards in a layout or design tool. Do not put quoted strings in a prompt expecting exact spelling; do record this in the image's safety note.

## 8. People, brands and living artists

Do not name real people, living artists or trademarks, and do not write "in the style of <living person>". Reasons: consent and likeness, artists' livelihoods, trademark risk, and the fact that these prompts are fragile and non-reusable. Translate the style you admire into properties: lighting, texture, palette, composition, era, medium. Generic people are fine; describe clothing and activity, not an identity. Add a note when an image shows people (representation, consent for any later reference photo) and say that the user remains responsible for checking the licence of the chosen model, because licences differ.

## 9. Alt text and usage notes

Alt text describes what is visible in one or two sentences (about 80 to 150 characters), without "image of" and without the marketing message. A usage note says where the image is for, what has to be added afterwards (text, logo), how to reuse it, and the licence or provenance caveat. A safety note says what could go wrong: faces, text, medical or financial claims, culturally sensitive content.
