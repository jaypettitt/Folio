import React from 'react';
import type { Editor } from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Copy,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Pilcrow,
  Quote,
  Trash2,
} from 'lucide-react';
import type { DraggableBlock } from '../blockDrag';

export interface BlockActionMenuProps {
  editor: Editor;
  block: DraggableBlock;
  offsetY: number;
  disableBuiltInTaskList?: boolean;
  onQuickMove: (block: DraggableBlock, direction: 'up' | 'down') => void;
  onSelectBlockInner: (block: DraggableBlock) => void;
  onDuplicate: (block: DraggableBlock) => void;
  onDelete: (block: DraggableBlock) => void;
  onClose: () => void;
}

export const BlockActionMenu: React.FC<BlockActionMenuProps> = ({
  editor,
  block,
  offsetY,
  disableBuiltInTaskList = false,
  onQuickMove,
  onSelectBlockInner,
  onDuplicate,
  onDelete,
  onClose,
}) => {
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

  return (
    <div
      style={{ top: `${offsetY}px` }}
      onPointerDown={(e) => e.stopPropagation()}
      className={`cursor-default absolute ${
        block.isRtl ? 'right-7' : 'left-7'
      } z-20 w-52 rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-1.5 shadow-[0_14px_32px_-8px_rgba(15,23,42,0.16)] dark:border-[#2A303D] dark:bg-[#191D25] dark:shadow-[0_14px_36px_-8px_rgba(0,0,0,0.6)]`}
    >
      <div className="px-2 py-1 text-[11px] font-medium text-[#7A8291] dark:text-[#848E9F]">
        Reorder
      </div>
      <div className="grid grid-cols-2 gap-1 pb-1">
        <button
          type="button"
          onClick={() => onQuickMove(block, 'up')}
          className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
        >
          <ArrowUp className="h-3.5 w-3.5 text-[#7A8291]" />
          Move up
        </button>
        <button
          type="button"
          onClick={() => onQuickMove(block, 'down')}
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
              onSelectBlockInner(block);
              action();
              onClose();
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
        onClick={() => onDuplicate(block)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
      >
        <Copy className="h-3.5 w-3.5 text-[#7A8291]" />
        Duplicate
      </button>
      <button
        type="button"
        onClick={() => onDelete(block)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] dark:text-[#F87171] dark:hover:bg-[#2D1A1D]"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Delete
      </button>
    </div>
  );
};
