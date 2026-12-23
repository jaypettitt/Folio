import type { JSONContent } from '@tiptap/core';
import {
  type GalleryImage,
  buildOrderedListHtmlAttributes,
  getEffectiveImageAlt,
  normalizeOrderedListStyle,
  packGalleryRows,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../../folio-editor';
import { sanitizeProseMirrorDoc } from './docJsonUtils';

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

      const resolveSafeSrc = (img: GalleryImage): string | null => {
        const resolved =
          img.src.startsWith('assets/') && resolveAssetDataUrl
            ? (resolveAssetDataUrl(img.src) ?? img.src)
            : img.src;
        return sanitizeImageSrc(resolved);
      };

      const validImages = images
        .map((img) => {
          const safeSrc = resolveSafeSrc(img);
          return safeSrc ? { img, safeSrc } : null;
        })
        .filter((entry): entry is { img: GalleryImage; safeSrc: string } =>
          Boolean(entry)
        );
      if (validImages.length === 0) return '';

      const renderImgTag = (
        img: GalleryImage,
        safeSrc: string,
        hasVisibleCaption: boolean
      ) => {
        const effectiveAlt = getEffectiveImageAlt(img, hasVisibleCaption);
        const assetAttr = img.src.startsWith('assets/')
          ? ` data-asset-path="${escapeHtml(img.src)}"`
          : '';
        const ratioAttr =
          typeof img.aspectRatio === 'number' &&
          Number.isFinite(img.aspectRatio)
            ? ` data-aspect-ratio="${img.aspectRatio.toFixed(4)}"`
            : '';
        const trimmedCaption = (img.caption ?? '').trim();
        const captionAttr = trimmedCaption
          ? ` data-caption="${escapeHtml(trimmedCaption)}"`
          : '';
        const titleAttr =
          !hasVisibleCaption && trimmedCaption
            ? ` title="${escapeHtml(trimmedCaption)}"`
            : '';
        return `<img src="${escapeHtml(safeSrc)}" alt="${escapeHtml(effectiveAlt)}"${assetAttr}${ratioAttr}${captionAttr}${titleAttr} />`;
      };

      if (validImages.length === 1) {
        const { img, safeSrc } = validImages[0];
        const caption = (img.caption ?? '').trim();
        const imgTag = renderImgTag(img, safeSrc, Boolean(caption));
        const figcaptionHtml = caption
          ? `<figcaption>${escapeHtml(caption)}</figcaption>`
          : '';
        return `<figure class="folio-figure" data-type="image-gallery">${imgTag}${figcaptionHtml}</figure>`;
      }

      const rows = packGalleryRows(validImages.map((v) => v.img));
      const srcByIndex = validImages.map((v) => v.safeSrc);
      const rowsHtml = rows
        .map((row) => {
          const isSingleRow = row.length === 1;
          const tiles = row
            .map(({ img, index }) => {
              const ratio = Math.max(
                0.45,
                Math.min(3.2, img.aspectRatio || 1.5)
              );
              const tileStyle = isSingleRow
                ? 'flex: 1 1 100%;'
                : `flex: ${ratio.toFixed(4)} 1 0%; aspect-ratio: ${ratio.toFixed(4)};`;
              return `<div class="folio-gallery-tile" style="${tileStyle}">${renderImgTag(img, srcByIndex[index], false)}</div>`;
            })
            .join('');
          return `<div class="folio-gallery-row">${tiles}</div>`;
        })
        .join('');

      const collageCaption =
        typeof node.attrs?.caption === 'string'
          ? node.attrs.caption.trim()
          : '';
      const figcaptionHtml = collageCaption
        ? `<figcaption>${escapeHtml(collageCaption)}</figcaption>`
        : '';
      return `<figure class="folio-gallery" data-type="image-gallery"><div class="folio-gallery-rows">${rowsHtml}</div>${figcaptionHtml}</figure>`;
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
.folio-document figure.folio-figure {
  margin: 1.25em 0;
  text-align: center;
}
.folio-document figure.folio-figure img {
  max-width: 100%;
  max-height: 540px;
  width: auto;
  height: auto;
  border-radius: 10px;
  display: block;
  margin: 0 auto;
}
.folio-document figure.folio-gallery {
  margin: 1.25em 0;
}
.folio-document .folio-gallery-rows {
  display: flex;
  flex-direction: column;
  gap: 0.375rem;
}
.folio-document .folio-gallery-row {
  display: flex;
  width: 100%;
  align-items: stretch;
  gap: 0.375rem;
}
.folio-document .folio-gallery-tile {
  overflow: hidden;
  border-radius: 8px;
}
.folio-document .folio-gallery-tile img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.folio-document figure figcaption {
  margin-top: 0.5rem;
  font-size: 0.84rem;
  line-height: 1.45;
  color: var(--muted);
  text-align: center;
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
