export type MarkdownImageMode = 'asset-ref' | 'inline-base64';

export interface StoredImageResult {
  assetPath: string;
  alt: string;
  aspectRatio: number;
}

/**
 * Pluggable image storage interface consumed by FolioEditor, ImageGallery,
 * InsertImageModal, and ImageLightbox. Host applications (such as workspace-backed
 * note apps) can supply their own adapter to store uploads wherever they live.
 */
export interface ImageStorageAdapter {
  /** Stores/uploads a user-selected, pasted, or dropped raster image file. */
  uploadFile: (file: File) => Promise<StoredImageResult>;
  /** Resolves a stored image reference/path into a renderable URL or data URL. */
  resolveSrc: (src: string) => string;
  /** Optional: converts an inline data URL pasted from Markdown into a stored path. */
  registerDataUrl?: (dataUrl: string) => string;
  /** Optional: formats an image source when serializing ProseMirror nodes to Markdown. */
  toMarkdownSrc?: (src: string, mode: MarkdownImageMode) => string;
}

export type AssetPersistCallback = (path: string, dataUrl: string) => void;

export interface LocalImageStore extends ImageStorageAdapter {
  registerDataUrl: (dataUrl: string) => string;
  toMarkdownSrc: (src: string, mode: MarkdownImageMode) => string;
  setPersistenceHandler: (cb: AssetPersistCallback | null) => void;
  hydrateCache: (entries: readonly { path: string; dataUrl: string }[]) => void;
  registerImportedAsset: (preferredPath: string, dataUrl: string) => string;
  getStoredAssetDataUrl: (assetPath: string) => string | undefined;
  hasLocalPastedAssets: () => boolean;
}

const LEGACY_ASSET_STORAGE_KEY = 'folio_pasted_assets_v1';

function sanitizeFilename(rawName: string): string {
  const base = rawName
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || 'pasted-image';
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

/**
 * Creates an isolated in-memory local image store with optional persistence hook.
 * Each store maintains its own path map and counter so multiple FolioEditor
 * instances or tests never collide.
 */
export function createLocalImageStore(): LocalImageStore {
  const assetMap = new Map<string, string>();
  const reverseMap = new Map<string, string>();
  let assetCounter = 1;
  let persistCallback: AssetPersistCallback | null = null;

  const bumpCounterFromPath = (path: string) => {
    const match = path.match(/(\d+)\.[a-z0-9]+$/i);
    if (match) {
      assetCounter = Math.max(assetCounter, Number(match[1]) + 1);
    }
  };

  const storeAsset = (path: string, dataUrl: string) => {
    assetMap.set(path, dataUrl);
    reverseMap.set(dataUrl, path);
    bumpCounterFromPath(path);
    persistCallback?.(path, dataUrl);
  };

  const uniqueAssetPath = (baseName: string, ext: string): string => {
    let candidate = `assets/${baseName}.${ext}`;
    if (!assetMap.has(candidate)) {
      return candidate;
    }
    while (assetMap.has(`assets/${baseName}-${assetCounter}.${ext}`)) {
      assetCounter += 1;
    }
    candidate = `assets/${baseName}-${assetCounter}.${ext}`;
    assetCounter += 1;
    return candidate;
  };

  const uploadFile = async (file: File): Promise<StoredImageResult> => {
    const rawDataUrl = await readFileAsDataUrl(file);
    let finalDataUrl = rawDataUrl;
    let aspectRatio = 1.5;

    try {
      const img = await loadImageElement(rawDataUrl);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        aspectRatio = Number((img.naturalWidth / img.naturalHeight).toFixed(4));
      }

      const MAX_DIM = 1600;
      const needsResize =
        img.naturalWidth > MAX_DIM ||
        img.naturalHeight > MAX_DIM ||
        rawDataUrl.length > 420_000;

      if (needsResize && img.naturalWidth > 0 && img.naturalHeight > 0) {
        const scale = Math.min(
          1,
          MAX_DIM / Math.max(img.naturalWidth, img.naturalHeight)
        );
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const isPngWithTransparency = file.type === 'image/png';
          const compressed = canvas.toDataURL(
            isPngWithTransparency ? 'image/webp' : 'image/jpeg',
            0.84
          );
          if (compressed.length < rawDataUrl.length) {
            finalDataUrl = compressed;
          }
        }
      }
    } catch {
      // Keep original data URL if browser canvas decode fails
    }

    const extMatch = finalDataUrl.match(/^data:image\/([a-z0-9+]+);/i);
    const ext = extMatch?.[1] === 'jpeg' ? 'jpg' : extMatch?.[1] || 'png';
    const isGenericPaste =
      !file.name || /^image\.(png|jpg|jpeg|webp)$/i.test(file.name);
    const baseName = isGenericPaste
      ? `pasted-image-${assetCounter++}`
      : sanitizeFilename(file.name);

    const assetPath = uniqueAssetPath(baseName, ext);
    storeAsset(assetPath, finalDataUrl);

    const alt = isGenericPaste
      ? baseName.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase())
      : file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');

    return {
      assetPath,
      alt,
      aspectRatio,
    };
  };

  const registerDataUrl = (dataUrl: string): string => {
    const existing = reverseMap.get(dataUrl);
    if (existing) return existing;

    const extMatch = dataUrl.match(/^data:image\/([a-z0-9+]+);/i);
    const ext = extMatch?.[1] === 'jpeg' ? 'jpg' : extMatch?.[1] || 'png';
    const assetPath = uniqueAssetPath(`pasted-image-${assetCounter++}`, ext);
    storeAsset(assetPath, dataUrl);
    return assetPath;
  };

  const registerImportedAsset = (
    preferredPath: string,
    dataUrl: string
  ): string => {
    const existing = reverseMap.get(dataUrl);
    if (existing) return existing;

    const current = assetMap.get(preferredPath);
    if (!current) {
      storeAsset(preferredPath, dataUrl);
      return preferredPath;
    }

    const filename = preferredPath.split('/').pop() ?? 'imported-image.png';
    const ext = filename.includes('.')
      ? filename.split('.').pop()?.toLowerCase() ?? 'png'
      : 'png';
    const nextPath = uniqueAssetPath(sanitizeFilename(filename), ext);
    storeAsset(nextPath, dataUrl);
    return nextPath;
  };

  const resolveSrc = (src: string): string => {
    if (!src) return src;
    return assetMap.get(src) ?? src;
  };

  const toMarkdownSrc = (src: string, mode: MarkdownImageMode): string => {
    if (mode === 'inline-base64') {
      return assetMap.get(src) ?? src;
    }
    if (src.startsWith('data:image/')) {
      return registerDataUrl(src);
    }
    return src;
  };

  const hydrateCache = (
    entries: readonly { path: string; dataUrl: string }[]
  ) => {
    for (const { path, dataUrl } of entries) {
      if (!path || !dataUrl) continue;
      assetMap.set(path, dataUrl);
      reverseMap.set(dataUrl, path);
      bumpCounterFromPath(path);
    }
  };

  return {
    uploadFile,
    resolveSrc,
    registerDataUrl,
    toMarkdownSrc,
    setPersistenceHandler: (cb) => {
      persistCallback = cb;
    },
    hydrateCache,
    registerImportedAsset,
    getStoredAssetDataUrl: (assetPath) => assetMap.get(assetPath),
    hasLocalPastedAssets: () => assetMap.size > 0,
  };
}

