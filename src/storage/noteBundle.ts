import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { slugifyFilename } from './noteStore';

const LOCAL_ASSET_PATH_RE = /!\[[^\]]*\]\((assets\/[A-Za-z0-9._/-]+)\)/g;
const MAX_ZIP_ENTRIES = 80;
const MAX_UNCOMPRESSED_BYTES = 30 * 1024 * 1024; // 30 MB safety limit

const ALLOWED_RASTER_EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

/**
 * Extracts unique, traversal-free `assets/...` paths referenced by Markdown images.
 */
export function extractLocalAssetPaths(markdown: string): string[] {
  const found = new Set<string>();
  for (const match of markdown.matchAll(LOCAL_ASSET_PATH_RE)) {
    const assetPath = match[1];
    if (assetPath && !assetPath.includes('..') && !assetPath.startsWith('/')) {
      found.add(assetPath);
    }
  }
  return Array.from(found);
}

export function dataUrlToBytes(dataUrl: string): Uint8Array | null {
  const match = dataUrl.match(/^data:[^;]+;base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) return null;
  const cleaned = match[1].replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToDataUrl(bytes: Uint8Array, mimeType: string): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

export interface ExportPayload {
  filename: string;
  mimeType: string;
  data: Uint8Array;
  isBundle: boolean;
  assetCount: number;
}

/**
 * Builds either a plain `.md` file (when no local pasted images are referenced)
 * or a portable `.zip` bundle (`<slug>.md` + `assets/...`) so images open
 * cleanly in any other Markdown editor.
 */
export function buildNoteExportPayload(
  title: string,
  markdown: string,
  resolveAssetDataUrl: (assetPath: string) => string | undefined
): ExportPayload {
  const slug = slugifyFilename(title);
  const mdBytes = strToU8(`${markdown.trimEnd()}\n`);
  const referencedPaths = extractLocalAssetPaths(markdown);

  const files: Record<string, Uint8Array> = {};
  let bundledAssets = 0;

  for (const assetPath of referencedPaths) {
    const dataUrl = resolveAssetDataUrl(assetPath);
    if (!dataUrl) continue;
    const bytes = dataUrlToBytes(dataUrl);
    if (!bytes) continue;
    files[assetPath] = bytes;
    bundledAssets += 1;
  }

  if (bundledAssets === 0) {
    return {
      filename: `${slug}.md`,
      mimeType: 'text/markdown;charset=utf-8',
      data: mdBytes,
      isBundle: false,
      assetCount: 0,
    };
  }

  files[`${slug}.md`] = mdBytes;
  const zipped = zipSync(files, { level: 1 });

  return {
    filename: `${slug}.zip`,
    mimeType: 'application/zip',
    data: zipped,
    isBundle: true,
    assetCount: bundledAssets,
  };
}

export interface ImportedBundleResult {
  markdown: string;
  assets: { path: string; dataUrl: string }[];
  skippedCount: number;
}

function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.startsWith('/') || entryPath.startsWith('\\')) {
    return false;
  }
  const normalized = entryPath.replace(/\\/g, '/');
  if (normalized.split('/').some((segment) => segment === '..')) {
    return false;
  }
  if (normalized.startsWith('__MACOSX/') || normalized.endsWith('/')) {
    return false;
  }
  return true;
}

/**
 * Safely unpacks an imported Folio/Markdown `.zip` archive with strict path
 * traversal checks, total size caps, and raster-image MIME allowlisting.
 */
export function parseImportedZipBundle(
  zipBytes: Uint8Array
): ImportedBundleResult {
  const entries = unzipSync(zipBytes);
  const entryKeys = Object.keys(entries);

  if (entryKeys.length > MAX_ZIP_ENTRIES) {
    throw new Error('Archive contains too many files.');
  }

  let totalBytes = 0;
  let primaryMarkdownPath: string | null = null;
  let primaryMarkdownText: string | null = null;
  const rawAssets: { fullPath: string; bytes: Uint8Array; mime: string }[] = [];
  let skippedCount = 0;

  for (const rawPath of entryKeys) {
    if (!isSafeZipEntryPath(rawPath)) {
      if (!rawPath.endsWith('/') && !rawPath.startsWith('__MACOSX/')) {
        skippedCount += 1;
      }
      continue;
    }

    const fileBytes = entries[rawPath];
    totalBytes += fileBytes.byteLength;
    if (totalBytes > MAX_UNCOMPRESSED_BYTES) {
      throw new Error('Archive exceeds maximum allowed size (30 MB).');
    }

    const lower = rawPath.toLowerCase();
    const filename = rawPath.split('/').pop() ?? '';
    if (filename.startsWith('.')) {
      continue;
    }

    if (
      primaryMarkdownText === null &&
      (lower.endsWith('.md') ||
        lower.endsWith('.markdown') ||
        lower.endsWith('.txt'))
    ) {
      primaryMarkdownPath = rawPath.replace(/\\/g, '/');
      primaryMarkdownText = strFromU8(fileBytes);
      continue;
    }

    const ext = filename.includes('.')
      ? filename.split('.').pop()?.toLowerCase() ?? ''
      : '';
    const mime = ALLOWED_RASTER_EXT_TO_MIME[ext];
    if (mime) {
      rawAssets.push({
        fullPath: rawPath.replace(/\\/g, '/'),
        bytes: fileBytes,
        mime,
      });
    } else {
      skippedCount += 1;
    }
  }

  if (primaryMarkdownText === null) {
    throw new Error('No Markdown file was found inside the archive.');
  }

  // Strip any common root folder prefix matching the Markdown file's directory
  const mdDir = primaryMarkdownPath?.includes('/')
    ? primaryMarkdownPath.slice(0, primaryMarkdownPath.lastIndexOf('/') + 1)
    : '';

  let normalizedMarkdown = primaryMarkdownText;
  const assets: { path: string; dataUrl: string }[] = [];

  for (const item of rawAssets) {
    const relative =
      mdDir && item.fullPath.startsWith(mdDir)
        ? item.fullPath.slice(mdDir.length)
        : item.fullPath;
    const cleanRel = relative.replace(/^\.\//, '');
    const assetPath = cleanRel.startsWith('assets/')
      ? cleanRel
      : `assets/${cleanRel.split('/').pop() ?? 'image.png'}`;

    if (cleanRel !== assetPath) {
      normalizedMarkdown = normalizedMarkdown.split(`(${cleanRel})`).join(`(${assetPath})`);
    }

    assets.push({
      path: assetPath,
      dataUrl: bytesToDataUrl(item.bytes, item.mime),
    });
  }

  return {
    markdown: normalizedMarkdown,
    assets,
    skippedCount,
  };
}
