import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EditorContent, type Editor } from '@tiptap/react';
import { TextSelection } from '@tiptap/pm/state';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Copy,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Trash2,
} from 'lucide-react';
import {
  type DraggableBlock,
  type DropTarget,
  type FlatIndentConfig,
  canGroupFlatNodes,
  findDropTarget,
  findHoveredBlock,
  findMatchingBlock,
  getDraggableBlocks,
  getHandleBounds,
  moveDraggableBlock,
} from '../blockDrag';
import { sanitizeLinkUrl } from '../sanitize';
import {
  buildSurfaceClickTransaction,
  classifySurfaceClickZone,
} from '../surfaceClick';
import type { ToolbarPreferences } from '../toolbarConfig';
import { LinkPopover } from './LinkPopover';
import { SelectionBubble } from './SelectionBubble';

export interface EditorOverlayContext {
  editor: Editor | null;
  containerRef: React.RefObject<HTMLDivElement | null>;
}

export interface WysiwygSurfaceProps {
  editor: Editor;
  toolbarPrefs: ToolbarPreferences;
  onOpenLinkModal: () => void;
  onBlockFeedback?: (msg: string) => void;
  flatIndent?: FlatIndentConfig;
  disableBuiltInTaskList?: boolean;
  renderOverlay?: (context: EditorOverlayContext) => React.ReactNode;
}

interface HandleVisual {
  block: DraggableBlock;
  top: number;
  left: number;
  height: number;
}

interface DragOverlay {
  label: string;
  actionHint?: string;
  x: number;
  y: number;
}

