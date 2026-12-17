import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Copy,
  History,
  RotateCcw,
  X,
} from 'lucide-react';
import { useDialogFocus } from '../folio-editor';
import { t } from '../i18n/messages';
import {
  type NoteRevision,
  type RevisionFormat,
  computeLineDiff,
  extractReadableTextFromPayload,
  reconstructRevisionText,
} from '../storage/versionHistory';

interface VersionHistoryDrawerProps {
  open: boolean;
  noteTitle: string;
  currentPayload: string;
  currentFormat?: RevisionFormat;
  revisions: NoteRevision[];
  hasUncheckpointedChanges: boolean;
  onSaveSnapshot: (label?: string) => void;
  onRestoreRevision: (
    revision: NoteRevision,
    reconstructedPayload: string
  ) => void;
  onCopyText: (text: string) => void;
  onClose: () => void;
}

function formatRevisionTime(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '';
  }
}

export const VersionHistoryDrawer: React.FC<VersionHistoryDrawerProps> = ({
  open,
  noteTitle,
  currentPayload,
  currentFormat = 'json',
  revisions,
  hasUncheckpointedChanges,
  onSaveSnapshot,
  onRestoreRevision,
  onCopyText,
  onClose,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewTab, setViewTab] = useState<'diff' | 'preview'>('diff');
  const [snapshotLabel, setSnapshotLabel] = useState('');

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, closeButtonRef);

  // Select the most relevant revision automatically whenever the drawer opens or list updates
  useEffect(() => {
    if (!open) return;
    if (revisions.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !revisions.some((r) => r.id === selectedId)) {
      // If there are >= 2 revisions and the latest matches currentPayload, select the previous one
      // so the diff pane immediately shows meaningful changes on open.
      const first = revisions[0];
      const second = revisions[1];
      if (
        !hasUncheckpointedChanges &&
        second &&
        first.snapshot === currentPayload
      ) {
        setSelectedId(second.id);
      } else {
        setSelectedId(first.id);
      }
    }
  }, [currentPayload, hasUncheckpointedChanges, open, revisions, selectedId]);

  const selectedRevision = useMemo(
    () => revisions.find((r) => r.id === selectedId) ?? revisions[0] ?? null,
    [revisions, selectedId]
  );

  const reconstructedPayload = useMemo(() => {
    if (!selectedRevision) return null;
    return reconstructRevisionText(revisions, selectedRevision.id);
  }, [revisions, selectedRevision]);

  const readableCurrent = useMemo(
    () => extractReadableTextFromPayload(currentPayload, currentFormat),
    [currentFormat, currentPayload]
  );

  const readableSelected = useMemo(() => {
    if (reconstructedPayload === null) return null;
    return extractReadableTextFromPayload(
      reconstructedPayload,
      selectedRevision?.format
    );
  }, [reconstructedPayload, selectedRevision?.format]);

  const matchesCurrent =
    reconstructedPayload !== null && reconstructedPayload === currentPayload;

  // Diff direction: readableCurrent -> readableSelected so green (+) shows what
  // restoring brings back and rose (-) shows what restoring removes.
  const diffLines = useMemo(() => {
    if (readableSelected === null) return [];
    return computeLineDiff(readableCurrent, readableSelected);
  }, [readableCurrent, readableSelected]);

  if (!open) return null;

  const subtitle =
    revisions.length === 0
      ? t('history.subtitleEmpty')
      : revisions.length === 1
        ? t('history.subtitleSingle')
        : t('history.subtitle', { count: revisions.length });

  const handleSubmitSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSnapshot(snapshotLabel.trim() || undefined);
    setSnapshotLabel('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#0E1015]/35 backdrop-blur-[2px] dark:bg-black/60"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="folio-history-title"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-3xl flex-col border-s border-[#E5E8EF] bg-[#FFFFFF] shadow-2xl focus:outline-none dark:border-[#242A37] dark:bg-[#13161C]"
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#ECEFF4] px-5 py-4 dark:border-[#1F2430]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History
                className="h-4 w-4 shrink-0 text-[#2563EB] dark:text-[#60A5FA]"
                aria-hidden="true"
              />
              <h2
                id="folio-history-title"
                className="font-display text-lg font-semibold text-[#0E1015] dark:text-[#F8FAFC]"
              >
                {t('history.title')}
              </h2>
            </div>
            <p className="mt-0.5 truncate text-xs text-[#6B7280] dark:text-[#8E98AB]">
              {noteTitle} · {subtitle}
            </p>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={t('history.close')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F3F5F8] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA5B8] dark:hover:bg-[#1F2430] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Manual Named Snapshot Bar */}
        <form
          onSubmit={handleSubmitSnapshot}
          className="flex items-center gap-2 border-b border-[#ECEFF4] bg-[#F9FAFC] px-5 py-3 dark:border-[#1F2430] dark:bg-[#101319]"
        >
          <input
            type="text"
            value={snapshotLabel}
            onChange={(e) => setSnapshotLabel(e.target.value)}
            maxLength={60}
            placeholder={t('history.snapshotPlaceholder')}
            aria-label={t('history.snapshotPlaceholder')}
            className="h-8 flex-1 rounded-md border border-[#E2E6EE] bg-[#FFFFFF] px-2.5 text-xs text-[#181B22] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:outline-none dark:border-[#262C39] dark:bg-[#161A22] dark:text-[#E7EAF0] dark:placeholder:text-[#646E82]"
          />
          <button
            type="submit"
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[#2563EB] px-3 text-xs font-medium whitespace-nowrap text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('history.saveSnapshot')}</span>
          </button>
        </form>

        {/* Two-Pane Body: Revision Timeline + Reconstructed Diff/Preview */}
        {revisions.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <History
              className="mb-3 h-7 w-7 text-[#9CA3AF] dark:text-[#5B6476]"
              aria-hidden="true"
            />
            <p className="max-w-sm text-sm leading-relaxed text-[#525866] dark:text-[#9CA5B8]">
              {t('history.emptyState')}
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 sm:grid-cols-[248px_1fr]">
            {/* Left Column: Revision List */}
            <aside
              aria-label={t('history.title')}
              className="max-h-56 overflow-y-auto border-b border-[#ECEFF4] p-2.5 sm:max-h-none sm:border-e sm:border-b-0 dark:border-[#1F2430]"
            >
              {hasUncheckpointedChanges && (
                <div className="mb-2 rounded-lg border border-dashed border-[#D1D7E3] bg-[#F8FAFC] px-3 py-2 text-xs text-[#525866] dark:border-[#2A3140] dark:bg-[#171B24] dark:text-[#9CA5B8]">
                  <span className="font-medium text-[#181B22] dark:text-[#E7EAF0]">
                    {t('history.currentDraft')}
                  </span>
                </div>
              )}

              <ul className="space-y-1">
                {revisions.map((rev, index) => {
                  const isSelected = selectedRevision?.id === rev.id;
                  const kindLabel =
                    rev.kind === 'manual'
                      ? t('history.kindManual')
                      : rev.kind === 'restore'
                        ? t('history.kindRestore')
                        : t('history.kindAuto');
                  const storageTag =
                    rev.snapshot !== undefined
                      ? t('history.storageKeyframe')
                      : t('history.storageDelta');

                  return (
                    <li key={rev.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(rev.id)}
                        aria-current={isSelected ? 'true' : undefined}
                        className={`w-full rounded-lg border px-3 py-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                          isSelected
                            ? 'border-[#BFDBFE] bg-[#EFF4FF] dark:border-[#2B426B] dark:bg-[#19263D]'
                            : 'border-transparent hover:bg-[#F5F7FA] dark:hover:bg-[#1A1F29]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-[#111318] dark:text-[#F1F5F9]">
                            {rev.label ?? `v${rev.seq} · ${kindLabel}`}
                          </span>
                          {index === 0 && !hasUncheckpointedChanges && (
                            <span className="shrink-0 text-[10px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
                              {t('history.latestBadge')}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex items-center justify-between gap-2 text-[11px] tabular-nums text-[#6B7280] dark:text-[#8E98AB]">
                          <span>{formatRevisionTime(rev.createdAt)}</span>
                          <span>
                            {rev.addedWords > 0 && (
                              <span className="text-[#15803D] dark:text-[#4ADE80]">
                                +{rev.addedWords}
                              </span>
                            )}
                            {rev.addedWords > 0 && rev.removedWords > 0 && ' '}
                            {rev.removedWords > 0 && (
                              <span className="text-[#BE123C] dark:text-[#FB7185]">
                                -{rev.removedWords}
                              </span>
                            )}
                            {rev.addedWords === 0 && rev.removedWords === 0 && (
                              <span>{t('history.wordCount', { count: rev.wordCount })}</span>
                            )}
                          </span>
                        </div>

                        <div className="mt-1 text-[10px] text-[#8A93A4] dark:text-[#6E788C]">
                          v{rev.seq} · {storageTag}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </aside>

            {/* Right Column: Diff / Preview & Restore Actions */}
            <div className="flex min-h-0 flex-col">
              {/* Sub-header with tab switcher + actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ECEFF4] px-4 py-2.5 dark:border-[#1F2430]">
                <div
                  role="tablist"
                  aria-label="Version inspection mode"
                  className="inline-flex rounded-lg border border-[#E2E6EE] bg-[#F7F8FA] p-0.5 dark:border-[#262C39] dark:bg-[#171B23]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewTab === 'diff'}
                    onClick={() => setViewTab('diff')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      viewTab === 'diff'
                        ? 'bg-[#FFFFFF] text-[#111318] shadow-xs dark:bg-[#232937] dark:text-[#F8FAFC]'
                        : 'text-[#6B7280] hover:text-[#111318] dark:text-[#9CA5B8] dark:hover:text-white'
                    }`}
                  >
                    {t('history.tabDiff')}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={viewTab === 'preview'}
                    onClick={() => setViewTab('preview')}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      viewTab === 'preview'
                        ? 'bg-[#FFFFFF] text-[#111318] shadow-xs dark:bg-[#232937] dark:text-[#F8FAFC]'
                        : 'text-[#6B7280] hover:text-[#111318] dark:text-[#9CA5B8] dark:hover:text-white'
                    }`}
                  >
                    {t('history.tabPreview')}
                  </button>
                </div>

                {selectedRevision &&
                  reconstructedPayload !== null &&
                  readableSelected !== null && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onCopyText(readableSelected)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#DCE1EA] px-2.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#F3F5F8] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:border-[#2B3240] dark:text-[#D5DBE6] dark:hover:bg-[#1F2430]"
                      >
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('history.copyAction')}</span>
                      </button>
                      <button
                        type="button"
                        disabled={matchesCurrent}
                        onClick={() =>
                          onRestoreRevision(
                            selectedRevision,
                            reconstructedPayload
                          )
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#2563EB] px-3 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('history.restoreAction')}</span>
                      </button>
                    </div>
                  )}
              </div>

              {/* Diff or Full-Text Reconstructed Content */}
              <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
                {readableSelected === null ? null : viewTab === 'diff' ? (
                  matchesCurrent ? (
                    <div className="rounded-lg border border-[#E5E8EF] bg-[#F8FAFC] px-4 py-3 text-xs text-[#525866] dark:border-[#242A37] dark:bg-[#171B24] dark:text-[#9CA5B8]">
                      {t('history.noDifferences')}
                    </div>
                  ) : (
                    <div className="folio-bidi-plaintext space-y-0.5 font-mono text-xs leading-relaxed">
                      {diffLines.map((line, idx) => (
                        <div
                          key={idx}
                          className={`flex gap-2 rounded px-2 py-0.5 whitespace-pre-wrap break-words ${
                            line.type === 'added'
                              ? 'bg-[#DCFCE7]/80 text-[#14532D] dark:bg-[#14532D]/35 dark:text-[#BBF7D0]'
                              : line.type === 'removed'
                                ? 'bg-[#FFE4E6]/85 text-[#881337] line-through decoration-[#F43F5E]/60 dark:bg-[#881337]/30 dark:text-[#FECDD3]'
                                : 'text-[#4B5563] dark:text-[#9CA5B8]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="w-3 shrink-0 select-none opacity-65"
                          >
                            {line.type === 'added'
                              ? '+'
                              : line.type === 'removed'
                                ? '−'
                                : ' '}
                          </span>
                          <span className="min-w-0 flex-1">
                            {line.text || '\u00A0'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <pre className="folio-bidi-plaintext whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-[#1F2430] dark:text-[#D9E0EC]">
                    {readableSelected}
                  </pre>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
