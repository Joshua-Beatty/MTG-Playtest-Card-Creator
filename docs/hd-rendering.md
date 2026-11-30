# HD card rendering

Cards print as their Scryfall scans by default. As a per-card option, the app can instead draw a card
itself: frame layers exported from a Photoshop template, the card's art, and text set with the real card
fonts. That is useful for printings whose scan is hard to read or has an unusual frame. Rendered cards
always print at 800 DPI; the option is only offered for cards a template can draw.

The frame templates and fonts come from the [Proxyshop](https://github.com/Investigamer/Proxyshop) project.
The code here is an independent implementation: Proxyshop's source was read to learn how its templates are
meant to be used, and none of it was copied.

## What can be rendered

Counts are Commander-legal cards on Scryfall at the time of writing (32,643 in total).

| Template (`src/render/templates/`) | Cards it draws | Assets (`public/templates/`) | Source PSD |
| --- | --- | --- | --- |
| `m15.ts` → `m15` | Ordinary single-faced cards; meld fronts | `m15`, `tf-front` | `normal.psd` |
| `m15.ts` → `m15-dfc` | Transform and modal double-faced cards, both faces | `tf-front`, `tf-back`, `mdfc-front`, `mdfc-back` (+ `m15`) | `tf-*.psd`, `mdfc-*.psd` |
| `planeswalker.ts` | Single-faced planeswalkers | `pw` | `pw.psd` |
| `vertical.ts` | Sagas and classes | `vertical` | `vertical-mode.psd` |
| `adventure.ts` | Adventure cards | `adventure` | `normal-vector.psd` |

Together these cover about 32,200 of those cards (98.7%). Everything else prints as its scan; see
[What is left](#what-is-left).

## How it fits together

| Piece | Where | What it does |
| --- | --- | --- |
| Export script | `scripts/export-template.mjs`, `scripts/template-specs.mjs` | PSD → cropped WebP layers + `manifest.json`, via PhotoCraft's CLI |
| Assets | `public/templates/<set>/{print,preview}/`, `public/fonts/` | 800 DPI layers for print, 300 DPI for on-screen previews |
| Card model | `src/render/types.ts` | Scryfall card (and face) → `RenderCard` |
| Frame logic | `src/render/frame.ts` | Card data → which coloured frame pieces to use |
| Text | `src/render/text/` | Symbols, italics rules, line breaking, shrink-to-fit |
| Drawing | `src/render/draw.ts`, `expansionSymbol.ts`, `templates/common.ts` | Canvas helpers shared by every template |
| Templates | `src/render/templates/` | One file per frame family; `index.ts` is the registry |
| Entry point | `src/render/renderCard.ts` | `renderCard(request, { dpi, trim })` → canvas |
| App | `useCardPreview.ts`, `CardDisplay.tsx`, `printDeck.ts` | Previews, per-card template choice, PDF |

Template coordinates are "design pixels": the PSD's own pixel grid, bleed included. Two grids are in use:
3264×4440 at 1200 DPI (`DESIGN_1200`: M15 family, planeswalkers) and 2176×2960 at 800 DPI (`DESIGN_800`:
sagas, classes, adventures). The renderer scales the canvas, so template code never thinks about output DPI.

A template can borrow layers from another asset set. The double-faced PSDs are `normal.psd` moved up 8
pixels, so `m15-dfc` takes its background, border, crown and colour indicator from `m15` and only its
pinlines, name bars, shadows and icons from its own sets.

Double-faced cards render one face per call (`face: 0 | 1`). The app shows the back as a small overlay and
prints each chosen face as its own card, as it does for scans.

## Checking a template against real cards

```
npm run dev
node scripts/render-compare.mjs "Serra Angel|m15" "Delver of Secrets|isd|1" "Jace, the Mind Sculptor|2xm"
```

Each card is `name`, `name|set` or `name|set|face` (face 1 is the back). Each output image in
`render-compare/` has the render on the left and the Scryfall scan on the right.
`/render-test.html?name=Lightning+Bolt&set=m11&dpi=800` shows the same thing in the browser.

### Automating the comparison (not built yet)

The idea: score each render against its upscaled scan and iterate on the template until the score clears a
threshold (say 80%), so tuning positions and sizes stops being done by eye.

- Compare regions, not whole cards. Art and frame texture will never match a scan; text position does.
  Useful regions: name bar, type bar, rules box, P/T box, collector line.
- A structural measure (SSIM, or edge overlap after blurring both images slightly) works better than
  per-pixel difference, because a one-pixel offset should cost little.
- Oracle text changes over time, so compare against a printing whose printed text matches current wording,
  or skip the rules box for cards where `printed_text` differs from `oracle_text`.
- `scripts/render-compare.mjs` already produces both images at the same size; the scoring step would slot in
  where it currently writes the side-by-side sheet.

## Exporting a template

```
node scripts/export-template.mjs m15 path\to\normal.psd
node scripts/export-template.mjs vertical path\to\vertical-mode.psd --only name-and-title-boxes
```

Needs PhotoCraft installed (`PHOTOCRAFT_CLI` overrides the path to `photocraft-cli.exe`). The PSDs are
downloaded from the Google Drive IDs listed in Proxyshop's `src/data/manifest.yml`; each download is a 7z
archive (`tar -xf` extracts it on Windows) and unpacks to between 300 MB and 1 GB.

`scripts/template-specs.mjs` says what to export from each PSD. For every piece the script hides everything
else, saves the flattened result, crops it to its ink and writes it at both scales. Two kinds of item:

- **Variants**: a group whose child layers are alternatives (one per colour). Each is exported on its own
  with the group's other children (shared shapes, shading, clipping bases) left in place. This is what makes
  the vector templates work, where a colour layer is clipped to a shape and styled by the group.
- **Single**: one layer or group as it stands, optionally with children forced on or off.

Useful when starting on a new PSD:

- `photocraft-cli info --detail file.psd` prints the layer tree: names, bounds, visibility, text sizes.
- `photocraft-cli convert file.psd out.png` flattens the default state so you can see what is on by default.
- A type layer's bounds are its ink bounds, so `baseline = top + ink ascent of the placeholder text`.
  Sizes of layers that were scaled in Photoshop (P/T, collector text) are wrong in the layer data; derive
  them from the bounds height instead.
- Vector templates often leave pinlines uncoloured (Proxyshop colours them at run time). Either export the
  black shape and tint it with `drawTinted` (sagas and classes do this), or export it once per colour fill if
  the PSD has them (adventures do this) and blend two with `drawBlended` for two-colour cards.

## Adding a template

1. Add an entry to `SPECS` in `scripts/template-specs.mjs` and run the export.
2. Create `src/render/templates/<name>.ts` implementing `CardTemplate`:
   - `supports(card)`: which Scryfall cards it can draw. Keep these disjoint between templates.
   - `faces`: 1, or 2 for cards with two physical faces.
   - `design` / `trim`: spread in `DESIGN_1200` or `DESIGN_800`.
   - `render(context)`: draw layers bottom to top (the PSD's layer order, reversed), then text.
3. Add it to the `templates` array in `src/render/templates/index.ts`. The per-card picker lists it from
   there, after "Original scan".
4. Add its parsing rules and its `supports` cases to `src/render/render.test.ts`, and compare a handful of
   real cards with `scripts/render-compare.mjs`.

`m15.ts` is the reference for raster templates and `adventure.ts` for vector ones. Most of a template is
positions; the logic lives in the shared modules.

## What is left

### Layouts with no template (print as scans)

About 430 Commander-legal cards. PSD names are from Proxyshop's manifest.

| Layout | Cards | PSD | Notes |
| --- | --- | --- | --- |
| Split, including rooms | 123 | `split.psd` | Two half-size cards rotated 90°: render each half to its own canvas, then rotate and place. Fuse adds a bar. Rooms (28 of these) use a different frame Proxyshop has no template for. |
| "Prepare" | 67 | none known | A newer Scryfall layout that has not been looked at. Check what the printed frame is before choosing an approach. |
| Sagas that transform | 43 | `vertical-mode.psd` | The PSD has "TF Front" shapes for these (hidden by default); the back is an ordinary transform back. Needs those shapes exported and `m15-dfc` to hand the front face to `vertical.ts`. |
| Battles | 36 | `battle.psd` | Landscape front with a defence counter; the back is an ordinary transform back, which `m15.ts` already draws. Needs `m15-dfc` to accept a battle front and delegate that face. |
| Mutate | 34 | `mutate.psd` | Mutate cost and reminder text in a separate band above the rules. An M15 variant. |
| Leveler | 25 | `leveler.psd` | Three stacked rule bands, each with its own level range and P/T. |
| Double-faced planeswalkers | 19 | `pw-tf-*.psd`, `pw-mdfc-*.psd` | `planeswalker.ts` with a name shift and icon, plus letting `m15-dfc` hand a face to it. |
| Flip (Kamigawa) | 19 | none | Two cards on one face, the second upside down. Would need its own frame art. |
| Prototype | 19 | `prototype.psd` | A second, smaller cost and P/T box inside the textbox. |
| Cases | 13 | none | Laid out like a class; `vertical.ts` could probably draw them with a different divider. |
| Sagas with power/toughness | 22 | `vertical-mode.psd` | Excluded by `supports` because the saga frame has no P/T box. `normal-vector.psd` has one at a matching scale. |
| Melded backs | 7 | none | The combined back of a meld pair is one oversized card across two. |
| Tokens, planes, schemes | n/a | `token.psd`, `planar.psd` | Not Commander-legal cards, but people print them. |

### Frames drawn in a plainer version

These render, but not in their special frame. About 485 cards.

- **Nyx (enchantment creatures, 221) and companions (10)**: the layers exist in `normal.psd` but are not
  exported. They need the "hollow crown" treatment, which in the PSD means enabling the masks on the crown,
  pinlines and shadows groups; those masks would be exported as separate images and applied on the canvas.
- **Devoid (131)**: drawn as plain colourless.
- **Snow (106) and miracle (17)**: have their own PSDs (`snow.psd`, `miracle.psd`), both M15 variants.
- **Legendary sagas, classes and adventures**: drawn without the legendary crown. The crown layers are in
  both vector PSDs but uncoloured, so they need the `drawTinted` treatment.
- **Saga banner**: the strip behind the chapter numbers is black; the PSD colours it at run time.
- **Adventures of another colour** (a red creature with a white adventure): the left page uses the card's
  colour rather than the adventure's.
- **Colourless spells** use the full-art treatment, which stretches the Scryfall art crop a long way.
- **Planeswalker art** stops where Scryfall's crop stops; the textbox shows a blurred mirror of it.

### Smaller gaps

- No watermarks, and no copyright line on the right of the collector info.
- Half-mana and other rare symbols the Proxyglyph font lacks are drawn as text.
- Rules text is set at the template's default size and only shrinks when it overflows. Printed cards often
  shrink a little earlier to get better line breaks, so breaks can differ from the real card.
- Uploaded art applies to the front face only.
- Transform icons: the meld and "fan" icons fall back to the sun and moon where a PSD has no image for them.

### Things to decide or revisit

- **Licensing.** The fonts (Beleren, Plantin MT Pro, Gotham) are proprietary, the icon font is Andrew Gioia's
  "Mana", and the frame layers are derived from community-made PSDs credited in Proxyshop's README. All are
  in the repo for development; decide before shipping publicly whether to keep them, credit them, or swap in
  open alternatives.
- **Art resolution.** Scryfall art crops are about 626 pixels wide, so art is the softest part of an 800 DPI
  card. Options: in-browser upscaling, or leaning on the per-card art upload.
- **Asset size.** `public/templates` and `public/fonts` total about 40 MB. Layers load on demand, so a page
  view only fetches what its cards use, but it all ships with the site.
- **Rendering off the main thread.** Renders run on the main thread, one at a time. Moving them to a worker
  with `OffscreenCanvas` would keep the page responsive while printing large decks.
- **Browsers.** Tested in Chromium (Edge) only. The planeswalker art blur uses `ctx.filter`, which Safari
  lacks; it degrades to an unblurred mirror.
