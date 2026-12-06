/**
 * Centralized UI copy dictionary structured for future localization into any
 * spoken language (including RTL locales). Avoid string concatenation in UI
 * components; use `{placeholder}` tokens so translators can reorder grammar.
 */
export const EN_MESSAGES = {
  'toolbar.regionLabel': 'Formatting toolbar',
  'toolbar.undo': 'Undo',
  'toolbar.redo': 'Redo',
  'toolbar.undoRedo': 'Undo & Redo',
  'toolbar.textStyle': 'Text style',
  'toolbar.textStyleAria': 'Text style: {style}',
  'toolbar.paragraph': 'Paragraph',
  'toolbar.heading1': 'Heading 1',
  'toolbar.heading2': 'Heading 2',
  'toolbar.heading3': 'Heading 3',
  'toolbar.bold': 'Bold',
  'toolbar.italic': 'Italic',
  'toolbar.underline': 'Underline',
  'toolbar.strike': 'Strikethrough',
  'toolbar.inlineCode': 'Inline code',
  'toolbar.link': 'Link',
  'toolbar.insertOrEditLink': 'Insert or edit link',
  'toolbar.addLink': 'Add link',
  'toolbar.editLink': 'Edit link',
  'toolbar.removeLink': 'Remove link',
  'toolbar.bulletList': 'Bullet list',
  'toolbar.orderedList': 'Numbered list',
  'toolbar.taskList': 'Task checklist',
  'toolbar.blockquote': 'Blockquote',
  'toolbar.codeBlock': 'Code block',
  'toolbar.images': 'Images & mood board',
  'toolbar.addImages': 'Add images',
  'toolbar.addImagesHint': 'Add images or mood board (or paste with Ctrl+V)',
  'toolbar.divider': 'Horizontal divider',
  'toolbar.textDirection': 'Text direction',
  'toolbar.textDirectionAria': 'Text direction: {direction}',
  'toolbar.textDirectionHint': 'Text direction (Auto detects RTL/LTR per paragraph)',
  'toolbar.directionAutoShort': 'Auto',
  'toolbar.directionLtrShort': 'LTR',
  'toolbar.directionRtlShort': 'RTL',
  'toolbar.directionAuto': 'Auto (per paragraph)',
  'toolbar.directionLtr': 'Left to right (LTR)',
  'toolbar.directionRtl': 'Right to left (RTL)',
  'toolbar.smartSpacing': 'Smart spacing',
  'toolbar.smartSpacingHint':
    'Automatically clean up double spaces and add surrounding spaces when dragging words between sentences',
  'toolbar.customize': 'Customize toolbar',
  'toolbar.viewModeLabel': 'Editor view mode',
  'toolbar.viewWrite': 'Write',
  'toolbar.viewSplit': 'Split',
  'toolbar.viewMarkdown': 'Markdown',
  'toolbar.markdownToggle': 'Markdown toggle',
  'toolbar.markdownToggleHint': 'Switch between rich text and raw Markdown',
  'toolbar.markdownSource': 'Markdown Source',
  'toolbar.copyMarkdown': 'Copy Markdown',
  'toolbar.selectionFormatting': 'Selection formatting',

  'customizer.title': 'Customize toolbar',
  'customizer.close': 'Close toolbar settings',
  'customizer.subtitle':
    'Show only the tools you reach for. Changes save locally and apply to the selection menu too.',
  'customizer.presetsLabel': 'Quick layouts',
  'customizer.presetAll': 'All tools',
  'customizer.presetMinimal': 'Minimal',
  'customizer.presetMarkdown': 'Markdown',
  'customizer.groupHistoryAndStyle': 'History & Style',
  'customizer.groupFormatting': 'Text Formatting',
  'customizer.groupBlocks': 'Lists & Blocks',
  'customizer.groupWritingAids': 'Writing Aids',
  'customizer.visibleSummary': '{visible} of {total} tools shown',
  'customizer.shortcutNote':
    'Hidden tools still work anytime via keyboard shortcuts and Markdown syntax.',
  'customizer.reset': 'Reset defaults',
  'customizer.done': 'Done',
  'customizer.feedbackUpdated': 'Toolbar updated',
  'customizer.feedbackReset': 'Toolbar restored to default layout',
  'customizer.feedbackPreset': 'Applied {preset} toolbar layout',

  'appearance.navLabel': 'Appearance',
  'appearance.title': 'Appearance & CSS Schemes',
  'appearance.subtitle':
    'Tune colors, typefaces, and reading width, or load your own custom CSS variables.',
  'appearance.close': 'Close appearance settings',
  'appearance.tabControls': 'Style & Layout',
  'appearance.tabCustomCss': 'Custom CSS',
  'appearance.colorScheme': 'Color scheme',
  'appearance.schemePaper': 'Paper',
  'appearance.schemeSepia': 'Warm Sepia',
  'appearance.schemeSlate': 'Slate Dark',
  'appearance.schemeForest': 'Midnight Forest',
  'appearance.typeface': 'Typeface pairing',
  'appearance.fontEditorial': 'Editorial',
  'appearance.fontSerif': 'Classic Serif',
  'appearance.fontSans': 'Clean Sans',
  'appearance.fontMono': 'Monospace',
  'appearance.textSize': 'Text size',
  'appearance.lineHeight': 'Line spacing',
  'appearance.lineHeightCompact': 'Compact',
  'appearance.lineHeightComfortable': 'Comfortable',
  'appearance.lineHeightAiry': 'Airy',
  'appearance.measure': 'Line width',
  'appearance.measureNarrow': 'Focused',
  'appearance.measureEditorial': 'Editorial',
  'appearance.measureWide': 'Wide',
  'appearance.customCssLabel': 'Custom CSS overrides',
  'appearance.customCssHelp':
    'Override --folio-* variables (such as --folio-accent, --folio-font-body, --folio-measure) or style .folio-editor directly. External @import and url() calls are blocked for privacy.',
  'appearance.importCss': 'Import .css',
  'appearance.exportCss': 'Export .css',
  'appearance.clearCss': 'Clear',
  'appearance.reset': 'Reset defaults',
  'appearance.done': 'Done',
  'appearance.feedbackReset': 'Appearance restored to Paper defaults',
  'appearance.feedbackImported': 'Imported custom CSS scheme',
  'appearance.feedbackExported': 'Exported folio-theme.css',

  'notes.navLabel': 'Notes',
  'notes.openNavLabel': 'Open',
  'notes.exportAction': 'Export',
  'notes.drawerTitle': 'Notes',
  'notes.closeDrawer': 'Close notes drawer',
  'notes.newNote': 'New note',
  'notes.searchPlaceholder': 'Filter notes…',
  'notes.emptySearch': 'No matching notes found.',
  'notes.deleteNote': 'Delete "{title}"',
  'notes.storageHint': 'Saved locally in your browser (IndexedDB)',
  'notes.importFile': 'Open .md or .zip',
  'notes.feedbackCreated': 'Created new note',
  'notes.feedbackDeleted': 'Deleted note',
  'notes.feedbackImported': 'Opened "{title}"',
  'notes.feedbackExportedMd': 'Exported {filename}',
  'notes.feedbackExportedZip': 'Exported {filename} with {count} bundled images',
  'notes.feedbackImportFailed': 'Could not open file: {reason}',

  'pwa.install': 'Install',
  'pwa.installAria': 'Install Folio on this device',
  'pwa.iosTitle': 'Install Folio on iOS',
  'pwa.iosSubtitle': 'Add Folio to your home screen for full-screen offline writing.',
  'pwa.iosStep1': 'Tap the Share button in Safari’s toolbar.',
  'pwa.iosStep2': 'Choose “Add to Home Screen”, then tap Add.',
  'pwa.close': 'Got it',
  'pwa.closeAria': 'Close installation instructions',
  'pwa.offlineNotice': 'Offline — notes continue saving locally',
  'pwa.installedFeedback': 'Folio installed for offline use',
} as const;

export type MessageKey = keyof typeof EN_MESSAGES;
export type MessageCatalog = Record<MessageKey, string>;

const LOCALE_CATALOGS: Record<string, Partial<MessageCatalog>> = {
  en: EN_MESSAGES,
};

let activeLocale = 'en';

export function setActiveLocale(locale: string): void {
  activeLocale = locale.toLowerCase().split('-')[0] || 'en';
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
