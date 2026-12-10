import { Node as PMNode, Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type DraggableBlock,
  type FlatIndentConfig,
  buildMoveTransaction,
  collectMovableBlockRefs,
  findDropTarget,
  findMatchingBlock,
  getDraggableBlocks,
  getHandleBounds,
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
    // Custom host-defined flat-indented nodes (proves schema-agnostic support)
    outlineTask: {
      group: 'block',
      content: 'inline*',
      attrs: {
        id: { default: '' },
        indent: { default: 0 },
        done: { default: false },
      },
    },
    outlineNote: {
      group: 'block',
      content: 'inline*',
      attrs: {
        id: { default: '' },
        indent: { default: 0 },
      },
    },
    text: { group: 'inline' },
  },
});

const flatIndentConfig: FlatIndentConfig = {
  getIndent: (node) =>
    node.type.name === 'outlineTask' ? Number(node.attrs.indent ?? 0) : null,
  setIndent: (node, nextIndent) =>
    node.type.create({ ...node.attrs, indent: nextIndent }, node.content, node.marks),
  maxIndent: 4,
};

function makeRect(
  left: number,
  top: number,
  width: number,
  height: number
): DOMRect {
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
  const nodeType =
    overrides.nodeType ??
    (overrides.kind === 'block' ? 'paragraph' : overrides.kind);
  return {
    id: `${overrides.pos}`,
    pos: overrides.pos,
    endPos: overrides.endPos,
    ownEndPos: overrides.ownEndPos ?? overrides.endPos,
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
    dom: overrides.dom ?? ({} as HTMLElement),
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

    const middleDrop = findDropTarget(
      [itemA, itemB],
      itemB,
      100,
      115,
      containerRect
    );
    expect(middleDrop?.placement).toBe('inside');
    expect(middleDrop?.target.pos).toBe(itemA.pos);
    expect(middleDrop?.highlightRect).toBeDefined();
    expect(middleDrop?.lineLeft).toBeGreaterThan(itemA.rect.left);

    const bottomAlignedDrop = findDropTarget(
      [itemA, itemB],
      itemB,
      65,
      128,
      containerRect
    );
    expect(bottomAlignedDrop?.placement).toBe('after');

    const bottomIndentedDrop = findDropTarget(
      [itemA, itemB],
      itemB,
      120,
      128,
      containerRect
    );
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

  it('supports inside nesting and start-margin outdenting for flat-indented blocks', () => {
    const parent = makeFakeBlock({
      pos: 0,
      ownEndPos: 10,
      endPos: 20,
      kind: 'flatIndent',
      nodeType: 'outlineTask',
      depth: 0,
      hasNestedList: true,
      rect: makeRect(60, 100, 400, 66),
      ownRect: makeRect(60, 100, 400, 30),
    });
    const child = makeFakeBlock({
      pos: 10,
      ownEndPos: 20,
      endPos: 20,
      kind: 'flatIndent',
      nodeType: 'outlineTask',
      depth: 1,
      parentItemPos: 0,
      rect: makeRect(88, 136, 372, 30),
    });
    const third = makeFakeBlock({
      pos: 20,
      ownEndPos: 30,
      endPos: 30,
      kind: 'flatIndent',
      nodeType: 'outlineTask',
      depth: 0,
      rect: makeRect(60, 172, 400, 30),
    });

    // Dropping `third` onto middle of `parent` offers 'inside'
    const nestDrop = findDropTarget(
      [parent, child, third],
      third,
      120,
      115,
      containerRect,
      flatIndentConfig
    );
    expect(nestDrop?.placement).toBe('inside');
    expect(nestDrop?.target.pos).toBe(parent.pos);

    // Dropping `third` at bottom of `child` while pulling left to start margin outdents to after `parent`
    const outdentDrop = findDropTarget(
      [parent, child, third],
      third,
      62,
      163,
      containerRect,
      flatIndentConfig
    );
    expect(outdentDrop?.placement).toBe('after');
    expect(outdentDrop?.target.pos).toBe(parent.pos);

    // Dragging the sole child directly over its own parent skips 'inside' so it can un-nest cleanly
    const soleChildDrop = findDropTarget(
      [parent, child],
      child,
      120,
      115,
      containerRect,
      flatIndentConfig
    );
    expect(soleChildDrop?.placement).not.toBe('inside');
  });
});