export const WysiwygSurface: React.FC<WysiwygSurfaceProps> = ({
  editor,
  toolbarPrefs,
  onOpenLinkModal,
  onBlockFeedback,
  flatIndent,
  disableBuiltInTaskList = false,
  renderOverlay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleElRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<HandleVisual | null>(null);
  const [menuBlock, setMenuBlock] = useState<HandleVisual | null>(null);
  const [menuOffsetY, setMenuOffsetY] = useState(0);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragGhost, setDragGhost] = useState<DragOverlay | null>(null);
  const isDraggingBlockRef = useRef(false);
  const isHoveringHandleRef = useRef(false);
  const surfacePointerDownRef = useRef<{ x: number; y: number } | null>(null);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);
  const hoveredRef = useRef<HandleVisual | null>(null);
  hoveredRef.current = hovered;
  const menuBlockRef = useRef<HandleVisual | null>(null);
  menuBlockRef.current = menuBlock;
  const flatIndentRef = useRef(flatIndent);
  flatIndentRef.current = flatIndent;

  const updateVisualIfChanged = useCallback(
    (
      setter: React.Dispatch<React.SetStateAction<HandleVisual | null>>,
      block: DraggableBlock,
      containerRect: DOMRect
    ) => {
      const { top, left, height } = getHandleBounds(block, containerRect);
      setter((prev) => {
        if (
          prev &&
          prev.block.pos === block.pos &&
          prev.block.endPos === block.endPos &&
          prev.block.dom === block.dom &&
          prev.block.hasNestedList === block.hasNestedList &&
          Math.abs(prev.top - top) < 0.5 &&
          Math.abs(prev.left - left) < 0.5 &&
          Math.abs(prev.height - height) < 0.5
        ) {
          return prev;
        }
        return { block, top, left, height };
      });
    },
    []
  );

  // Clear stale hover-lock if the active handle unmounts
  useEffect(() => {
    if (!hovered && !menuBlock) {
      isHoveringHandleRef.current = false;
    }
  }, [hovered, menuBlock]);

  // Close block action popover on outside click or Escape
  useEffect(() => {
    if (!menuBlock) return;
    const handleClickOutside = () => setMenuBlock(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuBlock(null);
    };
    window.addEventListener('pointerdown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuBlock]);

  // Keep active grab handles synced with live block geometry and prune ghost handles
  useEffect(() => {
    let rafId: number | null = null;

    const syncHandles = () => {
      rafId = null;
      if (isDraggingBlockRef.current) return;

      const container = containerRef.current;
      if (!container || !editor.view || editor.isDestroyed) {
        setHovered(null);
        setMenuBlock(null);
        isHoveringHandleRef.current = false;
        return;
      }

      const containerRect = container.getBoundingClientRect();
      const blocks = getDraggableBlocks(editor.view, flatIndentRef.current);

      const currentMenu = menuBlockRef.current;
      if (currentMenu) {
        const matched = findMatchingBlock(blocks, currentMenu.block);
        if (!matched) {
          setMenuBlock(null);
          isHoveringHandleRef.current = false;
        } else {
          updateVisualIfChanged(setMenuBlock, matched, containerRect);
        }
      }

      const pointer = lastPointerRef.current;
      if (!pointer) {
        if (hoveredRef.current) {
          setHovered(null);
        }
        isHoveringHandleRef.current = false;
        return;
      }

      const insideContainer =
        pointer.x >= containerRect.left &&
        pointer.x <= containerRect.right &&
        pointer.y >= containerRect.top &&
        pointer.y <= containerRect.bottom;

      if (!insideContainer) {
        setHovered(null);
        isHoveringHandleRef.current = false;
        return;
      }

      const elAtPoint = document.elementFromPoint(pointer.x, pointer.y);
      if (elAtPoint && !container.contains(elAtPoint)) {
        setHovered(null);
        isHoveringHandleRef.current = false;
        return;
      }

      const handleEl = handleElRef.current;
      const pointerOnHandle = Boolean(
        handleEl && elAtPoint && handleEl.contains(elAtPoint)
      );
      isHoveringHandleRef.current = pointerOnHandle;

      if (pointerOnHandle && hoveredRef.current) {
        const matched = findMatchingBlock(blocks, hoveredRef.current.block);
        if (matched) {
          const bounds = getHandleBounds(matched, containerRect);
          const handleTopY = containerRect.top + bounds.top;
          const handleBottomY = handleTopY + bounds.height;
          if (pointer.y >= handleTopY - 8 && pointer.y <= handleBottomY + 8) {
            updateVisualIfChanged(setHovered, matched, containerRect);
            return;
          }
        }
        isHoveringHandleRef.current = false;
      }

      const found = findHoveredBlock(blocks, pointer.x, pointer.y, containerRect);
      if (!found) {
        setHovered(null);
        return;
      }
      updateVisualIfChanged(setHovered, found, containerRect);
    };

    const scheduleSync = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncHandles);
    };

    const handleTransaction = ({
      transaction,
    }: {
      transaction: { docChanged: boolean };
    }) => {
      if (transaction.docChanged) {
        scheduleSync();
      }
    };

    const handleWindowBlur = () => {
      lastPointerRef.current = null;
      isHoveringHandleRef.current = false;
      if (!isDraggingBlockRef.current) {
        setHovered(null);
      }
    };

    editor.on('update', scheduleSync);
    editor.on('transaction', handleTransaction);
    window.addEventListener('scroll', scheduleSync, {
      capture: true,
      passive: true,
    });
    window.addEventListener('resize', scheduleSync, { passive: true });
    window.addEventListener('blur', handleWindowBlur);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleSync);
      if (containerRef.current) {
        resizeObserver.observe(containerRef.current);
      }
      if (editor.view?.dom) {
        resizeObserver.observe(editor.view.dom);
      }
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      editor.off('update', scheduleSync);
      editor.off('transaction', handleTransaction);
      window.removeEventListener('scroll', scheduleSync, true);
      window.removeEventListener('resize', scheduleSync);
      window.removeEventListener('blur', handleWindowBlur);
      resizeObserver?.disconnect();
    };
  }, [editor, updateVisualIfChanged]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      lastPointerRef.current = { x: e.clientX, y: e.clientY };

      if (isDraggingBlockRef.current || menuBlock) {
        return;
      }

      const handleEl = handleElRef.current;
      if (
        isHoveringHandleRef.current &&
        handleEl &&
        handleEl.contains(e.target as Node)
      ) {
        return;
      }
      isHoveringHandleRef.current = false;

      const container = containerRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();
      const blocks = getDraggableBlocks(editor.view, flatIndentRef.current);
      const found = findHoveredBlock(blocks, e.clientX, e.clientY, containerRect);

      if (!found) {
        setHovered(null);
        return;
      }

      updateVisualIfChanged(setHovered, found, containerRect);
    },
    [editor, menuBlock, updateVisualIfChanged]
  );

  const handleMouseLeave = useCallback(() => {
    lastPointerRef.current = null;
    isHoveringHandleRef.current = false;
    if (!isDraggingBlockRef.current && !menuBlock) {
      setHovered(null);
    }
  }, [menuBlock]);

  const startHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    visual: HandleVisual
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const buttonRect = e.currentTarget.getBoundingClientRect();
    const clickRelativeY = Math.max(
      0,
      Math.min(e.clientY - buttonRect.top + 8, visual.height)
    );

    let movedEnough = false;
    let latestTarget: DropTarget | null = null;

    const freshBlocks = getDraggableBlocks(editor.view, flatIndentRef.current);
    const sourceBlock =
      freshBlocks.find((b) => b.pos === visual.block.pos) ?? visual.block;
    const draggedDoms = sourceBlock.subtreeDoms ?? [sourceBlock.dom];

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!movedEnough && Math.hypot(dx, dy) >= 5) {
        movedEnough = true;
        isDraggingBlockRef.current = true;
        setMenuBlock(null);
        for (const el of draggedDoms) {
          el.classList.add('folio-block-dragging');
        }
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
      }

      if (!movedEnough) return;

      const container = containerRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const blocksNow = getDraggableBlocks(editor.view, flatIndentRef.current);
      const target = findDropTarget(
        blocksNow,
        sourceBlock,
        moveEvent.clientX,
        moveEvent.clientY,
        containerRect,
        flatIndentRef.current
      );
      latestTarget = target;
      setDropTarget(target);
      const baseLabel = sourceBlock.hasNestedList
        ? `${sourceBlock.label} (+ nested items)`
        : sourceBlock.label;
      setDragGhost({
        label: baseLabel,
        actionHint:
          target?.placement === 'inside'
            ? `Nest inside "${target.target.label}"`
            : undefined,
        x: moveEvent.clientX + 14,
        y: moveEvent.clientY - 14,
      });
    };

    const onPointerUp = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      for (const el of draggedDoms) {
        el.classList.remove('folio-block-dragging');
      }
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      if (movedEnough) {
        isDraggingBlockRef.current = false;
        isHoveringHandleRef.current = false;
        setDropTarget(null);
        setDragGhost(null);
        setHovered(null);

        if (latestTarget) {
          const moved = moveDraggableBlock(
            editor.view,
            sourceBlock,
            latestTarget.target,
            latestTarget.placement,
            flatIndentRef.current
          );
          if (moved && onBlockFeedback) {
            if (latestTarget.placement === 'inside') {
              onBlockFeedback(
                `Nested item under "${latestTarget.target.label}"`
              );
            } else {
              onBlockFeedback(
                sourceBlock.hasNestedList
                  ? 'Reordered item and nested children'
                  : sourceBlock.kind === 'block'
                    ? 'Reordered block'
                    : 'Reordered list item'
              );
            }
          }
        }
      } else {
        setMenuOffsetY(clickRelativeY);
        setMenuBlock((curr) =>
          curr && curr.block.pos === visual.block.pos ? null : visual
        );
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const selectBlockInner = (block: DraggableBlock) => {
    const innerPos =
      block.kind === 'block' || block.kind === 'flatIndent'
        ? Math.min(block.pos + 1, editor.state.doc.content.size - 1)
        : Math.min(block.pos + 2, editor.state.doc.content.size - 1);
    const tr = editor.state.tr.setSelection(
      TextSelection.near(editor.state.doc.resolve(innerPos))
    );
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const handleQuickMove = (block: DraggableBlock, direction: 'up' | 'down') => {
    const flatIndent = flatIndentRef.current;
    const blocks = getDraggableBlocks(editor.view, flatIndent);
    const sameLevel = blocks.filter((b) =>
      block.kind === 'flatIndent'
        ? b.kind === 'flatIndent' &&
          b.depth === block.depth &&
          b.parentItemPos === block.parentItemPos &&
          canGroupFlatNodes(b.node, block.node, flatIndent)
        : b.depth === block.depth && b.listPos === block.listPos
    );
    const idx = sameLevel.findIndex((b) => b.pos === block.pos);
    const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
    let sourceBlock: DraggableBlock | undefined;
    let targetBlock: DraggableBlock | undefined;
    if (idx !== -1 && neighborIdx >= 0 && neighborIdx < sameLevel.length) {
      sourceBlock = sameLevel[idx];
      targetBlock = sameLevel[neighborIdx];
    } else if (block.depth === 0) {
      const topLevel = blocks.filter((b) => b.depth === 0);
      const topIdx = topLevel.findIndex((b) => b.pos === block.pos);
      const topNeighbor = direction === 'up' ? topIdx - 1 : topIdx + 1;
      if (topIdx !== -1 && topNeighbor >= 0 && topNeighbor < topLevel.length) {
        sourceBlock = topLevel[topIdx];
        targetBlock = topLevel[topNeighbor];
      }
    }
    if (!sourceBlock || !targetBlock) return;
    moveDraggableBlock(
      editor.view,
      sourceBlock,
      targetBlock,
      direction === 'up' ? 'before' : 'after',
      flatIndent
    );
    setMenuBlock(null);
    setHovered(null);
  };

  const handleDuplicate = (block: DraggableBlock) => {
    const content =
      block.kind === 'flatIndent' && block.hasNestedList
        ? editor.state.doc.slice(block.pos, block.endPos).content
        : block.node.copy(block.node.content);
    const tr = editor.state.tr.insert(block.endPos, content);
    editor.view.dispatch(tr);
    editor.view.focus();
    setMenuBlock(null);
    onBlockFeedback?.('Duplicated block');
  };

  const handleDelete = (block: DraggableBlock) => {
    const isListItem = block.kind === 'listItem' || block.kind === 'taskItem';
    const from =
      isListItem && block.listChildCount === 1 && block.listPos !== undefined
        ? block.listPos
        : block.pos;
    const to =
      isListItem && block.listChildCount === 1 && block.listEndPos !== undefined
        ? block.listEndPos
        : block.endPos;

    const tr = editor.state.tr.delete(from, to);
    editor.view.dispatch(tr);
    editor.view.focus();
    setMenuBlock(null);
    setHovered(null);
    onBlockFeedback?.('Deleted block');
  };

  const turnIntoItems = [
    {
      label: 'Paragraph',
      icon: Pilcrow,
      action: () => editor.chain().focus().setParagraph().run(),
    },
    {
      label: 'Heading 1',
      icon: Heading1,
      action: () => editor.chain().focus().setHeading({ level: 1 }).run(),
    },
    {
      label: 'Heading 2',
      icon: Heading2,
      action: () => editor.chain().focus().setHeading({ level: 2 }).run(),
    },
    {
      label: 'Heading 3',
      icon: Heading3,
      action: () => editor.chain().focus().setHeading({ level: 3 }).run(),
    },
    {
      label: 'Bullet list',
      icon: List,
      action: () => editor.chain().focus().toggleBulletList().run(),
    },
    {
      label: 'Numbered list',
      icon: ListOrdered,
      action: () => editor.chain().focus().toggleOrderedList().run(),
    },
    ...(disableBuiltInTaskList
      ? []
      : [
          {
            label: 'Checklist',
            icon: CheckSquare,
            action: () => editor.chain().focus().toggleTaskList().run(),
          },
        ]),
    {
      label: 'Quote',
      icon: Quote,
      action: () => editor.chain().focus().toggleBlockquote().run(),
    },
  ];

  const isOpenSurfaceTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Node)) return false;
    const container = containerRef.current;
    if (!container) return false;
    if (editor.view.dom.contains(target)) return false;
    return (
      target === container || target === editor.view.dom.parentElement
    );
  };

  const handleSurfacePointerDown = (
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (
      e.button !== 0 ||
      isDraggingBlockRef.current ||
      menuBlockRef.current !== null ||
      !isOpenSurfaceTarget(e.target)
    ) {
      surfacePointerDownRef.current = null;
      return;
    }
    surfacePointerDownRef.current = { x: e.clientX, y: e.clientY };
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // Allow Ctrl+Click / Cmd+Click directly on any rendered link to follow it
    if ((e.ctrlKey || e.metaKey) && e.target instanceof Element) {
      const anchor = e.target.closest('a');
      if (anchor && editor.view.dom.contains(anchor)) {
        const safeUrl = sanitizeLinkUrl(anchor.getAttribute('href') ?? '');
        if (safeUrl) {
          e.preventDefault();
          const linkEl = document.createElement('a');
          linkEl.href = safeUrl;
          linkEl.style.display = 'none';
          if (/^https?:\/\//i.test(safeUrl)) {
            linkEl.target = '_blank';
            linkEl.rel = 'noopener noreferrer nofollow';
          }
          document.body.appendChild(linkEl);
          linkEl.click();
          linkEl.remove();
          return;
        }
      }
    }

    const start = surfacePointerDownRef.current;
    surfacePointerDownRef.current = null;
    if (!start || isDraggingBlockRef.current || !editor.isEditable) return;
    if (!isOpenSurfaceTarget(e.target)) return;

    const movedDist = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (movedDist > 5) return;

    const proseRect = editor.view.dom.getBoundingClientRect();
    const zone = classifySurfaceClickZone(e.clientY, proseRect);

    let resolvedPos: number | null = null;
    let sideBias: 1 | -1 = -1;

    if (zone === 'beside' && proseRect.width > 0) {
      const clickedLeftOfContent = e.clientX < proseRect.left;
      const clampedX = clickedLeftOfContent
        ? proseRect.left + Math.min(4, proseRect.width / 2)
        : proseRect.right - Math.min(4, proseRect.width / 2);
      sideBias = clickedLeftOfContent ? 1 : -1;
      const hit = editor.view.posAtCoords({ left: clampedX, top: e.clientY });
      if (hit) {
        resolvedPos = hit.pos;
      }
    }

    const tr = buildSurfaceClickTransaction(
      editor.state,
      zone,
      resolvedPos,
      sideBias
    );
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const activeHandle = menuBlock ?? hovered;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onPointerDown={handleSurfacePointerDown}
      onClick={handleSurfaceClick}
      className="relative min-h-[560px] w-full cursor-text px-5 py-8 sm:px-14 sm:py-10"
    >
      {/* Left-Gutter Full-Height Hover Drag Handle */}
      {activeHandle && (
        <div
          ref={handleElRef}
          style={{
            transform: `translate3d(${activeHandle.left}px, ${activeHandle.top}px, 0)`,
            height: `${activeHandle.height}px`,
          }}
          onMouseEnter={() => {
            isHoveringHandleRef.current = true;
          }}
          onMouseLeave={() => {
            isHoveringHandleRef.current = false;
          }}
          className="absolute top-0 left-0 z-10 flex items-stretch transition-opacity duration-150"
        >
          <button
            type="button"
            aria-label={
              activeHandle.block.hasNestedList
                ? 'Drag to reorder item and its nested items, or click for block actions'
                : 'Drag to reorder block, or click for block actions'
            }
            title={
              activeHandle.block.hasNestedList
                ? 'Drag to move with nested items · Click for options'
                : 'Drag to reorder · Click for options'
            }
            onPointerDown={(e) => startHandlePointerDown(e, activeHandle)}
            className={`group relative flex h-full w-5 items-center justify-center rounded-md border transition-colors ${
              menuBlock
                ? 'border-[#BFDBFE] bg-[#EFF4FF] text-[#2563EB] dark:border-[#2B426B] dark:bg-[#1E2E4A] dark:text-[#60A5FA]'
                : 'border-transparent bg-[#F1F3F7]/75 text-[#8A93A4] hover:border-[#DCE2EC] hover:bg-[#E8ECF4] hover:text-[#2E3440] dark:bg-[#1D222D]/80 dark:text-[#6C778C] dark:hover:border-[#2F3748] dark:hover:bg-[#252B38] dark:hover:text-[#E5E9F0]'
            } cursor-grab active:cursor-grabbing`}
          >
            {activeHandle.height > 44 && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-y-2 left-1/2 w-[1.5px] -translate-x-1/2 rounded-full transition-colors ${
                  menuBlock
                    ? 'bg-[#93C5FD]/70 dark:bg-[#3B82F6]/45'
                    : 'bg-[#D5DCE6]/80 group-hover:bg-[#B8C2D4] dark:bg-[#2D3545] dark:group-hover:bg-[#465169]'
                }`}
              />
            )}
            <span
              className={`relative z-10 flex items-center justify-center rounded py-0.5 ${
                activeHandle.height > 44
                  ? menuBlock
                    ? 'bg-[#EFF4FF] dark:bg-[#1E2E4A]'
                    : 'bg-[#F1F3F7] group-hover:bg-[#E8ECF4] dark:bg-[#1D222D] dark:group-hover:bg-[#252B38]'
                  : ''
              }`}
            >
              <GripVertical className="h-3.5 w-3.5" />
            </span>
          </button>

          {menuBlock && (
            <div
              style={{ top: `${menuOffsetY}px` }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`cursor-default absolute ${
                menuBlock.block.isRtl ? 'right-7' : 'left-7'
              } z-20 w-52 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1.5 shadow-[0_14px_32px_-8px_rgba(15,23,42,0.16)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_14px_36px_-8px_rgba(0,0,0,0.6)]`}
            >
              <div className="px-2 py-1 text-[11px] font-medium text-[#7A8291] dark:text-[#848E9F]">
                Reorder
              </div>
              <div className="grid grid-cols-2 gap-1 pb-1">
                <button
                  type="button"
                  onClick={() => handleQuickMove(menuBlock.block, 'up')}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
                >
                  <ArrowUp className="h-3.5 w-3.5 text-[#7A8291]" />
                  Move up
                </button>
                <button
                  type="button"
                  onClick={() => handleQuickMove(menuBlock.block, 'down')}
                  className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
                >
                  <ArrowDown className="h-3.5 w-3.5 text-[#7A8291]" />
                  Move down
                </button>
              </div>

              <div className="my-1 h-px bg-[#ECEFF4] dark:bg-[#262C38]" />

              <div className="px-2 py-1 text-[11px] font-medium text-[#7A8291] dark:text-[#848E9F]">
                Turn into
              </div>
              <div className="space-y-0.5">
                {turnIntoItems.map(({ label, icon: Icon, action }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => {
                      selectBlockInner(menuBlock.block);
                      action();
                      setMenuBlock(null);
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
                  >
                    <Icon className="h-3.5 w-3.5 text-[#7A8291]" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <div className="my-1 h-px bg-[#ECEFF4] dark:bg-[#262C38]" />

              <button
                type="button"
                onClick={() => handleDuplicate(menuBlock.block)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
              >
                <Copy className="h-3.5 w-3.5 text-[#7A8291]" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => handleDelete(menuBlock.block)}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] dark:text-[#F87171] dark:hover:bg-[#2D1A1D]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>
          )}
        </div>
      )}

      {/* Subtle Parent Row Highlight when Nesting a Child Item */}
      {dropTarget?.placement === 'inside' && dropTarget.highlightRect && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${dropTarget.highlightRect.left}px, ${dropTarget.highlightRect.top}px, 0)`,
            width: `${dropTarget.highlightRect.width}px`,
            height: `${dropTarget.highlightRect.height}px`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-10 rounded-md border border-[#2563EB]/30 bg-[#2563EB]/[0.07] dark:border-[#60A5FA]/35 dark:bg-[#60A5FA]/[0.10]"
        />
      )}

      {/* Horizontal Drop Target Indicator Line */}
      {dropTarget && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${dropTarget.lineLeft}px, ${dropTarget.lineY}px, 0)`,
            width: `${dropTarget.lineWidth}px`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-20 h-[2px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
        >
          <span
            className={`absolute -top-[3px] h-2 w-2 rounded-full bg-[#2563EB] dark:bg-[#60A5FA] ${
              dropTarget.isRtl ? '-right-[3px]' : '-left-[3px]'
            }`}
          />
        </div>
      )}

      {/* Floating Drag Ghost Snippet */}
      {dragGhost && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${dragGhost.x}px, ${dragGhost.y}px, 0)`,
          }}
          className="pointer-events-none fixed top-0 left-0 z-50 max-w-xs rounded-lg border border-[#D4DCEB] bg-[#FFFFFF]/95 px-3 py-1.5 text-xs font-medium text-[#181B22] shadow-lg backdrop-blur-sm dark:border-[#333C4F] dark:bg-[#1A1F29]/95 dark:text-[#E7EAF0]"
        >
          <div className="truncate">{dragGhost.label}</div>
          {dragGhost.actionHint && (
            <div className="mt-0.5 truncate text-[11px] font-medium text-[#2563EB] dark:text-[#60A5FA]">
              ↳ {dragGhost.actionHint}
            </div>
          )}
        </div>
      )}

      {/* Floating Formatting Menu for Selected Text */}
      <SelectionBubble
        editor={editor}
        containerRef={containerRef}
        toolbarPrefs={toolbarPrefs}
        onOpenLinkModal={onOpenLinkModal}
      />

      {/* Floating Link Popover when Caret Is Inside a Link */}
      <LinkPopover
        editor={editor}
        containerRef={containerRef}
        onOpenLinkModal={onOpenLinkModal}
        onFeedback={onBlockFeedback}
      />

      {/* Optional Host-Provided Overlays (e.g. slash menus, task popovers) */}
      {renderOverlay?.({ editor, containerRef })}

      {/* ProseMirror Writing Canvas */}
      <EditorContent editor={editor} />
    </div>
  );
};
