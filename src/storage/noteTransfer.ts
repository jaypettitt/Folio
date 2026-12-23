import type { JSONContent } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import {
  getStoredAssetDataUrl,
  markdownToHtml,
  parseHtmlWithEditorSchema,
  prosemirrorToMarkdown,
  registerImportedAsset,
} from '../folio-editor';
import { t } from '../i18n/messages';
import {
  EMPTY_PROSEMIRROR_DOC,
  buildPortableHtmlDocument,
  docJsonToReadableText,
  parseImportedHtmlDocument,
  remapAssetPathsInDocJson,
} from './htmlDocument';
import {
  buildNoteExportPayload,
  parseImportedZipBundle,
} from './noteBundle';
import {
  type NoteRecord,
  createNoteRecord,
  slugifyFilename,
} from './noteStore';

export function downloadBlobFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * Exports a note as a self-contained portable `.html` file and returns
 * the localized user feedback message.
 */
export function exportNoteAsHtml(note: NoteRecord): string {
  const html = buildPortableHtmlDocument({
    title: note.title,
    docJson: note.docJson,
    resolveAssetDataUrl: getStoredAssetDataUrl,
  });
  const filename = `${slugifyFilename(note.title)}.html`;
  downloadBlobFile(new Blob([html], { type: 'text/html;charset=utf-8' }), filename);
  return t('notes.feedbackExportedHtml', { filename });
}

/**
 * Exports a note as `.md` (or `.zip` bundle when local assets are referenced)
 * and returns the localized user feedback message.
 */
export function exportNoteAsMarkdown(
  note: NoteRecord,
  editor: Editor | null
): string {
  const exportedMarkdown = editor
    ? prosemirrorToMarkdown(editor.state.doc, 'asset-ref')
    : docJsonToReadableText(note.docJson);
  const payload = buildNoteExportPayload(
    note.title,
    exportedMarkdown,
    getStoredAssetDataUrl
  );
  const blobBytes = new Uint8Array(payload.data);
  downloadBlobFile(new Blob([blobBytes], { type: payload.mimeType }), payload.filename);

  if (payload.isBundle) {
    return t('notes.feedbackExportedZip', {
      filename: payload.filename,
      count: payload.assetCount,
    });
  }
  return t('notes.feedbackExportedMd', { filename: payload.filename });
}

/**
 * Imports a `.html`, `.htm`, `.zip`, `.md`, or `.txt` file into a new
 * `NoteRecord`, registering any bundled image assets along the way.
 */
export async function importNoteFromFile(
  file: File,
  editor: Editor | null
): Promise<{ note: NoteRecord; feedbackMessage: string }> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.html') || lowerName.endsWith('.htm')) {
    const rawHtml = await file.text();
    const parsed = parseImportedHtmlDocument(rawHtml);
    const pathMap = new Map<string, string>();

    for (const asset of parsed.assets) {
      const finalPath = registerImportedAsset(asset.path, asset.dataUrl);
      if (finalPath !== asset.path) {
        pathMap.set(asset.path, finalPath);
      }
    }

    let importedDoc: JSONContent;
    if (parsed.source === 'folio-json' && parsed.docJson) {
      importedDoc = remapAssetPathsInDocJson(parsed.docJson, pathMap);
    } else {
      let safeHtml = parsed.sanitizedHtml ?? '<p></p>';
      for (const [oldPath, newPath] of pathMap.entries()) {
        safeHtml = safeHtml.split(oldPath).join(newPath);
      }
      importedDoc = editor
        ? parseHtmlWithEditorSchema(editor, safeHtml)
        : EMPTY_PROSEMIRROR_DOC;
    }

    const note = createNoteRecord(importedDoc, parsed.title);
    const feedbackMessage = parsed.checksumMismatch
      ? t('notes.feedbackImportedEditedHtml', { title: note.title })
      : t('notes.feedbackImported', { title: note.title });

    return { note, feedbackMessage };
  }

  let importedMarkdown = '';
  if (lowerName.endsWith('.zip')) {
    const buffer = await file.arrayBuffer();
    const result = parseImportedZipBundle(new Uint8Array(buffer));
    importedMarkdown = result.markdown;

    for (const asset of result.assets) {
      const finalPath = registerImportedAsset(asset.path, asset.dataUrl);
      if (finalPath !== asset.path) {
        importedMarkdown = importedMarkdown
          .split(`(${asset.path})`)
          .join(`(${finalPath})`);
      }
    }
  } else {
    importedMarkdown = await file.text();
  }

  const importedDoc = editor
    ? parseHtmlWithEditorSchema(editor, markdownToHtml(importedMarkdown))
    : EMPTY_PROSEMIRROR_DOC;
  const note = createNoteRecord(importedDoc);
  return {
    note,
    feedbackMessage: t('notes.feedbackImported', { title: note.title }),
  };
}
