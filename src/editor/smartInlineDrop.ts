import { Extension } from '@tiptap/core';
import { Fragment, Node as PMNode, Schema } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { looksLikeMarkdown, markdownToHtml } from './markdown';

export interface SmartInlineDropOptions {
  isSmartSpacingEnabled: () => boolean;
  onSmartDropFeedback?: (message: string) => void;
}

interface InternalDragState {
  from: number;
  to: number;
  doc: PMNode;
}

const isWordChar = (ch: string) => /[\p{L}\p{N}]/u.test(ch);
const isNoSpaceScript = (ch: string) =>
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u.test(
    ch
  );
const isOpenPunct = (ch: string) => /[(\[{"'“‘«「『（【《—–]/.test(ch);
const isClosePunct = (ch: string) =>
  /[.,;:!?،؛؟。、！？)\]}"'”’»」』）】》]/.test(ch);

function trimLeadingSpace(fragment: Fragment, schema: Schema): Fragment {
  if (fragment.childCount === 0) return fragment;
  const first = fragment.firstChild;
  if (!first || !first.isText || !first.text) return fragment;
  const trimmed = first.text.replace(/^ +/, '');
  if (trimmed === first.text) return fragment;

  const nodes: PMNode[] = [];
  if (trimmed.length > 0) {
    nodes.push(schema.text(trimmed, first.marks));
  }
  for (let i = 1; i < fragment.childCount; i++) {
    nodes.push(fragment.child(i));
  }
  return Fragment.fromArray(nodes);
}

function trimTrailingSpace(fragment: Fragment, schema: Schema): Fragment {
  if (fragment.childCount === 0) return fragment;
  const last = fragment.lastChild;
  if (!last || !last.isText || !last.text) return fragment;
  const trimmed = last.text.replace(/ +$/, '');
  if (trimmed === last.text) return fragment;

  const nodes: PMNode[] = [];
  for (let i = 0; i < fragment.childCount - 1; i++) {
    nodes.push(fragment.child(i));
  }
  if (trimmed.length > 0) {
    nodes.push(schema.text(trimmed, last.marks));
  }
  return Fragment.fromArray(nodes);
}

function getFragmentText(fragment: Fragment): string {
  let out = '';
  fragment.forEach((n) => {
    out += n.textContent;
  });
  return out;
}

export const SmartInlineDrop = Extension.create<SmartInlineDropOptions>({
  name: 'smartInlineDrop',

  addOptions() {
    return {
      isSmartSpacingEnabled: () => true,
      onSmartDropFeedback: undefined,
    };
  },

  addProseMirrorPlugins() {
    let internalDrag: InternalDragState | null = null;
    const options = this.options;
    const editor = this.editor;

    return [
      new Plugin({
        key: new PluginKey('smartInlineDrop'),
        props: {
          handleDOMEvents: {
            dragstart(view: EditorView) {
              const sel = view.state.selection;
              if (
                sel instanceof TextSelection &&
                !sel.empty &&
                sel.$from.sameParent(sel.$to) &&
                sel.$from.parent.isTextblock
              ) {
                internalDrag = {
                  from: sel.from,
                  to: sel.to,
                  doc: view.state.doc,
                };
              } else {
                internalDrag = null;
              }
              return false;
            },
            dragend() {
              internalDrag = null;
              return false;
            },
          },

          handleDrop(view: EditorView, event: DragEvent, _slice, moved: boolean) {
            const drag = internalDrag;
            internalDrag = null;

            // Only intercept internal inline word drags when Smart Spacing is active,
            // no IME composition is running, and Alt/Option isn't held to duplicate
            if (
              !options.isSmartSpacingEnabled() ||
              view.composing ||
              !drag ||
              !moved ||
              event.altKey ||
              drag.doc !== view.state.doc
            ) {
              return false;
            }

            const coords = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });
            if (!coords) return false;

            const dropPos = coords.pos;
            const { from, to } = drag;

            // Dropping onto the dragged phrase itself: clean no-op
            if (dropPos >= from && dropPos <= to) {
              return true;
            }

            const state = view.state;
            const $drop = state.doc.resolve(dropPos);
            if (!$drop.parent.isTextblock) {
              return false;
            }

            // Extract exact inline fragment (preserving bold, italic, links, code, etc.)
            const rawSlice = state.doc.slice(from, to);
            let movedFragment = rawSlice.content;
            // If slice wrapped in a paragraph/heading node, unwrap inline content
            if (
              movedFragment.childCount === 1 &&
              movedFragment.firstChild?.isTextblock
            ) {
              movedFragment = movedFragment.firstChild.content;
            }

            movedFragment = trimLeadingSpace(movedFragment, state.schema);
            movedFragment = trimTrailingSpace(movedFragment, state.schema);

            const movedText = getFragmentText(movedFragment);
            if (!movedText.trim()) {
              return false;
            }

            // 1. Determine smart source deletion range to avoid leftover double spaces
            const $srcFrom = state.doc.resolve(from);
            const $srcTo = state.doc.resolve(to);
            const srcBlockStart = $srcFrom.start();
            const srcBlockEnd = $srcTo.end();

            const srcPrevChar =
              from > srcBlockStart
                ? state.doc.textBetween(from - 1, from, '')
                : '';
            const srcNextChar =
              to < srcBlockEnd ? state.doc.textBetween(to, to + 1, '') : '';

            let deleteFrom = from;
            let deleteTo = to;

            if (srcPrevChar === ' ' && srcNextChar === ' ') {
              deleteTo = to + 1;
            } else if (
              srcPrevChar === ' ' &&
              (srcNextChar === '' || isClosePunct(srcNextChar))
            ) {
              deleteFrom = from - 1;
            } else if (srcPrevChar === '' && srcNextChar === ' ') {
              deleteTo = to + 1;
            }

            const tr = state.tr;
            tr.delete(deleteFrom, deleteTo);

            // 2. Map target position across deletion and inspect destination context
            const mappedDrop = tr.mapping.map(dropPos);
            const $dst = tr.doc.resolve(mappedDrop);
            const dstBlockStart = $dst.start();
            const dstBlockEnd = $dst.end();

            const dstPrevChar =
              mappedDrop > dstBlockStart
                ? tr.doc.textBetween(mappedDrop - 1, mappedDrop, '')
                : '';
            const dstNextChar =
              mappedDrop < dstBlockEnd
                ? tr.doc.textBetween(mappedDrop, mappedDrop + 1, '')
                : '';

            const dragFirst = movedText[0] ?? '';
            const dragLast = movedText[movedText.length - 1] ?? '';

            const skipLeadingForScript =
              isNoSpaceScript(dstPrevChar) || isNoSpaceScript(dragFirst);
            const skipTrailingForScript =
              isNoSpaceScript(dstNextChar) || isNoSpaceScript(dragLast);

            const needLeadingSpace =
              !skipLeadingForScript &&
              dstPrevChar !== '' &&
              dstPrevChar !== ' ' &&
              !isOpenPunct(dstPrevChar) &&
              dragFirst !== ' ' &&
              !isClosePunct(dragFirst);

            const needTrailingSpace =
              !skipTrailingForScript &&
              dstNextChar !== '' &&
              dstNextChar !== ' ' &&
              !isClosePunct(dstNextChar) &&
              dragLast !== ' ' &&
              !isOpenPunct(dragLast) &&
              (isWordChar(dragLast) || isClosePunct(dragLast));

            const pieces: PMNode[] = [];
            if (needLeadingSpace) {
              pieces.push(state.schema.text(' '));
            }
            movedFragment.forEach((n) => pieces.push(n));
            if (needTrailingSpace) {
              pieces.push(state.schema.text(' '));
            }

            const insertFrag = Fragment.fromArray(pieces);
            tr.insert(mappedDrop, insertFrag);

            // Leave the moved words cleanly selected (excluding auto-added spaces)
            const selStart = mappedDrop + (needLeadingSpace ? 1 : 0);
            const selEnd = selStart + movedFragment.size;
            tr.setSelection(TextSelection.create(tr.doc, selStart, selEnd));
            tr.scrollIntoView();

            view.dispatch(tr);
            view.focus();

            if (options.onSmartDropFeedback) {
              const preview =
                movedText.length > 28
                  ? `${movedText.slice(0, 28)}…`
                  : movedText;
              options.onSmartDropFeedback(`Moved “${preview}”`);
            }

            return true;
          },

          handlePaste(view: EditorView, event: ClipboardEvent) {
            const clipboard = event.clipboardData;
            if (!clipboard) return false;

            const html = clipboard.getData('text/html');
            const text = clipboard.getData('text/plain');

            // Only intercept plain-text pastes that clearly contain Markdown syntax
            if (html || !text || !looksLikeMarkdown(text)) {
              return false;
            }

            // Don't convert Markdown if pasting inside a code block
            if (view.state.selection.$from.parent.type.name === 'codeBlock') {
              return false;
            }

            const parsedHtml = markdownToHtml(text);
            editor.commands.insertContent(parsedHtml);
            return true;
          },
        },
      }),
    ];
  },
});
