import React, { useRef } from 'react';
import { X } from 'lucide-react';
import { useDialogFocus } from '../folio-editor';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const TYPING_SHORTCUTS = [
  { syntax: '#  /  ##  /  ### ', result: 'Headings 1, 2, and 3' },
  { syntax: '**bold**', result: 'Bold emphasis' },
  { syntax: '*italic*', result: 'Italic emphasis' },
  { syntax: '~~strike~~', result: 'Strikethrough' },
  { syntax: '`code`', result: 'Inline code' },
  { syntax: '[label](https://...)', result: 'Clickable link' },
  { syntax: '-  or  * ', result: 'Bullet list' },
  { syntax: '1. / a. / (a) / i. / 1.1', result: 'Styled numbered list' },
  { syntax: '[ ]  or  [x] ', result: 'Task checklist' },
  { syntax: '> ', result: 'Blockquote' },
  { syntax: '```', result: 'Fenced code block' },
  { syntax: '---', result: 'Horizontal divider' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, closeBtnRef);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Writing and shortcuts reference"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/55"
    >
      <div className="w-full max-w-lg rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-6 shadow-2xl dark:border-[#2A303D] dark:bg-[#171B22]">
        <div className="flex items-center justify-between pb-4">
          <h2 className="font-display text-lg font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]">
            Writing &amp; Shortcuts Reference
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close reference"
            className="flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
              Dragging, Keyboard &amp; Reordering
            </h3>
            <div className="space-y-2 rounded-lg border border-[#ECEFF4] bg-[#F8F9FB] p-3.5 text-sm text-[#2E3440] dark:border-[#242934] dark:bg-[#12151C] dark:text-[#D5DBE5]">
              <p>
                <strong className="font-semibold text-[#111318] dark:text-white">
                  Blocks &amp; bullet items:
                </strong>{' '}
                Hover the start edge of any paragraph, heading, quote, image collage, or list item and drag its handle—or press{' '}
                <kbd className="rounded border border-[#D4DAE5] bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-[#323A4A] dark:bg-[#1B202B]">
                  Alt + ↑ / ↓
                </kbd>{' '}
                to move the current block by keyboard.
              </p>
              <p>
                <strong className="font-semibold text-[#111318] dark:text-white">
                  Words &amp; phrases:
                </strong>{' '}
                Highlight any words inside a paragraph and drag them directly into another sentence. Smart spacing prevents double spaces and colliding words.
              </p>
              <p>
                <strong className="font-semibold text-[#111318] dark:text-white">
                  Images, captions &amp; alt text:
                </strong>{' '}
                Paste screenshots (Ctrl/Cmd+V) or drop image files anywhere. Click any image to open fullscreen, edit captions or alt text, reorder, or remove.
              </p>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
              Typing Shortcuts
            </h3>
            <div className="grid grid-cols-1 gap-x-6 gap-y-1.5 sm:grid-cols-2">
              {TYPING_SHORTCUTS.map((rule) => (
                <div
                  key={rule.syntax}
                  className="flex items-center justify-between border-b border-[#F0F2F6] py-1.5 text-xs dark:border-[#202531]"
                >
                  <code className="font-mono text-[11px] text-[#2563EB] dark:text-[#60A5FA]">
                    {rule.syntax}
                  </code>
                  <span className="text-[#525866] dark:text-[#9AA3B5]">
                    {rule.result}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
