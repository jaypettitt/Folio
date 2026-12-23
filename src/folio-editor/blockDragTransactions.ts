import { Fragment, type Node as PMNode } from '@tiptap/pm/model';
import {
  type EditorState,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import {
  DEFAULT_MAX_FLAT_INDENT,
  type DraggableBlock,
  type DropPlacement,
  type FlatIndentConfig,
  LIST_NODE_NAMES,
  type MovableBlockRef,
  canGroupFlatNodes,
  collectTopLevelEntries,
  computeFlatSubtreeLastIndex,
  findFlatParentPos,
} from './blockDragTypes';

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
      return schema.nodes.taskItem.create(
        { checked: false },
        source.node.content
      );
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

  const clamped = Math.max(
    1,
    Math.min(movedApproxPos, tr.doc.content.size - 1)
  );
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
    } else if (
      target.listPos !== undefined &&
      target.listEndPos !== undefined
    ) {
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
  const clamped = Math.max(
    1,
    Math.min(movedApproxPos, tr.doc.content.size - 1)
  );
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
