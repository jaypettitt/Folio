import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { JSONContent } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import {
  markdownToHtml,
  parseHtmlWithEditorSchema,
} from '../folio-editor';
import { t } from '../i18n/messages';
import {
  EMPTY_PROSEMIRROR_DOC,
  isValidProseMirrorDoc,
  sanitizeProseMirrorDoc,
} from '../storage/htmlDocument';
import {
  type NoteRecord,
  commitRevisionBatch,
  listRevisions,
} from '../storage/noteStore';
import {
  type NoteRevision,
  type RevisionKind,
  appendRevision,
} from '../storage/versionHistory';

const HISTORY_IDLE_MS = 25_000;
const HISTORY_MAX_WAIT_MS = 120_000;

interface UseVersionHistoryOptions {
  activeNote: NoteRecord;
  activeNoteRef: MutableRefObject<NoteRecord>;
  libraryReady: boolean;
  editorInstanceRef: MutableRefObject<Editor | null>;
  onApplyRestoredDoc: (restoredDocJson: JSONContent) => void;
  onFeedback: (message: string) => void;
}

export function useVersionHistory({
  activeNote,
  activeNoteRef,
  libraryReady,
  editorInstanceRef,
  onApplyRestoredDoc,
  onFeedback,
}: UseVersionHistoryOptions) {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revisions, setRevisions] = useState<NoteRevision[]>([]);

  const historyIdleTimerRef = useRef<number | null>(null);
  const historyMaxTimerRef = useRef<number | null>(null);
  const revisionsRef = useRef<NoteRevision[]>([]);
  revisionsRef.current = revisions;
  const revisionsNoteIdRef = useRef<string | null>(null);
  const baselinePayloadRef = useRef<string | null>(null);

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
      options: { kind: RevisionKind; label?: string }
    ): NoteRevision | null => {
      if (revisionsNoteIdRef.current !== noteId) return null;

      let working = revisionsRef.current;
      const batchToSave = new Map<string, NoteRevision>();
      const allPruned: string[] = [];
      const now = Date.now();

      if (
        working.length === 0 &&
        baselinePayloadRef.current !== null &&
        baselinePayloadRef.current !== payload
      ) {
        const baselineResult = appendRevision(
          working,
          noteId,
          baselinePayloadRef.current,
          {
            kind: 'auto',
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
    commitHistoryCheckpoint(current.id, JSON.stringify(current.docJson), {
      kind: 'auto',
    });
  }, [activeNoteRef, clearHistoryTimers, commitHistoryCheckpoint]);

  // Load persisted reverse-delta revisions whenever the active note changes
  useEffect(() => {
    if (!libraryReady || !activeNote.id) return;
    let cancelled = false;
    const noteId = activeNote.id;
    const initialPayload = JSON.stringify(activeNote.docJson);

    revisionsNoteIdRef.current = null;
    setRevisions([]);

    void listRevisions(noteId).then((loaded) => {
      if (cancelled) return;
      revisionsNoteIdRef.current = noteId;
      baselinePayloadRef.current = loaded.length === 0 ? initialPayload : null;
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

  const handleOpenHistory = useCallback(() => {
    const current = activeNoteRef.current;
    const currentPayload = JSON.stringify(current.docJson);
    if (
      revisionsNoteIdRef.current === current.id &&
      revisionsRef.current.length === 0 &&
      baselinePayloadRef.current !== null &&
      baselinePayloadRef.current !== currentPayload
    ) {
      const seeded = appendRevision([], current.id, baselinePayloadRef.current, {
        kind: 'auto',
        label: t('history.initialLabel'),
        now: current.createdAt || Date.now() - 1000,
      });
      revisionsRef.current = seeded.revisions;
      setRevisions(seeded.revisions);
      void commitRevisionBatch(seeded.toSave, seeded.prunedIds);
    }
    setHistoryOpen(true);
  }, [activeNoteRef]);

  const handleSaveSnapshot = useCallback(
    (label?: string) => {
      clearHistoryTimers();
      const current = activeNoteRef.current;
      const saved = commitHistoryCheckpoint(
        current.id,
        JSON.stringify(current.docJson),
        { kind: 'manual', label }
      );
      if (saved) {
        onFeedback(t('history.feedbackSnapshotSaved'));
      }
    },
    [activeNoteRef, clearHistoryTimers, commitHistoryCheckpoint, onFeedback]
  );

  const handleRestoreRevision = useCallback(
    (revision: NoteRevision, reconstructedPayload: string) => {
      clearHistoryTimers();
      const current = activeNoteRef.current;
      const currentPayload = JSON.stringify(current.docJson);

      // Save the current draft first so even restoring is 100% reversible in History
      if (revisionsRef.current[0]?.snapshot !== currentPayload) {
        commitHistoryCheckpoint(current.id, currentPayload, { kind: 'auto' });
      }

      let restoredDocJson: JSONContent = EMPTY_PROSEMIRROR_DOC;
      try {
        const parsed: unknown = JSON.parse(reconstructedPayload);
        if (isValidProseMirrorDoc(parsed)) {
          restoredDocJson = sanitizeProseMirrorDoc(parsed);
        }
      } catch {
        const editor = editorInstanceRef.current;
        if (editor) {
          restoredDocJson = parseHtmlWithEditorSchema(
            editor,
            markdownToHtml(reconstructedPayload)
          );
        }
      }

      const restoredPayload = JSON.stringify(restoredDocJson);
      commitHistoryCheckpoint(current.id, restoredPayload, {
        kind: 'restore',
        label: t('history.restoredLabel', { seq: revision.seq }),
      });

      onApplyRestoredDoc(restoredDocJson);
      setHistoryOpen(false);
      onFeedback(t('history.feedbackRestored', { seq: revision.seq }));
    },
    [
      activeNoteRef,
      clearHistoryTimers,
      commitHistoryCheckpoint,
      editorInstanceRef,
      onApplyRestoredDoc,
      onFeedback,
    ]
  );

  const handleCopyRevisionText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        onFeedback(t('history.feedbackCopied'));
      } catch {
        onFeedback('Could not access clipboard');
      }
    },
    [onFeedback]
  );

  const currentPayload = useMemo(
    () => JSON.stringify(activeNote.docJson),
    [activeNote.docJson]
  );

  const hasUncheckpointedChanges =
    revisions.length > 0 && revisions[0].snapshot !== currentPayload;

  return {
    historyOpen,
    setHistoryOpen,
    revisions,
    currentPayload,
    hasUncheckpointedChanges,
    clearHistoryTimers,
    flushActiveNoteCheckpoint,
    scheduleHistoryCheckpoint,
    handleOpenHistory,
    handleSaveSnapshot,
    handleRestoreRevision,
    handleCopyRevisionText,
  };
}
