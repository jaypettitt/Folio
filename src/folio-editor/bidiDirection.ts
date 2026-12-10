import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export type TextDirectionMode = 'auto' | 'ltr' | 'rtl';

export interface BidiDirectionOptions {
  getDirectionMode: () => TextDirectionMode;
}

export const bidiPluginKey = new PluginKey('bidiDirection');

const BIDI_BLOCK_TYPES = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'bulletList',
  'orderedList',
  'taskList',
  'listItem',
  'taskItem',
]);

/**
 * Applies `dir="auto"` (or explicit `ltr`/`rtl`) via ProseMirror node decorations
 * so every block (including host-provided custom textblocks) automatically detects
 * its script direction without mutating document history or serialized output.
 */
export const BidiDirection = Extension.create<BidiDirectionOptions>({
  name: 'bidiDirection',

  addOptions() {
    return {
      getDirectionMode: () => 'auto',
    };
  },

  addProseMirrorPlugins() {
    const options = this.options;

    return [
      new Plugin({
        key: bidiPluginKey,
        props: {
          decorations(state) {
            const mode = options.getDirectionMode();
            const decorations: Decoration[] = [];

            state.doc.descendants((node, pos) => {
              if (
                BIDI_BLOCK_TYPES.has(node.type.name) ||
                (node.isTextblock && !node.type.spec.code)
              ) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    dir: mode,
                  })
                );
              }
            });

            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});
