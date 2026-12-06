import { Fragment, Node as PMNode } from '@tiptap/pm/model';
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';

export type DraggableKind = 'block' | 'listItem' | 'taskItem';

export interface DraggableBlock {
  id: string;
  pos: number;
  endPos: number;
  node: PMNode;
  kind: DraggableKind;
  depth: number;
  hasNestedList: boolean;
  isRtl: boolean;
  parentItemPos?: number;
  listPos?: number;
  listEndPos?: number;
  listType?: 'bulletList' | 'orderedList' | 'taskList';
  listChildCount?: number;
  dom: HTMLElement;
  rect: DOMRect;
  /** Bounds of just this item's own content (excluding any nested child lists) */
  ownRect: DOMRect;
  label: string;
}

export type DropPlacement = 'before' | 'after' | 'inside';

export interface DropTarget {
  target: DraggableBlock;
  placement: DropPlacement;
  lineY: number;
  lineLeft: number;
  lineWidth: number;
  /** Bounds of the target parent row when nesting a child inside it */
  highlightRect?: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  isRtl: boolean;
}

const LIST_NODE_NAMES = new Set(['bulletList', 'orderedList', 'taskList']);
const HANDLE_WIDTH = 20;

function detectIsRtl(dom: HTMLElement): boolean {
  try {
    return window.getComputedStyle(dom).direction === 'rtl';
  } catch {
    return false;
  }
}

function getBlockLabel(node: PMNode): string {
  let text = '';
  if (node.type.name === 'listItem' || node.type.name === 'taskItem') {
    const firstChild = node.firstChild;
    text = (firstChild ? firstChild.textContent : node.textContent)
      .trim()
      .replace(/\s+/g, ' ');
  } else {
    text = node.textContent.trim().replace(/\s+/g, ' ');
  }

  if (text) {
    return text.length > 42 ? `${text.slice(0, 42)}…` : text;
  }
  switch (node.type.name) {
    case 'imageGallery': {
      const count = Array.isArray(node.attrs.images)
        ? node.attrs.images.length
        : 0;
      return count === 1 ? 'Image' : `Image collage (${count} images)`;
    }
    case 'horizontalRule':
      return 'Divider';
    case 'codeBlock':
      return 'Code block';
    case 'blockquote':
      return 'Quote';
    case 'heading':
      return `Heading ${node.attrs.level ?? 1}`;
    default:
      return 'Empty block';
  }
}

function computeOwnRect(
  dom: HTMLElement,
  fullRect: DOMRect,
  hasNestedList: boolean
): DOMRect {
  if (!hasNestedList) return fullRect;

  let top = fullRect.top;
  let bottom = fullRect.top;
  let found = false;

  const inspectElement = (el: HTMLElement) => {
    for (const child of Array.from(el.children)) {
      if (!(child instanceof HTMLElement)) continue;
      const tag = child.tagName;
      if (tag === 'UL' || tag === 'OL') continue;
      if (tag === 'DIV' && el.getAttribute('data-type') === 'taskItem') {
        inspectElement(child);
        continue;
      }
      const r = child.getBoundingClientRect();
      if (r.height > 0) {
        if (!found) {
          top = r.top;
          bottom = r.bottom;
          found = true;
        } else {
          top = Math.min(top, r.top);
          bottom = Math.max(bottom, r.bottom);
        }
      }
    }
  };

  inspectElement(dom);

  if (!found || bottom <= top) {
    return new DOMRect(
      fullRect.left,
      fullRect.top,
      fullRect.width,
      Math.min(28, fullRect.height)
    );
  }

  return new DOMRect(fullRect.left, top, fullRect.width, bottom - top);
}

