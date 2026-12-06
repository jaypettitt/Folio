import React, { useRef } from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  FileCode2,
  Heading2,
  ImagePlus,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  RotateCcw,
  Space,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import {
  TOOLBAR_GROUPS,
  TOOLBAR_ITEMS,
  type ToolbarItemId,
  type ToolbarPreferences,
  type ToolbarPresetId,
  countVisibleToolbarItems,
  getActiveToolbarPreset,
  getDefaultToolbarPreferences,
} from '../editor/toolbarConfig';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { t } from '../i18n/messages';

interface CustomizeToolbarModalProps {
  open: boolean;
  prefs: ToolbarPreferences;
  onToggleItem: (id: ToolbarItemId) => void;
  onApplyPreset: (preset: ToolbarPresetId) => void;
  onReset: () => void;
  onClose: () => void;
}

const ITEM_ICONS: Record<
  ToolbarItemId,
  React.ComponentType<{ className?: string }>
> = {
  undoRedo: Undo2,
  textStyle: Heading2,
  bold: Bold,
  italic: Italic,
  underline: Underline,
  strike: Strikethrough,
  inlineCode: Code,
  link: Link2,
  bulletList: List,
  orderedList: ListOrdered,
  taskList: CheckSquare,
  blockquote: Quote,
  codeBlock: SquareCode,
  images: ImagePlus,
  divider: Minus,
  textDirection: Languages,
  markdownToggle: FileCode2,
  smartSpacing: Space,
};

const PRESETS: readonly {
  id: ToolbarPresetId;
  labelKey:
    | 'customizer.presetAll'
    | 'customizer.presetMinimal'
    | 'customizer.presetMarkdown';
}[] = [
  { id: 'all', labelKey: 'customizer.presetAll' },
  { id: 'minimal', labelKey: 'customizer.presetMinimal' },
  { id: 'markdown', labelKey: 'customizer.presetMarkdown' },
];

export const CustomizeToolbarModal: React.FC<CustomizeToolbarModalProps> = ({
  open,
  prefs,
  onToggleItem,
  onApplyPreset,
  onReset,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, closeBtnRef);

  if (!open) return null;

  const activePreset = getActiveToolbarPreset(prefs);
  const defaults = getDefaultToolbarPreferences();
  const isDefault = TOOLBAR_ITEMS.every((item) => prefs[item.id] === defaults[item.id]);
  const visibleCount = countVisibleToolbarItems(prefs);
  const totalCount = TOOLBAR_ITEMS.length;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="customize-toolbar-title"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/55"
    >
      <div className="flex max-h-[86vh] w-full max-w-xl flex-col rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] shadow-2xl dark:border-[#2A303D] dark:bg-[#171B22]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EEF0F5] px-6 py-4 dark:border-[#222733]">
          <div>
            <h2
              id="customize-toolbar-title"
              className="font-display text-lg font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]"
            >
              {t('customizer.title')}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#8E98AB]">
              {t('customizer.subtitle')}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t('customizer.close')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* Quick Presets Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-medium text-[#525866] dark:text-[#9AA3B5]">
                {t('customizer.presetsLabel')}
              </span>
              <div
                role="group"
                aria-label={t('customizer.presetsLabel')}
                className="flex items-center gap-0.5 rounded-lg bg-[#F1F3F7] p-0.5 dark:bg-[#1E232E]"
              >
                {PRESETS.map((preset) => {
                  const isActive = activePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => onApplyPreset(preset.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] whitespace-nowrap ${
                        isActive
                          ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                          : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
                      }`}
                    >
                      {t(preset.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            <span className="text-xs tabular-nums text-[#6B7280] dark:text-[#8E98AB]">
              {t('customizer.visibleSummary', {
                visible: visibleCount,
                total: totalCount,
              })}
            </span>
          </div>

          {/* Grouped Per-Tool Switches */}
          <div className="space-y-4">
            {TOOLBAR_GROUPS.map((group) => {
              const items = TOOLBAR_ITEMS.filter(
                (item) => item.group === group.id
              );
              return (
                <section key={group.id} aria-label={t(group.labelKey)}>
                  <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                    {t(group.labelKey)}
                  </h3>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {items.map((item) => {
                      const Icon = ITEM_ICONS[item.id];
                      const checked = prefs[item.id];
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="switch"
                          aria-checked={checked}
                          onClick={() => onToggleItem(item.id)}
                          className={`flex min-h-[38px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] ${
                            checked
                              ? 'border-[#DCE4F4] bg-[#F8FAFF] text-[#111318] hover:border-[#BFD2F8] dark:border-[#263552] dark:bg-[#161E2E] dark:text-[#F4F6FA] dark:hover:border-[#344B75]'
                              : 'border-[#ECEFF4] bg-[#FFFFFF] text-[#6B7280] hover:border-[#D7DCE6] hover:text-[#2E3440] dark:border-[#222733] dark:bg-[#13161C] dark:text-[#848E9F] dark:hover:border-[#2F3646] dark:hover:text-[#D5DBE5]'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2.5">
                            <Icon
                              className={`h-4 w-4 shrink-0 ${
                                checked
                                  ? 'text-[#2563EB] dark:text-[#60A5FA]'
                                  : 'text-[#8E96A5] dark:text-[#687285]'
                              }`}
                            />
                            <span className="truncate text-xs font-medium">
                              {t(item.labelKey)}
                            </span>
                            {item.shortcut && (
                              <span className="hidden font-mono text-[10px] text-[#8A93A4] sm:inline dark:text-[#687285]">
                                {item.shortcut}
                              </span>
                            )}
                          </span>

                          <span
                            aria-hidden="true"
                            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                              checked
                                ? 'bg-[#2563EB] dark:bg-[#3B82F6]'
                                : 'bg-[#D1D6E0] dark:bg-[#323947]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                                checked ? 'translate-x-3.5' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          <p className="text-xs text-[#6B7280] dark:text-[#8E98AB]">
            {t('customizer.shortcutNote')}
          </p>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#EEF0F5] px-6 py-3.5 dark:border-[#222733]">
          <button
            type="button"
            onClick={onReset}
            disabled={isDefault}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#525866] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#9AA3B5] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('customizer.reset')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            {t('customizer.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
