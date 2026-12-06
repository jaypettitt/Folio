const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

/**
 * Validates and normalizes link URLs to safe protocols only.
 * Blocks javascript:, vbscript:, data:, file:, and malformed schemes.
 */
export function sanitizeLinkUrl(raw: string): string | null {
  const cleaned = raw.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned || cleaned.startsWith('//')) return null;

  // Allow in-document hash anchors and root-relative paths (without traversal)
  if (cleaned.startsWith('#')) {
    return cleaned;
  }
  if (cleaned.startsWith('/')) {
    return cleaned.includes('..') ? null : cleaned;
  }

  // If no scheme is present (e.g. "example.com"), default to https://
  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned);
  const candidate = hasScheme ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      if (!hasScheme && !parsed.hostname.includes('.')) {
        return null;
      }
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

const SAFE_RASTER_DATA_URL_RE =
  /^data:image\/(png|jpeg|jpg|webp|gif|avif);base64,[A-Za-z0-9+/=\s]+$/i;

const SAFE_LOCAL_ASSET_RE = /^(assets\/|\/src\/assets\/)[A-Za-z0-9._/-]+$/;

/**
 * Validates image sources to safe web URLs, local asset references,
 * or raster base64 data URLs. Explicitly rejects SVG data URLs and script schemes.
 */
export function sanitizeImageSrc(raw: string): string | null {
  const cleaned = raw.replace(CONTROL_CHARS_RE, '').trim();
  if (!cleaned || cleaned.startsWith('//')) return null;

  if (SAFE_LOCAL_ASSET_RE.test(cleaned)) {
    return cleaned.includes('..') ? null : cleaned;
  }

  if (SAFE_RASTER_DATA_URL_RE.test(cleaned)) {
    return cleaned;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(cleaned);
  if (!hasScheme && (cleaned.includes('..') || cleaned.startsWith('/'))) {
    return null;
  }

  const candidate = hasScheme ? cleaned : `https://${cleaned}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (!hasScheme && !parsed.hostname.includes('.')) {
        return null;
      }
      return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/avif',
]);

export function isAllowedRasterImageFile(file: File): boolean {
  return ALLOWED_IMAGE_MIME_TYPES.has(file.type.toLowerCase());
}