function collectListItems(
  view: EditorView,
  listNode: PMNode,
  listPos: number,
  depth: number,
  parentItemPos: number | undefined,
  out: DraggableBlock[]
) {
  const listEndPos = listPos + listNode.nodeSize;
  const listType = listNode.type.name as
    | 'bulletList'
    | 'orderedList'
    | 'taskList';
  const listChildCount = listNode.childCount;

  listNode.forEach((itemNode, itemOffset) => {
    const itemPos = listPos + 1 + itemOffset;
    const itemEndPos = itemPos + itemNode.nodeSize;
    const dom = view.nodeDOM(itemPos);

    let hasNestedList = false;
    itemNode.forEach((child) => {
      if (LIST_NODE_NAMES.has(child.type.name)) {
        hasNestedList = true;
      }
    });

    if (dom instanceof HTMLElement) {
      const rect = dom.getBoundingClientRect();
      const ownRect = computeOwnRect(dom, rect, hasNestedList);
      out.push({
        id: `${itemPos}`,
        pos: itemPos,
        endPos: itemEndPos,
        node: itemNode,
        kind: itemNode.type.name === 'taskItem' ? 'taskItem' : 'listItem',
        depth,
        hasNestedList,
        isRtl: detectIsRtl(dom),
        parentItemPos,
        listPos,
        listEndPos,
        listType,
        listChildCount,
        dom,
        rect,
        ownRect,
        label: getBlockLabel(itemNode),
      });
    }

    itemNode.forEach((child, childOffset) => {
      if (LIST_NODE_NAMES.has(child.type.name)) {
        const nestedListPos = itemPos + 1 + childOffset;
        collectListItems(view, child, nestedListPos, depth + 1, itemPos, out);
      }
    });
  });
}

export function getDraggableBlocks(view: EditorView): DraggableBlock[] {
  const blocks: DraggableBlock[] = [];
  const doc = view.state.doc;

  doc.forEach((node, offset) => {
    const pos = offset;
    const endPos = pos + node.nodeSize;

    if (LIST_NODE_NAMES.has(node.type.name)) {
      collectListItems(view, node, pos, 0, undefined, blocks);
    } else {
      const dom = view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        const rect = dom.getBoundingClientRect();
        blocks.push({
          id: `${pos}`,
          pos,
          endPos,
          node,
          kind: 'block',
          depth: 0,
          hasNestedList: false,
          isRtl: detectIsRtl(dom),
          dom,
          rect,
          ownRect: rect,
          label: getBlockLabel(node),
        });
      }
    }
  });

  return blocks;
}

export function getHandleLeft(
  block: DraggableBlock,
  containerRect: DOMRect
): number {
  if (block.isRtl) {
    // Mirror cleanly into the right gutter for RTL blocks & RTL lists
    const clearance =
      block.kind === 'listItem'
        ? 20
        : block.kind === 'taskItem'
          ? 6
          : 10;
    const desired = block.rect.right - containerRect.left + clearance;
    return Math.min(containerRect.width - HANDLE_WIDTH - 6, desired);
  }

  const gutterGap =
    block.kind === 'listItem'
      ? 40
      : block.kind === 'taskItem'
        ? 26
        : 30;
  return Math.max(6, block.rect.left - containerRect.left - gutterGap);
}

export function getHandleBounds(block: DraggableBlock, containerRect: DOMRect) {
  const left = getHandleLeft(block, containerRect);
  const rawTop = block.rect.top - containerRect.top;
  const rawHeight = block.rect.height;

  if (block.node.type.name === 'horizontalRule') {
    return {
      left,
      top: rawTop - 10,
      height: 22,
    };
  }

  const inset = rawHeight > 34 ? 2 : 0;
  return {
    left,
    top: rawTop + inset,
    height: Math.max(24, rawHeight - inset * 2),
  };
}

