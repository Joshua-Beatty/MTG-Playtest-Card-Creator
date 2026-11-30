/**
 * What scripts/export-template.mjs pulls out of each PSD.
 *
 * Each item is one of:
 *   { as, path, variants }  A group whose listed child layers are alternatives (one per colour,
 *                           say). Each is exported on its own, with the group's other children
 *                           (shared shapes, shading) left as they are. "*" means every child
 *                           that is not a group or a type layer.
 *   { as, path, name? }     A single layer or group, exported as it stands.
 * `on` / `off` force child layers (paths relative to `path`) visible or hidden.
 * Paths use " > " between layer names. `as` becomes the folder and the manifest group.
 *
 * `references` are layers whose bounds position art and text. Each is a path,
 * recorded in the manifest under the slug of its last segment, or [key, path]
 * where the same layer name appears more than once.
 */

const TEXT = "Text and Icons";

/** Reference layers shared by the M15-style raster templates. */
const m15References = [
  "Art Frame",
  "Full Art Frame",
  `${TEXT} > Textbox Reference`,
  `${TEXT} > PT Reference`,
  `${TEXT} > Expansion Reference`,
];

/** The pieces of an M15-style frame that differ between the plain card and its double-faced relatives. */
const m15Frame = [
  { as: "pinlines-and-textbox", path: "Pinlines & Textbox", variants: "*" },
  { as: "land-pinlines-and-textbox", path: "Land Pinlines & Textbox", variants: "*" },
  { as: "name-and-title-boxes", path: "Name & Title Boxes", variants: "*" },
  { as: "misc", path: "Shadows" },
];

const transformIcons = (face) => [
  { as: "misc", path: `${TEXT} > Transform > Circle`, name: "Circle" },
  { as: "transform-icon", path: `${TEXT} > Transform > ${face}`, variants: "*" },
];

const mdfcPieces = (face) => [
  { as: "mdfc-top", path: `${TEXT} > MDFC ${face} > Top`, variants: "*" },
  { as: "mdfc-bottom", path: `${TEXT} > MDFC ${face} > Bottom`, variants: "*" },
];

/** pw.psd holds two complete frames: "pw-3" for up to three abilities and the taller "pw-4". */
const planeswalkerFrame = (n) => [
  { as: `pw${n}-background`, path: `pw-${n} > Background`, variants: "*" },
  { as: `pw${n}-pinlines`, path: `pw-${n} > Pinlines`, variants: "*" },
  { as: `pw${n}-name-and-title-boxes`, path: `pw-${n} > Name & Title Boxes`, variants: "*" },
  { as: `pw${n}-misc`, path: `pw-${n} > Textbox`, name: "Textbox" },
  { as: `pw${n}-misc`, path: `pw-${n} > Border > Planeswalker Border`, name: "Border" },
  { as: `pw${n}-misc`, path: `pw-${n} > Shadows`, name: "Shadows" },
];
const planeswalkerReferences = (n) => [
  [`pw${n}-textbox-reference`, `pw-${n} > ${TEXT} > Textbox Reference`],
  [`pw${n}-expansion-reference`, `pw-${n} > ${TEXT} > Expansion Reference`],
  [`pw${n}-typeline`, `pw-${n} > ${TEXT} > Typeline`],
];

/**
 * The adventure "storybook" is several groups that each hold one layer per colour.
 * One export per colour, with that colour switched on in every group, gives a single image.
 */
const storybook = (name, groups) => ({
  as: "storybook",
  path: "Storybook",
  name,
  on: groups.map((g) => `${g} > ${name}`),
});
const BOOK_GROUPS = ["Left", "Right", "Adventure Name", "Adventure Typeline", "Adventure Typeline Accent", "Wings"];

