import React, { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Check, Copy, ExternalLink, Pencil, Unlink } from 'lucide-react';
import { tEditor } from '../i18n';
import { sanitizeLinkUrl } from '../sanitize';

export interface LinkPopoverProps {
  editor: Editor;
  containerRef: React.RefObject<HTMLDivElement | null>;
  onOpenLinkModal: () => void;
  onFeedback?: (message: string) => void;
}

interface PopoverState {
  href: string;
  top: number;
  left: number;
}

function formatLinkDisplay(href: string): string {
  const withoutProto = href.replace(/^https?:\/\/(www\.)?/i, '').replace(/^mailto:/i, '');
  const trimmed = withoutProto.replace(/\/$/, '');
  return trimmed || href;
}

function isExternalHttpUrl(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

/**
 * Floating link action bar shown when the cursor is placed inside a link.
 * Lets users follow links in one click while keeping normal clicks in the
 * editor available for editing link text.
 */
export const LinkPopover: React.FC<LinkPopoverProps> = ({
  editor,
  containerRef,
  onOpenLinkModal,
  onFeedback,
}) => {
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [copied, setCopied] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const isInteractingRef = useRef(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const update = () => {
      const { selection } = editor.state;
      const focusInPopover = Boolean(
        popoverRef.current &&
          document.activeElement &&
          popoverRef.current.contains(document.activeElement)
      );

      if (
        !selection.empty ||
        (!editor.isFocused && !focusInPopover) ||
        editor.isActive('codeBlock') ||
        !editor.isActive('link')
      ) {
        setPopover(null);
        return;
      }

      const rawHref = String(editor.getAttributes('link').href ?? '');
      const safeHref = sanitizeLinkUrl(rawHref);
      if (!safeHref) {
        setPopover(null);
        return;
      }

      const containerRect = container.getBoundingClientRect();
      let anchorRect: Pick<DOMRect, 'left' | 'right' | 'bottom'> | null = null;

      try {
        const domAt = editor.view.domAtPos(selection.from);
        const startNode =
          domAt.node instanceof HTMLElement
            ? domAt.node
            : domAt.node.parentElement;
        const anchorEl = startNode?.closest('a');
        if (anchorEl && editor.view.dom.contains(anchorEl)) {
          anchorRect = anchorEl.getBoundingClientRect();
        }
      } catch {
        // Fallback to caret coordinates below
      }

      if (!anchorRect) {
        try {
          const coords = editor.view.coordsAtPos(selection.from);
          anchorRect = {
            left: coords.left,
            right: coords.right,
            bottom: coords.bottom,
          };
        } catch {
          setPopover(null);
          return;
        }
      }

      const centerX = (anchorRect.left + anchorRect.right) / 2 - containerRect.left;
      const topY = anchorRect.bottom - containerRect.top + 8;
      const halfWidth = Math.min(168, Math.max(110, containerRect.width / 2 - 12));
      const clampedX = Math.max(
        halfWidth,
        Math.min(centerX, containerRect.width - halfWidth)
      );

      setPopover((prev) => {
        if (
          prev &&
          prev.href === safeHref &&
          Math.abs(prev.top - topY) < 0.5 &&
          Math.abs(prev.left - clampedX) < 0.5
        ) {
          return prev;
        }
        return {
          href: safeHref,
          top: Math.max(8, topY),
          left: clampedX,
        };
      });
    };

    const handleBlur = () => {
      window.requestAnimationFrame(() => {
        if (isInteractingRef.current) return;
        const active = document.activeElement;
        if (
          active &&
          (popoverRef.current?.contains(active) ||
            editor.view.dom.contains(active))
        ) {
          return;
        }
        setPopover(null);
      });
    };

    const handlePointerUp = () => {
      isInteractingRef.current = false;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopover(null);
      }
    };

    editor.on('selectionUpdate', update);
    editor.on('transaction', update);
    editor.on('focus', update);
    editor.on('blur', handleBlur);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', update);

    update();

    return () => {
      editor.off('selectionUpdate', update);
      editor.off('transaction', update);
      editor.off('focus', update);
      editor.off('blur', handleBlur);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', update);
    };
  }, [editor, containerRef]);

  useEffect(() => {
    setCopied(false);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, [popover?.href]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!popover) return null;

  const external = isExternalHttpUrl(popover.href);
  const displayUrl = formatLinkDisplay(popover.href);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(popover.href);
      setCopied(true);
      onFeedback?.('Copied link URL');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1600);
    } catch {
      onFeedback?.('Could not copy link URL');
    }
  };

  return (
    <div
      ref={popoverRef}
      role="region"
      aria-label="Link actions"
      style={{
        transform: `translate3d(${popover.left}px, ${popover.top}px, 0) translateX(-50%)`,
      }}
      onMouseDown={(e) => {
        e.preventDefault();
      }}
      onPointerDown={(e) => {
        isInteractingRef.current = true;
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto cursor-default absolute top-0 left-0 z-20 flex max-w-[min(340px,calc(100%-16px))] items-center gap-1 rounded-lg border border-[#E2E6EE] bg-[#FFFFFF] px-2 py-1 shadow-[0_8px_24px_-6px_rgba(15,23,42,0.16)] transition-opacity duration-150 dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_10px_28px_-6px_rgba(0,0,0,0.58)]"
    >
      <a
        href={popover.href}
        target={external ? '_blank' : undefined}
        rel={external ? 'noopener noreferrer nofollow' : undefined}
        title={`Open ${popover.href}`}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1.5 py-1 text-xs font-medium text-[#2563EB] transition-colors hover:bg-[#EFF4FF] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#60A5FA] dark:hover:bg-[#1E2E4A]"
      >
        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
        <span className="max-w-[180px] truncate">{displayUrl}</span>
      </a>

      <div
        aria-hidden="true"
        className="h-4 w-px shrink-0 bg-[#E6E9EF] dark:bg-[#2B313F]"
      />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => void handleCopy()}
        title={copied ? 'Copied' : 'Copy link URL'}
        aria-label={copied ? 'Copied link URL' : 'Copy link URL'}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#475060] transition-colors hover:bg-[#F3F5F8] hover:text-[#111318] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-white"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[#16A34A] dark:text-[#4ADE80]" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={onOpenLinkModal}
        title={tEditor('toolbar.editLink')}
        aria-label={tEditor('toolbar.editLink')}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#475060] transition-colors hover:bg-[#F3F5F8] hover:text-[#111318] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-white"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          editor.chain().focus().extendMarkRange('link').unsetLink().run();
          setPopover(null);
        }}
        title={tEditor('toolbar.removeLink')}
        aria-label={tEditor('toolbar.removeLink')}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#475060] transition-colors hover:bg-[#F3F5F8] hover:text-[#DC2626] dark:text-[#AEB6C5] dark:hover:bg-[#242934] dark:hover:text-[#F87171]"
      >
        <Unlink className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
