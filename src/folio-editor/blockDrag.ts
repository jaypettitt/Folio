import { Fragment, Node as PMNode } from '@tiptap/pm/model';
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';

export type DraggableKind = 'block' | 'listItem' | 'taskItem' | 'flatIndent';

/**
 * Schema-agnostic configuration for top-level blocks that represent hierarchy
 * via a numeric indentation attribute (e.g. flat indented task lists or outliners)
 * rather than nested ProseMirror wrapper lists.
 */
export interface FlatIndentConfig {
  /**
   * Returns a non-negative indentation level (0, 1, 2, …) if `node` participates
   * in flat indentation, or `null` for ordinary blocks and nested lists.
   */
  getIndent: (node: PMNode) => number | null;
  /**
   * Returns a new copy of `node` with its indentation level updated to `nextIndent`
   * while preserving all other attributes (IDs, metadata, checked state, etc.).
   */
  setIndent: (node: PMNode, nextIndent: number) => PMNode;
  /** Maximum indentation depth allowed when nesting/shifting subtrees (default: 6). */
  maxIndent?: number;
  /**
   * Optional predicate controlling whether contiguous flat-indented blocks
   * belong to the same parent/descendant subtree. Defaults to matching
   * `childNode.type.name === parentNode.type.name` (or `canNest` if provided).
   */
  canGroup?: (childNode: PMNode, parentNode: PMNode) => boolean;
  /**
   * Optional predicate controlling whether `sourceNode` may be nested `'inside'`
   * `targetNode`. Defaults to `canGroup` (same `node.type.name`).
   */
  canNest?: (sourceNode: PMNode, targetNode: PMNode) => boolean;
  /**
   * Optional visual start-edge inset in pixels for a flat-indented block
   * (applied from the left in LTR and from the right in RTL). When omitted,
   * Folio reads the block DOM element's computed `padding-inline-start`
   * (falling back to `padding-left` / `padding-right`), keeping grab handles,
   * drop lines, and indent/outdent drag thresholds aligned with the row.
   */
  getIndentOffset?: (node: PMNode, dom: HTMLElement) => number;
}

