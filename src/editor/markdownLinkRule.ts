import { Extension, InputRule } from '@tiptap/core';
import { sanitizeLinkUrl } from './sanitize';

/**
 * Converts typed Markdown links like [Folio](https://example.com)
 * into clickable rich-text links the moment the closing parenthesis is typed.
 */
export const MarkdownLinkInputRule = Extension.create({
  name: 'markdownLinkInputRule',

  addInputRules() {
    const linkRegex = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/;

    return [
      new InputRule({
        find: linkRegex,
        handler: ({ state, range, match }) => {
          const label = match[1];
          const safeHref = match[2] ? sanitizeLinkUrl(match[2]) : null;
          if (!label || !safeHref) return;

          const linkMarkType = state.schema.marks.link;
          if (!linkMarkType) return;

          const tr = state.tr;
          const mark = linkMarkType.create({ href: safeHref });
          tr.replaceWith(range.from, range.to, state.schema.text(label, [mark]));
        },
      }),
    ];
  },
});
