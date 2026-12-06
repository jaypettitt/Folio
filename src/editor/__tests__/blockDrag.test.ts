import { Node as PMNode, Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import {
  type DraggableBlock,
  type MovableBlockRef,
  buildMoveTransaction,
  findDropTarget,
} from '../blockDrag';
import { prosemirrorToMarkdown } from '../markdown';

const testSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: {
      group: 'block',
      content: 'inline*',
    },
    codeBlock: {
      group: 'block',
      content: 'text*',
      code: true,
    },
    bulletList: {
      group: 'block',
      content: 'listItem+',
    },
    orderedList: {
      group: 'block',
      attrs: { start: { default: 1 } },
      content: 'listItem+',
    },
    listItem: {
      content: 'paragraph block*',
    },
    taskList: {
      group: 'block',
      content: 'taskItem+',
    },
    taskItem: {
      attrs: { checked: { default: false } },
      content: 'paragraph block*',
    },
    text: { group: 'inline' },
  },
});

const LIST_TYPES = new Set(['bulletList', 'orderedList', 'taskList']);

function collectRefs(doc: PMNode): MovableBlockRef[] {
  const refs: MovableBlockRef[] = [];

  const collectList = (
    listNode: PMNode,
    listPos: number,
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
        node: itemNode,
        kind: itemNode.type.name === 'taskItem' ? 'taskItem' : 'listItem',
        listPos,
        listEndPos,
        listType,
        listChildCount: listNode.childCount,
        parentItemPos,
      });

      itemNode.forEach((child, childOffset) => {
        if (LIST_TYPES.has(child.type.name)) {
          collectList(child, itemPos + 1 + childOffset, itemPos);
        }
      });
    });
  };

  doc.forEach((node, offset) => {
    if (LIST_TYPES.has(node.type.name)) {
      collectList(node, offset);
    } else {
      refs.push({
        pos: offset,
        endPos: offset + node.nodeSize,
        node,
        kind: 'block',
      });
    }
  });

  return refs;
}

function makeRect(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  } as DOMRect;
}

function makeFakeBlock(
  overrides: Partial<DraggableBlock> & {
    pos: number;
    endPos: number;
    kind: DraggableBlock['kind'];
    rect: DOMRect;
    nodeType?: string;
  }
): DraggableBlock {
  const nodeType = overrides.nodeType ?? (overrides.kind === 'block' ? 'paragraph' : overrides.kind);
  return {
    id: `${overrides.pos}`,
    pos: overrides.pos,
    endPos: overrides.endPos,
    node: { type: { name: nodeType } } as unknown as PMNode,
    kind: overrides.kind,
    depth: overrides.depth ?? 0,
    hasNestedList: overrides.hasNestedList ?? false,
    isRtl: overrides.isRtl ?? false,
    parentItemPos: overrides.parentItemPos,
    listPos: overrides.listPos,
    listEndPos: overrides.listEndPos,
    listType: overrides.listType,
    listChildCount: overrides.listChildCount,
    dom: {} as HTMLElement,
    rect: overrides.rect,
    ownRect: overrides.ownRect ?? overrides.rect,
    label: overrides.label ?? 'Item',
  };
}

describe('findDropTarget nesting geometry', () => {
  const containerRect = makeRect(0, 0, 600, 500);

  it('returns before, inside, and after across top, middle, and bottom zones of a list item', () => {
    const itemA = makeFakeBlock({
      pos: 1,
      endPos: 10,
      kind: 'listItem',
      listPos: 0,
      listEndPos: 22,
      listType: 'bulletList',
      listChildCount: 2,
      rect: makeRect(60, 100, 400, 30),
    });
    const itemB = makeFakeBlock({
      pos: 10,
      endPos: 20,
      kind: 'listItem',
      listPos: 0,
      listEndPos: 22,
      listType: 'bulletList',
      listChildCount: 2,
      rect: makeRect(60, 136, 400, 30),
    });

    const topDrop = findDropTarget([itemA, itemB], itemB, 70, 103, containerRect);
    expect(topDrop?.placement).toBe('before');
    expect(topDrop?.highlightRect).toBeUndefined();

    const middleDrop = findDropTarget([itemA, itemB], itemB, 100, 115, containerRect);
    expect(middleDrop?.placement).toBe('inside');
    expect(middleDrop?.target.pos).toBe(itemA.pos);
    expect(middleDrop?.highlightRect).toBeDefined();
    expect(middleDrop?.lineLeft).toBeGreaterThan(itemA.rect.left);

    const bottomAlignedDrop = findDropTarget([itemA, itemB], itemB, 65, 128, containerRect);
    expect(bottomAlignedDrop?.placement).toBe('after');

    const bottomIndentedDrop = findDropTarget([itemA, itemB], itemB, 120, 128, containerRect);
    expect(bottomIndentedDrop?.placement).toBe('inside');
  });

  it('mirrors indent line geometry for RTL list items', () => {
    const rtlA = makeFakeBlock({
      pos: 1,
      endPos: 10,
      kind: 'listItem',
      isRtl: true,
      listPos: 0,
      listEndPos: 22,
      listType: 'bulletList',
      listChildCount: 2,
      rect: makeRect(100, 100, 400, 30),
    });
    const rtlB = makeFakeBlock({
      pos: 10,
      endPos: 20,
      kind: 'listItem',
      isRtl: true,
      listPos: 0,
      listEndPos: 22,
      listType: 'bulletList',
      listChildCount: 2,
      rect: makeRect(100, 136, 400, 30),
    });

    const drop = findDropTarget([rtlA, rtlB], rtlB, 300, 115, containerRect);
    expect(drop?.placement).toBe('inside');
    expect(drop?.isRtl).toBe(true);
    expect(drop?.lineLeft).toBe(rtlA.rect.left);
    expect(drop?.lineWidth).toBeLessThan(rtlA.rect.width);
  });

  it('does not offer inside nesting for non-nestable blocks like codeBlock', () => {
    const itemA = makeFakeBlock({
      pos: 1,
      endPos: 10,
      kind: 'listItem',
      rect: makeRect(60, 100, 400, 30),
    });
    const code = makeFakeBlock({
      pos: 20,
      endPos: 40,
      kind: 'block',
      nodeType: 'codeBlock',
      rect: makeRect(60, 160, 400, 60),
    });

    const drop = findDropTarget([itemA, code], code, 150, 115, containerRect);
    expect(drop?.placement).not.toBe('inside');
  });
});

