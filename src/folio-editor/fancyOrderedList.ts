import { Extension, wrappingInputRule } from '@tiptap/core';
import type { Editor } from '@tiptap/react';

export type OrderedListStyle =
  | 'decimal'
  | 'lower-alpha'
  | 'paren-lower-alpha'
  | 'lower-roman'
  | 'upper-alpha'
  | 'legal';

export interface OrderedListStyleOption {
  id: OrderedListStyle;
  label: string;
  sample: string;
  htmlType?: '1' | 'a' | 'A' | 'i';
}

export const ORDERED_LIST_STYLE_OPTIONS: readonly OrderedListStyleOption[] = [
  { id: 'decimal', label: 'Numbered', sample: '1. 2. 3.', htmlType: '1' },
  {
    id: 'lower-alpha',
    label: 'Lowercase letters',
    sample: 'a. b. c.',
    htmlType: 'a',
  },
  {
    id: 'paren-lower-alpha',
    label: 'Parenthesized letters',
    sample: '(a) (b) (c)',
  },
  {
    id: 'lower-roman',
    label: 'Roman numerals',
    sample: 'i. ii. iii.',
    htmlType: 'i',
  },
  {
    id: 'upper-alpha',
    label: 'Uppercase letters',
    sample: 'A. B. C.',
    htmlType: 'A',
  },
  {
    id: 'legal',
    label: 'Legal outline',
    sample: '1. / 1.1',
  },
] as const;

const VALID_STYLES = new Set<OrderedListStyle>(
  ORDERED_LIST_STYLE_OPTIONS.map((opt) => opt.id)
);

const HTML_TYPE_TO_STYLE: Record<string, OrderedListStyle> = {
  '1': 'decimal',
  a: 'lower-alpha',
  A: 'upper-alpha',
  i: 'lower-roman',
};

const STYLE_TO_HTML_TYPE: Partial<Record<OrderedListStyle, '1' | 'a' | 'A' | 'i'>> = {
  'lower-alpha': 'a',
  'upper-alpha': 'A',
  'lower-roman': 'i',
};

/**
 * Validates and normalizes an ordered list style string (or standard HTML
 * `<ol type="...">` value) to a supported `OrderedListStyle`.
 */
export function normalizeOrderedListStyle(value: unknown): OrderedListStyle {
  if (typeof value !== 'string') return 'decimal';
  const trimmed = value.trim();
  if (VALID_STYLES.has(trimmed as OrderedListStyle)) {
    return trimmed as OrderedListStyle;
  }
  if (trimmed in HTML_TYPE_TO_STYLE) {
    return HTML_TYPE_TO_STYLE[trimmed];
  }
  const lower = trimmed.toLowerCase();
  if (lower === 'lower-latin') return 'lower-alpha';
  if (lower === 'upper-latin') return 'upper-alpha';
  if (VALID_STYLES.has(lower as OrderedListStyle)) {
    return lower as OrderedListStyle;
  }
  return 'decimal';
}

/**
 * Reads an ordered list style from a parsed HTML `<ol>` element, supporting
 * Folio's `data-list-style`, standard HTML `type` (`a`, `A`, `i`, `1`), and
 * inline `list-style-type` from pasted Word/Google Docs HTML.
 */
export function parseOrderedListStyleFromElement(
  element: HTMLElement
): OrderedListStyle {
  const dataStyle = element.getAttribute('data-list-style');
  if (dataStyle) {
    return normalizeOrderedListStyle(dataStyle);
  }
  const htmlType = element.getAttribute('type');
  if (htmlType) {
    return normalizeOrderedListStyle(htmlType);
  }
  const inlineListStyle = element.style?.listStyleType;
  if (inlineListStyle) {
    return normalizeOrderedListStyle(inlineListStyle);
  }
  return 'decimal';
}

/**
 * Builds the HTML attributes rendered onto `<ol>` for a given style and start
 * number. Default decimal lists starting at 1 emit no extra attributes so
 * existing documents remain 100% unchanged.
 */
export function buildOrderedListHtmlAttributes(
  listStyle: OrderedListStyle,
  start?: number
): Record<string, string> {
  const attrs: Record<string, string> = {};
  if (listStyle !== 'decimal') {
    attrs['data-list-style'] = listStyle;
    const htmlType = STYLE_TO_HTML_TYPE[listStyle];
    if (htmlType) {
      attrs.type = htmlType;
    }
  }
  const numericStart = typeof start === 'number' && Number.isFinite(start) ? Math.floor(start) : 1;
  if (numericStart > 1 && (listStyle === 'paren-lower-alpha' || listStyle === 'legal')) {
    attrs.style = `--folio-list-start-offset: ${numericStart - 1}`;
  }
  return attrs;
}

export interface ActiveOrderedListInfo {
  isActive: boolean;
  listStyle: OrderedListStyle;
  start: number;
}