export function findHoveredBlock(
  blocks: DraggableBlock[],
  clientX: number,
  clientY: number,
  containerRect: DOMRect
): DraggableBlock | null {
  if (blocks.length === 0) return null;

  let verticalMatches = blocks.filter(
    (b) => clientY >= b.rect.top && clientY <= b.rect.bottom
  );
  if (verticalMatches.length === 0) {
    verticalMatches = blocks.filter(
      (b) => clientY >= b.rect.top - 4 && clientY <= b.rect.bottom + 4
    );
  }

  if (verticalMatches.length > 0) {
    const byDepthDesc = [...verticalMatches].sort((a, b) => b.depth - a.depth);
    const deepest = byDepthDesc[0];

    if (byDepthDesc.length === 1) {
      return deepest;
    }

    const relX = clientX - containerRect.left;
    const deepestHandleLeft = getHandleLeft(deepest, containerRect);

    if (deepest.isRtl) {
      if (relX > deepestHandleLeft + HANDLE_WIDTH + 2) {
        let chosen = byDepthDesc[byDepthDesc.length - 1];
        for (const candidate of byDepthDesc) {
          const candidateLeft = getHandleLeft(candidate, containerRect);
          if (relX <= candidateLeft + HANDLE_WIDTH + 8) {
            chosen = candidate;
            break;
          }
        }
        return chosen;
      }
    } else if (relX < deepestHandleLeft - 2) {
      let chosen = byDepthDesc[byDepthDesc.length - 1];
      for (const candidate of byDepthDesc) {
        const candidateLeft = getHandleLeft(candidate, containerRect);
        if (relX >= candidateLeft - 8) {
          chosen = candidate;
          break;
        }
      }
      return chosen;
    }

    return deepest;
  }

  let closest: DraggableBlock | null = null;
  let minDist = 16;
  for (const b of blocks) {
    const dist = Math.min(
      Math.abs(clientY - b.ownRect.top),
      Math.abs(clientY - b.ownRect.bottom)
    );
    if (dist < minDist) {
      minDist = dist;
      closest = b;
    }
  }
  return closest;
}

function canNestInListItem(source: Pick<DraggableBlock, 'kind' | 'node'>): boolean {
  return (
    source.kind !== 'block' ||
    source.node.type.name === 'paragraph' ||
    source.node.type.name === 'heading'
  );
}

