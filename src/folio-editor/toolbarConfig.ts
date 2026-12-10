import type { EditorMessageKey } from './i18n';

export type ToolbarItemId =
  | 'undoRedo'
  | 'textStyle'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'inlineCode'
  | 'link'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'blockquote'
  | 'codeBlock'
  | 'images'
  | 'divider'
  | 'textDirection'
  | 'smartSpacing'
  | 'markdownToggle';

export type ToolbarGroupId =
  | 'historyAndStyle'
  | 'formatting'
  | 'blocks'
  | 'writingAids';

export type ToolbarPresetId = 'all' | 'minimal' | 'markdown';

export type ToolbarPreferences = Record<ToolbarItemId, boolean>;

export interface ToolbarItemDefinition {
  id: ToolbarItemId;
  group: ToolbarGroupId;
  labelKey: EditorMessageKey;
  shortcut?: string;
}

export const TOOLBAR_STORAGE_KEY = 'folio_toolbar_prefs_v2';

export const TOOLBAR_GROUPS: readonly {
  id: ToolbarGroupId;
  labelKey: EditorMessageKey;
}[] = [
  { id: 'historyAndStyle', labelKey: 'customizer.groupHistoryAndStyle' },
  { id: 'formatting', labelKey: 'customizer.groupFormatting' },
  { id: 'blocks', labelKey: 'customizer.groupBlocks' },
  { id: 'writingAids', labelKey: 'customizer.groupWritingAids' },
];

export const TOOLBAR_ITEMS: readonly ToolbarItemDefinition[] = [
  {
    id: 'undoRedo',
    group: 'historyAndStyle',
    labelKey: 'toolbar.undoRedo',
    shortcut: 'Ctrl+Z',
  },
  {
    id: 'textStyle',
    group: 'historyAndStyle',
    labelKey: 'toolbar.textStyle',
    shortcut: '# / ##',
  },
  {
    id: 'bold',
    group: 'formatting',
    labelKey: 'toolbar.bold',
    shortcut: 'Ctrl+B',
  },
  {
    id: 'italic',
    group: 'formatting',
    labelKey: 'toolbar.italic',
    shortcut: 'Ctrl+I',
  },
  {
    id: 'underline',
    group: 'formatting',
    labelKey: 'toolbar.underline',
    shortcut: 'Ctrl+U',
  },
  {
    id: 'strike',
    group: 'formatting',
    labelKey: 'toolbar.strike',
    shortcut: '~~text~~',
  },
  {
    id: 'inlineCode',
    group: 'formatting',
    labelKey: 'toolbar.inlineCode',
    shortcut: '`code`',
  },
  {
    id: 'link',
    group: 'formatting',
    labelKey: 'toolbar.link',
    shortcut: 'Ctrl+K',
  },
  {
    id: 'bulletList',
    group: 'blocks',
    labelKey: 'toolbar.bulletList',
    shortcut: '- ',
  },
  {
    id: 'orderedList',
    group: 'blocks',
    labelKey: 'toolbar.orderedList',
    shortcut: '1. ',
  },
  {
    id: 'taskList',
    group: 'blocks',
    labelKey: 'toolbar.taskList',
    shortcut: '[ ] ',
  },
  {
    id: 'blockquote',
    group: 'blocks',
    labelKey: 'toolbar.blockquote',
    shortcut: '> ',
  },
  {
    id: 'codeBlock',
    group: 'blocks',
    labelKey: 'toolbar.codeBlock',
    shortcut: '```',
  },
  {
    id: 'images',
    group: 'blocks',
    labelKey: 'toolbar.images',
    shortcut: 'Ctrl+V',
  },
  {
    id: 'divider',
    group: 'blocks',
    labelKey: 'toolbar.divider',
    shortcut: '---',
  },
  {
    id: 'textDirection',
    group: 'writingAids',
    labelKey: 'toolbar.textDirection',
  },
  {
    id: 'markdownToggle',
    group: 'writingAids',
    labelKey: 'toolbar.markdownToggle',
  },
  {
    id: 'smartSpacing',
    group: 'writingAids',
    labelKey: 'toolbar.smartSpacing',
  },
];

const ALL_IDS: readonly ToolbarItemId[] = TOOLBAR_ITEMS.map((item) => item.id);

const PRESET_VISIBLE_SETS: Record<ToolbarPresetId, ReadonlySet<ToolbarItemId>> = {
  all: new Set<ToolbarItemId>(ALL_IDS),
  minimal: new Set<ToolbarItemId>([
    'undoRedo',
    'textStyle',
    'bold',
    'italic',
    'link',
    'bulletList',
    'images',
  ]),
  markdown: new Set<ToolbarItemId>([
    'undoRedo',
    'textStyle',
    'bold',
    'italic',
    'inlineCode',
    'link',
    'bulletList',
    'orderedList',
    'taskList',
    'codeBlock',
    'images',
    'markdownToggle',
  ]),
};

export function applyToolbarPreset(preset: ToolbarPresetId): ToolbarPreferences {
  const visible = PRESET_VISIBLE_SETS[preset];
  const next = {} as ToolbarPreferences;
  for (const id of ALL_IDS) {
    next[id] = visible.has(id);
  }
  return next;
}

/**
 * Clean default toolbar for everyday writing: hides the Smart Spacing switch
 * (smart spacing stays active automatically) while keeping formatting, lists,
 * images, direction, and an optional Markdown toggle easily accessible.
 */
export function getDefaultToolbarPreferences(): ToolbarPreferences {
  return {
    ...applyToolbarPreset('all'),
    smartSpacing: false,
  };
}

/**
 * Safely parses stored toolbar preferences from JSON, allowing only known
 * toolbar item IDs with boolean values and falling back to defaults for any
 * missing or invalid fields.
 */
export function parseToolbarPreferences(raw: string | null): ToolbarPreferences {
  const defaults = getDefaultToolbarPreferences();
  if (!raw) return defaults;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }

    const record = parsed as Record<string, unknown>;
    const sanitized = { ...defaults };
    for (const id of ALL_IDS) {
      if (typeof record[id] === 'boolean') {
        sanitized[id] = record[id];
      }
    }
    return sanitized;
  } catch {
    return defaults;
  }
}

export function getActiveToolbarPreset(
  prefs: ToolbarPreferences
): ToolbarPresetId | 'custom' {
  for (const preset of ['all', 'minimal', 'markdown'] as const) {
    const visible = PRESET_VISIBLE_SETS[preset];
    const matches = ALL_IDS.every((id) => prefs[id] === visible.has(id));
    if (matches) return preset;
  }
  return 'custom';
}

export function countVisibleToolbarItems(prefs: ToolbarPreferences): number {
  let count = 0;
  for (const id of ALL_IDS) {
    if (prefs[id]) count += 1;
  }
  return count;
}

export function hasVisibleInGroup(
  prefs: ToolbarPreferences,
  ids: readonly ToolbarItemId[]
): boolean {
  return ids.some((id) => prefs[id]);
}
