import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Check, ChevronDown, ListOrdered } from 'lucide-react';
import {
  ORDERED_LIST_STYLE_OPTIONS,
  getActiveOrderedListAttrs,
} from '../fancyOrderedList';
import { tEditor } from '../i18n';

export interface OrderedListStyleMenuProps {
  editor: Editor | null;
  disabled: boolean;
}

export const OrderedListStyleMenu: React.FC<OrderedListStyleMenuProps> = ({
  editor,
  disabled,
}) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', closeOnOutsideClick);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('mousedown', closeOnOutsideClick);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [open]);

  const activeOrderedList = getActiveOrderedListAttrs(editor);

  return (
    <div ref={menuRef} className="relative flex items-center">
      <button
        type="button"
        title={`${tEditor('toolbar.orderedList')} (1. / a. / (a) / i. / 1.1)`}
        aria-label={tEditor('toolbar.orderedList')}
        aria-pressed={activeOrderedList.isActive}
        disabled={disabled}
        onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        className={`flex h-8 w-7 shrink-0 items-center justify-center rounded-s-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-35 ${
          activeOrderedList.isActive
            ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
            : 'text-[#4B5563] hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#A4AEBF] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]'
        }`}
      >
        <ListOrdered className="h-4 w-4" />
      </button>
      <button
        type="button"
        title={tEditor('toolbar.orderedListStyle')}
        aria-label={tEditor('toolbar.orderedListStyle')}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-8 w-4 shrink-0 items-center justify-center rounded-e-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-35 ${
          activeOrderedList.isActive || open
            ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
            : 'text-[#6B7280] hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#8E98AB] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]'
        }`}
      >
        <ChevronDown className="h-3 w-3" />
      </button>

      {open && editor && (
        <div
          role="menu"
          aria-label={tEditor('toolbar.orderedListStyle')}
          className="absolute top-10 start-0 z-40 w-56 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1.5 shadow-[0_12px_28px_-6px_rgba(15,23,42,0.14)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_12px_32px_-6px_rgba(0,0,0,0.6)]"
        >
          <div className="space-y-0.5">
            {ORDERED_LIST_STYLE_OPTIONS.map((opt) => {
              const isSelected =
                activeOrderedList.isActive &&
                activeOrderedList.listStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    editor.chain().focus().setOrderedListStyle(opt.id).run();
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-start text-xs transition-colors ${
                    isSelected
                      ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                      : 'text-[#2E3440] hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span className="w-16 shrink-0 font-mono text-[11px] font-medium opacity-80">
                      {opt.sample}
                    </span>
                    <span className="font-medium">{opt.label}</span>
                  </span>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>

          {activeOrderedList.isActive && (
            <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-[#ECEFF4] px-2.5 pt-2 pb-1 dark:border-[#252B37]">
              <label
                htmlFor="folio-ol-start-input"
                className="text-[11px] font-medium text-[#525866] dark:text-[#9CA5B8]"
              >
                {tEditor('toolbar.orderedListStartAt')}
              </label>
              <input
                id="folio-ol-start-input"
                type="number"
                min={1}
                max={9999}
                value={activeOrderedList.start}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(parsed) && parsed >= 1) {
                    editor.commands.setOrderedListStart(parsed);
                  }
                }}
                className="h-7 w-16 rounded-md border border-[#DCE1EA] bg-[#FFFFFF] px-2 text-xs tabular-nums text-[#181B22] focus:border-[#2563EB] focus:outline-none dark:border-[#2B3240] dark:bg-[#13161C] dark:text-[#F1F5F9]"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
