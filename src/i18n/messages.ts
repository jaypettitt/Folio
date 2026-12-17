import {
  EDITOR_EN_MESSAGES,
  type EditorMessageCatalog,
  registerEditorLocaleMessages,
  setEditorLocale,
} from '../folio-editor';

/**
 * Centralized UI copy dictionary for the Folio app shell.
 * Re-exports the reusable editor's default labels alongside Folio-specific
 * notes, PWA, and version history copy, keeping both localization registries
 * synchronized when host locales are registered or switched.
 */
export const EN_MESSAGES = {
  ...EDITOR_EN_MESSAGES,

  'notes.navLabel': 'Notes',
  'notes.openNavLabel': 'Open',
  'notes.exportAction': 'Export',
  'notes.exportHtmlLabel': 'Portable HTML (.html)',
  'notes.exportHtmlHint': 'Opens anywhere · lossless Folio round-trip',
  'notes.exportMarkdownLabel': 'Markdown (.md / .zip)',
  'notes.exportMarkdownHint': 'Plain-text CommonMark export',
  'notes.drawerTitle': 'Notes',
  'notes.closeDrawer': 'Close notes drawer',
  'notes.newNote': 'New note',
  'notes.searchPlaceholder': 'Filter notes…',
  'notes.emptySearch': 'No matching notes found.',
  'notes.deleteNote': 'Delete "{title}"',
  'notes.storageHint': 'Saved locally in your browser (IndexedDB)',
  'notes.importFile': 'Open .html, .md, or .zip',
  'notes.feedbackCreated': 'Created new note',
  'notes.feedbackDeleted': 'Deleted note',
  'notes.feedbackImported': 'Opened "{title}"',
  'notes.feedbackImportedEditedHtml': 'Opened "{title}" (imported edited HTML)',
  'notes.feedbackExportedHtml': 'Exported {filename}',
  'notes.feedbackExportedMd': 'Exported {filename}',
  'notes.feedbackExportedZip': 'Exported {filename} with {count} bundled images',
  'notes.feedbackImportFailed': 'Could not open file: {reason}',

  'pwa.install': 'Install',
  'pwa.installAria': 'Install Folio on this device',
  'pwa.iosTitle': 'Install Folio on iOS',
  'pwa.iosSubtitle':
    'Add Folio to your home screen for full-screen offline writing.',
  'pwa.iosStep1': 'Tap the Share button in Safari’s toolbar.',
  'pwa.iosStep2': 'Choose “Add to Home Screen”, then tap Add.',
  'pwa.close': 'Got it',
  'pwa.closeAria': 'Close installation instructions',
  'pwa.offlineNotice': 'Offline — notes continue saving locally',
  'pwa.installedFeedback': 'Folio installed for offline use',

  'history.navLabel': 'History',
  'history.title': 'Version history',
  'history.close': 'Close version history',
  'history.subtitle': '{count} saved versions · Reverse-delta log',
  'history.subtitleSingle': '1 saved version · Reverse-delta log',
  'history.subtitleEmpty': 'No saved versions yet',
  'history.snapshotPlaceholder': 'Optional snapshot label…',
  'history.saveSnapshot': 'Save snapshot',
  'history.currentDraft': 'Current unsaved changes',
  'history.latestBadge': 'Latest',
  'history.kindAuto': 'Auto',
  'history.kindManual': 'Snapshot',
  'history.kindRestore': 'Restored',
  'history.storageDelta': 'Reverse delta',
  'history.storageKeyframe': 'Keyframe',
  'history.tabDiff': 'Changes vs. current',
  'history.tabPreview': 'Full text',
  'history.noDifferences': 'Matches your current draft identically.',
  'history.emptyState':
    'Snapshots are logged automatically as you pause writing, or anytime you click Save snapshot above.',
  'history.restoreAction': 'Restore this version',
  'history.copyAction': 'Copy text',
  'history.wordCount': '{count} words',
  'history.feedbackSnapshotSaved': 'Saved snapshot to version history',
  'history.feedbackRestored':
    'Restored version v{seq} — press Ctrl+Z to undo',
  'history.feedbackCopied': 'Copied version text to clipboard',
  'history.initialLabel': 'Initial version',
  'history.restoredLabel': 'Restored from v{seq}',
} as const;

export type MessageKey = keyof typeof EN_MESSAGES;
export type MessageCatalog = Record<MessageKey, string>;

const LOCALE_CATALOGS: Record<string, Partial<MessageCatalog>> = {
  en: EN_MESSAGES,
};

let activeLocale = 'en';

export function setActiveLocale(locale: string): void {
  activeLocale = locale.toLowerCase().split('-')[0] || 'en';
  setEditorLocale(activeLocale);
}

export function getActiveLocale(): string {
  return activeLocale;
}

export function registerLocaleMessages(
  locale: string,
  messages: Partial<MessageCatalog>
): void {
  const normalized = locale.toLowerCase().split('-')[0];
  if (!normalized) return;
  LOCALE_CATALOGS[normalized] = {
    ...(LOCALE_CATALOGS[normalized] ?? {}),
    ...messages,
  };
  registerEditorLocaleMessages(
    normalized,
    messages as Partial<EditorMessageCatalog>
  );
}

/**
 * Resolves a localized UI string with optional named `{placeholder}` values.
 * Falls back cleanly to English if a key is missing in the active locale.
 */
export function t(
  key: MessageKey,
  values?: Record<string, string | number>,
  locale = activeLocale
): string {
  const normalized = locale.toLowerCase().split('-')[0] || 'en';
  const template = LOCALE_CATALOGS[normalized]?.[key] ?? EN_MESSAGES[key];
  if (!values) return template;

  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const replacement = values[token];
    return replacement !== undefined ? String(replacement) : match;
  });
}
