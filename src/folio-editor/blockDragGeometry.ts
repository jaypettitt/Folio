import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import {
  type DraggableBlock,
  type DropPlacement,
  type DropTarget,
  type FlatIndentConfig,
  LIST_NODE_NAMES,
  canGroupFlatNodes,
  collectTopLevelEntries,
  computeFlatSubtreeLastIndex,
  findFlatParentPos,
} from './blockDragTypes';

const HANDLE_WIDTH = 20;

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

function canNestInListItem(
  source: Pick<DraggableBlock, 'kind' | 'node'>
): boolean {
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
        : chosen.listEndPos !== undefined &&
          chosen.endPos === chosen.listEndPos - 1;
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