describe('buildMoveTransaction nested hierarchy creation', () => {
  const p = (text: string) =>
    testSchema.nodes.paragraph.create(
      null,
      text ? testSchema.text(text) : undefined
    );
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
    const [alpha, beta] = collectMovableBlockRefs(state.doc);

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
    const refs = collectMovableBlockRefs(state.doc);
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
    const refs = collectMovableBlockRefs(state.doc);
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
    const orderedState = EditorState.create({
      doc: orderedDoc,
      schema: testSchema,
    });
    const [first, second] = collectMovableBlockRefs(orderedState.doc);
    const orderedTr = buildMoveTransaction(orderedState, second, first, 'inside');
    expect(orderedTr).not.toBeNull();
    expect(prosemirrorToMarkdown(orderedTr!.doc)).toBe('1. First\n   1. Second');

    const taskDoc = testSchema.nodes.doc.create(null, [
      tl(ti('Parent task'), ti('Child task')),
    ]);
    const taskState = EditorState.create({ doc: taskDoc, schema: testSchema });
    const [parentTask, childTask] = collectMovableBlockRefs(taskState.doc);
    const taskTr = buildMoveTransaction(
      taskState,
      childTask,
      parentTask,
      'inside'
    );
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
    const [parent, para] = collectMovableBlockRefs(state.doc);

    const tr = buildMoveTransaction(state, para, parent, 'inside');
    expect(tr).not.toBeNull();
    expect(prosemirrorToMarkdown(tr!.doc)).toBe('- Parent\n  - Standalone note');
  });

  it('cleanly removes the empty nested list wrapper when un-nesting the sole child', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Parent', ul(li('Only child')))),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [parent, onlyChild] = collectMovableBlockRefs(state.doc);

    const tr = buildMoveTransaction(state, onlyChild, parent, 'after');
    expect(tr).not.toBeNull();
    expect(prosemirrorToMarkdown(tr!.doc)).toBe('- Parent\n- Only child');
  });

  it('blocks dropping a parent item inside its own descendant', () => {
    const doc = testSchema.nodes.doc.create(null, [
      ul(li('Parent', ul(li('Child')))),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const [parent, child] = collectMovableBlockRefs(state.doc);

    expect(buildMoveTransaction(state, parent, child, 'inside')).toBeNull();
  });
});

