import type { JSONContent } from '@tiptap/core';
import {
  type GalleryImage,
  type OrderedListStyle,
  buildOrderedListHtmlAttributes,
  makeImageId,
  normalizeOrderedListStyle,
  parseOrderedListStyleFromElement,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../folio-editor';

export const FOLIO_DOC_FORMAT = 'folio/1';
export const FOLIO_DOC_SCRIPT_ID = 'folio-doc';
export const FOLIO_CONTENT_ELEMENT_ID = 'folio-content';

export interface FolioHtmlEnvelope {
  format: typeof FOLIO_DOC_FORMAT;
  version: 1;
  title: string;
  htmlHash: string;
  doc: JSONContent;
}

export interface EmbeddedAssetEntry {
  path: string;
  dataUrl: string;
}

export interface ParsedHtmlImportResult {
  /** 'folio-json' when untouched Folio JSON matched checksum; 'sanitized-html' when externally edited or third-party HTML */
  source: 'folio-json' | 'sanitized-html';
  title: string;
  docJson?: JSONContent;
  sanitizedHtml?: string;
  assets: EmbeddedAssetEntry[];
  /** True when a Folio payload existed but visible HTML was edited outside Folio */
  checksumMismatch: boolean;
}

export const EMPTY_PROSEMIRROR_DOC: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

/**
 * Escapes text for safe insertion into HTML element bodies and attributes.
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes JSON so it can never prematurely close a `<script type="application/json">`
 * block or trigger HTML parser edge cases.
 */
function serializeSafeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Deterministic 64-bit FNV-1a style checksum over normalized HTML content.
 * Normalizes line endings and surrounding whitespace so cross-platform CRLF
 * saves don't break round-trips, while any actual content edit invalidates it.
 */
export function computeHtmlContentHash(html: string): string {
  const normalized = html.replace(/\r\n?/g, '\n').trim();
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;

  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code ^ ((i + 1) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }

  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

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
      safeImages.push({
        id: typeof img.id === 'string' && img.id ? img.id : makeImageId(),
        src: safeSrc,
        alt: typeof img.alt === 'string' ? img.alt : 'Image',
        aspectRatio:
          typeof img.aspectRatio === 'number' &&
          Number.isFinite(img.aspectRatio) &&
          img.aspectRatio > 0.1
            ? img.aspectRatio
            : 1.5,
      });
    }
    next.attrs = { images: safeImages };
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

function renderInlineNodesToHtml(nodes: readonly JSONContent[] = []): string {
  let out = '';
  for (const child of nodes) {
    if (child.type === 'hardBreak') {
      out += '<br />';
      continue;
    }
    if (child.type === 'text') {
      let piece = escapeHtml(child.text ?? '');
      const marks = child.marks ?? [];
      for (const mark of marks) {
        switch (mark.type) {
          case 'code':
            piece = `<code>${piece}</code>`;
            break;
          case 'bold':
            piece = `<strong>${piece}</strong>`;
            break;
          case 'italic':
            piece = `<em>${piece}</em>`;
            break;
          case 'underline':
            piece = `<u>${piece}</u>`;
            break;
          case 'strike':
            piece = `<s>${piece}</s>`;
            break;
          case 'link': {
            const safeHref = sanitizeLinkUrl(String(mark.attrs?.href ?? ''));
            if (safeHref) {
              piece = `<a href="${escapeHtml(safeHref)}" rel="noopener noreferrer nofollow" target="_blank">${piece}</a>`;
            }
            break;
          }
          default:
            break;
        }
      }
      out += piece;
    }
  }
  return out;
}

function renderBlockNodeToHtml(
  node: JSONContent,
  resolveAssetDataUrl?: (path: string) => string | undefined
): string {
  switch (node.type) {
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level) || 1, 1), 6);
      return `<h${level}>${renderInlineNodesToHtml(node.content)}</h${level}>`;
    }

    case 'paragraph': {
      const inner = renderInlineNodesToHtml(node.content);
      return `<p>${inner || '<br />'}</p>`;
    }

    case 'bulletList': {
      const items = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<ul>${items}</ul>`;
    }

    case 'orderedList': {
      const start =
        typeof node.attrs?.start === 'number' && node.attrs.start >= 1
          ? Math.floor(node.attrs.start)
          : 1;
      const listStyle = normalizeOrderedListStyle(node.attrs?.listStyle);
      const htmlAttrs = buildOrderedListHtmlAttributes(listStyle, start);
      const attrParts: string[] = [];
      if (start !== 1) {
        attrParts.push(`start="${start}"`);
      }
      for (const [k, v] of Object.entries(htmlAttrs)) {
        attrParts.push(`${k}="${escapeHtml(v)}"`);
      }
      const attrStr = attrParts.length ? ` ${attrParts.join(' ')}` : '';
      const items = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<ol${attrStr}>${items}</ol>`;
    }

    case 'listItem': {
      const inner = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<li>${inner}</li>`;
    }

    case 'taskList': {
      const items = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<ul data-type="taskList">${items}</ul>`;
    }

    case 'taskItem': {
      const checked = Boolean(node.attrs?.checked);
      const inner = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<li data-type="taskItem" data-checked="${checked ? 'true' : 'false'}"><label><input type="checkbox" disabled${checked ? ' checked' : ''} /></label><div>${inner}</div></li>`;
    }

    case 'blockquote': {
      const inner = (node.content ?? [])
        .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
        .join('');
      return `<blockquote>${inner}</blockquote>`;
    }

    case 'codeBlock': {
      const lang =
        typeof node.attrs?.language === 'string' && node.attrs.language.trim()
          ? node.attrs.language.trim().replace(/[^a-zA-Z0-9_-]/g, '')
          : '';
      const code = (node.content ?? [])
        .map((child) => child.text ?? '')
        .join('');
      const classAttr = lang ? ` class="language-${lang}"` : '';
      return `<pre><code${classAttr}>${escapeHtml(code)}</code></pre>`;
    }

    case 'horizontalRule': {
      return '<hr />';
    }

    case 'imageGallery': {
      const images = Array.isArray(node.attrs?.images)
        ? (node.attrs.images as GalleryImage[])
        : [];
      if (images.length === 0) return '';
      const renderedImgs = images
        .map((img) => {
          const resolved =
            img.src.startsWith('assets/') && resolveAssetDataUrl
              ? (resolveAssetDataUrl(img.src) ?? img.src)
              : img.src;
          const safeSrc = sanitizeImageSrc(resolved);
          if (!safeSrc) return '';
          const assetAttr = img.src.startsWith('assets/')
            ? ` data-asset-path="${escapeHtml(img.src)}"`
            : '';
          const ratioAttr =
            typeof img.aspectRatio === 'number' &&
            Number.isFinite(img.aspectRatio)
              ? ` data-aspect-ratio="${img.aspectRatio.toFixed(4)}"`
              : '';
          return `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(img.alt || 'Image')}"${assetAttr}${ratioAttr} />`;
        })
        .filter(Boolean)
        .join('');
      if (!renderedImgs) return '';
      return `<figure class="folio-gallery" data-type="image-gallery">${renderedImgs}</figure>`;
    }

    default: {
      if (Array.isArray(node.content)) {
        return node.content
          .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
          .join('');
      }
      return '';
    }
  }
}

