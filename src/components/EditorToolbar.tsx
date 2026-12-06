import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  Check,
  CheckSquare,
  ChevronDown,
  Code,
  FileCode2,
  ImagePlus,
  Italic,
  Languages,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  SlidersHorizontal,
  SquareCode,
  Strikethrough,
  Underline,
  Undo2,
} from 'lucide-react';
import type { TextDirectionMode } from '../editor/bidiDirection';
import {
  type ToolbarPreferences,
  hasVisibleInGroup,
} from '../editor/toolbarConfig';
import { t } from '../i18n/messages';

export type ViewMode = 'write' | 'markdown';

interface EditorToolbarProps {
  editor: Editor | null;
  viewMode: ViewMode;
  onToggleMarkdownView: () => void;
  textDirection: TextDirectionMode;
  onChangeTextDirection: (dir: TextDirectionMode) => void;
  smartSpacing: boolean;
  onToggleSmartSpacing: () => void;
  toolbarPrefs: ToolbarPreferences;
  onOpenCustomizeToolbar?: () => void;
  onOpenLinkModal: () => void;
  onOpenImageModal: () => void;
  embedded?: boolean;
}

export const EditorToolbar: React.FC<EditorToolbarProps> = ({
  editor,
  viewMode,
  onToggleMarkdownView,
  textDirection,
  onChangeTextDirection,
  smartSpacing,
  onToggleSmartSpacing,
  toolbarPrefs,
  onOpenCustomizeToolbar,
  onOpenLinkModal,
  onOpenImageModal,
  embedded = false,
}) => {
  const [headingOpen, setHeadingOpen] = useState(false);
  const [dirOpen, setDirOpen] = useState(false);
  const headingRef = useRef<HTMLDivElement | null>(null);
  const dirRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!headingOpen && !dirOpen) return;
    const close = (e: MouseEvent) => {
      if (headingRef.current && !headingRef.current.contains(e.target as Node)) {
        setHeadingOpen(false);
      }
      if (dirRef.current && !dirRef.current.contains(e.target as Node)) {
        setDirOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHeadingOpen(false);
        setDirOpen(false);
      }
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [headingOpen, dirOpen]);

  const formattingDisabled = !editor || viewMode === 'markdown';

  const currentBlockLabel = !editor
    ? t('toolbar.paragraph')
    : editor.isActive('heading', { level: 1 })
      ? t('toolbar.heading1')
      : editor.isActive('heading', { level: 2 })
        ? t('toolbar.heading2')
        : editor.isActive('heading', { level: 3 })
          ? t('toolbar.heading3')
          : t('toolbar.paragraph');

  const iconBtnClass = (active: boolean) =>
    `flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] disabled:opacity-35 disabled:cursor-not-allowed ${
      active
        ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
        : 'text-[#4B5563] hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#A4AEBF] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]'
    }`;

  const hasHistory = toolbarPrefs.undoRedo;
  const hasTextStyle = toolbarPrefs.textStyle;
  const hasInline = hasVisibleInGroup(toolbarPrefs, [
    'bold',
    'italic',
    'underline',
    'strike',
    'inlineCode',
    'link',
  ]);
  const hasBlocks = hasVisibleInGroup(toolbarPrefs, [
    'bulletList',
    'orderedList',
    'taskList',
    'blockquote',
    'codeBlock',
    'images',
    'divider',
  ]);
  const hasDirection = toolbarPrefs.textDirection;

  const groups: { id: string; content: React.ReactNode }[] = [];

  if (hasHistory) {
    groups.push({
      id: 'history',
      content: (
        <>
          <button
            type="button"
            title={`${t('toolbar.undo')} (Ctrl+Z)`}
            aria-label={t('toolbar.undo')}
            disabled={formattingDisabled || !editor?.can().undo()}
            onClick={() => editor?.chain().focus().undo().run()}
            className={iconBtnClass(false)}
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            title={`${t('toolbar.redo')} (Ctrl+Shift+Z)`}
            aria-label={t('toolbar.redo')}
            disabled={formattingDisabled || !editor?.can().redo()}
            onClick={() => editor?.chain().focus().redo().run()}
            className={iconBtnClass(false)}
          >
            <Redo2 className="h-4 w-4" />
          </button>
        </>
      ),
    });
  }

  if (hasTextStyle) {
    groups.push({
      id: 'textStyle',
      content: (
        <div ref={headingRef} className="relative">
          <button
            type="button"
            disabled={formattingDisabled}
            aria-label={t('toolbar.textStyleAria', {
              style: currentBlockLabel,
            })}
            aria-haspopup="menu"
            aria-expanded={headingOpen}
            onClick={() => setHeadingOpen((o) => !o)}
            className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap text-[#2E3440] transition-colors hover:bg-[#F1F3F7] focus-visible:outline-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-35 dark:text-[#D5DBE5] dark:hover:bg-[#212632]"
          >
            <span className="min-w-[68px] text-start">{currentBlockLabel}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#7A8291]" />
          </button>

          {headingOpen && editor && (
            <div
              role="menu"
              aria-label={t('toolbar.textStyle')}
              className="absolute top-10 start-0 z-30 w-44 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1 shadow-[0_12px_28px_-6px_rgba(15,23,42,0.14)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_12px_32px_-6px_rgba(0,0,0,0.6)]"
            >
              {[
                {
                  label: t('toolbar.paragraph'),
                  active: editor.isActive('paragraph'),
                  style: 'text-sm font-normal',
                  run: () => editor.chain().focus().setParagraph().run(),
                },
                {
                  label: t('toolbar.heading1'),
                  active: editor.isActive('heading', { level: 1 }),
                  style: 'font-display text-base font-semibold',
                  run: () =>
                    editor.chain().focus().toggleHeading({ level: 1 }).run(),
                },
                {
                  label: t('toolbar.heading2'),
                  active: editor.isActive('heading', { level: 2 }),
                  style: 'font-display text-sm font-semibold',
                  run: () =>
                    editor.chain().focus().toggleHeading({ level: 2 }).run(),
                },
                {
                  label: t('toolbar.heading3'),
                  active: editor.isActive('heading', { level: 3 }),
                  style: 'text-xs font-semibold',
                  run: () =>
                    editor.chain().focus().toggleHeading({ level: 3 }).run(),
                },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  role="menuitemradio"
                  aria-checked={opt.active}
                  onClick={() => {
                    opt.run();
                    setHeadingOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start transition-colors ${
                    opt.active
                      ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                      : 'text-[#2E3440] hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]'
                  }`}
                >
                  <span className={opt.style}>{opt.label}</span>
                  {opt.active && <Check className="h-3.5 w-3.5" />}
                </button>
              ))}
            </div>
          )}
        </div>
      ),
    });
  }

  if (hasInline) {
    groups.push({
      id: 'inline',
      content: (
        <>
          {toolbarPrefs.bold && (
            <button
              type="button"
              title={`${t('toolbar.bold')} (Ctrl+B)`}
              aria-label={t('toolbar.bold')}
              aria-pressed={Boolean(editor?.isActive('bold'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className={iconBtnClass(Boolean(editor?.isActive('bold')))}
            >
              <Bold className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.italic && (
            <button
              type="button"
              title={`${t('toolbar.italic')} (Ctrl+I)`}
              aria-label={t('toolbar.italic')}
              aria-pressed={Boolean(editor?.isActive('italic'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className={iconBtnClass(Boolean(editor?.isActive('italic')))}
            >
              <Italic className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.underline && (
            <button
              type="button"
              title={`${t('toolbar.underline')} (Ctrl+U)`}
              aria-label={t('toolbar.underline')}
              aria-pressed={Boolean(editor?.isActive('underline'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              className={iconBtnClass(Boolean(editor?.isActive('underline')))}
            >
              <Underline className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.strike && (
            <button
              type="button"
              title={t('toolbar.strike')}
              aria-label={t('toolbar.strike')}
              aria-pressed={Boolean(editor?.isActive('strike'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleStrike().run()}
              className={iconBtnClass(Boolean(editor?.isActive('strike')))}
            >
              <Strikethrough className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.inlineCode && (
            <button
              type="button"
              title={t('toolbar.inlineCode')}
              aria-label={t('toolbar.inlineCode')}
              aria-pressed={Boolean(editor?.isActive('code'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleCode().run()}
              className={iconBtnClass(Boolean(editor?.isActive('code')))}
            >
              <Code className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.link && (
            <button
              type="button"
              title={`${t('toolbar.insertOrEditLink')} (Ctrl+K)`}
              aria-label={t('toolbar.insertOrEditLink')}
              aria-pressed={Boolean(editor?.isActive('link'))}
              disabled={formattingDisabled}
              onClick={onOpenLinkModal}
              className={iconBtnClass(Boolean(editor?.isActive('link')))}
            >
              <Link2 className="h-4 w-4" />
            </button>
          )}
        </>
      ),
    });
  }

  if (hasBlocks) {
    groups.push({
      id: 'blocks',
      content: (
        <>
          {toolbarPrefs.bulletList && (
            <button
              type="button"
              title={`${t('toolbar.bulletList')} (- )`}
              aria-label={t('toolbar.bulletList')}
              aria-pressed={Boolean(editor?.isActive('bulletList'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleBulletList().run()}
              className={iconBtnClass(Boolean(editor?.isActive('bulletList')))}
            >
              <List className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.orderedList && (
            <button
              type="button"
              title={`${t('toolbar.orderedList')} (1. )`}
              aria-label={t('toolbar.orderedList')}
              aria-pressed={Boolean(editor?.isActive('orderedList'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleOrderedList().run()}
              className={iconBtnClass(Boolean(editor?.isActive('orderedList')))}
            >
              <ListOrdered className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.taskList && (
            <button
              type="button"
              title={`${t('toolbar.taskList')} ([ ] )`}
              aria-label={t('toolbar.taskList')}
              aria-pressed={Boolean(editor?.isActive('taskList'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleTaskList().run()}
              className={iconBtnClass(Boolean(editor?.isActive('taskList')))}
            >
              <CheckSquare className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.blockquote && (
            <button
              type="button"
              title={`${t('toolbar.blockquote')} (> )`}
              aria-label={t('toolbar.blockquote')}
              aria-pressed={Boolean(editor?.isActive('blockquote'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleBlockquote().run()}
              className={iconBtnClass(Boolean(editor?.isActive('blockquote')))}
            >
              <Quote className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.codeBlock && (
            <button
              type="button"
              title={`${t('toolbar.codeBlock')} (\`\`\`)`}
              aria-label={t('toolbar.codeBlock')}
              aria-pressed={Boolean(editor?.isActive('codeBlock'))}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().toggleCodeBlock().run()}
              className={iconBtnClass(Boolean(editor?.isActive('codeBlock')))}
            >
              <SquareCode className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.images && (
            <button
              type="button"
              title={t('toolbar.addImagesHint')}
              aria-label={t('toolbar.addImages')}
              disabled={formattingDisabled}
              onClick={onOpenImageModal}
              className={iconBtnClass(Boolean(editor?.isActive('imageGallery')))}
            >
              <ImagePlus className="h-4 w-4" />
            </button>
          )}
          {toolbarPrefs.divider && (
            <button
              type="button"
              title={`${t('toolbar.divider')} (---)`}
              aria-label={t('toolbar.divider')}
              disabled={formattingDisabled}
              onClick={() => editor?.chain().focus().setHorizontalRule().run()}
              className={iconBtnClass(false)}
            >
              <Minus className="h-4 w-4" />
            </button>
          )}
        </>
      ),
    });
  }

  if (hasDirection) {
    const dirShort =
      textDirection === 'auto'
        ? t('toolbar.directionAutoShort')
        : textDirection === 'rtl'
          ? t('toolbar.directionRtlShort')
          : t('toolbar.directionLtrShort');

    groups.push({
      id: 'direction',
      content: (
        <div ref={dirRef} className="relative">
          <button
            type="button"
            aria-label={t('toolbar.textDirectionAria', {
              direction: dirShort,
            })}
            aria-haspopup="menu"
            aria-expanded={dirOpen}
            onClick={() => setDirOpen((o) => !o)}
            title={t('toolbar.textDirectionHint')}
            className={`flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
              textDirection !== 'auto'
                ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                : 'text-[#4B5563] hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#A4AEBF] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]'
            }`}
          >
            <Languages className="h-3.5 w-3.5" />
            <span>{dirShort}</span>
          </button>

          {dirOpen && (
            <div
              role="menu"
              aria-label={t('toolbar.textDirection')}
              className="absolute top-10 start-0 z-30 w-52 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1 shadow-[0_12px_28px_-6px_rgba(15,23,42,0.14)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_12px_32px_-6px_rgba(0,0,0,0.6)]"
            >
              {(
                [
                  { id: 'auto', label: t('toolbar.directionAuto') },
                  { id: 'ltr', label: t('toolbar.directionLtr') },
                  { id: 'rtl', label: t('toolbar.directionRtl') },
                ] as const
              ).map((opt) => {
                const active = textDirection === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => {
                      onChangeTextDirection(opt.id);
                      setDirOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-start text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                        : 'text-[#2E3440] hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="h-3.5 w-3.5" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ),
    });
  }

  return (
    <div
      className={
        embedded
          ? 'border-b border-[#E6E9EF] bg-[#FFFFFF] dark:border-[#202530] dark:bg-[#14171E]'
          : 'sticky top-0 z-20 border-b border-[#E6E9EF] bg-[#FFFFFF]/95 backdrop-blur-sm dark:border-[#202530] dark:bg-[#13161C]/95'
      }
    >
      <div
        className={`flex flex-wrap items-center justify-between gap-3 py-2 ${
          embedded ? 'px-3' : 'mx-auto max-w-[1360px] px-4 sm:px-6'
        }`}
      >
        {/* Left & Center: Customizable Formatting Controls */}
        <div
          role="toolbar"
          aria-label={t('toolbar.regionLabel')}
          className="flex flex-wrap items-center gap-0.5"
        >
          {groups.map((group, idx) => (
            <React.Fragment key={group.id}>
              {idx > 0 && (
                <div
                  aria-hidden="true"
                  className="mx-1.5 h-5 w-px bg-[#E6E9EF] dark:bg-[#252B37]"
                />
              )}
              {group.content}
            </React.Fragment>
          ))}

          {onOpenCustomizeToolbar && (
            <>
              {groups.length > 0 && (
                <div
                  aria-hidden="true"
                  className="mx-1.5 h-5 w-px bg-[#E6E9EF] dark:bg-[#252B37]"
                />
              )}
              <button
                type="button"
                title={t('toolbar.customize')}
                aria-label={t('toolbar.customize')}
                onClick={onOpenCustomizeToolbar}
                className={`flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-md text-xs font-medium text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] dark:text-[#8E98AB] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC] ${
                  groups.length === 0 ? 'px-2.5' : 'w-8'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {groups.length === 0 && <span>{t('toolbar.customize')}</span>}
              </button>
            </>
          )}
        </div>

        {/* Right: Optional Smart Spacing + Clean Markdown Source Toggle */}
        <div className="flex items-center gap-2">
          {toolbarPrefs.smartSpacing && (
            <button
              type="button"
              role="switch"
              aria-checked={smartSpacing}
              onClick={onToggleSmartSpacing}
              title={t('toolbar.smartSpacingHint')}
              className="hidden shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium whitespace-nowrap text-[#4B5563] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] md:flex dark:text-[#A4AEBF] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]"
            >
              <span
                className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                  smartSpacing
                    ? 'bg-[#2563EB] dark:bg-[#3B82F6]'
                    : 'bg-[#D1D6E0] dark:bg-[#323947]'
                }`}
              >
                <span
                  className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                    smartSpacing ? 'translate-x-3.5' : 'translate-x-0.5'
                  }`}
                />
              </span>
              <span>{t('toolbar.smartSpacing')}</span>
            </button>
          )}

          {toolbarPrefs.markdownToggle && (
            <button
              type="button"
              aria-pressed={viewMode === 'markdown'}
              onClick={onToggleMarkdownView}
              title={t('toolbar.markdownToggleHint')}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                viewMode === 'markdown'
                  ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                  : 'text-[#5A6270] hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:bg-[#212632] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <FileCode2 className="h-3.5 w-3.5" />
              <span>{t('toolbar.viewMarkdown')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
