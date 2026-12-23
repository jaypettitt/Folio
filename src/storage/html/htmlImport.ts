import type { JSONContent } from '@tiptap/core';
import {
  type GalleryImage,
  makeImageId,
  parseOrderedListStyleFromElement,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../../folio-editor';
import {
  deriveTitleFromDocJson,
  isValidProseMirrorDoc,
  sanitizeProseMirrorDoc,
} from './docJsonUtils';
import {
  FOLIO_CONTENT_ELEMENT_ID,
  FOLIO_DOC_FORMAT,
  FOLIO_DOC_SCRIPT_ID,
  type FolioHtmlEnvelope,
  computeHtmlContentHash,
} from './htmlExport';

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

  // 4. Convert <figure class="folio-gallery" | "folio-figure"> or standalone image blocks into Tiptap ImageGallery divs
  const imageContainers = Array.from(
    clone.querySelectorAll(
      'figure[data-type="image-gallery"], figure.folio-gallery, figure.folio-figure, figure'
    )
  );
  let importedIdx = 0;

  const convertImagesToGalleryDiv = (
    imgs: HTMLImageElement[],
    figureCaptionText = ''
  ): HTMLDivElement => {
    const trimmedFigCaption = figureCaptionText.trim();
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
      const perImageCaption = (
        img.getAttribute('data-caption') ??
        (imgs.length === 1 ? trimmedFigCaption : '')
      ).trim();

      const item: GalleryImage = {
        id: makeImageId(),
        src: finalSrc,
        alt: img.getAttribute('alt') ?? '',
        aspectRatio:
          Number.isFinite(rawRatio) && rawRatio > 0.1 ? rawRatio : 1.5,
      };
      if (perImageCaption) {
        item.caption = perImageCaption;
      }
      return item;
    });

    const div = doc.createElement('div');
    div.setAttribute('data-type', 'image-gallery');
    div.setAttribute('data-images', JSON.stringify(galleryImages));
    if (imgs.length > 1 && trimmedFigCaption) {
      div.setAttribute('data-caption', trimmedFigCaption);
    }
    return div;
  };

  for (const fig of imageContainers) {
    if (!fig.isConnected) continue;
    const imgs = Array.from(fig.querySelectorAll('img')) as HTMLImageElement[];
    if (imgs.length > 0) {
      const figcaption = fig.querySelector('figcaption');
      fig.replaceWith(
        convertImagesToGalleryDiv(imgs, figcaption?.textContent ?? '')
      );
    } else if (
      fig.matches('[data-type="image-gallery"], .folio-gallery, .folio-figure')
    ) {
      fig.remove();
    }
  }

  // Also convert standalone top-level <img> or image-only <p> in third-party HTML files
  for (const child of Array.from(clone.children)) {
    if (child.tagName === 'IMG') {
      child.replaceWith(convertImagesToGalleryDiv([child as HTMLImageElement]));
    } else if (child.tagName === 'P') {
      const imgs = Array.from(
        child.querySelectorAll('img')
      ) as HTMLImageElement[];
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
