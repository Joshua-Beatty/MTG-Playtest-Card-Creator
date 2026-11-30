/** Loading and caching of fonts, template layers and remote images. */

const base = import.meta.env.BASE_URL;

export type AssetQuality = "print" | "preview";

export interface LayerInfo {
  file: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TemplateManifest {
  id: string;
  width: number;
  height: number;
  dpi: number;
  scales: Record<AssetQuality, number>;
  layers: Record<string, Record<string, LayerInfo>>;
  references: Record<string, { x: number; y: number; w: number; h: number; text?: string }>;
}

export interface LoadedLayer extends LayerInfo {
  image: HTMLImageElement;
}

const FONTS: [family: string, file: string, descriptors?: FontFaceDescriptors][] = [
  ["Beleren Proxy", "BelerenProxy-Bold.ttf"],
  ["Beleren Small Caps", "BelerenSmallCaps.ttf"],
  ["Gotham Medium", "Gotham-Medium.otf"],
  ["Plantin MT Pro", "PlantinMTProRg.TTF"],
  ["Plantin MT Pro", "PlantinMTProRgIt.TTF", { style: "italic" }],
  ["Plantin MT Pro", "PlantinMTProBold.TTF", { weight: "700" }],
  ["Proxyglyph", "Proxyglyph.ttf"],
  ["Mana Icons", "mana.ttf"],
];

let fontsReady: Promise<void> | null = null;

/** Registers the card fonts with the document. Canvas text silently falls back without this. */
export function loadFonts(): Promise<void> {
  fontsReady ??= Promise.all(
    FONTS.map(async ([family, file, descriptors]) => {
      const face = new FontFace(family, `url("${base}fonts/${file}")`, descriptors);
      document.fonts.add(await face.load());
    }),
  ).then(() => undefined);
  return fontsReady;
}

const manifests = new Map<string, Promise<TemplateManifest>>();

export function loadManifest(templateId: string): Promise<TemplateManifest> {
  let manifest = manifests.get(templateId);
  if (!manifest) {
    manifest = fetch(`${base}templates/${templateId}/manifest.json`).then((r) => {
      if (!r.ok) throw new Error(`template manifest missing: ${templateId}`);
      return r.json();
    });
    manifests.set(templateId, manifest);
  }
  return manifest;
}

/** Small least-recently-used cache; print-size layers are large once decoded. */
class ImageCache {
  private entries = new Map<string, Promise<HTMLImageElement>>();
  constructor(private limit: number) {}

  get(url: string): Promise<HTMLImageElement> {
    let entry = this.entries.get(url);
    if (entry) {
      this.entries.delete(url);
    } else {
      entry = loadImage(url);
      entry.catch(() => this.entries.delete(url));
    }
    this.entries.set(url, entry);
    if (this.entries.size > this.limit) {
      this.entries.delete(this.entries.keys().next().value as string);
    }
    return entry;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`failed to load image: ${url}`));
    image.src = url;
  });
}

const layerCaches: Record<AssetQuality, ImageCache> = {
  print: new ImageCache(24),
  preview: new ImageCache(120),
};

export async function loadLayer(
  templateId: string,
  quality: AssetQuality,
  group: string,
  name: string,
): Promise<LoadedLayer> {
  const manifest = await loadManifest(templateId);
  const info = manifest.layers[group]?.[name];
  if (!info) throw new Error(`template ${templateId} has no layer ${group}/${name}`);
  const image = await layerCaches[quality].get(`${base}templates/${templateId}/${quality}/${info.file}`);
  return { ...info, image };
}

const remoteCache = new Map<string, Promise<ImageBitmap>>();

/**
 * Loads a remote image through fetch so the canvas stays readable (an <img>
 * from another origin would taint it and block export).
 */
export function loadRemoteImage(url: string): Promise<ImageBitmap> {
  let entry = remoteCache.get(url);
  if (!entry) {
    entry = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`failed to fetch image: ${url}`);
        return r.blob();
      })
      .then((blob) => createImageBitmap(blob));
    entry.catch(() => remoteCache.delete(url));
    remoteCache.set(url, entry);
    if (remoteCache.size > 60) remoteCache.delete(remoteCache.keys().next().value as string);
  }
  return entry;
}
