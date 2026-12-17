import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { ChevronDown, FileCode2, FileText } from 'lucide-react';
import { AppearanceModal } from './components/AppearanceModal';
import { CustomizeToolbarModal } from './components/CustomizeToolbarModal';
import { NotesDrawer } from './components/NotesDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VersionHistoryDrawer } from './components/VersionHistoryDrawer';
import {
  FolioEditor,
  THEME_STORAGE_KEY,
  TOOLBAR_STORAGE_KEY,
  type ThemePreferences,
  type ToolbarItemId,
  type ToolbarPreferences,
  type ToolbarPresetId,
  applyToolbarPreset,
  buildExportableThemeFile,
  buildThemeCss,
  countMultilingualWords,
  drainLegacyLocalStorageAssets,
  getDefaultThemePreferences,
  getDefaultToolbarPreferences,
  getStoredAssetDataUrl,
  getThemeScheme,
  hydrateAssetCache,
  markdownToHtml,
  parseHtmlWithEditorSchema,
  parseThemePreferences,
  parseToolbarPreferences,
  prosemirrorToMarkdown,
  registerImportedAsset,
  setAssetPersistenceHandler,
} from './folio-editor';
import { t } from './i18n/messages';
import {
  EMPTY_PROSEMIRROR_DOC,
  buildPortableHtmlDocument,
  countImagesInDocJson,
  deriveTitleFromDocJson,
  docJsonToReadableText,
  isValidProseMirrorDoc,
  parseImportedHtmlDocument,
  remapAssetPathsInDocJson,
  sanitizeProseMirrorDoc,
} from './storage/htmlDocument';
import {
  buildNoteExportPayload,
  parseImportedZipBundle,
} from './storage/noteBundle';
import {
  type NoteRecord,
  WELCOME_NOTE_JSON,
  WELCOME_NOTE_MARKDOWN,
  commitRevisionBatch,
  createNoteRecord,
  createNoteRecordFromJson,
  deleteNote as deleteNoteFromDb,
  deriveNoteTitle,
  listNotes,
  listRevisions,
  loadAllAssets,
  saveAsset,
  saveNote,
  slugifyFilename,
} from './storage/noteStore';
import {
  type NoteRevision,
  type RevisionFormat,
  type RevisionKind,
  appendRevision,
} from './storage/versionHistory';

const LEGACY_NOTE_KEY = 'folio_document_markdown_v3';
const ACTIVE_NOTE_ID_KEY = 'folio_active_note_id_v1';
const THEME_STYLE_ELEMENT_ID = 'folio-custom-theme';
const HISTORY_IDLE_MS = 25_000;
const HISTORY_MAX_WAIT_MS = 120_000;

function getSerializedNotePayload(note: NoteRecord): {
  payload: string;
  format: RevisionFormat;
} {
  if (note.docJson) {
    return { payload: JSON.stringify(note.docJson), format: 'json' };
  }
  return { payload: note.markdown, format: 'markdown' };
}

