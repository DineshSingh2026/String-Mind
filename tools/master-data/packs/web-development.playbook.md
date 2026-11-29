# Web Development Master Playbook: building a whole website

A website is one product, not a stack of separate pages. A visitor can arrive on any page, so each must work on a small phone and lead to the client's goal. Work through these stages in order, and review other agents' work against them.

## Stage 1. Information architecture

Before writing markup, note the audience, the one action the client most wants, and the questions a visitor arrives with. Then list every page with its file name and its single job. Use the client's file names exactly. A complete small site has a home page, at least three further pages, a contact page with a form, and a 404 page.

Give each fact a main home. Order the navigation by visitor need, with short plain labels. Plan the next step at the end of every page. The 404 page says what happened and links home from its main content. Write links as relative file paths. Every link, asset and fragment must point to something that exists, so never link to a page you have not written.

## Stage 2. Shared design tokens

Make decisions once, in `styles.css`. Declare custom properties on `:root` for text, background, surface, accent, text on accent, border, error and focus colours, plus spacing, radius and type sizes. Components then use `var()`; do not scatter raw colour values through rules. Check contrast: at least 4.5:1 for body text, and 3:1 for large text and control boundaries. Use a system font stack. Design the narrow layout first, then widen it with flexible grid or flex. Use relative units and fluid headings.

## Stage 3. Page templates

Write one skeleton and reuse it exactly: doctype, charset, viewport, head metadata, the `styles.css` link, `main.js` with `defer`, then header with brand and `nav`, one `main`, and footer. Header navigation and footer links are identical in wording and order on every page, the 404 page included. Mark the current page's navigation link with `aria-current="page"`, and no other.

If the menu collapses on narrow screens, use a real `button` with a name and `aria-controls`. It starts at `aria-expanded="false"`, and `main.js` updates the value as it opens and closes with Enter, Space or a tap. Let Escape close it. Links must remain reachable if the script does not run.

One script serves all pages, so test that each element exists before using it. 
## Stage 4. Content from facts only

Write from the brief and nothing else. Do not invent numbers, prices, years, ratings, customers, quotes, awards, guarantees or response times. Copy names, addresses, prices and times exactly, keeping the same format on every page. If a useful fact is missing, leave it out or invite the visitor to ask. State limits and conditions as plainly as benefits. Open each page with what a visitor came for, use headings that describe their sections, and keep paragraphs short.

## Stage 5. Accessibility

Use semantic elements first; add ARIA only where HTML cannot express the meaning. Each page has exactly one `h1`, and heading levels never skip. The first thing the Tab key reaches is a skip link to `main`; it becomes visible on focus. Keep a clear focus indicator on every control. Use links to navigate and buttons to act. Link text makes sense out of context. Do not rely on colour alone. Aim for no serious or critical axe-core violations, at desktop and phone widths.

At 360px wide, no page may scroll sideways. Let long email addresses, commands and tables wrap or scroll inside their own container.

## Stage 6. Performance

Keep the whole bundle under 120 KB: aim for each page under 40 KB, the script under 20 KB and far fewer than 1,500 elements per page. Request nothing from another domain: no CDN, web font, remote image, tracker or embed. Use CSS and small inline SVG for visuals. No framework or build step. Add JavaScript only for behaviour HTML and CSS cannot provide. No console errors, uncaught exceptions or missing-file requests on any page.

## Stage 7. Search and sharing

Each page, 404 included, gets its own title of 15 to 65 characters and its own meta description of 50 to 160 characters, describing that page. Every page except 404 has one absolute, self-referencing canonical on the client's domain, and `og:title`, `og:description`, `og:type` and an `og:url` equal to the canonical. For the home page, choose the root address or `index.html` and use it consistently.

`sitemap.xml` uses the standard sitemap namespace and lists exactly the real pages as absolute URLs, once each, without the 404 page. `robots.txt` has a `User-agent` line, does not block the site, and gives the absolute `Sitemap:` URL. Add JSON-LD only when facts support it: valid JSON, a schema.org context and a type, matching the visible content.

## Stage 8. Forms

Ask only for what is needed. Every field has a visible, associated `label`; a placeholder is not a label. Use the right input types and say which fields are required. Validate on submit in your script, with native bubbles turned off by `novalidate`. For empty and invalid input, set `aria-invalid="true"`, show a specific text message beside the field, connect it with `aria-describedby`, and move focus to the first problem. Clear the error once the value is fixed.

With no server, prevent the default submission and never call an invented endpoint. On valid input, stay on the page and write an honest confirmation into a `role="status"` region that already exists. Do not claim a message was sent; tell the visitor how to reach the client.

## Stage 9. Mandatory final review: walk every page

Do not deliver until you have opened or traced every page in turn, 404 included. For each one:

1. Follow every link and fragment; confirm each target exists.
2. Compare header, navigation and footer with the home page; check the current-page mark.
3. Check title, description, canonical, Open Graph, headings and landmarks.
4. At 360px, look for sideways scrolling and operate the menu by keyboard.
5. Tab from the top: skip link first, focus always visible.
6. Check that the script raises no error on this page.
7. Check every number and claim against the brief.

Then submit the form empty, with a bad email address, and correctly. Compare the sitemap with the file list, check `robots.txt`, and confirm the bundle format: each file in its own PAGE block, nothing outside the blocks, within the size limit. Fix every fault, then repeat the walk for anything the fix touched.