/**
 * Renders a ProseMirror JSON document to clean, semantic inner HTML.
 */
export function docJsonToHtml(
  doc: JSONContent,
  resolveAssetDataUrl?: (path: string) => string | undefined
): string {
  const blocks = (doc.content ?? [])
    .map((child) => renderBlockNodeToHtml(child, resolveAssetDataUrl))
    .filter((chunk) => chunk.length > 0);
  return blocks.join('\n');
}

const PORTABLE_HTML_STYLES = `
:root {
  color-scheme: light dark;
  --bg: #ffffff;
  --page-bg: #f7f8fa;
  --ink: #181b22;
  --heading: #0e1015;
  --muted: #6b7280;
  --accent: #2563eb;
  --border: #e5e8ef;
  --quote-bg: #f8f9fb;
  --code-bg: #f4f6f9;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #14171e;
    --page-bg: #0d0f12;
    --ink: #e7eaf0;
    --heading: #f6f8fb;
    --muted: #8e98ab;
    --accent: #60a5fa;
    --border: #222836;
    --quote-bg: #171b22;
    --code-bg: #101319;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 2.5rem 1.25rem 4rem;
  background: var(--page-bg);
  color: var(--ink);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 16px;
  line-height: 1.72;
}
.folio-document {
  max-width: 780px;
  margin: 0 auto;
  padding: 2.75rem 3rem;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: 16px;
}
@media (max-width: 640px) {
  body { padding: 1rem 0.5rem 2.5rem; }
  .folio-document { padding: 1.5rem 1.25rem; border-radius: 12px; }
}
@media print {
  body { background: #fff; padding: 0; }
  .folio-document { border: none; padding: 0; max-width: none; }
}
.folio-document > * + * { margin-top: 0.85em; }
.folio-document h1, .folio-document h2 {
  font-family: Georgia, "Times New Roman", serif;
  color: var(--heading);
  line-height: 1.22;
}
.folio-document h1 { font-size: 2.05rem; margin: 0 0 0.5em; }
.folio-document h2 { font-size: 1.45rem; margin: 1.5em 0 0.4em; }
.folio-document h3 { font-size: 1.125rem; color: var(--heading); margin: 1.3em 0 0.35em; }
.folio-document p { margin: 0; }
.folio-document a { color: var(--accent); text-underline-offset: 3px; }
.folio-document ul { list-style-type: disc; padding-inline-start: 1.5rem; margin: 0.65em 0; }
.folio-document ol { list-style-type: decimal; padding-inline-start: 1.5rem; margin: 0.65em 0; }
.folio-document ol[data-list-style="lower-alpha"] { list-style-type: lower-alpha; }
.folio-document ol[data-list-style="upper-alpha"] { list-style-type: upper-alpha; }
.folio-document ol[data-list-style="lower-roman"] { list-style-type: lower-roman; padding-inline-start: 1.85rem; }
.folio-document ol[data-list-style="paren-lower-alpha"] {
  list-style: none;
  counter-reset: folio-paren-alpha var(--folio-list-start-offset, 0);
  padding-inline-start: 2rem;
}
.folio-document ol[data-list-style="paren-lower-alpha"] > li {
  position: relative;
  counter-increment: folio-paren-alpha;
  padding-inline-start: 0.25rem;
}
.folio-document ol[data-list-style="paren-lower-alpha"] > li::before {
  content: "(" counter(folio-paren-alpha, lower-alpha) ")";
  position: absolute;
  inset-inline-start: -2rem;
  width: 1.75rem;
  text-align: end;
}
.folio-document ol[data-list-style="legal"],
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) {
  list-style: none;
  counter-reset: folio-legal var(--folio-list-start-offset, 0);
  padding-inline-start: 2.35rem;
}
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) { padding-inline-start: 2.75rem; }
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) ol:not([data-list-style]) { padding-inline-start: 3.35rem; }
.folio-document ol[data-list-style="legal"] > li,
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) > li {
  position: relative;
  counter-increment: folio-legal;
  padding-inline-start: 0.35rem;
}
.folio-document ol[data-list-style="legal"] > li::before {
  content: counter(folio-legal) ".";
  position: absolute;
  inset-inline-start: -2.35rem;
  width: 2.1rem;
  text-align: end;
}
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) > li::before {
  content: counters(folio-legal, ".");
  inset-inline-start: -2.75rem;
  width: 2.5rem;
}
.folio-document ol[data-list-style="legal"] ol:not([data-list-style]) ol:not([data-list-style]) > li::before {
  inset-inline-start: -3.35rem;
  width: 3.1rem;
}
.folio-document li { margin: 0.32em 0; }
.folio-document li > p { margin: 0; }
.folio-document ul[data-type="taskList"] { list-style: none; padding-inline-start: 0; }
.folio-document ul[data-type="taskList"] li { display: flex; align-items: flex-start; gap: 0.6rem; }
.folio-document ul[data-type="taskList"] li[data-checked="true"] > div { color: var(--muted); text-decoration: line-through; }
.folio-document blockquote {
  margin: 1.15em 0;
  padding: 0.95rem 1.25rem;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--quote-bg);
  font-family: Georgia, serif;
  font-style: italic;
}
.folio-document code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.86em;
  background: var(--code-bg);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 0.12em 0.35em;
}
.folio-document pre {
  background: var(--code-bg);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 1rem 1.15rem;
  overflow-x: auto;
}
.folio-document pre code { background: none; border: none; padding: 0; }
.folio-document hr { border: none; border-top: 1px solid var(--border); margin: 1.75rem 0; }
.folio-document figure.folio-gallery {
  margin: 1.25em 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 0.65rem;
}
.folio-document figure.folio-gallery img {
  width: 100%;
  height: auto;
  border-radius: 10px;
  display: block;
}
`.trim();

