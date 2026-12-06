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
  findDropTarget,
  findHoveredBlock,
  getDraggableBlocks,
  getHandleBounds,
  moveDraggableBlock,
} from '../editor/blockDrag';
import type { ToolbarPreferences } from '../editor/toolbarConfig';
import { SelectionBubble } from './SelectionBubble';

interface WysiwygSurfaceProps {
  editor: Editor;
  toolbarPrefs: ToolbarPreferences;
  onOpenLinkModal: () => void;
  onBlockFeedback?: (msg: string) => void;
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
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hovered, setHovered] = useState<HandleVisual | null>(null);
  const [menuBlock, setMenuBlock] = useState<HandleVisual | null>(null);
  const [menuOffsetY, setMenuOffsetY] = useState(0);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [dragGhost, setDragGhost] = useState<DragOverlay | null>(null);
  const isDraggingBlockRef = useRef(false);
  const isHoveringHandleRef = useRef(false);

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

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (isDraggingBlockRef.current || menuBlock || isHoveringHandleRef.current) {
        return;
      }
      const container = containerRef.current;
      if (!container) return;

      const containerRect = container.getBoundingClientRect();
      const blocks = getDraggableBlocks(editor.view);
      const found = findHoveredBlock(blocks, e.clientX, e.clientY, containerRect);

      if (!found) {
        setHovered(null);
        return;
      }

      const { top, left, height } = getHandleBounds(found, containerRect);

      setHovered((prev) => {
        if (
          prev &&
          prev.block.pos === found.pos &&
          Math.abs(prev.top - top) < 1 &&
          Math.abs(prev.left - left) < 1 &&
          Math.abs(prev.height - height) < 1
        ) {
          return prev;
        }
        return { block: found, top, left, height };
      });
    },
    [editor, menuBlock]
  );

  const handleMouseLeave = useCallback(() => {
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

    const freshBlocks = getDraggableBlocks(editor.view);
    const sourceBlock =
      freshBlocks.find((b) => b.pos === visual.block.pos) ?? visual.block;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;

      if (!movedEnough && Math.hypot(dx, dy) >= 5) {
        movedEnough = true;
        isDraggingBlockRef.current = true;
        setMenuBlock(null);
        sourceBlock.dom.classList.add('folio-block-dragging');
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
      }

      if (!movedEnough) return;

      const container = containerRef.current;
      if (!container) return;
      const containerRect = container.getBoundingClientRect();
      const blocksNow = getDraggableBlocks(editor.view);
      const target = findDropTarget(
        blocksNow,
        sourceBlock,
        moveEvent.clientX,
        moveEvent.clientY,
        containerRect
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
      sourceBlock.dom.classList.remove('folio-block-dragging');
      document.body.style.userSelect = '';
      document.body.style.cursor = '';

      if (movedEnough) {
        isDraggingBlockRef.current = false;
        setDropTarget(null);
        setDragGhost(null);
        setHovered(null);

        if (latestTarget) {
          const moved = moveDraggableBlock(
            editor.view,
            sourceBlock,
            latestTarget.target,
            latestTarget.placement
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
        // Short click on handle -> toggle block quick actions menu near click point
        setMenuOffsetY(clickRelativeY);
        setMenuBlock((curr) =>
          curr && curr.block.pos === visual.block.pos ? null : visual
        );
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Focus a specific block and run an action
  const selectBlockInner = (block: DraggableBlock) => {
    const innerPos =
      block.kind === 'block'
        ? Math.min(block.pos + 1, editor.state.doc.content.size - 1)
        : Math.min(block.pos + 2, editor.state.doc.content.size - 1);
    const tr = editor.state.tr.setSelection(
      TextSelection.near(editor.state.doc.resolve(innerPos))
    );
    editor.view.dispatch(tr);
    editor.view.focus();
  };

  const handleQuickMove = (block: DraggableBlock, direction: 'up' | 'down') => {
    const blocks = getDraggableBlocks(editor.view);
    const sameLevel = blocks.filter(
      (b) => b.depth === block.depth && b.listPos === block.listPos
    );
    const idx = sameLevel.findIndex((b) => b.pos === block.pos);
    if (idx === -1) return;
    const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (neighborIdx < 0 || neighborIdx >= sameLevel.length) return;
    moveDraggableBlock(
      editor.view,
      sameLevel[idx],
      sameLevel[neighborIdx],
      direction === 'up' ? 'before' : 'after'
    );
    setMenuBlock(null);
    setHovered(null);
  };

  const handleDuplicate = (block: DraggableBlock) => {
    const tr = editor.state.tr.insert(
      block.endPos,
      block.node.copy(block.node.content)
    );
    editor.view.dispatch(tr);
    editor.view.focus();
    setMenuBlock(null);
    onBlockFeedback?.('Duplicated block');
  };

  const handleDelete = (block: DraggableBlock) => {
    const from =
      block.kind !== 'block' &&
      block.listChildCount === 1 &&
      block.listPos !== undefined
        ? block.listPos
        : block.pos;
    const to =
      block.kind !== 'block' &&
      block.listChildCount === 1 &&
      block.listEndPos !== undefined
        ? block.listEndPos
        : block.endPos;

    const tr = editor.state.tr.delete(from, to);
    editor.view.dispatch(tr);
    editor.view.focus();
    setMenuBlock(null);
    setHovered(null);
    onBlockFeedback?.('Deleted block');
  };

  const activeHandle = menuBlock ?? hovered;

  return (
    <div
      ref={containerRef}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className="relative min-h-[560px] w-full px-5 py-8 sm:px-14 sm:py-10"
    >
      {/* Left-Gutter Full-Height Hover Drag Handle */}
      {activeHandle && (
        <div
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
          className="absolute top-0 left-0 z-20 flex items-stretch transition-opacity duration-150"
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
            {/* Subtle vertical guide bar inside tall handles to show exact block span */}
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

          {/* Block Quick Actions Popover */}
          {menuBlock && (
            <div
              style={{ top: `${menuOffsetY}px` }}
              onPointerDown={(e) => e.stopPropagation()}
              className={`absolute ${
                menuBlock.block.isRtl ? 'right-7' : 'left-7'
              } z-40 w-52 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1.5 shadow-[0_14px_32px_-8px_rgba(15,23,42,0.16)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_14px_36px_-8px_rgba(0,0,0,0.6)]`}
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
                {[
                  {
                    label: 'Paragraph',
                    icon: Pilcrow,
                    action: () => editor.chain().focus().setParagraph().run(),
                  },
                  {
                    label: 'Heading 1',
                    icon: Heading1,
                    action: () =>
                      editor.chain().focus().setHeading({ level: 1 }).run(),
                  },
                  {
                    label: 'Heading 2',
                    icon: Heading2,
                    action: () =>
                      editor.chain().focus().setHeading({ level: 2 }).run(),
                  },
                  {
                    label: 'Heading 3',
                    icon: Heading3,
                    action: () =>
                      editor.chain().focus().setHeading({ level: 3 }).run(),
                  },
                  {
                    label: 'Bullet list',
                    icon: List,
                    action: () => editor.chain().focus().toggleBulletList().run(),
                  },
                  {
                    label: 'Numbered list',
                    icon: ListOrdered,
                    action: () =>
                      editor.chain().focus().toggleOrderedList().run(),
                  },
                  {
                    label: 'Checklist',
                    icon: CheckSquare,
                    action: () => editor.chain().focus().toggleTaskList().run(),
                  },
                  {
                    label: 'Quote',
                    icon: Quote,
                    action: () => editor.chain().focus().toggleBlockquote().run(),
                  },
                ].map(({ label, icon: Icon, action }) => (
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
          className="pointer-events-none absolute top-0 left-0 z-20 rounded-md border border-[#2563EB]/30 bg-[#2563EB]/[0.07] dark:border-[#60A5FA]/35 dark:bg-[#60A5FA]/[0.10]"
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
          className="pointer-events-none absolute top-0 left-0 z-30 h-[2px] rounded-full bg-[#2563EB] dark:bg-[#60A5FA]"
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

      {/* ProseMirror Writing Canvas */}
      <EditorContent editor={editor} />
    </div>
  );
};
