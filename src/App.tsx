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
import { FolioEditor, countMultilingualWords } from './folio-editor';
import { useAppPreferences } from './hooks/useAppPreferences';
import { useNotesLibrary } from './hooks/useNotesLibrary';
import { useVersionHistory } from './hooks/useVersionHistory';
import { t } from './i18n/messages';
import {
  countImagesInDocJson,
  docJsonToReadableText,
} from './storage/htmlDocument';
import {
  exportNoteAsHtml,
  exportNoteAsMarkdown,
  importNoteFromFile,
} from './storage/noteTransfer';

export default function App() {
  const [notesDrawerOpen, setNotesDrawerOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [customizeToolbarOpen, setCustomizeToolbarOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  const [feedback, setFeedback] = useState<string | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);
  const editorFocusRef = useRef<(() => void) | null>(null);
  const editorInstanceRef = useRef<Editor | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  const showFeedback = useCallback((message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 2800);
  }, []);

  const handleEditorReady = useCallback((instance: Editor | null) => {
    editorInstanceRef.current = instance;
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

  const {
    themePrefs,
    toolbarPrefs,
    themeCssResult,
    persistThemePrefs,
    handleResetTheme,
    handleImportThemeCss,
    handleExportThemeCss,
    handleToggleToolbarItem,
    handleApplyToolbarPreset,
    handleResetToolbarPrefs,
  } = useAppPreferences(showFeedback);

  const {
    notes,
    activeNote,
    activeNoteRef,
    activeNoteId,
    libraryReady,
    selectNote,
    updateActiveNoteDoc,
    createNewNote,
    addImportedNote,
    deleteNoteById,
  } = useNotesLibrary();

  const handleApplyRestoredDoc = useCallback(
    (restoredDocJson: JSONContent) => {
      updateActiveNoteDoc(restoredDocJson, { immediate: true });
    },
    [updateActiveNoteDoc]
  );

  const {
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
  } = useVersionHistory({
    activeNote,
    activeNoteRef,
    libraryReady,
    editorInstanceRef,
    onApplyRestoredDoc: handleApplyRestoredDoc,
    onFeedback: showFeedback,
  });

  const handleNoteJsonChange = useCallback(
    (nextJson: JSONContent) => {
      updateActiveNoteDoc(nextJson);
      scheduleHistoryCheckpoint();
    },
    [scheduleHistoryCheckpoint, updateActiveNoteDoc]
  );

  const handleSelectNote = useCallback(
    (nextId: string) => {
      if (nextId !== activeNoteRef.current.id) {
        flushActiveNoteCheckpoint();
      }
      selectNote(nextId);
    },
    [activeNoteRef, flushActiveNoteCheckpoint, selectNote]
  );

  const handleCreateNote = useCallback(() => {
    flushActiveNoteCheckpoint();
    createNewNote();
    showFeedback(t('notes.feedbackCreated'));
    window.setTimeout(() => editorFocusRef.current?.(), 40);
  }, [createNewNote, flushActiveNoteCheckpoint, showFeedback]);

  const handleDeleteNote = useCallback(
    (id: string) => {
      if (id === activeNoteId) {
        clearHistoryTimers();
      }
      deleteNoteById(id);
      showFeedback(t('notes.feedbackDeleted'));
    },
    [activeNoteId, clearHistoryTimers, deleteNoteById, showFeedback]
  );

  const handleExportHtmlNote = useCallback(() => {
    setExportMenuOpen(false);
    showFeedback(exportNoteAsHtml(activeNote));
  }, [activeNote, showFeedback]);

  const handleExportMarkdownNote = useCallback(() => {
    setExportMenuOpen(false);
    showFeedback(exportNoteAsMarkdown(activeNote, editorInstanceRef.current));
  }, [activeNote, showFeedback]);

  const handleImportFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const { note, feedbackMessage } = await importNoteFromFile(
          file,
          editorInstanceRef.current
        );
        flushActiveNoteCheckpoint();
        await addImportedNote(note);
        showFeedback(feedbackMessage);
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : 'Unsupported file format';
        showFeedback(t('notes.feedbackImportFailed', { reason }));
      }
    },
    [addImportedNote, flushActiveNoteCheckpoint, showFeedback]
  );

  const metrics = useMemo(() => {
    const readable = docJsonToReadableText(activeNote.docJson);
    const words = countMultilingualWords(readable);
    const readMinutes = Math.max(1, Math.ceil(words / 220));
    const imageCount = countImagesInDocJson(activeNote.docJson);
    return { words, readMinutes, imageCount };
  }, [activeNote.docJson]);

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
        jsonValue={activeNote.docJson}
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
        currentPayload={currentPayload}
        revisions={revisions}
        hasUncheckpointedChanges={hasUncheckpointedChanges}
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