export default function App() {
  const [notes, setNotes] = useState<NoteRecord[]>(() => [
    createNoteRecordFromJson(WELCOME_NOTE_JSON, WELCOME_NOTE_MARKDOWN),
  ]);
  const [activeNoteId, setActiveNoteId] = useState<string>(() => notes[0].id);
  const [libraryReady, setLibraryReady] = useState(false);

  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [customizeToolbarOpen, setCustomizeToolbarOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [revisions, setRevisions] = useState<NoteRevision[]>([]);

  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => {
    try {
      return parseThemePreferences(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return getDefaultThemePreferences();
    }
  });
  const [toolbarPrefs, setToolbarPrefs] = useState<ToolbarPreferences>(() => {
    try {
      return parseToolbarPreferences(localStorage.getItem(TOOLBAR_STORAGE_KEY));
    } catch {
      return getDefaultToolbarPreferences();
    }
  });

  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const historyIdleTimerRef = useRef<number | null>(null);
  const historyMaxTimerRef = useRef<number | null>(null);
  const revisionsRef = useRef<NoteRevision[]>([]);
  revisionsRef.current = revisions;
  const revisionsNoteIdRef = useRef<string | null>(null);
  const baselinePayloadRef = useRef<{
    payload: string;
    format: RevisionFormat;
  } | null>(null);
  const editorFocusRef = useRef<(() => void) | null>(null);
  const editorInstanceRef = useRef<Editor | null>(null);
  const [editorReadyTick, setEditorReadyTick] = useState(0);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const handleEditorReady = useCallback((instance: Editor | null) => {
    editorInstanceRef.current = instance;
    if (instance) {
      setEditorReadyTick((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const closeOnClick = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
    };
    const closeOnKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', closeOnClick);
    window.addEventListener('keydown', closeOnKey);
    return () => {
      window.removeEventListener('mousedown', closeOnClick);
      window.removeEventListener('keydown', closeOnKey);
    };
  }, [exportMenuOpen]);

  const showFeedback = useCallback((message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 2800);
  }, []);

  // Hydrate IndexedDB notes & pasted image assets once on startup
  useEffect(() => {
    let cancelled = false;

    setAssetPersistenceHandler((path, dataUrl) => {
      void saveAsset(path, dataUrl);
    });

    async function hydrate() {
      const legacyAssets = drainLegacyLocalStorageAssets();
      for (const item of legacyAssets) {
        void saveAsset(item.path, item.dataUrl);
      }

      const storedAssets = await loadAllAssets();
      hydrateAssetCache(storedAssets);

      const storedNotes = await listNotes();
      if (cancelled) return;

      if (storedNotes.length > 0) {
        let preferredId = storedNotes[0].id;
        try {
          const savedActive = localStorage.getItem(ACTIVE_NOTE_ID_KEY);
          if (savedActive && storedNotes.some((n) => n.id === savedActive)) {
            preferredId = savedActive;
          }
        } catch {
          // Ignore storage read errors
        }
        setNotes(storedNotes);
        setActiveNoteId(preferredId);
      } else {
        // Migrate any existing single-note content from earlier localStorage builds
        let legacyMarkdown: string | null = null;
        try {
          const legacy = localStorage.getItem(LEGACY_NOTE_KEY);
          if (legacy && legacy.trim().length > 0) {
            legacyMarkdown = legacy;
            localStorage.removeItem(LEGACY_NOTE_KEY);
          }
        } catch {
          // Ignore storage errors
        }

        const firstNote = legacyMarkdown
          ? createNoteRecord(legacyMarkdown)
          : createNoteRecordFromJson(WELCOME_NOTE_JSON, WELCOME_NOTE_MARKDOWN);
        await saveNote(firstNote);
        if (cancelled) return;
        setNotes([firstNote]);
        setActiveNoteId(firstNote.id);
      }

      setLibraryReady(true);
    }

    void hydrate();

    return () => {
      cancelled = true;
      setAssetPersistenceHandler(null);
    };
  }, []);

  // Remember the active note ID cleanly
  useEffect(() => {
    if (!libraryReady || !activeNoteId) return;
    try {
      localStorage.setItem(ACTIVE_NOTE_ID_KEY, activeNoteId);
    } catch {
      // Ignore storage errors
    }
  }, [activeNoteId, libraryReady]);

  const themeCssResult = useMemo(() => buildThemeCss(themePrefs), [themePrefs]);
  const isDarkScheme = getThemeScheme(themePrefs.scheme).isDark;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkScheme);
    const themeColorMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (themeColorMeta) {
      themeColorMeta.content = isDarkScheme ? '#13161C' : '#FFFFFF';
    }
  }, [isDarkScheme]);

  useEffect(() => {
    let styleEl = document.getElementById(
      THEME_STYLE_ELEMENT_ID
    ) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THEME_STYLE_ELEMENT_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = themeCssResult.css;
  }, [themeCssResult.css]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? notes[0],
    [activeNoteId, notes]
  );
  const activeNoteRef = useRef<NoteRecord>(activeNote);
  activeNoteRef.current = activeNote;

  // Seamlessly upgrade any legacy Markdown-only note to canonical ProseMirror JSON once editor schema is ready
  useEffect(() => {
    const editor = editorInstanceRef.current;
    if (!libraryReady || !editor || !activeNote || activeNote.docJson) return;

    const migratedJson = parseHtmlWithEditorSchema(
      editor,
      markdownToHtml(activeNote.markdown)
    );
    const migratedNote: NoteRecord = {
      ...activeNote,
      docJson: migratedJson,
      title: deriveTitleFromDocJson(migratedJson),
    };
    setNotes((prev) =>
      prev.map((n) => (n.id === migratedNote.id ? migratedNote : n))
    );
    void saveNote(migratedNote);
  }, [activeNote, editorReadyTick, libraryReady]);

  const clearHistoryTimers = useCallback(() => {
    if (historyIdleTimerRef.current) {
      window.clearTimeout(historyIdleTimerRef.current);
      historyIdleTimerRef.current = null;
    }
    if (historyMaxTimerRef.current) {
      window.clearTimeout(historyMaxTimerRef.current);
      historyMaxTimerRef.current = null;
    }
  }, []);

  /**
   * Commits a checkpoint for `noteId` using hybrid reverse deltas. If this is
   * the note's first edit, automatically seeds the pre-edit baseline as v1 so
   * even the initial document state remains recoverable.
   */
  const commitHistoryCheckpoint = useCallback(
    (
      noteId: string,
      payload: string,
      options: { kind: RevisionKind; format: RevisionFormat; label?: string }
    ): NoteRevision | null => {
      if (revisionsNoteIdRef.current !== noteId) return null;

      let working = revisionsRef.current;
      const batchToSave = new Map<string, NoteRevision>();
      const allPruned: string[] = [];
      const now = Date.now();

      if (
        working.length === 0 &&
        baselinePayloadRef.current !== null &&
        baselinePayloadRef.current.payload !== payload
      ) {
        const baselineResult = appendRevision(
          working,
          noteId,
          baselinePayloadRef.current.payload,
          {
            kind: 'auto',
            format: baselinePayloadRef.current.format,
            label: t('history.initialLabel'),
            now: now - 1000,
          }
        );
        working = baselineResult.revisions;
        for (const rev of baselineResult.toSave) {
          batchToSave.set(rev.id, rev);
        }
        allPruned.push(...baselineResult.prunedIds);
      }

      const latestSnapshot = working[0]?.snapshot;
      if (options.kind === 'auto' && latestSnapshot === payload) {
        return null;
      }

      const result = appendRevision(working, noteId, payload, {
        kind: options.kind,
        format: options.format,
        label: options.label,
        now,
      });

      for (const rev of result.toSave) {
        batchToSave.set(rev.id, rev);
      }
      allPruned.push(...result.prunedIds);

      revisionsRef.current = result.revisions;
      setRevisions(result.revisions);
      void commitRevisionBatch(Array.from(batchToSave.values()), allPruned);
      return result.created;
    },
    []
  );

  const flushActiveNoteCheckpoint = useCallback(() => {
    clearHistoryTimers();
    const current = activeNoteRef.current;
    if (!current || revisionsNoteIdRef.current !== current.id) return;
    const { payload, format } = getSerializedNotePayload(current);
    commitHistoryCheckpoint(current.id, payload, { kind: 'auto', format });
  }, [clearHistoryTimers, commitHistoryCheckpoint]);

  // Load persisted reverse-delta revisions whenever the active note changes
  useEffect(() => {
    if (!libraryReady || !activeNote.id) return;
    let cancelled = false;
    const noteId = activeNote.id;
    const initialSerialized = getSerializedNotePayload(activeNote);

    revisionsNoteIdRef.current = null;
    setRevisions([]);

    void listRevisions(noteId).then((loaded) => {
      if (cancelled) return;
      revisionsNoteIdRef.current = noteId;
      baselinePayloadRef.current =
        loaded.length === 0 ? initialSerialized : null;
      revisionsRef.current = loaded;
      setRevisions(loaded);
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNote.id, libraryReady]);

  // Flush any pending auto-checkpoint if the tab is hidden or closing
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushActiveNoteCheckpoint();
      }
    };
    window.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('visibilitychange', handleVisibilityChange);
      clearHistoryTimers();
    };
  }, [clearHistoryTimers, flushActiveNoteCheckpoint]);

  const scheduleHistoryCheckpoint = useCallback(() => {
    if (historyIdleTimerRef.current) {
      window.clearTimeout(historyIdleTimerRef.current);
    }
    historyIdleTimerRef.current = window.setTimeout(() => {
      flushActiveNoteCheckpoint();
    }, HISTORY_IDLE_MS);

    if (!historyMaxTimerRef.current) {
      historyMaxTimerRef.current = window.setTimeout(() => {
        flushActiveNoteCheckpoint();
      }, HISTORY_MAX_WAIT_MS);
    }
  }, [flushActiveNoteCheckpoint]);

  const handleNoteJsonChange = useCallback(
    (nextJson: JSONContent) => {
      const current = activeNoteRef.current;
      const targetId = current.id;
      const now = Date.now();
      const editor = editorInstanceRef.current;
      const derivedMarkdown = editor
        ? prosemirrorToMarkdown(editor.state.doc, 'asset-ref')
        : docJsonToReadableText(nextJson);
      const updatedNote: NoteRecord = {
        ...current,
        docJson: nextJson,
        markdown: derivedMarkdown,
        title: deriveTitleFromDocJson(nextJson),
        updatedAt: now,
      };

      setNotes((prev) =>
        prev
          .map((n) => (n.id === targetId ? updatedNote : n))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void saveNote(updatedNote);
      }, 180);

      scheduleHistoryCheckpoint();
    },
    [scheduleHistoryCheckpoint]
  );

  const handleSelectNote = useCallback(
    (nextId: string) => {
      if (nextId !== activeNoteRef.current.id) {
        flushActiveNoteCheckpoint();
      }
      setActiveNoteId(nextId);
    },
    [flushActiveNoteCheckpoint]
  );

  const handleOpenHistory = useCallback(() => {
    const current = activeNoteRef.current;
    const currentSerialized = getSerializedNotePayload(current);
    if (
      revisionsNoteIdRef.current === current.id &&
      revisionsRef.current.length === 0 &&
      baselinePayloadRef.current !== null &&
      baselinePayloadRef.current.payload !== currentSerialized.payload
    ) {
      const seeded = appendRevision(
        [],
        current.id,
        baselinePayloadRef.current.payload,
        {
          kind: 'auto',
          format: baselinePayloadRef.current.format,
          label: t('history.initialLabel'),
          now: current.createdAt || Date.now() - 1000,
        }
      );
      revisionsRef.current = seeded.revisions;
      setRevisions(seeded.revisions);
      void commitRevisionBatch(seeded.toSave, seeded.prunedIds);
    }
    setHistoryOpen(true);
  }, []);

  const handleSaveSnapshot = useCallback(
    (label?: string) => {
      clearHistoryTimers();
      const current = activeNoteRef.current;
      const { payload, format } = getSerializedNotePayload(current);
      const saved = commitHistoryCheckpoint(current.id, payload, {
        kind: 'manual',
        format,
        label,
      });
      if (saved) {
        showFeedback(t('history.feedbackSnapshotSaved'));
      }
    },
    [clearHistoryTimers, commitHistoryCheckpoint, showFeedback]
  );

  const handleRestoreRevision = useCallback(
    (revision: NoteRevision, reconstructedPayload: string) => {
      clearHistoryTimers();
      const current = activeNoteRef.current;
      const currentSerialized = getSerializedNotePayload(current);

      // Save the current draft first so even restoring is 100% reversible in History
      if (revisionsRef.current[0]?.snapshot !== currentSerialized.payload) {
        commitHistoryCheckpoint(current.id, currentSerialized.payload, {
          kind: 'auto',
          format: currentSerialized.format,
        });
      }

      let restoredDocJson: JSONContent | undefined;
      let restoredMarkdown = reconstructedPayload;
      let restoredFormat: RevisionFormat = revision.format ?? 'markdown';

      if (
        restoredFormat === 'json' ||
        reconstructedPayload.trimStart().startsWith('{"type":"doc"')
      ) {
        try {
          const parsed: unknown = JSON.parse(reconstructedPayload);
          if (isValidProseMirrorDoc(parsed)) {
            restoredDocJson = sanitizeProseMirrorDoc(parsed);
            restoredMarkdown = docJsonToReadableText(restoredDocJson);
            restoredFormat = 'json';
          }
        } catch {
          // Fall back to Markdown restore below
        }
      }

      if (!restoredDocJson) {
        const editor = editorInstanceRef.current;
        restoredDocJson = editor
          ? parseHtmlWithEditorSchema(editor, markdownToHtml(reconstructedPayload))
          : EMPTY_PROSEMIRROR_DOC;
        restoredMarkdown = reconstructedPayload;
        restoredFormat = 'json';
      }

      const restoredPayload = JSON.stringify(restoredDocJson);
      commitHistoryCheckpoint(current.id, restoredPayload, {
        kind: 'restore',
        format: restoredFormat,
        label: t('history.restoredLabel', { seq: revision.seq }),
      });

      const updatedNote: NoteRecord = {
        ...current,
        docJson: restoredDocJson,
        markdown: restoredMarkdown,
        title: deriveTitleFromDocJson(restoredDocJson),
        updatedAt: Date.now(),
      };
      setNotes((prev) =>
        prev
          .map((n) => (n.id === current.id ? updatedNote : n))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );
      void saveNote(updatedNote);
      setHistoryOpen(false);
      showFeedback(t('history.feedbackRestored', { seq: revision.seq }));
    },
    [clearHistoryTimers, commitHistoryCheckpoint, showFeedback]
  );

  const handleCopyRevisionText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showFeedback(t('history.feedbackCopied'));
      } catch {
        showFeedback('Could not access clipboard');
      }
    },
    [showFeedback]
  );

  const handleCreateNote = useCallback(() => {
    flushActiveNoteCheckpoint();
    const fresh = createNoteRecord('');
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    void saveNote(fresh);
    showFeedback(t('notes.feedbackCreated'));
    window.setTimeout(() => editorFocusRef.current?.(), 40);
  }, [flushActiveNoteCheckpoint, showFeedback]);

  const handleDeleteNote = useCallback(
    (id: string) => {
      if (id === activeNoteId) {
        clearHistoryTimers();
      }
      void deleteNoteFromDb(id);
      setNotes((prev) => {
        const remaining = prev.filter((n) => n.id !== id);
        if (remaining.length === 0) {
          const fresh = createNoteRecord('');
          void saveNote(fresh);
          setActiveNoteId(fresh.id);
          return [fresh];
        }
        if (id === activeNoteId) {
          setActiveNoteId(remaining[0].id);
        }
        return remaining;
      });
      showFeedback(t('notes.feedbackDeleted'));
    },
    [activeNoteId, clearHistoryTimers, showFeedback]
  );

  const handleExportHtmlNote = useCallback(() => {
    setExportMenuOpen(false);
    const docJson =
      activeNote.docJson ??
      (editorInstanceRef.current
        ? editorInstanceRef.current.getJSON()
        : EMPTY_PROSEMIRROR_DOC);
    const html = buildPortableHtmlDocument({
      title: activeNote.title,
      docJson,
      resolveAssetDataUrl: getStoredAssetDataUrl,
    });
    const filename = `${slugifyFilename(activeNote.title)}.html`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    showFeedback(t('notes.feedbackExportedHtml', { filename }));
  }, [activeNote, showFeedback]);

  const handleExportMarkdownNote = useCallback(() => {
    setExportMenuOpen(false);
    const liveMarkdown = editorInstanceRef.current
      ? prosemirrorToMarkdown(editorInstanceRef.current.state.doc, 'asset-ref')
      : activeNote.markdown;
    const payload = buildNoteExportPayload(
      activeNote.title,
      liveMarkdown,
      getStoredAssetDataUrl
    );
    const blobBytes = new Uint8Array(payload.data);
    const blob = new Blob([blobBytes], { type: payload.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = payload.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);

    if (payload.isBundle) {
      showFeedback(
        t('notes.feedbackExportedZip', {
          filename: payload.filename,
          count: payload.assetCount,
        })
      );
    } else {
      showFeedback(
        t('notes.feedbackExportedMd', { filename: payload.filename })
      );
    }
  }, [activeNote, showFeedback]);

  const handleImportFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const lowerName = file.name.toLowerCase();
        const editor = editorInstanceRef.current;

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

          flushActiveNoteCheckpoint();
          const newNote = createNoteRecordFromJson(
            importedDoc,
            undefined,
            parsed.title
          );
          await saveNote(newNote);
          setNotes((prev) => [newNote, ...prev]);
          setActiveNoteId(newNote.id);
          showFeedback(
            parsed.checksumMismatch
              ? t('notes.feedbackImportedEditedHtml', { title: newNote.title })
              : t('notes.feedbackImported', { title: newNote.title })
          );
          return;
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

        flushActiveNoteCheckpoint();
        const importedDoc = editor
          ? parseHtmlWithEditorSchema(editor, markdownToHtml(importedMarkdown))
          : undefined;
        const newNote = importedDoc
          ? createNoteRecordFromJson(
              importedDoc,
              importedMarkdown,
              deriveNoteTitle(importedMarkdown)
            )
          : createNoteRecord(importedMarkdown);
        await saveNote(newNote);
        setNotes((prev) => [newNote, ...prev]);
        setActiveNoteId(newNote.id);
        showFeedback(t('notes.feedbackImported', { title: newNote.title }));
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : 'Unsupported file format';
        showFeedback(t('notes.feedbackImportFailed', { reason }));
      }
    },
    [flushActiveNoteCheckpoint, showFeedback]
  );

  const persistThemePrefs = useCallback((next: ThemePreferences) => {
    setThemePrefs(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep active theme in memory if local storage is unavailable
    }
  }, []);

  const handleResetTheme = useCallback(() => {
    persistThemePrefs(getDefaultThemePreferences());
    showFeedback(t('appearance.feedbackReset'));
  }, [persistThemePrefs, showFeedback]);

  const handleImportThemeCss = useCallback(
    (cssText: string) => {
      persistThemePrefs({ ...themePrefs, customCss: cssText });
      showFeedback(t('appearance.feedbackImported'));
    },
    [persistThemePrefs, showFeedback, themePrefs]
  );

  const handleExportThemeCss = useCallback(() => {
    const cssFile = buildExportableThemeFile(themePrefs);
    const blob = new Blob([cssFile], { type: 'text/css;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'folio-theme.css';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showFeedback(t('appearance.feedbackExported'));
  }, [showFeedback, themePrefs]);

  const persistToolbarPrefs = useCallback((next: ToolbarPreferences) => {
    setToolbarPrefs(next);
    try {
      localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep active preferences in memory if storage is unavailable
    }
  }, []);

  const handleToggleToolbarItem = useCallback(
    (id: ToolbarItemId) => {
      persistToolbarPrefs({ ...toolbarPrefs, [id]: !toolbarPrefs[id] });
    },
    [persistToolbarPrefs, toolbarPrefs]
  );

  const handleApplyToolbarPreset = useCallback(
    (preset: ToolbarPresetId) => {
      persistToolbarPrefs(applyToolbarPreset(preset));
      const presetLabelKey =
        preset === 'minimal'
          ? 'customizer.presetMinimal'
          : preset === 'markdown'
            ? 'customizer.presetMarkdown'
            : 'customizer.presetAll';
      showFeedback(
        t('customizer.feedbackPreset', { preset: t(presetLabelKey) })
      );
    },
    [persistToolbarPrefs, showFeedback]
  );

  const handleResetToolbarPrefs = useCallback(() => {
    persistToolbarPrefs(getDefaultToolbarPreferences());
    showFeedback(t('customizer.feedbackReset'));
  }, [persistToolbarPrefs, showFeedback]);

  const metrics = useMemo(() => {
    if (activeNote.docJson) {
      const readable = docJsonToReadableText(activeNote.docJson);
      const words = countMultilingualWords(readable);
      const readMinutes = Math.max(1, Math.ceil(words / 220));
      const imageCount = countImagesInDocJson(activeNote.docJson);
      return { words, readMinutes, imageCount };
    }
    const md = activeNote.markdown;
    const plain = md
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#*_~`>\-\[\]()]/g, ' ')
      .trim();
    const words = countMultilingualWords(plain);
    const readMinutes = Math.max(1, Math.ceil(words / 220));
    const imageCount = (md.match(/!\[[^\]]*\]\([^)]+\)/g) ?? []).length;
    return { words, readMinutes, imageCount };
  }, [activeNote.docJson, activeNote.markdown]);

  const currentSerialized = useMemo(
    () => getSerializedNotePayload(activeNote),
    [activeNote]
  );

  return (
    <div className="folio-canvas flex min-h-screen flex-col transition-colors duration-150">
      {/* Hidden file picker for Open (.html / .md / .zip) */}
      <input
        ref={importInputRef}
        type="file"
        accept=".html,.htm,.md,.markdown,.txt,.zip,text/html,text/markdown,application/zip"
        onChange={handleImportFileChange}
        className="hidden"
      />

      {/* WCAG 2.2 Skip to Editor Link */}
      <a
        href="#folio-editor-region"
        onClick={(e) => {
          e.preventDefault();
          editorFocusRef.current?.();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:start-3 focus:z-50 focus:rounded-lg focus:bg-[#2563EB] focus:px-4 focus:py-2 focus:text-xs focus:font-medium focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-white"
      >
        Skip to editor
      </a>

      {/* Top Bar — Strict 3-Zone Editorial Header */}
      <header className="border-b border-[#E6E9EF] bg-[#FFFFFF] dark:border-[#1E222D] dark:bg-[#13161C]">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display shrink-0 text-xl font-semibold tracking-tight whitespace-nowrap text-[#0E1015] dark:text-[#F8FAFC]"
          >
            Folio
          </a>

          {/* Zone 2: Clean single-line document actions */}
          <nav
            aria-label="Document actions"
            className="hidden items-center gap-6 text-sm font-medium text-[#525866] md:flex dark:text-[#9CA5B8]"
          >
            <button
              type="button"
              onClick={() => setNotesDrawerOpen(true)}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white"
            >
              {t('notes.navLabel')}
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white"
            >
              {t('notes.openNavLabel')}
            </button>
            <button
              type="button"
              onClick={handleOpenHistory}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white"
            >
              {t('history.navLabel')}
            </button>
            <button
              type="button"
              onClick={() => setAppearanceOpen(true)}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white"
            >
              {t('appearance.navLabel')}
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="shrink-0 whitespace-nowrap transition-colors hover:text-[#111318] dark:hover:text-white"
            >
              Shortcuts
            </button>
          </nav>

          {/* Zone 3: Optional Install PWA action + primary Export action */}
          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton
              onInstalled={() => showFeedback(t('pwa.installedFeedback'))}
            />
            <div ref={exportMenuRef} className="relative flex items-center">
              <button
                type="button"
                onClick={handleExportHtmlNote}
                className="shrink-0 rounded-s-lg bg-[#2563EB] ps-3.5 pe-2.5 py-2 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                {t('notes.exportAction')}
              </button>
              <button
                type="button"
                aria-label="More export formats"
                aria-haspopup="menu"
                aria-expanded={exportMenuOpen}
                onClick={() => setExportMenuOpen((o) => !o)}
                className="flex h-[32px] w-7 shrink-0 items-center justify-center rounded-e-lg border-s border-white/20 bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {exportMenuOpen && (
                <div
                  role="menu"
                  aria-label="Export options"
                  className="absolute top-10 end-0 z-50 w-64 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1.5 shadow-[0_14px_32px_-6px_rgba(15,23,42,0.18)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_14px_36px_-6px_rgba(0,0,0,0.65)]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportHtmlNote}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start transition-colors hover:bg-[#F3F5F8] dark:hover:bg-[#232834]"
                  >
                    <FileCode2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[#111318] dark:text-[#F4F6FA]">
                        {t('notes.exportHtmlLabel')}
                      </span>
                      <span className="block text-[11px] text-[#6B7280] dark:text-[#8E98AB]">
                        {t('notes.exportHtmlHint')}
                      </span>
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleExportMarkdownNote}
                    className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-start transition-colors hover:bg-[#F3F5F8] dark:hover:bg-[#232834]"
                  >
                    <FileText
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#9CA5B8]"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block text-xs font-medium text-[#111318] dark:text-[#F4F6FA]">
                        {t('notes.exportMarkdownLabel')}
                      </span>
                      <span className="block text-[11px] text-[#6B7280] dark:text-[#8E98AB]">
                        {t('notes.exportMarkdownHint')}
                      </span>
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Reusable Embeddable Writing Studio (ProseMirror JSON as Source of Truth) */}
      <FolioEditor
        documentKey={activeNote.id}
        jsonValue={activeNote.docJson ?? EMPTY_PROSEMIRROR_DOC}
        onJsonChange={handleNoteJsonChange}
        onEditorReady={handleEditorReady}
        toolbarPrefs={toolbarPrefs}
        onOpenCustomizeToolbar={() => setCustomizeToolbarOpen(true)}
        onFeedback={showFeedback}
        focusRef={editorFocusRef}
      />

      {/* Quiet Editorial Footer — Clean Unboxed Metadata + Screen-Reader Live Region */}
      <footer className="folio-canvas border-t border-[#ECEFF4] py-3.5 dark:border-[#1B1F29]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#6B7280] sm:px-6 dark:text-[#848E9F]">
          <div
            role="status"
            aria-live="polite"
            aria-atomic="true"
            className="min-h-[1rem]"
          >
            {feedback ? (
              <span className="font-medium text-[#2563EB] dark:text-[#60A5FA]">
                {feedback}
              </span>
            ) : (
              <span>
                Paste screenshots anywhere · Hover start edge or press Alt+↑/↓ to reorder blocks
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <span>{metrics.words} words</span>
            <span aria-hidden="true">·</span>
            <span>
              {metrics.imageCount}{' '}
              {metrics.imageCount === 1 ? 'image' : 'images'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{metrics.readMinutes} min read</span>
            <span className="md:hidden" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => setNotesDrawerOpen(true)}
              className="underline decoration-[#CBD2DE] underline-offset-2 md:hidden"
            >
              {t('notes.navLabel')}
            </button>
            <span className="md:hidden" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={handleOpenHistory}
              className="underline decoration-[#CBD2DE] underline-offset-2 md:hidden"
            >
              {t('history.navLabel')}
            </button>
            <span className="md:hidden" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => setAppearanceOpen(true)}
              className="underline decoration-[#CBD2DE] underline-offset-2 md:hidden"
            >
              {t('appearance.navLabel')}
            </button>
            <span className="md:hidden" aria-hidden="true">
              ·
            </span>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="underline decoration-[#CBD2DE] underline-offset-2 md:hidden"
            >
              Shortcuts
            </button>
          </div>
        </div>
      </footer>

      {/* Multi-Note Local Library Drawer */}
      <NotesDrawer
        open={notesDrawerOpen}
        notes={notes}
        activeNoteId={activeNote.id}
        onSelectNote={handleSelectNote}
        onCreateNote={handleCreateNote}
        onDeleteNote={handleDeleteNote}
        onTriggerImport={() => importInputRef.current?.click()}
        onClose={() => setNotesDrawerOpen(false)}
      />

      {/* Reverse-Delta Version History Drawer */}
      <VersionHistoryDrawer
        open={historyOpen}
        noteTitle={activeNote.title}
        currentPayload={currentSerialized.payload}
        currentFormat={currentSerialized.format}
        revisions={revisions}
        hasUncheckpointedChanges={
          revisions.length > 0 &&
          revisions[0].snapshot !== currentSerialized.payload
        }
        onSaveSnapshot={handleSaveSnapshot}
        onRestoreRevision={handleRestoreRevision}
        onCopyText={(text) => void handleCopyRevisionText(text)}
        onClose={() => setHistoryOpen(false)}
      />

      {/* Shortcuts & Drag Reference Modal */}
      <ShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      {/* Toolbar Customization Modal */}
      <CustomizeToolbarModal
        open={customizeToolbarOpen}
        prefs={toolbarPrefs}
        onToggleItem={handleToggleToolbarItem}
        onApplyPreset={handleApplyToolbarPreset}
        onReset={handleResetToolbarPrefs}
        onClose={() => setCustomizeToolbarOpen(false)}
      />

      {/* Appearance & Custom CSS Scheme Modal */}
      <AppearanceModal
        open={appearanceOpen}
        prefs={themePrefs}
        cssWarnings={themeCssResult.warnings}
        onChange={persistThemePrefs}
        onExportCss={handleExportThemeCss}
        onImportCss={handleImportThemeCss}
        onReset={handleResetTheme}
        onClose={() => setAppearanceOpen(false)}
      />
      {/* Quiet offline notice (hidden while online) */}
      <OfflineIndicator />
    </div>
  );
}