/**
 * Returns the attributes of the innermost `orderedList` enclosing the current
 * selection (rather than the outermost list), which is essential for nested
 * legal outlines like `1. -> (a) -> i.`.
 */
export function getActiveOrderedListAttrs(
  editor: Editor | null
): ActiveOrderedListInfo {
  if (!editor) {
    return { isActive: false, listStyle: 'decimal', start: 1 };
  }
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === 'orderedList') {
      const start =
        typeof node.attrs.start === 'number' && node.attrs.start >= 1
          ? Math.floor(node.attrs.start)
          : 1;
      return {
        isActive: true,
        listStyle: normalizeOrderedListStyle(node.attrs.listStyle),
        start,
      };
    }
  }
  return { isActive: false, listStyle: 'decimal', start: 1 };
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    fancyOrderedList: {
      /** Sets the numbering style of the innermost ordered list, or wraps the selection into a new styled ordered list. */
      setOrderedListStyle: (style: OrderedListStyle) => ReturnType;
      /** Sets the starting number (1+) of the innermost ordered list. */
      setOrderedListStart: (start: number) => ReturnType;
    };
  }
}

/**
 * Extends StarterKit's built-in `orderedList` node via global attributes (with
 * zero extra npm dependencies) to support legal and editorial numbering styles:
 * `1.`, `a.`, `(a)`, `i.`, `A.`, and hierarchical legal outlines (`1. / 1.1`),
 * plus custom start numbers and Markdown-like typing shortcuts.
 */
export const FancyOrderedList = Extension.create({
  name: 'fancyOrderedList',

  addGlobalAttributes() {
    return [
      {
        types: ['orderedList'],
        attributes: {
          listStyle: {
            default: 'decimal' as OrderedListStyle,
            parseHTML: (element: HTMLElement) =>
              parseOrderedListStyleFromElement(element),
            renderHTML: (attributes) =>
              buildOrderedListHtmlAttributes(
                normalizeOrderedListStyle(attributes.listStyle),
                attributes.start
              ),
          },
        },
      },
    ];
  },

  addCommands() {
    return {
      setOrderedListStyle:
        (style: OrderedListStyle) =>
        ({ state, dispatch, commands }) => {
          const normalized = normalizeOrderedListStyle(style);
          const { $from } = state.selection;

          // Update the innermost enclosing orderedList if the cursor is already in one
          for (let depth = $from.depth; depth >= 1; depth -= 1) {
            const node = $from.node(depth);
            if (node.type.name === 'orderedList') {
              const pos = $from.before(depth);
              if (dispatch) {
                const tr = state.tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  listStyle: normalized,
                });
                dispatch(tr);
              }
              return true;
            }
          }

          // Otherwise toggle into an ordered list first, then apply the style
          const toggled = commands.toggleOrderedList();
          if (!toggled) return false;
          if (normalized === 'decimal') return true;
          return commands.updateAttributes('orderedList', {
            listStyle: normalized,
          });
        },

      setOrderedListStart:
        (start: number) =>
        ({ state, dispatch }) => {
          const safeStart = Math.max(1, Math.floor(Number(start) || 1));
          const { $from } = state.selection;
          for (let depth = $from.depth; depth >= 1; depth -= 1) {
            const node = $from.node(depth);
            if (node.type.name === 'orderedList') {
              const pos = $from.before(depth);
              if (dispatch) {
                const tr = state.tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  start: safeStart,
                });
                dispatch(tr);
              }
              return true;
            }
          }
          return false;
        },
    };
  },

  addInputRules() {
    const orderedListType = this.editor.schema.nodes.orderedList;
    if (!orderedListType) return [];

    return [
      // `(a) ` -> parenthesized lowercase letters
      wrappingInputRule({
        find: /^\(a\)\s$/,
        type: orderedListType,
        getAttributes: () => ({ start: 1, listStyle: 'paren-lower-alpha' }),
      }),
      // `a. ` -> lowercase letters
      wrappingInputRule({
        find: /^a\.\s$/,
        type: orderedListType,
        getAttributes: () => ({ start: 1, listStyle: 'lower-alpha' }),
      }),
      // `A. ` -> uppercase letters
      wrappingInputRule({
        find: /^A\.\s$/,
        type: orderedListType,
        getAttributes: () => ({ start: 1, listStyle: 'upper-alpha' }),
      }),
      // `i. ` -> lowercase roman numerals
      wrappingInputRule({
        find: /^i\.\s$/,
        type: orderedListType,
        getAttributes: () => ({ start: 1, listStyle: 'lower-roman' }),
      }),
      // `1.1 ` -> hierarchical legal outline
      wrappingInputRule({
        find: /^1\.1\.?\s$/,
        type: orderedListType,
        getAttributes: () => ({ start: 1, listStyle: 'legal' }),
      }),
    ];
  },
});
