import React, { useMemo, useRef, useState } from 'react';
import { FilePlus2, FolderOpen, Search, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '../folio-editor';
import { t } from '../i18n/messages';
import { docJsonToReadableText } from '../storage/htmlDocument';
import type { NoteRecord } from '../storage/noteStore';

interface NotesDrawerProps {
  open: boolean;
  notes: NoteRecord[];
  activeNoteId: string;
  onSelectNote: (id: string) => void;
  onCreateNote: () => void;
  onDeleteNote: (id: string) => void;
  onTriggerImport: () => void;
  onClose: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export const NotesDrawer: React.FC<NotesDrawerProps> = ({
  open,
  notes,
  activeNoteId,
  onSelectNote,
  onCreateNote,
  onDeleteNote,
  onTriggerImport,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const newBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, newBtnRef);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return notes;
    return notes.filter(
      (n) =>
        n.title.toLowerCase().includes(q) ||
        docJsonToReadableText(n.docJson).toLowerCase().includes(q)
    );
  }, [notes, query]);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="notes-drawer-title"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex justify-start bg-black/25 backdrop-blur-[2px] dark:bg-black/55"
    >
      <div className="flex h-full w-full max-w-xs flex-col border-e border-[#E2E6EE] bg-[#FFFFFF] shadow-2xl dark:border-[#242A36] dark:bg-[#14171E]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EEF0F5] px-4 py-3.5 dark:border-[#222733]">
          <h2
            id="notes-drawer-title"
            className="font-display text-base font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]"
          >
            {t('notes.drawerTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('notes.closeDrawer')}
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Actions + Search */}
        <div className="space-y-2.5 border-b border-[#EEF0F5] p-3.5 dark:border-[#222733]">
          <div className="grid grid-cols-2 gap-2">
            <button
              ref={newBtnRef}
              type="button"
              onClick={() => {
                onCreateNote();
                onClose();
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              <FilePlus2 className="h-3.5 w-3.5" />
              <span>{t('notes.newNote')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onTriggerImport();
              }}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EE] px-3 py-2 text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:border-[#2C3342] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>{t('notes.openNavLabel')}</span>
            </button>
          </div>

          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 start-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8A93A4]"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('notes.searchPlaceholder')}
              aria-label={t('notes.searchPlaceholder')}
              className="w-full rounded-lg border border-[#E2E6EE] bg-[#F8F9FB] py-1.5 ps-8 pe-3 text-xs text-[#181B22] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none dark:border-[#262C39] dark:bg-[#101319] dark:text-[#E5E9F0] dark:placeholder:text-[#667085] dark:focus:border-[#60A5FA]"
            />
          </div>
        </div>

        {/* Note List */}
        <div className="flex-1 overflow-y-auto p-2">
          {filteredNotes.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#6B7280] dark:text-[#8E98AB]">
              {t('notes.emptySearch')}
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredNotes.map((note) => {
                const isActive = note.id === activeNoteId;
                return (
                  <li key={note.id} className="group relative flex items-center">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectNote(note.id);
                        onClose();
                      }}
                      aria-current={isActive ? 'page' : undefined}
                      className={`flex min-w-0 flex-1 flex-col rounded-lg px-3 py-2.5 pe-9 text-start transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                        isActive
                          ? 'bg-[#EFF4FF] text-[#111318] dark:bg-[#1C2840] dark:text-[#F8FAFC]'
                          : 'text-[#2E3440] hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#1D222D]'
                      }`}
                    >
                      <span className="truncate text-xs font-medium">
                        {note.title}
                      </span>
                      <span className="mt-0.5 text-[11px] text-[#7A8291] dark:text-[#848E9F]">
                        {formatRelativeTime(note.updatedAt)}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNote(note.id);
                      }}
                      aria-label={t('notes.deleteNote', { title: note.title })}
                      className="absolute end-1.5 flex h-7 w-7 items-center justify-center rounded-md text-[#8A93A4] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[#FEF2F2] hover:text-[#DC2626] focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:hover:bg-[#2D1A1D] dark:hover:text-[#F87171]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-[#EEF0F5] px-4 py-2.5 text-[11px] text-[#7A8291] dark:border-[#222733] dark:text-[#848E9F]">
          {t('notes.storageHint')}
        </div>
      </div>
    </div>
  );
};