describe('buildMoveTransaction schema-agnostic flat indented subtrees', () => {
  const p = (text: string) =>
    testSchema.nodes.paragraph.create(null, testSchema.text(text));
  const task = (id: string, indent: number, text: string, done = false) =>
    testSchema.nodes.outlineTask.create(
      { id, indent, done },
      testSchema.text(text)
    );

  const summarize = (doc: PMNode) => {
    const out: string[] = [];
    doc.forEach((n) => {
      if (n.type.name === 'outlineTask') {
        out.push(
          `${n.attrs.id}@${n.attrs.indent}${n.attrs.done ? '[x]' : '[ ]'}:${n.textContent}`
        );
      } else {
        out.push(`p:${n.textContent}`);
      }
    });
    return out;
  };

  it('moves an entire flat-indented parent subtree atomically while preserving node IDs and metadata', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Alpha'),
      task('t2', 1, 'Alpha child', true),
      task('t3', 2, 'Alpha grandchild'),
      task('t4', 0, 'Beta'),
      task('t5', 1, 'Beta child'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    // Move Alpha (+ its 2 descendants) after Beta (+ Beta's child)
    const tr = buildMoveTransaction(
      state,
      refs[0],
      refs[3],
      'after',
      flatIndentConfig
    );
    expect(tr).not.toBeNull();
    expect(summarize(tr!.doc)).toEqual([
      't4@0[ ]:Beta',
      't5@1[ ]:Beta child',
      't1@0[ ]:Alpha',
      't2@1[x]:Alpha child',
      't3@2[ ]:Alpha grandchild',
    ]);
  });

  it('nests an adjacent flat sibling inside the item right above it and shifts descendant indents', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Root'),
      task('t2', 0, 'Branch'),
      task('t3', 1, 'Leaf'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    // Nest Branch (+ Leaf) inside adjacent Root right above it
    const tr = buildMoveTransaction(
      state,
      refs[1],
      refs[0],
      'inside',
      flatIndentConfig
    );
    expect(tr).not.toBeNull();
    expect(summarize(tr!.doc)).toEqual([
      't1@0[ ]:Root',
      't2@1[ ]:Branch',
      't3@2[ ]:Leaf',
    ]);
  });

  it('clamps shifted descendant indents to maxIndent when nesting deeply', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Top'),
      task('t2', 3, 'Deep parent'),
      task('t3', 0, 'Moved parent'),
      task('t4', 1, 'Moved child'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    // maxIndent is 4 -> t3 moves to indent 4, t4 clamps to 4 (not 5)
    const tr = buildMoveTransaction(
      state,
      refs[2],
      refs[1],
      'inside',
      flatIndentConfig
    );
    expect(tr).not.toBeNull();
    expect(summarize(tr!.doc)).toEqual([
      't1@0[ ]:Top',
      't2@3[ ]:Deep parent',
      't3@4[ ]:Moved parent',
      't4@4[ ]:Moved child',
    ]);
  });

  it('outdents a trailing flat child in place when dropped after its parent', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Parent'),
      task('t2', 1, 'Only child'),
      task('t3', 2, 'Grandchild'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    const tr = buildMoveTransaction(
      state,
      refs[1],
      refs[0],
      'after',
      flatIndentConfig
    );
    expect(tr).not.toBeNull();
    expect(summarize(tr!.doc)).toEqual([
      't1@0[ ]:Parent',
      't2@0[ ]:Only child',
      't3@1[ ]:Grandchild',
    ]);
  });

  it('resets base indent to 0 when dropping a flat indented subtree next to a plain paragraph', () => {
    const doc = testSchema.nodes.doc.create(null, [
      p('Intro'),
      task('t1', 0, 'Parent'),
      task('t2', 1, 'Child'),
      task('t3', 2, 'Grandchild'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    const tr = buildMoveTransaction(
      state,
      refs[2],
      refs[0],
      'before',
      flatIndentConfig
    );
    expect(tr).not.toBeNull();
    expect(summarize(tr!.doc)).toEqual([
      't2@0[ ]:Child',
      't3@1[ ]:Grandchild',
      'p:Intro',
      't1@0[ ]:Parent',
    ]);
  });

  it('blocks dropping a flat parent inside its own flat descendant', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Parent'),
      task('t2', 1, 'Child'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const refs = collectMovableBlockRefs(state.doc, flatIndentConfig);

    expect(
      buildMoveTransaction(state, refs[0], refs[1], 'inside', flatIndentConfig)
    ).toBeNull();
  });

  it('defaults subtree grouping and nesting to matching node.type.name unless overridden', () => {
    const note = (id: string, indent: number, text: string) =>
      testSchema.nodes.outlineNote.create(
        { id, indent },
        text ? testSchema.text(text) : undefined
      );

    const multiTypeConfig: FlatIndentConfig = {
      getIndent: (node) =>
        node.type.name === 'outlineTask' || node.type.name === 'outlineNote'
          ? (node.attrs.indent as number)
          : null,
      setIndent: (node, nextIndent) =>
        node.type.create({ ...node.attrs, indent: nextIndent }, node.content),
    };

    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Task parent'),
      note('n1', 1, 'Indented note'),
      task('t2', 0, 'Task sibling'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });

    // Default: task does NOT pull outlineNote into its subtree and cannot nest outlineNote inside itself
    const defaultRefs = collectMovableBlockRefs(state.doc, multiTypeConfig);
    expect(defaultRefs[0].endPos).toBe(defaultRefs[0].ownEndPos);
    expect(defaultRefs[1].parentItemPos).toBeUndefined();
    expect(
      buildMoveTransaction(
        state,
        defaultRefs[1],
        defaultRefs[0],
        'inside',
        multiTypeConfig
      )
    ).toBeNull();

    // Explicit canGroup override allows cross-type subtrees and nesting when desired
    const crossTypeConfig: FlatIndentConfig = {
      ...multiTypeConfig,
      canGroup: () => true,
    };
    const groupedRefs = collectMovableBlockRefs(state.doc, crossTypeConfig);
    expect(groupedRefs[0].endPos).toBe(groupedRefs[1].endPos);
    expect(groupedRefs[1].parentItemPos).toBe(groupedRefs[0].pos);
  });
});

describe('flat-indent visual offset alignment (LTR and RTL)', () => {
  const task = (id: string, indent: number, text: string, done = false) =>
    testSchema.nodes.outlineTask.create(
      { id, indent, done },
      testSchema.text(text)
    );

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function createFakeDomEnvironment(
    entries: Array<{
      pos: number;
      rect: DOMRect;
      direction: 'ltr' | 'rtl';
      paddingInlineStart: string;
    }>
  ) {
    class FakeHTMLElement {
      isConnected = true;
      constructor(
        public rect: DOMRect,
        public direction: 'ltr' | 'rtl',
        public paddingInlineStart: string
      ) {}
      getBoundingClientRect() {
        return this.rect;
      }
    }

    class FakeDOMRect {
      left: number;
      top: number;
      width: number;
      height: number;
      right: number;
      bottom: number;
      x: number;
      y: number;
      constructor(x = 0, y = 0, width = 0, height = 0) {
        this.x = x;
        this.y = y;
        this.left = x;
        this.top = y;
        this.width = width;
        this.height = height;
        this.right = x + width;
        this.bottom = y + height;
      }
      toJSON() {
        return this;
      }
    }

    vi.stubGlobal('HTMLElement', FakeHTMLElement);
    vi.stubGlobal('DOMRect', FakeDOMRect);
    vi.stubGlobal('window', {
      getComputedStyle: (el: FakeHTMLElement) => ({
        direction: el.direction,
        paddingInlineStart: el.paddingInlineStart,
        paddingLeft: el.direction === 'ltr' ? el.paddingInlineStart : '0px',
        paddingRight: el.direction === 'rtl' ? el.paddingInlineStart : '0px',
        getPropertyValue: (prop: string) =>
          prop === 'padding-inline-start' ? el.paddingInlineStart : '',
      }),
    });

    const domByPos = new Map<number, FakeHTMLElement>();
    for (const entry of entries) {
      domByPos.set(
        entry.pos,
        new FakeHTMLElement(
          entry.rect,
          entry.direction,
          entry.paddingInlineStart
        )
      );
    }

    return domByPos;
  }

  it('reads computed padding-inline-start to align drop lines and outdent thresholds in LTR and RTL', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Parent'),
      task('t2', 1, 'Child'),
      task('t3', 0, 'Third'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const positions: number[] = [];
    doc.forEach((_n, offset) => positions.push(offset));
    const containerRect = makeRect(0, 0, 520, 400);

    // LTR: full-width DOM boxes with 28px padding-inline-start on the indented child
    const ltrDom = createFakeDomEnvironment([
      {
        pos: positions[0],
        rect: makeRect(60, 100, 400, 30),
        direction: 'ltr',
        paddingInlineStart: '0px',
      },
      {
        pos: positions[1],
        rect: makeRect(60, 136, 400, 30),
        direction: 'ltr',
        paddingInlineStart: '28px',
      },
      {
        pos: positions[2],
        rect: makeRect(60, 172, 400, 30),
        direction: 'ltr',
        paddingInlineStart: '0px',
      },
    ]);
    const ltrView = {
      state,
      nodeDOM: (pos: number) => ltrDom.get(pos) ?? null,
    } as unknown as EditorView;

    const ltrBlocks = getDraggableBlocks(ltrView, flatIndentConfig);
    expect(ltrBlocks[1].ownRect.left).toBe(88);
    expect(ltrBlocks[1].ownRect.width).toBe(372);

    // Dragging third onto bottom of child while pulling left to x=68 (< 88 - 14) outdents after parent
    const ltrOutdent = findDropTarget(
      ltrBlocks,
      ltrBlocks[2],
      68,
      163,
      containerRect,
      flatIndentConfig
    );
    expect(ltrOutdent?.placement).toBe('after');
    expect(ltrOutdent?.target.pos).toBe(ltrBlocks[0].pos);
    expect(ltrOutdent?.lineLeft).toBe(60);

    // Staying aligned with child (x=96) drops after child with an inset blue line
    const ltrChildAfter = findDropTarget(
      ltrBlocks,
      ltrBlocks[2],
      96,
      163,
      containerRect,
      flatIndentConfig
    );
    expect(ltrChildAfter?.placement).toBe('after');
    expect(ltrChildAfter?.target.pos).toBe(ltrBlocks[1].pos);
    expect(ltrChildAfter?.lineLeft).toBe(88);
    expect(ltrChildAfter?.lineWidth).toBe(372);

    // RTL: full-width DOM boxes with 28px padding-inline-start inset from the right edge
    const rtlDom = createFakeDomEnvironment([
      {
        pos: positions[0],
        rect: makeRect(60, 100, 400, 30),
        direction: 'rtl',
        paddingInlineStart: '0px',
      },
      {
        pos: positions[1],
        rect: makeRect(60, 136, 400, 30),
        direction: 'rtl',
        paddingInlineStart: '28px',
      },
      {
        pos: positions[2],
        rect: makeRect(60, 172, 400, 30),
        direction: 'rtl',
        paddingInlineStart: '0px',
      },
    ]);
    const rtlView = {
      state,
      nodeDOM: (pos: number) => rtlDom.get(pos) ?? null,
    } as unknown as EditorView;

    const rtlBlocks = getDraggableBlocks(rtlView, flatIndentConfig);
    expect(rtlBlocks[1].ownRect.left).toBe(60);
    expect(rtlBlocks[1].ownRect.right).toBe(432);
    expect(rtlBlocks[1].ownRect.width).toBe(372);

    // Dragging right past RTL child start edge (x=452 > 432 + 14) outdents after parent
    const rtlOutdent = findDropTarget(
      rtlBlocks,
      rtlBlocks[2],
      452,
      163,
      containerRect,
      flatIndentConfig
    );
    expect(rtlOutdent?.placement).toBe('after');
    expect(rtlOutdent?.target.pos).toBe(rtlBlocks[0].pos);
    expect(rtlOutdent?.lineWidth).toBe(400);
  });

  it('honors custom getIndentOffset over computed padding-inline-start', () => {
    const doc = testSchema.nodes.doc.create(null, [
      task('t1', 0, 'Parent'),
      task('t2', 2, 'Deep child'),
    ]);
    const state = EditorState.create({ doc, schema: testSchema });
    const positions: number[] = [];
    doc.forEach((_n, offset) => positions.push(offset));

    const domMap = createFakeDomEnvironment([
      {
        pos: positions[0],
        rect: makeRect(60, 100, 400, 30),
        direction: 'ltr',
        paddingInlineStart: '0px',
      },
      {
        pos: positions[1],
        rect: makeRect(60, 136, 400, 30),
        direction: 'ltr',
        paddingInlineStart: '0px',
      },
    ]);
    const view = {
      state,
      nodeDOM: (pos: number) => domMap.get(pos) ?? null,
    } as unknown as EditorView;

    const customOffsetConfig: FlatIndentConfig = {
      ...flatIndentConfig,
      getIndentOffset: (node) => ((node.attrs.indent as number) ?? 0) * 24,
    };

    const blocks = getDraggableBlocks(view, customOffsetConfig);
    expect(blocks[0].ownRect.left).toBe(60);
    expect(blocks[1].ownRect.left).toBe(108);
    expect(blocks[1].ownRect.width).toBe(352);
  });
});

describe('grab handle syncing and stale-block pruning', () => {
  const containerRect = makeRect(0, 0, 600, 500);

  it('tracks a resized block by live DOM identity even when its document position shifts', () => {
    const sharedDom = { isConnected: true } as unknown as HTMLElement;
    const before = makeFakeBlock({
      pos: 10,
      endPos: 24,
      kind: 'block',
      dom: sharedDom,
      rect: makeRect(60, 100, 400, 28),
    });
    const afterResized = makeFakeBlock({
      pos: 42,
      endPos: 95,
      kind: 'block',
      dom: sharedDom,
      rect: makeRect(60, 140, 400, 96),
    });

    const matched = findMatchingBlock([afterResized], before);
    expect(matched).toBe(afterResized);

    const beforeBounds = getHandleBounds(before, containerRect);
    const afterBounds = getHandleBounds(matched!, containerRect);
    expect(afterBounds.height).toBeGreaterThan(beforeBounds.height);
    expect(afterBounds.top).toBeGreaterThan(beforeBounds.top);
  });

  it('returns null when a tracked block is deleted or replaced by a different block type', () => {
    const deletedDom = { isConnected: false } as unknown as HTMLElement;
    const tracked = makeFakeBlock({
      pos: 10,
      endPos: 24,
      kind: 'block',
      nodeType: 'paragraph',
      dom: deletedDom,
      rect: makeRect(60, 100, 400, 28),
    });

    const otherBlock = makeFakeBlock({
      pos: 0,
      endPos: 8,
      kind: 'block',
      nodeType: 'paragraph',
      dom: { isConnected: true } as unknown as HTMLElement,
      rect: makeRect(60, 40, 400, 28),
    });
    expect(findMatchingBlock([otherBlock], tracked)).toBeNull();

    const differentTypeAtSamePos = makeFakeBlock({
      pos: 10,
      endPos: 30,
      kind: 'block',
      nodeType: 'codeBlock',
      dom: { isConnected: true } as unknown as HTMLElement,
      rect: makeRect(60, 100, 400, 60),
    });
    expect(findMatchingBlock([differentTypeAtSamePos], tracked)).toBeNull();
  });
});
