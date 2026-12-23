import type { JSONContent } from '@tiptap/core';
import {
  type GalleryImage,
  type OrderedListStyle,
  makeImageId,
  normalizeOrderedListStyle,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../../folio-editor';

export const EMPTY_PROSEMIRROR_DOC: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

export function isValidProseMirrorDoc(value: unknown): value is JSONContent {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  if (candidate.type !== 'doc') return false;
  if (candidate.content !== undefined && !Array.isArray(candidate.content)) {
    return false;
  }
  return true;
}

/**
 * Recursively sanitizes a ProseMirror JSON document (URL marks, image sources,
 * ordered list style enums) before loading it into the editor.
 */
export function sanitizeProseMirrorDoc(node: JSONContent): JSONContent {
  const next: JSONContent = { ...node };

  if (next.type === 'orderedList') {
    const start =
      typeof next.attrs?.start === 'number' &&
      Number.isFinite(next.attrs.start) &&
      next.attrs.start >= 1
        ? Math.floor(next.attrs.start)
        : 1;
    const listStyle = normalizeOrderedListStyle(next.attrs?.listStyle);
    next.attrs = {
      ...(next.attrs ?? {}),
      start,
      listStyle,
    };
  } else if (next.type === 'imageGallery') {
    const rawImages = Array.isArray(next.attrs?.images)
      ? (next.attrs.images as GalleryImage[])
      : [];
    const safeImages: GalleryImage[] = [];
    for (const img of rawImages) {
      if (!img || typeof img !== 'object' || typeof img.src !== 'string') {
        continue;
      }
      const safeSrc = sanitizeImageSrc(img.src);
      if (!safeSrc) continue;
      const trimmedCaption =
        typeof img.caption === 'string' ? img.caption.trim() : '';
      const entry: GalleryImage = {
        id: typeof img.id === 'string' && img.id ? img.id : makeImageId(),
        src: safeSrc,
        alt: typeof img.alt === 'string' ? img.alt : '',
        aspectRatio:
          typeof img.aspectRatio === 'number' &&
          Number.isFinite(img.aspectRatio) &&
          img.aspectRatio > 0.1
            ? img.aspectRatio
            : 1.5,
      };
      if (trimmedCaption) {
        entry.caption = trimmedCaption;
      }
      safeImages.push(entry);
    }
    const collageCaption =
      typeof next.attrs?.caption === 'string' ? next.attrs.caption.trim() : '';
    next.attrs = collageCaption
      ? { images: safeImages, caption: collageCaption }
      : { images: safeImages };
  }

  if (Array.isArray(next.marks)) {
    next.marks = next.marks
      .map((mark) => {
        if (mark.type === 'link') {
          const safeHref = sanitizeLinkUrl(String(mark.attrs?.href ?? ''));
          if (!safeHref) return null;
          return {
            ...mark,
            attrs: {
              ...(mark.attrs ?? {}),
              href: safeHref,
            },
          };
        }
        return mark;
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
  }

  if (Array.isArray(next.content)) {
    next.content = next.content.map((child) => sanitizeProseMirrorDoc(child));
  }

  return next;
}

/**
 * Rewrites local asset paths inside a ProseMirror JSON tree (e.g. when an
 * imported asset collides with an existing local asset path and gets renamed).
 */
export function remapAssetPathsInDocJson(
  node: JSONContent,
  pathMap: ReadonlyMap<string, string>
): JSONContent {
  if (pathMap.size === 0) return node;
  const next: JSONContent = { ...node };

  if (next.type === 'imageGallery' && Array.isArray(next.attrs?.images)) {
    next.attrs = {
      ...next.attrs,
      images: (next.attrs.images as GalleryImage[]).map((img) => ({
        ...img,
        src: pathMap.get(img.src) ?? img.src,
      })),
    };
  }

  if (Array.isArray(next.content)) {
    next.content = next.content.map((child) =>
      remapAssetPathsInDocJson(child, pathMap)
    );
  }

  return next;
}

function toAlpha(num: number, uppercase: boolean): string {
  let n = Math.max(1, Math.floor(num));
  let out = '';
  while (n > 0) {
    n -= 1;
    out = String.fromCharCode((uppercase ? 65 : 97) + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

function toLowerRoman(num: number): string {
  const pairs: [number, string][] = [
    [1000, 'm'],
    [900, 'cm'],
    [500, 'd'],
    [400, 'cd'],
    [100, 'c'],
    [90, 'xc'],
    [50, 'l'],
    [40, 'xl'],
    [10, 'x'],
    [9, 'ix'],
    [5, 'v'],
    [4, 'iv'],
    [1, 'i'],
  ];
  let remaining = Math.max(1, Math.min(3999, Math.floor(num)));
  let out = '';
  for (const [value, symbol] of pairs) {
    while (remaining >= value) {
      out += symbol;
      remaining -= value;
    }
  }
  return out;
}

function formatOrderedMarker(
  style: OrderedListStyle,
  indexNumber: number,
  legalPath: number[]
): string {
  switch (style) {
    case 'lower-alpha':
      return `${toAlpha(indexNumber, false)}.`;
    case 'upper-alpha':
      return `${toAlpha(indexNumber, true)}.`;
    case 'paren-lower-alpha':
      return `(${toAlpha(indexNumber, false)})`;
    case 'lower-roman':
      return `${toLowerRoman(indexNumber)}.`;
    case 'legal':
      return legalPath.length === 1
        ? `${legalPath[0]}.`
        : legalPath.join('.');
    case 'decimal':
    default:
      return `${indexNumber}.`;
  }
}

function extractInlineText(nodes: readonly JSONContent[] = []): string {
  let out = '';
  for (const child of nodes) {
    if (child.type === 'text') {
      out += child.text ?? '';
    } else if (child.type === 'hardBreak') {
      out += '\n';
    }
  }
  return out;
}

function serializeDocNodeToReadableLines(
  node: JSONContent,
  indent = '',
  legalPrefix: number[] = []
): string[] {
  switch (node.type) {
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      return [`${indent}${'#'.repeat(level)} ${extractInlineText(node.content)}`];
    }

    case 'paragraph': {
      return [`${indent}${extractInlineText(node.content)}`];
    }

    case 'blockquote': {
      const inner = (node.content ?? []).flatMap((child) =>
        serializeDocNodeToReadableLines(child, '', legalPrefix)
      );
      return inner.map((line) => (line ? `${indent}> ${line}` : `${indent}>`));
    }

    case 'codeBlock': {
      const lang =
        typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      const code = (node.content ?? []).map((c) => c.text ?? '').join('');
      return [
        `${indent}\`\`\`${lang}`,
        ...code.split('\n').map((l) => `${indent}${l}`),
        `${indent}\`\`\``,
      ];
    }

    case 'horizontalRule': {
      return [`${indent}---`];
    }

    case 'imageGallery': {
      const images = Array.isArray(node.attrs?.images)
        ? (node.attrs.images as GalleryImage[])
        : [];
      const lines = images.map((img) => {
        const alt = (img.alt ?? '').trim();
        const cap = (img.caption ?? '').trim();
        if (cap && alt && cap !== alt) {
          return `${indent}[Image: ${alt} — ${cap}]`;
        }
        return `${indent}[Image: ${cap || alt || 'Untitled'}]`;
      });
      const collageCaption =
        images.length > 1 && typeof node.attrs?.caption === 'string'
          ? node.attrs.caption.trim()
          : '';
      if (collageCaption) {
        lines.push(`${indent}${collageCaption}`);
      }
      return lines;
    }

    case 'bulletList': {
      return (node.content ?? []).flatMap((item) =>
        serializeListItemReadable(item, '- ', indent, [])
      );
    }

    case 'orderedList': {
      const start =
        typeof node.attrs?.start === 'number' && node.attrs.start >= 1
          ? Math.floor(node.attrs.start)
          : 1;
      const rawStyle = node.attrs?.listStyle;
      const effectiveStyle: OrderedListStyle =
        (!rawStyle || rawStyle === 'decimal') && legalPrefix.length > 0
          ? 'legal'
          : normalizeOrderedListStyle(rawStyle);

      return (node.content ?? []).flatMap((item, idx) => {
        const num = start + idx;
        const nextLegalPath =
          effectiveStyle === 'legal' ? [...legalPrefix, num] : [];
        const marker = formatOrderedMarker(effectiveStyle, num, nextLegalPath);
        return serializeListItemReadable(
          item,
          `${marker} `,
          indent,
          nextLegalPath
        );
      });
    }

    case 'taskList': {
      return (node.content ?? []).flatMap((item) => {
        const checked = Boolean(item.attrs?.checked);
        return serializeListItemReadable(
          item,
          checked ? '[x] ' : '[ ] ',
          indent,
          []
        );
      });
    }

    default:
      return (node.content ?? []).flatMap((child) =>
        serializeDocNodeToReadableLines(child, indent, legalPrefix)
      );
  }
}

function serializeListItemReadable(
  item: JSONContent,
  prefix: string,
  indent: string,
  legalPath: number[]
): string[] {
  const childIndent = `${indent}${' '.repeat(Math.min(prefix.length, 4))}`;
  const lines: string[] = [];
  const children = item.content ?? [];

  children.forEach((child, idx) => {
    if (idx === 0 && child.type === 'paragraph') {
      lines.push(`${indent}${prefix}${extractInlineText(child.content)}`);
    } else {
      lines.push(
        ...serializeDocNodeToReadableLines(child, childIndent, legalPath)
      );
    }
  });

  if (lines.length === 0) {
    lines.push(`${indent}${prefix.trimEnd()}`);
  }
  return lines;
}

/**
 * Converts a ProseMirror JSON document to readable plain/outline text
 * (including fancy ordered list markers like `(a)`, `i.`, and `1.1`) for
 * word counts, search snippets, and Version History visual diffs.
 */
export function docJsonToReadableText(doc: JSONContent): string {
  const blocks = (doc.content ?? []).map((child) =>
    serializeDocNodeToReadableLines(child).join('\n')
  );
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}

/**
 * Derives a clean, human-readable note title from a ProseMirror JSON document.
 */
export function deriveTitleFromDocJson(doc: JSONContent): string {
  const walk = (nodes: readonly JSONContent[] = []): string | null => {
    for (const node of nodes) {
      if (node.type === 'imageGallery' || node.type === 'horizontalRule') {
        continue;
      }
      if (
        node.type === 'heading' ||
        node.type === 'paragraph' ||
        node.type === 'codeBlock'
      ) {
        const text = extractInlineText(node.content).trim();
        if (text) {
          const firstLine = text.split(/\r?\n/)[0].trim();
          if (firstLine) {
            return firstLine.length > 64
              ? `${firstLine.slice(0, 64)}…`
              : firstLine;
          }
        }
      } else if (Array.isArray(node.content)) {
        const nested = walk(node.content);
        if (nested) return nested;
      }
    }
    return null;
  };

  return walk(doc.content) ?? 'Untitled note';
}

export function countImagesInDocJson(doc: JSONContent): number {
  let count = 0;
  const walk = (node: JSONContent) => {
    if (node.type === 'imageGallery' && Array.isArray(node.attrs?.images)) {
      count += node.attrs.images.length;
    }
    if (Array.isArray(node.content)) {
      for (const child of node.content) {
        walk(child);
      }
    }
  };
  walk(doc);
  return count;
}