describe('buildMoveTransaction nested hierarchy creation', () => {
  const p = (text: string) =>
    testSchema.nodes.paragraph.create(null, text ? testSchema.text(text) : undefined);
  const li = (text: string, ...extra: PMNode[]) =>
    testSchema.nodes.listItem.create(null, [p(text), ...extra]);
  const ul = (...items: PMNode[]) =>
    testSchema.nodes.bulletList.create(null, items);
  const ol = (...items: PMNode[]) =>
    testSchema.nodes.orderedList.create(null, items);
  const ti = (text: string, checked = false, ...extra: PMNode[]) =>
    testSchema.nodes.taskItem.create({ checked }, [p(text), ...extra]);
  const tl = (...items: PMNode[]) =>
    testSchema.nodes.taskList.create(null, items);

  it('creates a brand-new nested bullet list when dropping one bullet onto another', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Alpha'), li('Beta'), li('Gamma')),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [alpha, beta] = collectRefs(state.doc);

    const tr = buildMoveTransaction(state, beta, alpha, 'inside');
    expect(tr).not.toBeNull();
    const md = prosemirrorToMarkdown(tr!.doc);
    expect(md).toBe('- Alpha\n  - Beta\n- Gamma');
  });

  it('inserts into an existing nested bullet list when the target already has children', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Alpha', ul(li('Existing child'))), li('Gamma')),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectRefs(state.doc);
    const alpha = refs[0];
    const gamma = refs[2];

    const tr = buildMoveTransaction(state, gamma, alpha, 'inside');
    expect(tr).not.toBeNull();
    const md = prosemirrorToMarkdown(tr!.doc);
    expect(md).toBe('- Alpha\n  - Gamma\n  - Existing child');
  });

  it('preserves grandchildren when nesting a parent bullet inside another bullet', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Root'), li('Branch', ul(li('Leaf')))),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectRefs(state.doc);
    const root = refs[0];
    const branch = refs[1];

    const tr = buildMoveTransaction(state, branch, root, 'inside');
    expect(tr).not.toBeNull();
    const md = prosemirrorToMarkdown(tr!.doc);
    expect(md).toBe('- Root\n  - Branch\n    - Leaf');
  });

  it('creates nested ordered lists and nested task checklists matching the target type', () => {
    const orderedDoc = testSchema.nodes.doc.create(null, [
      ol(li('First'), li('Second')),
    ]);
    const orderedState = EditorState.create({ doc: orderedDoc, schema: testSchema });
    const [first, second] = collectRefs(orderedState.doc);
    const orderedTr = buildMoveTransaction(orderedState, second, first, 'inside');
    expect(orderedTr).not.toBeNull();
    expect(prosemirrorToMarkdown(orderedTr!.doc)).toBe('1. First\n   1. Second');

    const taskDoc = testSchema.nodes.doc.create(null, [
      tl(ti('Parent task'), ti('Child task')),
    ]);
    const taskState = EditorState.create({ doc: taskDoc, schema: testSchema });
    const [parentTask, childTask] = collectRefs(taskState.doc);
    const taskTr = buildMoveTransaction(taskState, childTask, parentTask, 'inside');
    expect(taskTr).not.toBeNull();
    expect(prosemirrorToMarkdown(taskTr!.doc)).toBe(
      '- [ ] Parent task\n      - [ ] Child task'
    );
  });

  it('converts a dragged paragraph into a child bullet when dropped inside a list item', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Parent')),
      p('Standalone note'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [parent, para] = collectRefs(state.doc);

    const tr = buildMoveTransaction(state, para, parent, 'inside');
    expect(tr).not.toBeNull();
    expect(prosemirrorToMarkdown(tr!.doc)).toBe('- Parent\n  - Standalone note');
  });

  it('cleanly removes the empty nested list wrapper when un-nesting the sole child', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Parent', ul(li('Only child')))),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [parent, onlyChild] = collectRefs(state.doc);

    const tr = buildMoveTransaction(state, onlyChild, parent, 'after');
    expect(tr).not.toBeNull();
    expect(prosemirrorToMarkdown(tr!.doc)).toBe('- Parent\n- Only child');
  });

  it('blocks dropping a parent item inside its own descendant', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Parent', ul(li('Child')))),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [parent, child] = collectRefs(state.doc);

    expect(buildMoveTransaction(state, parent, child, 'inside')).toBeNull();
  });
});
