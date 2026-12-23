import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import {
  drainLegacyLocalStorageAssets,
  hydrateAssetCache,
  setAssetPersistenceHandler,
} from '../folio-editor';
import { deriveTitleFromDocJson } from '../storage/htmlDocument';
import {
  type NoteRecord,
  WELCOME_NOTE_JSON,
  createNoteRecord,
  deleteNote as deleteNoteFromDb,
  listNotes,
  loadAllAssets,
  saveAsset,
  saveNote,
} from '../storage/noteStore';

const ACTIVE_NOTE_ID_KEY = 'folio_active_note_id_v1';

export function useNotesLibrary() {
  const [notes, setNotes] = useState<NoteRecord[]>(() => [
    createNoteRecord(WELCOME_NOTE_JSON),
  ]);
  const [activeNoteId, setActiveNoteId] = useState<string>(() => notes[0].id);
  const [libraryReady, setLibraryReady] = useState(false);

  const saveTimerRef = useRef<number | null>(null);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? notes[0],
    [activeNoteId, notes]
  );
  const activeNoteRef = useRef<NoteRecord>(activeNote);
  activeNoteRef.current = activeNote;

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
        const firstNote = createNoteRecord(WELCOME_NOTE_JSON);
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
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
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

  const updateActiveNoteDoc = useCallback(
    (nextJson: JSONContent, options?: { immediate?: boolean }) => {
      const current = activeNoteRef.current;
      const targetId = current.id;
      const updatedNote: NoteRecord = {
        ...current,
        docJson: nextJson,
        title: deriveTitleFromDocJson(nextJson),
        updatedAt: Date.now(),
      };

      setNotes((prev) =>
        prev
          .map((n) => (n.id === targetId ? updatedNote : n))
          .sort((a, b) => b.updatedAt - a.updatedAt)
      );

      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }

      if (options?.immediate) {
        void saveNote(updatedNote);
      } else {
        saveTimerRef.current = window.setTimeout(() => {
          void saveNote(updatedNote);
        }, 180);
      }
    },
    []
  );

  const createNewNote = useCallback((): NoteRecord => {
    const fresh = createNoteRecord();
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    void saveNote(fresh);
    return fresh;
  }, []);

  const addImportedNote = useCallback(async (note: NoteRecord) => {
    await saveNote(note);
    setNotes((prev) => [note, ...prev]);
    setActiveNoteId(note.id);
  }, []);

  const deleteNoteById = useCallback(
    (id: string) => {
      void deleteNoteFromDb(id);
      setNotes((prev) => {
        const remaining = prev.filter((n) => n.id !== id);
        if (remaining.length === 0) {
          const fresh = createNoteRecord();
          void saveNote(fresh);
          setActiveNoteId(fresh.id);
          return [fresh];
        }
        if (id === activeNoteId) {
          setActiveNoteId(remaining[0].id);
        }
        return remaining;
      });
    },
    [activeNoteId]
  );

  return {
    notes,
    activeNote,
    activeNoteRef,
    activeNoteId,
    libraryReady,
    selectNote: setActiveNoteId,
    updateActiveNoteDoc,
    createNewNote,
    addImportedNote,
    deleteNoteById,
  };
}
