import { Extension } from '@tiptap/core';
import { getDraggableBlocks, moveDraggableBlock } from './blockDrag';

export interface KeyboardBlockMoveOptions {
  onMoveFeedback?: (message: string) => void;
}

/**
 * Provides WCAG 2.2 keyboard parity for left/right drag handles:
 * Alt+ArrowUp / Alt+ArrowDown moves the active paragraph, heading, image collage,
 * or list item (including nested children) cleanly among its neighbors.
 */
export const KeyboardBlockMove = Extension.create<KeyboardBlockMoveOptions>({
  name: 'keyboardBlockMove',

  addOptions() {
    return {
      onMoveFeedback: undefined,
    };
  },

  addKeyboardShortcuts() {
    const moveCurrent = (direction: 'up' | 'down'): boolean => {
      const { editor } = this;
      const { view, state } = editor;
      if (view.composing) return false;

      const blocks = getDraggableBlocks(view);
      if (blocks.length < 2) return false;

      const selPos = state.selection.from;

      // Pick the deepest block containing the current cursor/selection
      const containing = blocks
        .filter((b) => selPos >= b.pos && selPos <= b.endPos)
        .sort((a, b) => b.depth - a.depth);

      const current = containing[0];
      if (!current) return false;

      // First try moving within the same list/depth siblings
      const siblings = blocks.filter(
        (b) => b.depth === current.depth && b.listPos === current.listPos
      );
      const siblingIdx = siblings.findIndex((b) => b.pos === current.pos);
      const targetSiblingIdx =
        direction === 'up' ? siblingIdx - 1 : siblingIdx + 1;

      if (
        siblingIdx !== -1 &&
        targetSiblingIdx >= 0 &&
        targetSiblingIdx < siblings.length
      ) {
        const moved = moveDraggableBlock(
          view,
          current,
          siblings[targetSiblingIdx],
          direction === 'up' ? 'before' : 'after'
        );
        if (moved) {
          this.options.onMoveFeedback?.(
            current.kind === 'block'
              ? `Moved block ${direction}`
              : `Moved list item ${direction}`
          );
          return true;
        }
      }

      // Fallback for top-level blocks or crossing between a top-level list and neighboring blocks
      const topLevel = blocks.filter((b) => b.depth === 0);
      const topIdx = topLevel.findIndex((b) => b.pos === current.pos);
      const targetTopIdx = direction === 'up' ? topIdx - 1 : topIdx + 1;

      if (
        topIdx !== -1 &&
        targetTopIdx >= 0 &&
        targetTopIdx < topLevel.length
      ) {
        const moved = moveDraggableBlock(
          view,
          current,
          topLevel[targetTopIdx],
          direction === 'up' ? 'before' : 'after'
        );
        if (moved) {
          this.options.onMoveFeedback?.(`Moved block ${direction}`);
          return true;
        }
      }

      return false;
    };

    return {
      'Alt-ArrowUp': () => moveCurrent('up'),
      'Alt-ArrowDown': () => moveCurrent('down'),
    };
  },
});
