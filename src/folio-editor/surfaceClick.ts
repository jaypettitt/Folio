import {
  type EditorState,
  Selection,
  TextSelection,
  type Transaction,
} from '@tiptap/pm/state';

export type SurfaceClickZone = 'above' | 'below' | 'beside';

const TRAILING_EXIT_NODE_NAMES = new Set([
  'imageGallery',
  'horizontalRule',
  'codeBlock',
]);

/**
 * Classifies where a click on empty editor-surface whitespace landed relative
 * to the ProseMirror content bounds.
 */
export function classifySurfaceClickZone(
  clientY: number,
  proseRect: Pick<DOMRect, 'top' | 'bottom'>
): SurfaceClickZone {
  if (clientY <= proseRect.top + 2) return 'above';
  if (clientY >= proseRect.bottom - 2) return 'below';
  return 'beside';
}

/**
 * Determines whether clicking below the document's last block should append a
 * fresh empty paragraph (e.g. after an image collage, divider, code block, or
 * custom atom node) instead of trapping the cursor inside that trailing block.
 */
export function shouldAppendTrailingParagraph(state: EditorState): boolean {
  const last = state.doc.lastChild;
  if (!last) return false;
  if (!state.schema.nodes.paragraph) return false;
  return last.isAtom || TRAILING_EXIT_NODE_NAMES.has(last.type.name);
}

/**
 * Builds the ProseMirror transaction for clicking open writing-sheet whitespace
 * above, beside, or below the rendered document content.
 */
export function buildSurfaceClickTransaction(
  state: EditorState,
  zone: SurfaceClickZone,
  resolvedPos?: number | null,
  sideBias: 1 | -1 = -1
): Transaction {
  const tr = state.tr;

  if (zone === 'above') {
    return tr.setSelection(Selection.atStart(tr.doc)).scrollIntoView();
  }

  if (
    zone === 'beside' &&
    resolvedPos !== undefined &&
    resolvedPos !== null &&
    Number.isFinite(resolvedPos)
  ) {
    const clamped = Math.max(0, Math.min(resolvedPos, tr.doc.content.size));
    return tr
      .setSelection(Selection.near(tr.doc.resolve(clamped), sideBias))
      .scrollIntoView();
  }

  if (shouldAppendTrailingParagraph(state)) {
    const paragraph = state.schema.nodes.paragraph.create();
    const insertPos = tr.doc.content.size;
    tr.insert(insertPos, paragraph);
    const caretPos = Math.min(insertPos + 1, tr.doc.content.size);
    return tr
      .setSelection(TextSelection.near(tr.doc.resolve(caretPos)))
      .scrollIntoView();
  }

  return tr.setSelection(Selection.atEnd(tr.doc)).scrollIntoView();
}
