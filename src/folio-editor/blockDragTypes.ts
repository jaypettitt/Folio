import type { Node as PMNode } from '@tiptap/pm/model';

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

export interface TopLevelEntry {
  node: PMNode;
  pos: number;
  endPos: number;
  flatIndent: number | null;
}

export const LIST_NODE_NAMES = new Set([
  'bulletList',
  'orderedList',
  'taskList',
]);
export const DEFAULT_MAX_FLAT_INDENT = 6;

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

export function collectTopLevelEntries(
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

export function computeFlatSubtreeLastIndex(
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

export function findFlatParentPos(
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