export interface DraggableBlock {
  id: string;
  pos: number;
  /** End position of this block including any nested list or contiguous flat-indented descendants. */
  endPos: number;
  /** End position of just this node itself (for flat-indented parents, excludes descendants). */
  ownEndPos?: number;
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
  /** All DOM elements belonging to this dragged subtree (used to dim flat children while dragging). */
  subtreeDoms?: HTMLElement[];
  rect: DOMRect;
  /** Bounds of just this item's own content (excluding any nested/indented child items). */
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
const DEFAULT_MAX_FLAT_INDENT = 6;

function detectIsRtl(dom: HTMLElement): boolean {
  try {
    return window.getComputedStyle(dom).direction === 'rtl';
  } catch {
    return false;
  }
}

function readComputedPaddingInlineStart(
  dom: HTMLElement,
  isRtl: boolean
): number {
  try {
    const style = window.getComputedStyle(dom);
    const logical = Number.parseFloat(
      style.getPropertyValue('padding-inline-start') || style.paddingInlineStart
    );
    if (Number.isFinite(logical) && logical > 0) {
      return logical;
    }
    const physical = Number.parseFloat(
      isRtl ? style.paddingRight : style.paddingLeft
    );
    if (Number.isFinite(physical) && physical > 0) {
      return physical;
    }
  } catch {
    // Ignore environments without getComputedStyle
  }
  return 0;
}

function resolveFlatIndentOffset(
  node: PMNode,
  dom: HTMLElement,
  isRtl: boolean,
  flatIndent?: FlatIndentConfig
): number {
  if (flatIndent?.getIndentOffset) {
    const custom = flatIndent.getIndentOffset(node, dom);
    return Number.isFinite(custom) && custom > 0 ? custom : 0;
  }
  return readComputedPaddingInlineStart(dom, isRtl);
}

function applyInlineStartInset(
  rect: DOMRect,
  inset: number,
  isRtl: boolean
): DOMRect {
  const safeInset = Math.max(0, Math.min(inset, Math.max(0, rect.width - 24)));
  if (safeInset <= 0) return rect;
  return isRtl
    ? new DOMRect(rect.left, rect.top, rect.width - safeInset, rect.height)
    : new DOMRect(
        rect.left + safeInset,
        rect.top,
        rect.width - safeInset,
        rect.height
      );
}

/**
 * Returns whether two flat-indented nodes can participate in the same
 * parent/descendant subtree. Defaults to matching `node.type.name` so tasks
 * only group with tasks and never absorb adjacent differently-typed blocks.
 */
export function canGroupFlatNodes(
  childNode: PMNode,
  parentNode: PMNode,
  flatIndent?: FlatIndentConfig
): boolean {
  if (flatIndent?.canGroup) {
    return flatIndent.canGroup(childNode, parentNode);
  }
  if (flatIndent?.canNest) {
    return flatIndent.canNest(childNode, parentNode);
  }
  return childNode.type.name === parentNode.type.name;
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

    if (dom instanceof HTMLElement && dom.isConnected) {
      const rect = dom.getBoundingClientRect();
      if (rect.width > 0 || rect.height > 0) {
        const ownRect = computeOwnRect(dom, rect, hasNestedList);
        out.push({
          id: `${itemPos}`,
          pos: itemPos,
          endPos: itemEndPos,
          ownEndPos: itemEndPos,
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
    }

    itemNode.forEach((child, childOffset) => {
      if (LIST_NODE_NAMES.has(child.type.name)) {
        const nestedListPos = itemPos + 1 + childOffset;
        collectListItems(view, child, nestedListPos, depth + 1, itemPos, out);
      }
    });
  });
}

interface TopLevelEntry {
  node: PMNode;
  pos: number;
  endPos: number;
  flatIndent: number | null;
}

function collectTopLevelEntries(
  doc: PMNode,
  flatIndent?: FlatIndentConfig
): TopLevelEntry[] {
  const entries: TopLevelEntry[] = [];
  doc.forEach((node, offset) => {
    const rawIndent =
      flatIndent && !LIST_NODE_NAMES.has(node.type.name)
        ? flatIndent.getIndent(node)
        : null;
    const normalizedIndent =
      rawIndent !== null && Number.isFinite(rawIndent)
        ? Math.max(0, Math.floor(rawIndent))
        : null;
    entries.push({
      node,
      pos: offset,
      endPos: offset + node.nodeSize,
      flatIndent: normalizedIndent,
    });
  });
  return entries;
}

function computeFlatSubtreeLastIndex(
  entries: TopLevelEntry[],
  index: number,
  flatIndent?: FlatIndentConfig
): number {
  const parentEntry = entries[index];
  const baseIndent = parentEntry?.flatIndent;
  if (baseIndent === null || baseIndent === undefined) return index;

  let last = index;
  for (let j = index + 1; j < entries.length; j++) {
    const nextEntry = entries[j];
    const nextIndent = nextEntry.flatIndent;
    if (
      nextIndent === null ||
      nextIndent <= baseIndent ||
      !canGroupFlatNodes(nextEntry.node, parentEntry.node, flatIndent)
    ) {
      break;
    }
    last = j;
  }
  return last;
}

function findFlatParentPos(
  entries: TopLevelEntry[],
  index: number,
  flatIndent?: FlatIndentConfig
): number | undefined {
  const currentEntry = entries[index];
  const baseIndent = currentEntry?.flatIndent;
  if (baseIndent === null || baseIndent === undefined || baseIndent <= 0) {
    return undefined;
  }

  for (let j = index - 1; j >= 0; j--) {
    const prevEntry = entries[j];
    const prevIndent = prevEntry.flatIndent;
    if (
      prevIndent === null ||
      !canGroupFlatNodes(currentEntry.node, prevEntry.node, flatIndent)
    ) {
      return undefined;
    }
    if (prevIndent < baseIndent) {
      return prevEntry.pos;
    }
  }
  return undefined;
}

export function getDraggableBlocks(
  view: EditorView,
  flatIndent?: FlatIndentConfig
): DraggableBlock[] {
  const blocks: DraggableBlock[] = [];
  const doc = view.state.doc;
  const entries = collectTopLevelEntries(doc, flatIndent);

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const { node, pos, endPos } = entry;

    if (LIST_NODE_NAMES.has(node.type.name)) {
      collectListItems(view, node, pos, 0, undefined, blocks);
      continue;
    }

    const dom = view.nodeDOM(pos);
    if (!(dom instanceof HTMLElement) || !dom.isConnected) {
      continue;
    }

    const rawOwnRect = dom.getBoundingClientRect();
    if (rawOwnRect.width <= 0 && rawOwnRect.height <= 0) {
      continue;
    }

    const isRtl = detectIsRtl(dom);

    if (entry.flatIndent !== null) {
      const indentInset = resolveFlatIndentOffset(node, dom, isRtl, flatIndent);
      const ownRect = applyInlineStartInset(rawOwnRect, indentInset, isRtl);

      const lastSubtreeIdx = computeFlatSubtreeLastIndex(entries, i, flatIndent);
      const subtreeEndPos = entries[lastSubtreeIdx].endPos;
      const hasChildren = lastSubtreeIdx > i;
      const parentItemPos = findFlatParentPos(entries, i, flatIndent);

      let unionTop = ownRect.top;
      let unionBottom = ownRect.bottom;
      const subtreeDoms: HTMLElement[] = [dom];

      for (let j = i + 1; j <= lastSubtreeIdx; j++) {
        const childDom = view.nodeDOM(entries[j].pos);
        if (childDom instanceof HTMLElement && childDom.isConnected) {
          subtreeDoms.push(childDom);
          const childRect = childDom.getBoundingClientRect();
          if (childRect.width > 0 || childRect.height > 0) {
            unionTop = Math.min(unionTop, childRect.top);
            unionBottom = Math.max(unionBottom, childRect.bottom);
          }
        }
      }

      // Align the handle's start edge with the parent's own inset column while
      // spanning vertically across the entire contiguous flat-indented subtree.
      const unionRect = hasChildren
        ? new DOMRect(
            ownRect.left,
            unionTop,
            ownRect.width,
            Math.max(ownRect.height, unionBottom - unionTop)
          )
        : ownRect;

      blocks.push({
        id: `${pos}`,
        pos,
        endPos: subtreeEndPos,
        ownEndPos: endPos,
        node,
        kind: 'flatIndent',
        depth: entry.flatIndent,
        hasNestedList: hasChildren,
        isRtl,
        parentItemPos,
        dom,
        subtreeDoms,
        rect: unionRect,
        ownRect,
        label: getBlockLabel(node),
      });
      continue;
    }

    blocks.push({
      id: `${pos}`,
      pos,
      endPos,
      ownEndPos: endPos,
      node,
      kind: 'block',
      depth: 0,
      hasNestedList: false,
      isRtl,
      dom,
      rect: rawOwnRect,
      ownRect: rawOwnRect,
      label: getBlockLabel(node),
    });
  }

  return blocks;
}

/**
 * Matches a previously tracked block against freshly measured blocks so grab
 * handles resize cleanly after edits and disappear immediately when deleted.
 */
export function findMatchingBlock(
  blocks: DraggableBlock[],
  previous: DraggableBlock
): DraggableBlock | null {
  if (previous.dom && previous.dom.isConnected) {
    const byDom = blocks.find((b) => b.dom === previous.dom);
    if (byDom) return byDom;
  }

  return (
    blocks.find(
      (b) =>
        b.pos === previous.pos &&
        b.kind === previous.kind &&
        b.node.type.name === previous.node.type.name
    ) ?? null
  );
}

export function getHandleLeft(
  block: DraggableBlock,
  containerRect: DOMRect
): number {
  if (block.isRtl) {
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
  if (source.kind === 'flatIndent') return false;
  return (
    source.kind !== 'block' ||
    source.node.type.name === 'paragraph' ||
    source.node.type.name === 'heading'
  );
}

function canNestInsideTarget(
  source: Pick<DraggableBlock, 'kind' | 'node'>,
  target: Pick<DraggableBlock, 'kind' | 'node'>,
  flatIndent?: FlatIndentConfig
): boolean {
  if (target.kind === 'flatIndent') {
    if (source.kind !== 'flatIndent') return false;
    return flatIndent?.canNest
      ? flatIndent.canNest(source.node, target.node)
      : canGroupFlatNodes(source.node, target.node, flatIndent);
  }
  if (target.kind === 'block') return false;
  return canNestInListItem(source);
}

export function findDropTarget(
  blocks: DraggableBlock[],
  source: DraggableBlock,
  clientX: number,
  clientY: number,
  containerRect: DOMRect,
  flatIndent?: FlatIndentConfig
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
    source.parentItemPos === chosen.pos &&
    (source.kind === 'flatIndent'
      ? source.pos === (chosen.ownEndPos ?? chosen.pos + chosen.node.nodeSize) &&
        source.endPos === chosen.endPos
      : source.listChildCount === 1);

  const canDropInside =
    canNestInsideTarget(source, chosen, flatIndent) &&
    !alreadySoleChildOfChosen;

  // Outdent gesture: pulling toward the start margin at the bottom of a nested/indented group
  const pulledToStartMargin = chosen.isRtl
    ? clientX > chosen.rect.right + 14
    : clientX < chosen.rect.left - 14;

  // Indent gesture: pulling inward over the lower edge of a nestable item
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

  let didOutdent = false;
  if (
    placement === 'after' &&
    chosen.depth > 0 &&
    chosen.parentItemPos !== undefined &&
    pulledToStartMargin
  ) {
    const parentBlock = candidates.find((b) => b.pos === chosen.parentItemPos);
    const isLastInParent =
      chosen.kind === 'flatIndent'
        ? Boolean(parentBlock && chosen.endPos === parentBlock.endPos)
        : chosen.listEndPos !== undefined && chosen.endPos === chosen.listEndPos - 1;
    if (isLastInParent && parentBlock) {
      chosen = parentBlock;
      placement = 'after';
      didOutdent = true;
    }
  }

  if (!didOutdent && placement === 'after' && chosen.hasNestedList) {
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
  | 'ownEndPos'
  | 'node'
  | 'kind'
  | 'depth'
  | 'listPos'
  | 'listEndPos'
  | 'listType'
  | 'listChildCount'
  | 'parentItemPos'
>;

/**
 * Pure document-only collector returning movable block/item/subtree references
 * without requiring DOM layout (useful for keyboard commands, custom integrations,
 * and unit testing).
 */
export function collectMovableBlockRefs(
  doc: PMNode,
  flatIndent?: FlatIndentConfig
): MovableBlockRef[] {
  const refs: MovableBlockRef[] = [];

  const collectList = (
    listNode: PMNode,
    listPos: number,
    depth: number,
    parentItemPos?: number
  ) => {
    const listEndPos = listPos + listNode.nodeSize;
    const listType = listNode.type.name as
      | 'bulletList'
      | 'orderedList'
      | 'taskList';
    listNode.forEach((itemNode, itemOffset) => {
      const itemPos = listPos + 1 + itemOffset;
      const itemEndPos = itemPos + itemNode.nodeSize;
      refs.push({
        pos: itemPos,
        endPos: itemEndPos,
        ownEndPos: itemEndPos,
        node: itemNode,
        kind: itemNode.type.name === 'taskItem' ? 'taskItem' : 'listItem',
        depth,
        listPos,
        listEndPos,
        listType,
        listChildCount: listNode.childCount,
        parentItemPos,
      });

      itemNode.forEach((child, childOffset) => {
        if (LIST_NODE_NAMES.has(child.type.name)) {
          collectList(child, itemPos + 1 + childOffset, depth + 1, itemPos);
        }
      });
    });
  };

  const entries = collectTopLevelEntries(doc, flatIndent);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (LIST_NODE_NAMES.has(entry.node.type.name)) {
      collectList(entry.node, entry.pos, 0);
    } else if (entry.flatIndent !== null) {
      const lastIdx = computeFlatSubtreeLastIndex(entries, i, flatIndent);
      refs.push({
        pos: entry.pos,
        endPos: entries[lastIdx].endPos,
        ownEndPos: entry.endPos,
        node: entry.node,
        kind: 'flatIndent',
        depth: entry.flatIndent,
        parentItemPos: findFlatParentPos(entries, i, flatIndent),
      });
    } else {
      refs.push({
        pos: entry.pos,
        endPos: entry.endPos,
        ownEndPos: entry.endPos,
        node: entry.node,
        kind: 'block',
        depth: 0,
      });
    }
  }

  return refs;
}

function buildListItemNode(
  state: EditorState,
  source: MovableBlockRef,
  targetItemKind: 'listItem' | 'taskItem'
): PMNode | null {
  const { schema } = state;

  if (source.kind === 'flatIndent') {
    return null;
  }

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

function buildFlatIndentMoveTransaction(
  state: EditorState,
  source: MovableBlockRef,
  target: MovableBlockRef,
  placement: DropPlacement,
  flatIndent?: FlatIndentConfig
): Transaction | null {
  if (placement === 'inside') {
    if (target.kind !== 'flatIndent') return null;
    const allowed = flatIndent?.canNest
      ? flatIndent.canNest(source.node, target.node)
      : canGroupFlatNodes(source.node, target.node, flatIndent);
    if (!allowed) {
      return null;
    }
  }

  const movedNodes: PMNode[] = [];
  state.doc.forEach((child, offset) => {
    if (offset >= source.pos && offset < source.endPos) {
      movedNodes.push(child);
    }
  });
  if (movedNodes.length === 0) return null;

  const maxIndent = flatIndent?.maxIndent ?? DEFAULT_MAX_FLAT_INDENT;
  const sourceBaseIndent =
    flatIndent?.getIndent(source.node) ?? source.depth ?? 0;

  let targetBaseIndent = 0;
  if (placement === 'inside') {
    const targetDepth = flatIndent?.getIndent(target.node) ?? target.depth ?? 0;
    targetBaseIndent = Math.min(maxIndent, targetDepth + 1);
  } else if (
    target.kind === 'flatIndent' &&
    canGroupFlatNodes(source.node, target.node, flatIndent)
  ) {
    targetBaseIndent = flatIndent?.getIndent(target.node) ?? target.depth ?? 0;
  } else {
    targetBaseIndent = 0;
  }

  const delta = targetBaseIndent - sourceBaseIndent;

  const transformedNodes =
    flatIndent && delta !== 0
      ? movedNodes.map((n) => {
          const cur = flatIndent.getIndent(n);
          if (cur === null) return n;
          const next = Math.max(0, Math.min(maxIndent, cur + delta));
          return next === cur ? n : flatIndent.setIndent(n, next);
        })
      : movedNodes;

  const contentToInsert = Fragment.fromArray(transformedNodes);

  let insertPos: number;
  if (placement === 'inside') {
    insertPos = target.ownEndPos ?? target.pos + target.node.nodeSize;
  } else if (placement === 'before') {
    insertPos =
      target.kind === 'listItem' || target.kind === 'taskItem'
        ? (target.listPos ?? target.pos)
        : target.pos;
  } else {
    insertPos =
      target.kind === 'listItem' || target.kind === 'taskItem'
        ? (target.listEndPos ?? target.endPos)
        : target.endPos;
  }

  const deleteFrom = source.pos;
  const deleteTo = source.endPos;

  // Strictly inside source's own subtree -> invalid move
  if (insertPos > deleteFrom && insertPos < deleteTo) {
    return null;
  }

  const tr = state.tr;
  let movedApproxPos: number;

  if (insertPos === deleteFrom || insertPos === deleteTo) {
    // Adjacent nesting (e.g. nesting item B directly under item A right above it)
    // or in-place outdenting of a trailing child only changes indentation levels.
    if (delta === 0) return null;
    tr.replaceWith(deleteFrom, deleteTo, contentToInsert);
    movedApproxPos = deleteFrom + 1;
  } else if (insertPos > deleteTo) {
    tr.insert(insertPos, contentToInsert);
    tr.delete(deleteFrom, deleteTo);
    movedApproxPos = insertPos - (deleteTo - deleteFrom) + 1;
  } else {
    tr.delete(deleteFrom, deleteTo);
    tr.insert(insertPos, contentToInsert);
    movedApproxPos = insertPos + 1;
  }

  const clamped = Math.max(1, Math.min(movedApproxPos, tr.doc.content.size - 1));
  try {
    tr.setSelection(TextSelection.near(tr.doc.resolve(clamped)));
  } catch {
    // Safe fallback if moved node is an atom
  }

  return tr;
}

/**
 * Pure ProseMirror transaction builder for block, nested list-item, and
 * flat-indented subtree moves, including creating parent/child hierarchies
 * when `placement === 'inside'`.
 */
export function buildMoveTransaction(
  state: EditorState,
  source: MovableBlockRef,
  target: MovableBlockRef,
  placement: DropPlacement,
  flatIndent?: FlatIndentConfig
): Transaction | null {
  if (target.pos >= source.pos && target.endPos <= source.endPos) {
    return null;
  }

  if (source.kind === 'flatIndent') {
    return buildFlatIndentMoveTransaction(
      state,
      source,
      target,
      placement,
      flatIndent
    );
  }

  const { schema } = state;
  let insertPos = placement === 'before' ? target.pos : target.endPos;
  let contentToInsert: PMNode | Fragment | null = null;
  let sameTargetList =
    source.listPos !== undefined &&
    target.listPos !== undefined &&
    source.listPos === target.listPos;

  const targetListItemKind: 'listItem' | 'taskItem' | null =
    target.kind === 'listItem' || target.kind === 'taskItem'
      ? target.kind
      : null;

  if (placement === 'inside') {
    if (!targetListItemKind) return null;

    let existingNestedListPos: number | null = null;
    let existingNestedListType:
      | 'bulletList'
      | 'orderedList'
      | 'taskList'
      | null = null;

    target.node.forEach((child, offset) => {
      if (
        existingNestedListPos === null &&
        LIST_NODE_NAMES.has(child.type.name)
      ) {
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
  } else if (source.kind !== 'block' && targetListItemKind) {
    contentToInsert = buildListItemNode(state, source, targetListItemKind);
  } else if (source.kind !== 'block' && !targetListItemKind) {
    contentToInsert = source.node.content;
  } else if (source.kind === 'block' && !targetListItemKind) {
    contentToInsert = source.node;
  } else if (source.kind === 'block' && targetListItemKind) {
    const converted = buildListItemNode(state, source, targetListItemKind);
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
  placement: DropPlacement,
  flatIndent?: FlatIndentConfig
): boolean {
  const tr = buildMoveTransaction(
    view.state,
    source,
    target,
    placement,
    flatIndent
  );
  if (!tr) return false;
  view.dispatch(tr);
  view.focus();
  return true;
}