export function findDropTarget(
  blocks: DraggableBlock[],
  source: DraggableBlock,
  clientX: number,
  clientY: number,
  containerRect: DOMRect
): DropTarget | null {
  const candidates = blocks.filter(
    (b) => !(b.pos >= source.pos && b.endPos <= source.endPos)
  );
  if (candidates.length === 0) return null;

  let chosen = candidates[0];
  let bestDist = Infinity;

  for (const b of candidates) {
    const r = b.ownRect;
    const mid = (r.top + r.bottom) / 2;
    const dist = Math.abs(clientY - mid);
    if (dist < bestDist) {
      bestDist = dist;
      chosen = b;
    }
  }

  const chosenRect = chosen.ownRect;
  const height = Math.max(1, chosenRect.bottom - chosenRect.top);
  const mid = (chosenRect.top + chosenRect.bottom) / 2;
  const edgeZone = Math.min(9, Math.max(5, height * 0.28));

  // If the dragged item is already the sole child of `chosen`, skip nesting onto
  // its own parent so dragging over the parent easily un-nests before/after it.
  const alreadySoleChildOfChosen =
    source.parentItemPos === chosen.pos && source.listChildCount === 1;
  const canDropInside =
    chosen.kind !== 'block' &&
    canNestInListItem(source) &&
    !alreadySoleChildOfChosen;

  // Outdent gesture: pulling toward the start margin at the bottom of a nested list
  const pulledToStartMargin = chosen.isRtl
    ? clientX > chosen.rect.right + 14
    : clientX < chosen.rect.left - 14;

  // Indent gesture: pulling inward over the lower edge of a list item
  const pulledInward = chosen.isRtl
    ? clientX < chosen.rect.right - 24
    : clientX > chosen.rect.left + 24;

  let placement: DropPlacement;
  if (canDropInside) {
    if (clientY < chosenRect.top + edgeZone) {
      placement = 'before';
    } else if (clientY <= chosenRect.bottom - edgeZone) {
      placement = 'inside';
    } else if (pulledInward) {
      placement = 'inside';
    } else {
      placement = 'after';
    }
  } else {
    placement = clientY < mid ? 'before' : 'after';
  }

  if (
    placement === 'after' &&
    chosen.depth > 0 &&
    chosen.parentItemPos !== undefined &&
    pulledToStartMargin
  ) {
    const isLastInParentList =
      chosen.listEndPos !== undefined && chosen.endPos === chosen.listEndPos - 1;
    if (isLastInParentList) {
      const parentBlock = candidates.find((b) => b.pos === chosen.parentItemPos);
      if (parentBlock) {
        chosen = parentBlock;
        placement = 'after';
      }
    }
  }

  if (placement === 'after' && chosen.hasNestedList) {
    const firstChild = candidates.find((b) => b.parentItemPos === chosen.pos);
    if (firstChild && clientY < firstChild.ownRect.bottom) {
      chosen = firstChild;
      placement = 'before';
    }
  }

  if (placement === 'inside') {
    const indent = Math.min(24, Math.max(12, chosen.rect.width * 0.15));
    const lineY = chosen.ownRect.bottom + 3 - containerRect.top;
    const lineWidth = Math.max(36, chosen.rect.width - indent);
    const lineLeft = chosen.isRtl
      ? chosen.rect.left - containerRect.left
      : chosen.rect.left - containerRect.left + indent;

    return {
      target: chosen,
      placement,
      lineY,
      lineLeft,
      lineWidth,
      highlightRect: {
        top: chosen.ownRect.top - containerRect.top - 2,
        left: chosen.rect.left - containerRect.left - 6,
        width: chosen.rect.width + 12,
        height: chosen.ownRect.height + 4,
      },
      isRtl: chosen.isRtl,
    };
  }

  const lineRect = placement === 'after' ? chosen.rect : chosen.ownRect;
  const lineY =
    (placement === 'before' ? lineRect.top - 4 : lineRect.bottom + 4) -
    containerRect.top;
  const lineLeft = chosen.rect.left - containerRect.left;
  const lineWidth = chosen.rect.width;

  return {
    target: chosen,
    placement,
    lineY,
    lineLeft,
    lineWidth,
    isRtl: chosen.isRtl,
  };
}

export type MovableBlockRef = Pick<
  DraggableBlock,
  | 'pos'
  | 'endPos'
  | 'node'
  | 'kind'
  | 'listPos'
  | 'listEndPos'
  | 'listType'
  | 'listChildCount'
  | 'parentItemPos'
>;

function buildListItemNode(
  state: EditorState,
  source: MovableBlockRef,
  targetItemKind: 'listItem' | 'taskItem'
): PMNode | null {
  const { schema } = state;

  if (source.kind !== 'block') {
    if (source.kind === targetItemKind) {
      return source.node;
    }
    if (targetItemKind === 'taskItem') {
      return schema.nodes.taskItem.create({ checked: false }, source.node.content);
    }
    return schema.nodes.listItem.create(null, source.node.content);
  }

  if (
    source.node.type.name === 'paragraph' ||
    source.node.type.name === 'heading'
  ) {
    const para =
      source.node.type.name === 'paragraph'
        ? source.node
        : schema.nodes.paragraph.create(null, source.node.content);
    return targetItemKind === 'taskItem'
      ? schema.nodes.taskItem.create({ checked: false }, para)
      : schema.nodes.listItem.create(null, para);
  }

  return null;
}

/**
 * Pure ProseMirror transaction builder for block and list-item moves, including
 * creating new parent/child list hierarchies when placement === 'inside'.
 */
