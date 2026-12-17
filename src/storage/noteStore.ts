import type { JSONContent } from '@tiptap/core';
import {
  EMPTY_PROSEMIRROR_DOC,
  deriveTitleFromDocJson,
  docJsonToReadableText,
} from './htmlDocument';
import type { NoteRevision } from './versionHistory';

export interface NoteRecord {
  id: string;
  title: string;
  /** Authoritative ProseMirror JSON document (present on all new/migrated notes) */
  docJson?: JSONContent;
  /** Derived Markdown/text mirror used for Markdown export, search, and legacy compatibility */
  markdown: string;
  createdAt: number;
  updatedAt: number;
}

export interface StoredAssetRecord {
  path: string;
  dataUrl: string;
  createdAt: number;
}

export const WELCOME_NOTE_MARKDOWN = `# Welcome to Folio

A calm space for writing notes, drafting structured outlines, and dropping in visual references—without print-page clutter.

- Drag the handle beside any paragraph or bullet to reorder it, or drop a bullet onto another to nest it
- Paste screenshots directly from your clipboard or drop image files anywhere to build an automatic grid
- Export portable .html files that open anywhere and round-trip losslessly back into Folio

1. Try switching numbered list styles from the toolbar dropdown (1., a., (a), i., A., or 1.1 legal outlines)
   1. Press Tab inside a legal outline to nest sub-clauses automatically
   2. Or type (a), a., i., or 1.1 at the start of any new line

- [ ] Try changing the list numbering style above
- [ ] Export this note as a portable .html file`;