/**
 * Generates a self-contained, readable `.html` file with an embedded lossless
 * ProseMirror JSON payload (`<script type="application/json" id="folio-doc">`)
 * guarded by a content checksum.
 */
export function buildPortableHtmlDocument(options: {
  title: string;
  docJson: JSONContent;
  resolveAssetDataUrl?: (path: string) => string | undefined;
}): string {
  const safeTitle = options.title.trim() || 'Untitled note';
  const sanitizedDoc = sanitizeProseMirrorDoc(options.docJson);
  const bodyHtml = docJsonToHtml(sanitizedDoc, options.resolveAssetDataUrl);
  const htmlHash = computeHtmlContentHash(bodyHtml);

  const envelope: FolioHtmlEnvelope = {
    format: FOLIO_DOC_FORMAT,
    version: 1,
    title: safeTitle,
    htmlHash,
    doc: sanitizedDoc,
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="generator" content="Folio" />
  <title>${escapeHtml(safeTitle)}</title>
  <style>
${PORTABLE_HTML_STYLES}
  </style>
</head>
<body>
  <main id="${FOLIO_CONTENT_ELEMENT_ID}" class="folio-document">
${bodyHtml}
  </main>
  <script type="application/json" id="${FOLIO_DOC_SCRIPT_ID}">${serializeSafeScriptJson(envelope)}</script>
</body>
</html>
`;
}

function collectEmbeddedAssetsFromDom(root: Element): EmbeddedAssetEntry[] {
  const seen = new Set<string>();
  const assets: EmbeddedAssetEntry[] = [];

  for (const img of Array.from(root.querySelectorAll('img'))) {
    const rawSrc = img.getAttribute('src') ?? '';
    const safeSrc = sanitizeImageSrc(rawSrc);
    if (!safeSrc || !safeSrc.startsWith('data:image/')) continue;

    const declaredPath = img.getAttribute('data-asset-path');
    if (
      declaredPath &&
      declaredPath.startsWith('assets/') &&
      !seen.has(declaredPath)
    ) {
      seen.add(declaredPath);
      assets.push({ path: declaredPath, dataUrl: safeSrc });
    }
  }

  return assets;
}

function sanitizeDomTreeForTiptap(
  doc: Document,
  root: Element
): { html: string; extraAssets: EmbeddedAssetEntry[] } {
  const extraAssets: EmbeddedAssetEntry[] = [];
  const clone = root.cloneNode(true) as HTMLElement;

  // 1. Strip dangerous elements completely
  const blockedSelector =
    'script,style,iframe,object,embed,form,svg,link,meta,base,template,noscript';
  for (const el of Array.from(clone.querySelectorAll(blockedSelector))) {
    el.remove();
  }

  // 2. Preserve semantic ordered list styles before stripping inline styles
  for (const ol of Array.from(clone.querySelectorAll('ol'))) {
    const parsedStyle = parseOrderedListStyleFromElement(ol as HTMLElement);
    if (parsedStyle !== 'decimal') {
      ol.setAttribute('data-list-style', parsedStyle);
    }
  }

  // 3. Strip inline handlers, style, srcdoc, and validate links/images
  for (const el of Array.from(clone.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
        el.removeAttribute(attr.name);
      }
    }

    if (el.tagName === 'A') {
      const safeHref = sanitizeLinkUrl(el.getAttribute('href') ?? '');
      if (safeHref) {
        el.setAttribute('href', safeHref);
      } else {
        el.replaceWith(doc.createTextNode(el.textContent ?? ''));
      }
    } else if (el.tagName === 'IMG') {
      const safeSrc = sanitizeImageSrc(el.getAttribute('src') ?? '');
      if (safeSrc) {
        el.setAttribute('src', safeSrc);
      } else {
        el.remove();
      }
    }
  }

  // 4. Convert <figure class="folio-gallery"> or standalone image blocks into Tiptap ImageGallery divs
  const imageContainers = Array.from(
    clone.querySelectorAll('figure[data-type="image-gallery"], figure.folio-gallery')
  );
  let importedIdx = 0;

  const convertImagesToGalleryDiv = (imgs: HTMLImageElement[]): HTMLDivElement => {
    const galleryImages: GalleryImage[] = imgs.map((img) => {
      importedIdx += 1;
      const rawSrc = img.getAttribute('src') ?? '';
      let finalSrc = rawSrc;
      const declaredPath = img.getAttribute('data-asset-path');

      if (rawSrc.startsWith('data:image/')) {
        const assetPath =
          declaredPath && declaredPath.startsWith('assets/')
            ? declaredPath
            : `assets/html-img-${Date.now().toString(36)}-${importedIdx}.png`;
        extraAssets.push({ path: assetPath, dataUrl: rawSrc });
        finalSrc = assetPath;
      }

      const rawRatio = Number.parseFloat(
        img.getAttribute('data-aspect-ratio') ?? ''
      );
      return {
        id: makeImageId(),
        src: finalSrc,
        alt: img.getAttribute('alt') ?? 'Image',
        aspectRatio:
          Number.isFinite(rawRatio) && rawRatio > 0.1 ? rawRatio : 1.5,
      };
    });

    const div = doc.createElement('div');
    div.setAttribute('data-type', 'image-gallery');
    div.setAttribute('data-images', JSON.stringify(galleryImages));
    return div;
  };

  for (const fig of imageContainers) {
    const imgs = Array.from(fig.querySelectorAll('img')) as HTMLImageElement[];
    if (imgs.length > 0) {
      fig.replaceWith(convertImagesToGalleryDiv(imgs));
    } else {
      fig.remove();
    }
  }

  // Also convert standalone top-level <img> or image-only <p> in third-party HTML files
  for (const child of Array.from(clone.children)) {
    if (child.tagName === 'IMG') {
      child.replaceWith(convertImagesToGalleryDiv([child as HTMLImageElement]));
    } else if (child.tagName === 'P') {
      const imgs = Array.from(child.querySelectorAll('img')) as HTMLImageElement[];
      if (imgs.length > 0 && (child.textContent ?? '').trim() === '') {
        child.replaceWith(convertImagesToGalleryDiv(imgs));
      }
    }
  }

  // 5. Ensure Folio taskList items are clean for Tiptap parsing
  for (const li of Array.from(
    clone.querySelectorAll('ul[data-type="taskList"] > li')
  )) {
    const checkbox = li.querySelector('input[type="checkbox"]') as
      | HTMLInputElement
      | null;
    const isChecked =
      li.getAttribute('data-checked') === 'true' ||
      Boolean(checkbox?.hasAttribute('checked'));
    li.setAttribute('data-type', 'taskItem');
    li.setAttribute('data-checked', isChecked ? 'true' : 'false');
    const label = li.querySelector(':scope > label');
    if (label && checkbox) {
      label.remove();
    }
  }

  return { html: clone.innerHTML.trim() || '<p></p>', extraAssets };
}

/**
 * Verifies an embedded `<script id="folio-doc">` JSON payload against the
 * visible HTML content hash. Returns the sanitized ProseMirror JSON when valid
 * and unmodified, or indicates a checksum mismatch when edited outside Folio.
 */
export function verifyEmbeddedFolioEnvelope(
  rawScriptText: string,
  visibleInnerHtml: string
):
  | { valid: true; docJson: JSONContent; title?: string }
  | { valid: false; checksumMismatch: boolean } {
  try {
    const parsed = JSON.parse(rawScriptText) as Partial<FolioHtmlEnvelope>;
    if (
      parsed.format !== FOLIO_DOC_FORMAT ||
      !isValidProseMirrorDoc(parsed.doc) ||
      typeof parsed.htmlHash !== 'string'
    ) {
      return { valid: false, checksumMismatch: false };
    }
    const liveHash = computeHtmlContentHash(visibleInnerHtml);
    if (liveHash !== parsed.htmlHash) {
      return { valid: false, checksumMismatch: true };
    }
    return {
      valid: true,
      docJson: sanitizeProseMirrorDoc(parsed.doc),
      title:
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim()
          : undefined,
    };
  } catch {
    return { valid: false, checksumMismatch: true };
  }
}

/**
 * Parses an imported `.html` file using the dual-payload checksum strategy:
 * - If `<script id="folio-doc">` is present and its `htmlHash` matches the
 *   visible `<main id="folio-content">`, returns the lossless ProseMirror JSON.
 * - If the visible HTML was edited outside Folio (or came from another app),
 *   strictly sanitizes the visible HTML and returns it for Tiptap to parse.
 */
export function parseImportedHtmlDocument(
  rawHtml: string
): ParsedHtmlImportResult {
  if (typeof DOMParser === 'undefined') {
    throw new Error('HTML import requires a browser DOMParser environment');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');
  const titleFromHead = (doc.title || '').trim();
  const contentRoot =
    doc.getElementById(FOLIO_CONTENT_ELEMENT_ID) ?? doc.body;

  const embeddedAssets = collectEmbeddedAssetsFromDom(contentRoot);
  const scriptEl = doc.getElementById(FOLIO_DOC_SCRIPT_ID);
  let checksumMismatch = false;

  if (scriptEl && scriptEl.textContent) {
    const verified = verifyEmbeddedFolioEnvelope(
      scriptEl.textContent,
      contentRoot.innerHTML
    );
    if (verified.valid) {
      return {
        source: 'folio-json',
        title:
          verified.title ||
          titleFromHead ||
          deriveTitleFromDocJson(verified.docJson),
        docJson: verified.docJson,
        assets: embeddedAssets,
        checksumMismatch: false,
      };
    }
    checksumMismatch = verified.checksumMismatch;
  }

  const { html: sanitizedHtml, extraAssets } = sanitizeDomTreeForTiptap(
    doc,
    contentRoot
  );
  const mergedAssetsMap = new Map<string, EmbeddedAssetEntry>();
  for (const item of [...embeddedAssets, ...extraAssets]) {
    mergedAssetsMap.set(item.path, item);
  }

  const fallbackTitle =
    titleFromHead ||
    (contentRoot.textContent ?? '').trim().split(/\r?\n/)[0]?.slice(0, 64) ||
    'Untitled note';

  return {
    source: 'sanitized-html',
    title: fallbackTitle,
    sanitizedHtml,
    assets: Array.from(mergedAssetsMap.values()),
    checksumMismatch,
  };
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
      return images.map(
        (img) => `${indent}[Image: ${img.alt || 'Untitled'}]`
      );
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