export function buildMoveTransaction(
  state: EditorState,
  source: MovableBlockRef,
  target: MovableBlockRef,
  placement: DropPlacement
): Transaction | null {
  if (target.pos >= source.pos && target.endPos <= source.endPos) {
    return null;
  }

  const { schema } = state;
  let insertPos = placement === 'before' ? target.pos : target.endPos;
  let contentToInsert: PMNode | Fragment | null = null;
  let sameTargetList =
    source.listPos !== undefined &&
    target.listPos !== undefined &&
    source.listPos === target.listPos;

  if (placement === 'inside') {
    if (target.kind === 'block') return null;

    let existingNestedListPos: number | null = null;
    let existingNestedListType:
      | 'bulletList'
      | 'orderedList'
      | 'taskList'
      | null = null;

    target.node.forEach((child, offset) => {
      if (existingNestedListPos === null && LIST_NODE_NAMES.has(child.type.name)) {
        existingNestedListPos = target.pos + 1 + offset;
        existingNestedListType = child.type.name as
          | 'bulletList'
          | 'orderedList'
          | 'taskList';
      }
    });

    const nestedListTypeName =
      existingNestedListType ?? target.listType ?? 'bulletList';
    const targetItemKind =
      nestedListTypeName === 'taskList' ? 'taskItem' : 'listItem';
    const itemToInsert = buildListItemNode(state, source, targetItemKind);
    if (!itemToInsert) return null;

    sameTargetList =
      existingNestedListPos !== null &&
      source.listPos === existingNestedListPos;

    if (sameTargetList && source.listChildCount === 1) {
      return null;
    }

    if (existingNestedListPos !== null) {
      insertPos = existingNestedListPos + 1;
      contentToInsert = itemToInsert;
    } else {
      const listNodeType = schema.nodes[nestedListTypeName];
      if (!listNodeType) return null;
      insertPos = target.endPos - 1;
      contentToInsert = listNodeType.create(null, itemToInsert);
    }
  } else if (source.kind !== 'block' && target.kind !== 'block') {
    contentToInsert = buildListItemNode(state, source, target.kind);
  } else if (source.kind !== 'block' && target.kind === 'block') {
    contentToInsert = source.node.content;
  } else if (source.kind === 'block' && target.kind === 'block') {
    contentToInsert = source.node;
  } else if (source.kind === 'block' && target.kind !== 'block') {
    const converted = buildListItemNode(state, source, target.kind);
    if (converted) {
      contentToInsert = converted;
    } else if (target.listPos !== undefined && target.listEndPos !== undefined) {
      insertPos = placement === 'before' ? target.listPos : target.listEndPos;
      contentToInsert = source.node;
    }
  }

  if (!contentToInsert) return null;

  let deleteFrom = source.pos;
  let deleteTo = source.endPos;
  if (
    source.kind !== 'block' &&
    source.listPos !== undefined &&
    source.listEndPos !== undefined &&
    source.listChildCount === 1 &&
    !sameTargetList
  ) {
    deleteFrom = source.listPos;
    deleteTo = source.listEndPos;
  }

  if (insertPos >= deleteFrom && insertPos <= deleteTo) {
    return null;
  }

  const tr = state.tr;

  if (insertPos >= deleteTo) {
    tr.insert(insertPos, contentToInsert);
    tr.delete(deleteFrom, deleteTo);
  } else {
    tr.delete(deleteFrom, deleteTo);
    tr.insert(insertPos, contentToInsert);
  }

  const movedApproxPos =
    insertPos >= deleteTo
      ? insertPos - (deleteTo - deleteFrom) + 1
      : insertPos + 1;
  const clamped = Math.max(1, Math.min(movedApproxPos, tr.doc.content.size - 1));
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(clamped)));
  } catch {
    // Safe fallback if moved node is a leaf like horizontalRule
  }

  return tr;
}

export function moveDraggableBlock(
  view: EditorView,
  source: DraggableBlock,
  target: DraggableBlock,
  placement: DropPlacement
): boolean {
  const tr = buildMoveTransaction(view.state, source, target, placement);
  if (!tr) return false;
  view.dispatch(tr);
  view.focus();
  return true;
}
