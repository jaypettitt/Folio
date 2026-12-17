import type { JSONContent } from '@tiptap/core';
import {
  DOMParser as ProseMirrorDOMParser,
  type Mark,
  type Node as PMNode,
} from '@tiptap/pm/model';
import type { Editor } from '@tiptap/react';
import { marked } from 'marked';
import type { GalleryImage } from './imageGallery';
import {
  type ImageStorageAdapter,
  type MarkdownImageMode,
  defaultImageAdapter,
} from './imageStore';
import { sanitizeImageSrc, sanitizeLinkUrl } from './sanitize';

marked.setOptions({
  gfm: true,
  breaks: false,
});

function escapeMarkdownText(text: string): string {
  return text.replace(/([\\`*_\[\]~])/g, (match, _p1, offset, full) => {
    if (match === '_') {
      const prev = full[offset - 1] ?? '';
      const next = full[offset + 1] ?? '';
      if (/\w/.test(prev) && /\w/.test(next)) {
        return '_';
      }
    }
    return `\\${match}`;
  });
}

function escapeAltText(alt: string): string {
  return alt.replace(/[\[\]]/g, '');
}

function serializeInline(node: PMNode): string {
  let out = '';

  interface InlinePiece {
    type: 'text' | 'hardBreak';
    text: string;
    marks: readonly Mark[];
  }

  const pieces: InlinePiece[] = [];
  node.forEach((child) => {
    if (child.isText) {
      pieces.push({
        type: 'text',
        text: child.text ?? '',
        marks: child.marks,
      });
    } else if (child.type.name === 'hardBreak') {
      pieces.push({
        type: 'hardBreak',
        text: '  \n',
        marks: [],
      });
    }
  });

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (piece.type === 'hardBreak') {
      out += '  \n';
      continue;
    }

    const marks = piece.marks;
    const hasCode = marks.some((m) => m.type.name === 'code');

    if (hasCode) {
      const linkMark = marks.find((m) => m.type.name === 'link');
      const raw = piece.text;
      const tickCount = raw.includes('`') ? '``' : '`';
      const pad = raw.startsWith('`') || raw.endsWith('`') ? ' ' : '';
      let rendered = `${tickCount}${pad}${raw}${pad}${tickCount}`;
      if (linkMark?.attrs?.href) {
        rendered = `[${rendered}](${linkMark.attrs.href})`;
      }
      out += rendered;
      continue;
    }

    const leadingSpace = piece.text.match(/^\s+/)?.[0] ?? '';
    const trailingSpace = piece.text.match(/\s+$/)?.[0] ?? '';
    const core = piece.text.slice(
      leadingSpace.length,
      piece.text.length - trailingSpace.length
    );

    if (!core) {
      out += piece.text;
      continue;
    }

    let rendered = escapeMarkdownText(core);

    const hasUnderline = marks.some((m) => m.type.name === 'underline');
    const hasStrike = marks.some((m) => m.type.name === 'strike');
    const hasItalic = marks.some((m) => m.type.name === 'italic');
    const hasBold = marks.some((m) => m.type.name === 'bold');
    const linkMark = marks.find((m) => m.type.name === 'link');

    if (hasUnderline) rendered = `<u>${rendered}</u>`;
    if (hasStrike) rendered = `~~${rendered}~~`;
    if (hasItalic) rendered = `*${rendered}*`;
    if (hasBold) rendered = `**${rendered}**`;
    if (linkMark?.attrs?.href) {
      rendered = `[${rendered}](${linkMark.attrs.href})`;
    }

    out += `${leadingSpace}${rendered}${trailingSpace}`;
  }

  return out;
}

function formatImageSrcForMarkdown(
  src: string,
  imageMode: MarkdownImageMode,
  imageAdapter: ImageStorageAdapter
): string {
  if (imageAdapter.toMarkdownSrc) {
    return imageAdapter.toMarkdownSrc(src, imageMode);
  }
  if (imageMode === 'inline-base64') {
    return imageAdapter.resolveSrc(src);
  }
  if (src.startsWith('data:image/') && imageAdapter.registerDataUrl) {
    return imageAdapter.registerDataUrl(src);
  }
  return src;
}

function serializeBlock(
  node: PMNode,
  imageMode: MarkdownImageMode,
  imageAdapter: ImageStorageAdapter,
  indent = ''
): string {
  switch (node.type.name) {
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs.level) || 1, 1), 6);
      return `${indent}${'#'.repeat(level)} ${serializeInline(node)}`;
    }

    case 'paragraph': {
      return `${indent}${serializeInline(node)}`;
    }

    case 'imageGallery': {
      const images = (node.attrs.images as GalleryImage[]) ?? [];
      return images
        .map((img) => {
          const mdSrc = formatImageSrcForMarkdown(
            img.src,
            imageMode,
            imageAdapter
          );
          return `${indent}![${escapeAltText(img.alt || 'Image')}](${mdSrc})`;
        })
        .join('\n');
    }

    case 'blockquote': {
      const innerBlocks: string[] = [];
      node.forEach((child) => {
        innerBlocks.push(serializeBlock(child, imageMode, imageAdapter, ''));
      });
      const joined = innerBlocks.join('\n\n');
      return joined
        .split('\n')
        .map((line) => (line.trim() === '' ? `${indent}>` : `${indent}> ${line}`))
        .join('\n');
    }

    case 'codeBlock': {
      const lang = node.attrs.language ? String(node.attrs.language) : '';
      const code = node.textContent;
      const fence = code.includes('```') ? '~~~~' : '```';
      return `${indent}${fence}${lang}\n${code
        .split('\n')
        .map((l) => `${indent}${l}`)
        .join('\n')}\n${indent}${fence}`;
    }

    case 'horizontalRule': {
      return `${indent}---`;
    }

    case 'bulletList': {
      const items: string[] = [];
      node.forEach((item) => {
        items.push(serializeListItem(item, '- ', imageMode, imageAdapter, indent));
      });
      return items.join('\n');
    }

    case 'orderedList': {
      const start = Number(node.attrs.start) || 1;
      const items: string[] = [];
      node.forEach((item, _offset, idx) => {
        items.push(
          serializeListItem(
            item,
            `${start + idx}. `,
            imageMode,
            imageAdapter,
            indent
          )
        );
      });
      return items.join('\n');
    }

    case 'taskList': {
      const items: string[] = [];
      node.forEach((item) => {
        const checked = Boolean(item.attrs.checked);
        const prefix = checked ? '- [x] ' : '- [ ] ';
        items.push(
          serializeListItem(item, prefix, imageMode, imageAdapter, indent)
        );
      });
      return items.join('\n');
    }

    default: {
      return `${indent}${serializeInline(node)}`;
    }
  }
}

function serializeListItem(
  item: PMNode,
  prefix: string,
  imageMode: MarkdownImageMode,
  imageAdapter: ImageStorageAdapter,
  indent: string
): string {
  const childIndent = `${indent}${' '.repeat(prefix.length)}`;
  const parts: string[] = [];

  item.forEach((child, _offset, idx) => {
    if (idx === 0 && child.type.name === 'paragraph') {
      const inline = serializeInline(child);
      const isTaskPrefix = prefix === '- [ ] ' || prefix === '- [x] ';
      const linePrefix = !inline && isTaskPrefix ? prefix.trimEnd() : prefix;
      parts.push(`${indent}${linePrefix}${inline}`);
    } else if (
      child.type.name === 'bulletList' ||
      child.type.name === 'orderedList' ||
      child.type.name === 'taskList'
    ) {
      parts.push(serializeBlock(child, imageMode, imageAdapter, childIndent));
    } else {
      const serialized = serializeBlock(
        child,
        imageMode,
        imageAdapter,
        childIndent
      );
      if (idx === 0) {
        parts.push(`${indent}${prefix}${serialized.trimStart()}`);
      } else {
        parts.push(`\n${serialized}`);
      }
    }
  });

  return parts.join('\n');
}

export function prosemirrorToMarkdown(
  doc: PMNode,
  imageMode: MarkdownImageMode = 'asset-ref',
  imageAdapter: ImageStorageAdapter = defaultImageAdapter
): string {
  const blocks: string[] = [];
  doc.forEach((node) => {
    const serialized = serializeBlock(node, imageMode, imageAdapter);
    if (serialized !== '' || node.type.name === 'paragraph') {
      blocks.push(serialized);
    }
  });
  return blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trimEnd();
}

function defaultAspectRatioForSrc(src: string): number {
  if (src.includes('book_cover')) return 0.75;
  if (src.includes('ceramic_studio')) return 1.3333;
  if (src.includes('coastline') || src.includes('writing_desk')) return 1.7778;
  return 1.5;
}

const EMPTY_TASK_SENTINEL = '\uE000FOLIO_EMPTY_TASK\uE001';
const EMPTY_TASK_LINE_RE = /^(\s*[-*+]\s+\[[ xX]\])[ \t\r]*$/;
const CODE_FENCE_RE = /^\s*(`{3,}|~{3,})/;

/**
 * Marked's GFM tokenizer only turns `- [ ]` into a checkbox `<input>` when text
 * follows the brackets. Appending a temporary private-use sentinel outside code
 * fences lets empty task items parse as real checkboxes without affecting
 * escaped literal brackets like `- \[ \]`.
 */
export function preprocessEmptyTaskItems(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  let activeFenceChar: string | null = null;
  let activeFenceLen = 0;

  return lines
    .map((line) => {
      const fenceMatch = line.match(CODE_FENCE_RE);
      if (fenceMatch) {
        const marker = fenceMatch[1];
        if (!activeFenceChar) {
          activeFenceChar = marker[0];
          activeFenceLen = marker.length;
        } else if (
          marker[0] === activeFenceChar &&
          marker.length >= activeFenceLen
        ) {
          activeFenceChar = null;
          activeFenceLen = 0;
        }
        return line;
      }

      if (activeFenceChar) {
        return line;
      }

      const taskMatch = line.match(EMPTY_TASK_LINE_RE);
      if (taskMatch) {
        return `${taskMatch[1]} ${EMPTY_TASK_SENTINEL}`;
      }
      return line;
    })
    .join('\n');
}

function getDirectTaskCheckbox(li: Element): HTMLInputElement | null {
  return (
    (li.querySelector(
      ':scope > input[type="checkbox"]'
    ) as HTMLInputElement | null) ??
    (li.querySelector(
      ':scope > p > input[type="checkbox"]'
    ) as HTMLInputElement | null)
  );
}

function convertCheckboxLiToTaskItem(
  li: Element,
  checkbox: HTMLInputElement
): void {
  const isChecked = checkbox.hasAttribute('checked');
  checkbox.remove();

  const targetParent = li.querySelector(':scope > p') ?? li;
  if (
    targetParent.firstChild &&
    targetParent.firstChild.nodeType === Node.TEXT_NODE
  ) {
    const cleaned = (targetParent.firstChild.textContent ?? '')
      .replace(/^\s+/, '')
      .replace(EMPTY_TASK_SENTINEL, '');
    targetParent.firstChild.textContent = cleaned;
  }

  li.setAttribute('data-type', 'taskItem');
  li.setAttribute('data-checked', isChecked ? 'true' : 'false');
}

export function markdownToHtml(
  markdown: string,
  imageAdapter: ImageStorageAdapter = defaultImageAdapter
): string {
  if (!markdown.trim()) {
    return '<p></p>';
  }

  const canParseDom = typeof DOMParser !== 'undefined';
  const preparedMarkdown = canParseDom
    ? preprocessEmptyTaskItems(markdown)
    : markdown;
  const rawHtml = marked.parse(preparedMarkdown, { async: false }) as string;

  if (!canParseDom) {
    return rawHtml;
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(rawHtml, 'text/html');

  // 0. Strip dangerous HTML elements, inline event handlers, and unsafe URLs
  const BLOCKED_TAGS = 'script,style,iframe,object,embed,form,svg,link,meta,base';
  for (const dangerous of Array.from(doc.body.querySelectorAll(BLOCKED_TAGS))) {
    dangerous.remove();
  }

  for (const el of Array.from(doc.body.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
        el.removeAttribute(attr.name);
      }
    }

    if (el.tagName === 'A') {
      const rawHref = el.getAttribute('href') ?? '';
      const safeHref = sanitizeLinkUrl(rawHref);
      if (safeHref) {
        el.setAttribute('href', safeHref);
      } else {
        const textNode = doc.createTextNode(el.textContent ?? '');
        el.replaceWith(textNode);
      }
    } else if (el.tagName === 'IMG') {
      const rawSrc = el.getAttribute('src') ?? '';
      const safeSrc = sanitizeImageSrc(rawSrc);
      if (safeSrc) {
        el.setAttribute('src', safeSrc);
      } else {
        el.remove();
      }
    }
  }

  // 1. Transform GFM checkbox lists into Tiptap TaskList / TaskItem DOM structure.
  //    Process bottom-up and split mixed lists into homogeneous runs so plain
  //    bullet items (e.g. `- \[ \]`) are never placed inside a `taskList`, which
  //    would otherwise cause ProseMirror to coerce them into extra checkboxes.
  const lists = Array.from(doc.querySelectorAll('ul')).reverse();
  for (const ul of lists) {
    const directItems = Array.from(ul.children).filter(
      (el) => el.tagName === 'LI'
    );
    const classified = directItems.map((li) => ({
      li,
      checkbox: getDirectTaskCheckbox(li),
    }));

    const taskCount = classified.filter((entry) => entry.checkbox !== null).length;
    if (taskCount === 0) continue;

    if (taskCount === classified.length) {
      ul.setAttribute('data-type', 'taskList');
      for (const { li, checkbox } of classified) {
        convertCheckboxLiToTaskItem(li, checkbox!);
      }
      continue;
    }

    const fragment = doc.createDocumentFragment();
    let currentRunIsTask: boolean | null = null;
    let currentList: HTMLUListElement | null = null;

    for (const { li, checkbox } of classified) {
      const isTask = checkbox !== null;
      if (!currentList || currentRunIsTask !== isTask) {
        currentList = doc.createElement('ul');
        if (isTask) {
          currentList.setAttribute('data-type', 'taskList');
        }
        fragment.appendChild(currentList);
        currentRunIsTask = isTask;
      }

      if (checkbox) {
        convertCheckboxLiToTaskItem(li, checkbox);
      }
      currentList.appendChild(li);
    }

    ul.replaceWith(fragment);
  }

  // 2. Transform image-only paragraphs (consecutive Markdown ![alt](src) lines)
  //    into Keep-style auto-layout ImageGallery blocks
  const paragraphs = Array.from(doc.body.children).filter(
    (el) => el.tagName === 'P'
  );

  for (const p of paragraphs) {
    const childNodes = Array.from(p.childNodes);
    const imgs: HTMLImageElement[] = [];
    let onlyImages = true;

    for (const node of childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.textContent ?? '').trim().length > 0) {
          onlyImages = false;
          break;
        }
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (el.tagName === 'IMG') {
          imgs.push(el as HTMLImageElement);
        } else if (el.tagName === 'BR') {
          continue;
        } else {
          onlyImages = false;
          break;
        }
      }
    }

    if (onlyImages && imgs.length > 0) {
      const galleryImages: GalleryImage[] = imgs.map((img, i) => {
        const rawSrc = img.getAttribute('src') ?? '';
        const normalizedSrc =
          rawSrc.startsWith('data:image/') && imageAdapter.registerDataUrl
            ? imageAdapter.registerDataUrl(rawSrc)
            : rawSrc;
        return {
          id: `md_img_${i}_${normalizedSrc.slice(-8)}`,
          src: normalizedSrc,
          alt: img.getAttribute('alt') ?? 'Image',
          aspectRatio: defaultAspectRatioForSrc(normalizedSrc),
        };
      });

      const div = doc.createElement('div');
      div.setAttribute('data-type', 'image-gallery');
      div.setAttribute('data-images', JSON.stringify(galleryImages));
      p.replaceWith(div);
    }
  }

  return doc.body.innerHTML;
}

export function looksLikeMarkdown(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  const patterns = [
    /^#{1,6}\s+\S/m,
    /^(\s*[-*+]|\s*\d+\.)\s+\S/m,
    /^-\s+\[[ xX]\]\s+\S/m,
    /^>\s+\S/m,
    /^```/m,
    /\*\*[^*\n]+\*\*/,
    /!\[[^\]]*\]\([^)]+\)/,
    /\[[^\]]+\]\(https?:\/\/[^)]+\)/,
  ];
  return patterns.some((re) => re.test(trimmed));
}

/**
 * Parses a sanitized HTML string into canonical ProseMirror JSON using a live
 * Tiptap editor's schema without mutating the active document or selection.
 */
export function parseHtmlWithEditorSchema(
  editor: Editor,
  html: string
): JSONContent {
  const parser = new window.DOMParser();
  const parsed = parser.parseFromString(html || '<p></p>', 'text/html');
  const pmDoc = ProseMirrorDOMParser.fromSchema(editor.schema).parse(
    parsed.body
  );
  return pmDoc.toJSON() as JSONContent;
}