/**
 * Default local image store used by FolioEditor when no custom `imageAdapter`
 * is provided by the host application.
 */
export const defaultImageStore: LocalImageStore = createLocalImageStore();
export const defaultImageAdapter: ImageStorageAdapter = defaultImageStore;

// Convenience delegates for Folio's built-in IndexedDB / ZIP persistence layer
export function setAssetPersistenceHandler(cb: AssetPersistCallback | null) {
  defaultImageStore.setPersistenceHandler(cb);
}

export function hydrateAssetCache(
  entries: readonly { path: string; dataUrl: string }[]
) {
  defaultImageStore.hydrateCache(entries);
}

/**
 * Migrates any images saved in legacy `localStorage` from earlier builds and
 * clears the legacy key to reclaim the 5 MB localStorage quota.
 */
export function drainLegacyLocalStorageAssets(): {
  path: string;
  dataUrl: string;
}[] {
  try {
    const raw = localStorage.getItem(LEGACY_ASSET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, string>;
    const migrated: { path: string; dataUrl: string }[] = [];
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof key === 'string' && typeof val === 'string') {
        migrated.push({ path: key, dataUrl: val });
      }
    }
    defaultImageStore.hydrateCache(migrated);
    localStorage.removeItem(LEGACY_ASSET_STORAGE_KEY);
    return migrated;
  } catch {
    return [];
  }
}

export function registerImageFile(file: File): Promise<StoredImageResult> {
  return defaultImageStore.uploadFile(file);
}

export function registerDataUrl(dataUrl: string): string {
  return defaultImageStore.registerDataUrl(dataUrl);
}

export function registerImportedAsset(
  preferredPath: string,
  dataUrl: string
): string {
  return defaultImageStore.registerImportedAsset(preferredPath, dataUrl);
}

export function resolveImageSrc(src: string): string {
  return defaultImageStore.resolveSrc(src);
}

export function getStoredAssetDataUrl(assetPath: string): string | undefined {
  return defaultImageStore.getStoredAssetDataUrl(assetPath);
}

export function hasLocalPastedAssets(): boolean {
  return defaultImageStore.hasLocalPastedAssets();
}

export function toMarkdownImageSrc(
  src: string,
  mode: MarkdownImageMode
): string {
  return defaultImageStore.toMarkdownSrc(src, mode);
}