export const WELCOME_NOTE_JSON: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Welcome to Folio' }],
    },
    {
      type: 'paragraph',
      content: [
        {
          type: 'text',
          text: 'A calm space for writing notes, drafting structured outlines, and dropping in visual references—without print-page clutter.',
        },
      ],
    },
    {
      type: 'bulletList',
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Drag the handle beside any paragraph or bullet to reorder it, or drop a bullet onto another to nest it',
                },
              ],
            },
          ],
        },
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Paste screenshots directly from your clipboard or drop image files anywhere to build an automatic grid',
                },
              ],
            },
          ],
        },
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Export portable ',
                },
                {
                  type: 'text',
                  marks: [{ type: 'code' }],
                  text: '.html',
                },
                {
                  type: 'text',
                  text: ' files that open in any browser and round-trip losslessly back into Folio',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'orderedList',
      attrs: { start: 1, listStyle: 'legal' },
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Draft structured clauses with numbered list styles from the toolbar dropdown (1., a., (a), i., A., or 1.1 legal outlines)',
                },
              ],
            },
            {
              type: 'orderedList',
              attrs: { start: 1, listStyle: 'decimal' },
              content: [
                {
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [
                        {
                          type: 'text',
                          text: 'Press Tab inside a legal outline to nest sub-clauses (1.1, 1.2) automatically',
                        },
                      ],
                    },
                  ],
                },
                {
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [
                        {
                          type: 'text',
                          text: 'Or type ',
                        },
                        {
                          type: 'text',
                          marks: [{ type: 'code' }],
                          text: '(a) ',
                        },
                        {
                          type: 'text',
                          text: ', ',
                        },
                        {
                          type: 'text',
                          marks: [{ type: 'code' }],
                          text: 'i. ',
                        },
                        {
                          type: 'text',
                          text: ', or ',
                        },
                        {
                          type: 'text',
                          marks: [{ type: 'code' }],
                          text: '1.1 ',
                        },
                        {
                          type: 'text',
                          text: 'at the start of any new line',
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: false },
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Try changing the list numbering style or start number from the toolbar',
                },
              ],
            },
          ],
        },
        {
          type: 'taskItem',
          attrs: { checked: false },
          content: [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: 'Export this note as a portable HTML document and re-open it anytime',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const DB_NAME = 'folio_notes_db';
const DB_VERSION = 2;
const NOTES_STORE = 'notes';
const ASSETS_STORE = 'assets';
const REVISIONS_STORE = 'revisions';
const REVISIONS_BY_NOTE_INDEX = 'by_noteId';

const memoryNotes = new Map<string, NoteRecord>();
const memoryAssets = new Map<string, StoredAssetRecord>();
const memoryRevisions = new Map<string, NoteRevision>();

/**
 * Derives a clean, human-readable note title from the first heading or
 * non-empty line of Markdown content.
 */
export function deriveNoteTitle(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    // Skip pure image lines or horizontal rules when looking for a title
    if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed) || /^[-*_]{3,}$/.test(trimmed)) {
      continue;
    }
    const stripped = trimmed
      .replace(/^#{1,6}\s+/, '')
      .replace(/^[-*+]\s+(?:\[[ xX]\]\s+)?/, '')
      .replace(/^\d+\.\s+/, '')
      .replace(/^>\s+/, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_~`]/g, '')
      .trim();
    if (stripped) {
      return stripped.length > 64 ? `${stripped.slice(0, 64)}…` : stripped;
    }
  }
  return 'Untitled note';
}

export function slugifyFilename(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9\u00C0-\u024F]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || 'folio-note';
}

export function createNoteRecord(markdown = ''): NoteRecord {
  const now = Date.now();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `note_${now}_${Math.random().toString(36).slice(2, 8)}`;

  return {
    id,
    title: deriveNoteTitle(markdown),
    markdown,
    ...(markdown.trim() === '' ? { docJson: EMPTY_PROSEMIRROR_DOC } : {}),
    createdAt: now,
    updatedAt: now,
  };
}

export function createNoteRecordFromJson(
  docJson: JSONContent,
  markdown?: string,
  titleOverride?: string
): NoteRecord {
  const now = Date.now();
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `note_${now}_${Math.random().toString(36).slice(2, 8)}`;

  const derivedTitle = titleOverride?.trim() || deriveTitleFromDocJson(docJson);
  const derivedMarkdown = markdown ?? docJsonToReadableText(docJson);

  return {
    id,
    title: derivedTitle,
    docJson,
    markdown: derivedMarkdown,
    createdAt: now,
    updatedAt: now,
  };
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(NOTES_STORE)) {
          db.createObjectStore(NOTES_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(ASSETS_STORE)) {
          db.createObjectStore(ASSETS_STORE, { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains(REVISIONS_STORE)) {
          const revStore = db.createObjectStore(REVISIONS_STORE, {
            keyPath: 'id',
          });
          revStore.createIndex(REVISIONS_BY_NOTE_INDEX, 'noteId', {
            unique: false,
          });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });

  return dbPromise;
}

export async function listNotes(): Promise<NoteRecord[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryNotes.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(NOTES_STORE, 'readonly');
      const req = tx.objectStore(NOTES_STORE).getAll();
      req.onsuccess = () => {
        const items = (req.result as NoteRecord[] | undefined) ?? [];
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveNote(note: NoteRecord): Promise<boolean> {
  memoryNotes.set(note.id, note);
  const db = await openDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(NOTES_STORE, 'readwrite');
      tx.objectStore(NOTES_STORE).put(note);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteNote(id: string): Promise<boolean> {
  memoryNotes.delete(id);
  for (const [revId, rev] of memoryRevisions.entries()) {
    if (rev.noteId === id) {
      memoryRevisions.delete(revId);
    }
  }
  const db = await openDb();
  if (!db) return true;

  await deleteRevisionsForNote(id);

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(NOTES_STORE, 'readwrite');
      tx.objectStore(NOTES_STORE).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadAllAssets(): Promise<StoredAssetRecord[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryAssets.values());
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ASSETS_STORE, 'readonly');
      const req = tx.objectStore(ASSETS_STORE).getAll();
      req.onsuccess = () => {
        resolve((req.result as StoredAssetRecord[] | undefined) ?? []);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function saveAsset(path: string, dataUrl: string): Promise<boolean> {
  const record: StoredAssetRecord = {
    path,
    dataUrl,
    createdAt: Date.now(),
  };
  memoryAssets.set(path, record);
  const db = await openDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ASSETS_STORE, 'readwrite');
      tx.objectStore(ASSETS_STORE).put(record);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function listRevisions(noteId: string): Promise<NoteRevision[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memoryRevisions.values())
      .filter((r) => r.noteId === noteId)
      .sort((a, b) => b.seq - a.seq);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REVISIONS_STORE, 'readonly');
      const index = tx.objectStore(REVISIONS_STORE).index(REVISIONS_BY_NOTE_INDEX);
      const req = index.getAll(IDBKeyRange.only(noteId));
      req.onsuccess = () => {
        const items = (req.result as NoteRevision[] | undefined) ?? [];
        items.sort((a, b) => b.seq - a.seq);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/**
 * Atomically persists mutated/new revisions and deletes any pruned IDs in a
 * single IndexedDB transaction so reverse-delta links stay consistent.
 */
export async function commitRevisionBatch(
  toSave: readonly NoteRevision[],
  prunedIds: readonly string[] = []
): Promise<boolean> {
  for (const rev of toSave) {
    memoryRevisions.set(rev.id, rev);
  }
  for (const id of prunedIds) {
    memoryRevisions.delete(id);
  }

  const db = await openDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REVISIONS_STORE, 'readwrite');
      const store = tx.objectStore(REVISIONS_STORE);
      for (const rev of toSave) {
        store.put(rev);
      }
      for (const id of prunedIds) {
        store.delete(id);
      }
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function deleteRevisionsForNote(noteId: string): Promise<boolean> {
  for (const [revId, rev] of memoryRevisions.entries()) {
    if (rev.noteId === noteId) {
      memoryRevisions.delete(revId);
    }
  }
  const db = await openDb();
  if (!db) return true;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(REVISIONS_STORE, 'readwrite');
      const store = tx.objectStore(REVISIONS_STORE);
      const index = store.index(REVISIONS_BY_NOTE_INDEX);
      const req = index.getAllKeys(IDBKeyRange.only(noteId));
      req.onsuccess = () => {
        const keys = (req.result as IDBValidKey[] | undefined) ?? [];
        for (const key of keys) {
          store.delete(key);
        }
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}