export const SPECS = {
  // normal.psd
  m15: {
    items: [
      { as: "background", path: "Background", variants: "*" },
      ...m15Frame,
      { as: "pt-box", path: "PT Box", variants: "*" },
      { as: "legendary-crown", path: "Legendary Crown", variants: "*" },
      { as: "border", path: "Border", variants: "*" },
      { as: "color-indicator", path: "Color Indicator", variants: "*" },
      { as: "misc", path: `${TEXT} > Divider` },
    ],
    references: m15References,
  },

  // The double-faced templates share their background, border, crown and colour
  // indicator with normal.psd (8px higher), so only the pieces that differ are exported.
  "tf-front": {
    items: [...m15Frame, ...transformIcons("Front")],
    references: m15References,
  },
  "tf-back": {
    items: [...m15Frame, { as: "pt-box", path: "PT Box", variants: "*" }, ...transformIcons("Back")],
    references: m15References,
  },
  "mdfc-front": {
    items: [...m15Frame, ...mdfcPieces("Front")],
    references: m15References,
  },
  pw: {
    items: [
      ...planeswalkerFrame(3),
      ...planeswalkerFrame(4),
      { as: "loyalty", path: "Loyalty Graphics > + > Symbol", name: "Plus" },
      { as: "loyalty", path: "Loyalty Graphics > 0 > Symbol", name: "Zero" },
      { as: "loyalty", path: "Loyalty Graphics > - > Symbol", name: "Minus" },
      { as: "loyalty", path: "Loyalty Graphics > Starting Loyalty > Symbol", name: "Starting" },
    ],
    references: [
      "Art Frame",
      "Full Art Frame",
      "Loyalty Graphics > Loyalty Reference",
      ...planeswalkerReferences(3),
      ...planeswalkerReferences(4),
    ],
  },

  // vertical-mode.psd: sagas (text left, art right) and classes (art left, text right).
  vertical: {
    items: [
      { as: "background", path: "Background", variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold"] },
      { as: "textbox", path: "Textbox", variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold"] },
      {
        as: "name-and-title-boxes",
        path: "Name & Title Boxes",
        variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold"],
        on: ["Shape > Normal", "Shape > Bottom"],
        off: ["Shape > TF Front", "Shape > TF Back"],
      },
      // The pinline shapes have no colour of their own; the renderer tints this black-and-highlight image.
      { as: "misc", path: "Pinlines", name: "Pinlines", on: ["Shape > Normal"] },
      { as: "misc", path: "Border", name: "Border", on: ["Normal", "Full Art Border"], off: ["Normal TF Front", "Legendary", "Legendary TF Front"] },
      { as: "misc", path: "Outline", name: "Outline", on: ["Normal"], off: ["TF Front"] },
      { as: "misc", path: "Banner Top", name: "Banner Top" },
      { as: "saga", path: "Saga > Banner", name: "Banner", on: ["Shape > Normal"] },
      { as: "saga", path: "Saga > Normal", name: "Banner Texture" },
      { as: "saga", path: "Saga > Stripe", name: "Stripe", on: ["Shape > Normal"] },
      { as: "saga", path: "Saga > Divider", name: "Divider" },
      ...["I", "II", "III", "IV", "V", "VI"].map((n) => ({ as: "saga", path: `Saga > ${n}`, name: n })),
      { as: "class", path: "Class > Divider", name: "Divider" },
      { as: "class", path: "Class > Stage", name: "Stage", off: ["Cost", "Level"] },
    ],
    references: [
      "Art Frame Right",
      "Art Frame Left",
      `${TEXT} > Card Name`,
      `${TEXT} > Mana Cost`,
      `${TEXT} > Typeline`,
      `${TEXT} > Expansion Reference`,
      ["saga-description-reference", "Saga > Description Reference"],
      ["saga-textbox-reference", "Saga > Textbox Reference"],
      ["saga-text", "Saga > Text"],
      ["class-textbox-reference", "Class > Textbox Reference"],
      ["class-reminder-text", "Class > Reminder Text"],
      ["class-text", "Class > Text"],
      ["class-stage-cost", "Class > Stage > Cost"],
      ["class-stage-level", "Class > Stage > Level"],
    ],
  },

  // normal-vector.psd, used here for adventure cards only.
  adventure: {
    items: [
      { as: "background", path: "Background", variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold", "Vehicle"] },
      { as: "pinlines", path: "Pinlines", variants: ["Pinlines > W", "Pinlines > U", "Pinlines > B", "Pinlines > R", "Pinlines > G", "Pinlines > Artifact and Colorless", "Pinlines > Land", "Pinlines > Gold"] },
      { as: "name-and-title-boxes", path: "Name & Title Boxes", variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold"] },
      { as: "pt-box", path: "PT Box", variants: ["W", "U", "B", "R", "G", "Artifact", "Land", "Gold", "Vehicle"] },
      ...["W", "U", "B", "R", "G", "Gold"].map((c) => storybook(c, BOOK_GROUPS)),
      { as: "misc", path: "Border", name: "Border", on: ["Normal", "Full Art Border"] },
      { as: "misc", path: "Art Frame Outline" },
      { as: "misc", path: `${TEXT} > Divider`, name: "Divider" },
    ],
    references: [
      "Art Frame",
      `${TEXT} > Card Name`,
      `${TEXT} > Mana Cost`,
      `${TEXT} > Typeline`,
      `${TEXT} > Card Name - Adventure`,
      `${TEXT} > Typeline - Adventure`,
      `${TEXT} > Mana Cost - Adventure`,
      `${TEXT} > Rules Text - Creature`,
      `${TEXT} > Rules Text - Adventure`,
      `${TEXT} > Power / Toughness`,
      `${TEXT} > PT Reference`,
      `${TEXT} > Expansion Reference`,
      `${TEXT} > Textbox Reference`,
      `${TEXT} > Textbox Reference - Adventure`,
    ],
  },

  "mdfc-back": {
    items: [...m15Frame, { as: "pt-box", path: "PT Box", variants: "*" }, ...mdfcPieces("Back")],
    references: m15References,
  },
};
