import React, { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  Code,
  ExternalLink,
  Italic,
  Link2,
  Strikethrough,
  Underline,
  Unlink,
} from 'lucide-react';
import { tEditor } from '../i18n';
import { sanitizeLinkUrl } from '../sanitize';
import { type ToolbarPreferences, hasVisibleInGroup } from '../toolbarConfig';

export interface SelectionBubbleProps {
  editor: Editor;
  containerRef: React.RefObject<HTMLDivElement | null>;
  toolbarPrefs: ToolbarPreferences;
  onOpenLinkModal: () => void;
}

interface BubblePosition {
  top: number;
  left: number;
}

export const SelectionBubble: React.FC<SelectionBubbleProps> = ({
  editor,
  containerRef,
  toolbarPrefs,
  onOpenLinkModal,
}) => {
  const [pos, setPos] = useState<BubblePosition | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updatePosition = () => {
      if (isDragging) {
        setPos(null);
        return;
      }

      const { selection } = editor.state;
      if (
        selection.empty ||
        !editor.isFocused ||
        editor.isActive('codeBlock')
      ) {
        setPos(null);
        return;
      }

      const { from, to } = selection;
      const selectedText = editor.state.doc.textBetween(from, to, '');
      if (!selectedText.trim()) {
        setPos(null);
        return;
      }

      const startCoords = editor.view.coordsAtPos(from);
      const endCoords = editor.view.coordsAtPos(to);
      const containerRect = container.getBoundingClientRect();

      const centerX =
        (startCoords.left + endCoords.right) / 2 - containerRect.left;
      const topY =
        Math.min(startCoords.top, endCoords.top) - containerRect.top - 48;

      const clampedX = Math.max(
        120,
        Math.min(centerX, containerRect.width - 120)
      );
      setPos({
        top: Math.max(8, topY),
        left: clampedX,
      });
    };

    const handleDragStart = () => {
      setIsDragging(true);
      setPos(null);
    };

    const handleDragEnd = () => {
      setIsDragging(false);
    };

    const handleBlur = () => setPos(null);

    const dom = editor.view.dom;
    dom.addEventListener('dragstart', handleDragStart);
    window.addEventListener('dragend', handleDragEnd);
    editor.on('selectionUpdate', updatePosition);
    editor.on('blur', handleBlur);

    return () => {
      dom.removeEventListener('dragstart', handleDragStart);
      window.removeEventListener('dragend', handleDragEnd);
      editor.off('selectionUpdate', updatePosition);
      editor.off('blur', handleBlur);
    };
  }, [editor, containerRef, isDragging]);

  if (!pos) return null;

  const isLink = editor.isActive('link');
  const safeLinkHref = isLink
    ? sanitizeLinkUrl(String(editor.getAttributes('link').href ?? ''))
    : null;
  const showFormatGroup = hasVisibleInGroup(toolbarPrefs, [
    'bold',
    'italic',
    'underline',
    'strike',
    'inlineCode',
  ]);
  const showLinkGroup = toolbarPrefs.link || isLink;

  if (!showFormatGroup && !showLinkGroup) return null;

  const btnClass = (active: boolean) =>
    `flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
      active
        ? 'bg-[#EFF4FF] text-[#2563EB] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
        : 'text-[#475060] hover:bg-[#F3F5F8] hover:text-[#111318] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-white'
    }`;

  return (
    <div
      role="toolbar"
      aria-label={tEditor('toolbar.selectionFormatting')}
      style={{
        transform: `translate3d(${pos.left}px, ${pos.top}px, 0) translateX(-50%)`,
      }}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      className="pointer-events-auto cursor-default absolute top-0 left-0 z-20 flex items-center gap-0.5 rounded-lg border border-[#E2E6EE] bg-[#FFFFFF] px-1.5 py-1 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.14)] transition-opacity duration-150 dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.55)]"
    >
      {toolbarPrefs.bold && (
        <button
          type="button"
          title={`${tEditor('toolbar.bold')} (Ctrl+B)`}
          aria-label={tEditor('toolbar.bold')}
          aria-pressed={editor.isActive('bold')}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={btnClass(editor.isActive('bold'))}
        >
          <Bold className="h-3.5 w-3.5" />
        </button>
      )}
      {toolbarPrefs.italic && (
        <button
          type="button"
          title={`${tEditor('toolbar.italic')} (Ctrl+I)`}
          aria-label={tEditor('toolbar.italic')}
          aria-pressed={editor.isActive('italic')}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btnClass(editor.isActive('italic'))}
        >
          <Italic className="h-3.5 w-3.5" />
        </button>
      )}
      {toolbarPrefs.underline && (
        <button
          type="button"
          title={`${tEditor('toolbar.underline')} (Ctrl+U)`}
          aria-label={tEditor('toolbar.underline')}
          aria-pressed={editor.isActive('underline')}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={btnClass(editor.isActive('underline'))}
        >
          <Underline className="h-3.5 w-3.5" />
        </button>
      )}
      {toolbarPrefs.strike && (
        <button
          type="button"
          title={tEditor('toolbar.strike')}
          aria-label={tEditor('toolbar.strike')}
          aria-pressed={editor.isActive('strike')}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={btnClass(editor.isActive('strike'))}
        >
          <Strikethrough className="h-3.5 w-3.5" />
        </button>
      )}
      {toolbarPrefs.inlineCode && (
        <button
          type="button"
          title={tEditor('toolbar.inlineCode')}
          aria-label={tEditor('toolbar.inlineCode')}
          aria-pressed={editor.isActive('code')}
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={btnClass(editor.isActive('code'))}
        >
          <Code className="h-3.5 w-3.5" />
        </button>
      )}

      {showFormatGroup && showLinkGroup && (
        <div
          aria-hidden="true"
          className="mx-1 h-4 w-px bg-[#E6E9EF] dark:bg-[#2B313F]"
        />
      )}

      {showLinkGroup && (
        <button
          type="button"
          title={isLink ? tEditor('toolbar.editLink') : tEditor('toolbar.addLink')}
          aria-label={
            isLink ? tEditor('toolbar.editLink') : tEditor('toolbar.addLink')
          }
          aria-pressed={isLink}
          onClick={onOpenLinkModal}
          className={btnClass(isLink)}
        >
          <Link2 className="h-3.5 w-3.5" />
        </button>
      )}
      {safeLinkHref && (
        <a
          href={safeLinkHref}
          target={/^https?:\/\//i.test(safeLinkHref) ? '_blank' : undefined}
          rel={
            /^https?:\/\//i.test(safeLinkHref)
              ? 'noopener noreferrer nofollow'
              : undefined
          }
          title={`Open ${safeLinkHref}`}
          aria-label="Open link"
          className="flex h-7 w-7 items-center justify-center rounded-md text-[#475060] transition-colors hover:bg-[#F3F5F8] hover:text-[#2563EB] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-[#60A5FA]"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {isLink && (
        <button
          type="button"
          title={tEditor('toolbar.removeLink')}
          aria-label={tEditor('toolbar.removeLink')}
          onClick={() => editor.chain().focus().unsetLink().run()}
          className="flex h-7 w-7 items-center justify-center rounded-md text-[#475060] transition-colors hover:bg-[#F3F5F8] hover:text-[#DC2626] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-[#F87171]"
        >
          <Unlink className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
};
