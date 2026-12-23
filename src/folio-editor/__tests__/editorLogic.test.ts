import { Schema } from '@tiptap/pm/model';
import { EditorState } from '@tiptap/pm/state';
import { marked } from 'marked';
import { describe, expect, it } from 'vitest';
import {
  buildOrderedListHtmlAttributes,
  normalizeOrderedListStyle,
  parseOrderedListStyleFromElement,
} from '../fancyOrderedList';
import {
  type GalleryImage,
  getEffectiveImageAlt,
  packGalleryRows,
} from '../imageGallery';
import {
  type ImageStorageAdapter,
  createLocalImageStore,
} from '../imageStore';
import {
  looksLikeMarkdown,
  preprocessEmptyTaskItems,
  prosemirrorToMarkdown,
} from '../markdown';
import {
  isAllowedRasterImageFile,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../sanitize';
import {
  buildSurfaceClickTransaction,
  classifySurfaceClickZone,
  shouldAppendTrailingParagraph,
} from '../surfaceClick';
import { countMultilingualWords } from '../wordCount';

describe('sanitizeLinkUrl', () => {
  it('allows safe web, mailto, hash, and root-relative links', () => {
    expect(sanitizeLinkUrl('https://example.com/notes')).toBe(
      'https://example.com/notes'
    );
    expect(sanitizeLinkUrl('http://example.org')).toBe('http://example.org');
    expect(sanitizeLinkUrl('mailto:writer@example.com')).toBe(
      'mailto:writer@example.com'
    );
    expect(sanitizeLinkUrl('#section-2')).toBe('#section-2');
    expect(sanitizeLinkUrl('/docs/intro')).toBe('/docs/intro');
  });

  it('normalizes bare domains to https://', () => {
    expect(sanitizeLinkUrl('example.com/guide')).toBe(
      'https://example.com/guide'
    );
  });

  it('rejects scriptable schemes, protocol-relative URLs, and traversal', () => {
    expect(sanitizeLinkUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkUrl('JAVASCRIPT:alert(1)')).toBeNull();
    expect(sanitizeLinkUrl('java\u0000script:alert(1)')).toBeNull();
    expect(sanitizeLinkUrl('vbscript:msgbox(1)')).toBeNull();
    expect(
      sanitizeLinkUrl('data:text/html,<script>alert(1)</script>')
    ).toBeNull();
    expect(sanitizeLinkUrl('//evil.example/payload')).toBeNull();
    expect(sanitizeLinkUrl('/docs/../secret')).toBeNull();
    expect(sanitizeLinkUrl('   ')).toBeNull();
  });
});

describe('sanitizeImageSrc', () => {
  it('allows https, local asset references, and raster base64 data URLs', () => {
    expect(sanitizeImageSrc('https://images.example.com/photo.jpg')).toBe(
      'https://images.example.com/photo.jpg'
    );
    expect(sanitizeImageSrc('assets/pasted-image-1.webp')).toBe(
      'assets/pasted-image-1.webp'
    );
    expect(sanitizeImageSrc('/src/assets/images/sample.jpg')).toBe(
      '/src/assets/images/sample.jpg'
    );
    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
    expect(sanitizeImageSrc(tinyPng)).toBe(tinyPng);
  });

  it('rejects SVG data URLs, script schemes, and path traversal', () => {
    expect(
      sanitizeImageSrc('data:image/svg+xml;base64,PHN2Zy8+')
    ).toBeNull();
    expect(sanitizeImageSrc('javascript:alert(1)')).toBeNull();
    expect(sanitizeImageSrc('assets/../secret.png')).toBeNull();
    expect(sanitizeImageSrc('//cdn.example.com/img.png')).toBeNull();
    expect(sanitizeImageSrc('')).toBeNull();
  });
});

describe('isAllowedRasterImageFile', () => {
  it('accepts raster image MIME types and rejects SVG or non-images', () => {
    const makeFile = (type: string) => ({ type }) as File;
    expect(isAllowedRasterImageFile(makeFile('image/png'))).toBe(true);
    expect(isAllowedRasterImageFile(makeFile('image/jpeg'))).toBe(true);
    expect(isAllowedRasterImageFile(makeFile('image/webp'))).toBe(true);
    expect(isAllowedRasterImageFile(makeFile('image/svg+xml'))).toBe(false);
    expect(isAllowedRasterImageFile(makeFile('text/html'))).toBe(false);
  });
});

describe('countMultilingualWords', () => {
  it('counts words across English, Arabic RTL, Hebrew RTL, and CJK scripts', () => {
    expect(countMultilingualWords('')).toBe(0);
    expect(countMultilingualWords('   \n\t  ')).toBe(0);
    expect(countMultilingualWords('Write clean notes with Folio.')).toBe(5);
    expect(countMultilingualWords('مرحبا بك في عالم الكتابة')).toBe(5);
    expect(countMultilingualWords('שלום עולם יקר')).toBe(3);
    expect(countMultilingualWords('今天天气很好')).toBeGreaterThanOrEqual(3);
    expect(countMultilingualWords('Folio ノート 2026')).toBeGreaterThanOrEqual(3);
  });
});

describe('looksLikeMarkdown', () => {
  it('detects common Markdown syntax and ignores plain prose', () => {
    expect(looksLikeMarkdown('# Heading')).toBe(true);
    expect(looksLikeMarkdown('- First bullet')).toBe(true);
    expect(looksLikeMarkdown('- [x] Done item')).toBe(true);
    expect(looksLikeMarkdown('This has **bold** text')).toBe(true);
    expect(looksLikeMarkdown('![Alt](assets/photo.jpg)')).toBe(true);
    expect(looksLikeMarkdown('[Folio](https://example.com)')).toBe(true);
    expect(
      looksLikeMarkdown('Just a normal sentence without formatting.')
    ).toBe(false);
    expect(looksLikeMarkdown('   ')).toBe(false);
  });
});

describe('task list empty-item and escaped-bracket safety', () => {
  it('preserves empty unescaped task items for marked while leaving escaped brackets and code fences untouched', () => {
    const input = [
      '- \\[ \\]',
      '',
      '- [ ]',
      '- [x]   ',
      '- [ ] tasks - \\[x\\] another task',
      '',
      '```markdown',
      '- [ ]',
      '```',
      '',
      '- \\[ \\]',
    ].join('\n');

    const prepared = preprocessEmptyTaskItems(input);
    const html = marked.parse(prepared, { async: false, gfm: true }) as string;

    const checkboxCount = (html.match(/type="checkbox"/g) ?? []).length;
    expect(checkboxCount).toBe(3);
    expect(html).toContain('<li><p>[ ]</p>\n</li>');
    expect(html).toContain('<li>[ ]</li>');
    expect(html).toContain(
      '<pre><code class="language-markdown">- [ ]\n</code></pre>'
    );
  });

  it('serializes empty task items without dangling trailing spaces and preserves escaped brackets cleanly', () => {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        paragraph: { group: 'block', content: 'inline*' },
        bulletList: { group: 'block', content: 'listItem+' },
        listItem: { content: 'paragraph block*' },
        taskList: { group: 'block', content: 'taskItem+' },
        taskItem: {
          attrs: { checked: { default: false } },
          content: 'paragraph block*',
        },
        text: { group: 'inline' },
      },
    });

    const p = (text?: string) =>
      schema.nodes.paragraph.create(null, text ? schema.text(text) : undefined);

    const doc = schema.nodes.doc.create(null, [
      schema.nodes.bulletList.create(null, [
        schema.nodes.listItem.create(null, [p('[ ]')]),
      ]),
      schema.nodes.taskList.create(null, [
        schema.nodes.taskItem.create({ checked: false }, [
          p('tasks - [x] another task'),
        ]),
        schema.nodes.taskItem.create({ checked: false }, [p()]),
      ]),
      schema.nodes.bulletList.create(null, [
        schema.nodes.listItem.create(null, [p('[ ]')]),
      ]),
    ]);

    expect(prosemirrorToMarkdown(doc)).toBe(
      [
        '- \\[ \\]',
        '',
        '- [ ] tasks - \\[x\\] another task',
        '- [ ]',
        '',
        '- \\[ \\]',
      ].join('\n')
    );
  });
});

describe('pluggable ImageStorageAdapter', () => {
  it('isolates state across separate createLocalImageStore instances', () => {
    const storeA = createLocalImageStore();
    const storeB = createLocalImageStore();

    const dataA = 'data:image/png;base64,AAAA';
    const dataB = 'data:image/png;base64,BBBB';

    const pathA = storeA.registerImportedAsset('assets/hero.png', dataA);
    const pathB = storeB.registerImportedAsset('assets/hero.png', dataB);

    expect(pathA).toBe('assets/hero.png');
    expect(pathB).toBe('assets/hero.png');
    expect(storeA.resolveSrc('assets/hero.png')).toBe(dataA);
    expect(storeB.resolveSrc('assets/hero.png')).toBe(dataB);
  });

  it('uses an injected ImageStorageAdapter when serializing image galleries to Markdown', () => {
    const schema = new Schema({
      nodes: {
        doc: { content: 'block+' },
        paragraph: { group: 'block', content: 'inline*' },
        imageGallery: {
          group: 'block',
          atom: true,
          attrs: { images: { default: [] } },
        },
        text: { group: 'inline' },
      },
    });

    const customAdapter: ImageStorageAdapter = {
      uploadFile: async () => ({
        assetPath: 'workspace/img-1.webp',
        alt: 'Uploaded',
        aspectRatio: 1.5,
      }),
      resolveSrc: (src) => `blob:resolved/${src}`,
      toMarkdownSrc: (src, mode) =>
        mode === 'inline-base64' ? `inline:${src}` : `vault://${src}`,
    };

    const doc = schema.nodes.doc.create(null, [
      schema.nodes.imageGallery.create({
        images: [
          {
            id: '1',
            src: 'attachments/sketch.png',
            alt: 'Sketch',
            aspectRatio: 1.5,
          },
        ],
      }),
    ]);

    expect(prosemirrorToMarkdown(doc, 'asset-ref', customAdapter)).toBe(
      '![Sketch](vault://attachments/sketch.png)'
    );
    expect(prosemirrorToMarkdown(doc, 'inline-base64', customAdapter)).toBe(
      '![Sketch](inline:attachments/sketch.png)'
    );
  });
});

describe('surface click-anywhere-to-edit helpers', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { group: 'block', content: 'inline*' },
      codeBlock: { group: 'block', content: 'text*', code: true },
      horizontalRule: { group: 'block', atom: true },
      imageGallery: {
        group: 'block',
        atom: true,
        attrs: { images: { default: [] } },
      },
      text: { group: 'inline' },
    },
  });

  it('classifies above, beside, and below click zones relative to content bounds', () => {
    const bounds = { top: 40, bottom: 200 };
    expect(classifySurfaceClickZone(20, bounds)).toBe('above');
    expect(classifySurfaceClickZone(120, bounds)).toBe('beside');
    expect(classifySurfaceClickZone(240, bounds)).toBe('below');
  });

  it('focuses at the end of an empty or normal trailing paragraph without adding blank lines', () => {
    const emptyDoc = schema.nodes.doc.create(null, [
      schema.nodes.paragraph.create(),
    ]);
    const emptyState = EditorState.create({ doc: emptyDoc, schema });
    const emptyTr = buildSurfaceClickTransaction(emptyState, 'below');
    expect(emptyTr.docChanged).toBe(false);
    expect(emptyTr.selection.from).toBe(1);

    const populatedDoc = schema.nodes.doc.create(null, [
      schema.nodes.paragraph.create(null, schema.text('Hello world')),
    ]);
    const populatedState = EditorState.create({ doc: populatedDoc, schema });
    const belowTr = buildSurfaceClickTransaction(populatedState, 'below');
    expect(belowTr.docChanged).toBe(false);
    expect(belowTr.selection.from).toBe(12);

    const aboveTr = buildSurfaceClickTransaction(populatedState, 'above');
    expect(aboveTr.docChanged).toBe(false);
    expect(aboveTr.selection.from).toBe(1);
  });

  it('appends a fresh empty paragraph when clicking below a trailing image collage, divider, or code block', () => {
    const trailingNodes = [
      schema.nodes.imageGallery.create({ images: [] }),
      schema.nodes.horizontalRule.create(),
      schema.nodes.codeBlock.create(null, schema.text('const x = 1;')),
    ];

    for (const trailingNode of trailingNodes) {
      const doc = schema.nodes.doc.create(null, [trailingNode]);
      const state = EditorState.create({ doc, schema });
      expect(shouldAppendTrailingParagraph(state)).toBe(true);

      const tr = buildSurfaceClickTransaction(state, 'below');
      expect(tr.docChanged).toBe(true);
      expect(tr.doc.childCount).toBe(2);
      expect(tr.doc.lastChild?.type.name).toBe('paragraph');
      expect(tr.selection.from).toBe(tr.doc.content.size - 1);

      // Clicking below a second time now lands in that empty paragraph without adding another
      const nextState = state.apply(tr);
      expect(shouldAppendTrailingParagraph(nextState)).toBe(false);
      const secondTr = buildSurfaceClickTransaction(nextState, 'below');
      expect(secondTr.docChanged).toBe(false);
      expect(secondTr.doc.childCount).toBe(2);
    }
  });

  it('places the cursor at the resolved position when clicking in the horizontal margin beside a line', () => {
    const doc = schema.nodes.doc.create(null, [
      schema.nodes.paragraph.create(null, schema.text('First line')),
      schema.nodes.paragraph.create(null, schema.text('Second line')),
    ]);
    const state = EditorState.create({ doc, schema });
    const tr = buildSurfaceClickTransaction(state, 'beside', 13, 1);
    expect(tr.docChanged).toBe(false);
    expect(tr.selection.from).toBe(13);
  });
});

describe('FancyOrderedList style helpers', () => {
  it('normalizes known styles, standard HTML <ol type> values, and CSS aliases safely', () => {
    expect(normalizeOrderedListStyle('decimal')).toBe('decimal');
    expect(normalizeOrderedListStyle('a')).toBe('lower-alpha');
    expect(normalizeOrderedListStyle('A')).toBe('upper-alpha');
    expect(normalizeOrderedListStyle('i')).toBe('lower-roman');
    expect(normalizeOrderedListStyle('lower-latin')).toBe('lower-alpha');
    expect(normalizeOrderedListStyle('upper-latin')).toBe('upper-alpha');
    expect(normalizeOrderedListStyle('paren-lower-alpha')).toBe(
      'paren-lower-alpha'
    );
    expect(normalizeOrderedListStyle('legal')).toBe('legal');
    expect(normalizeOrderedListStyle('unknown-style')).toBe('decimal');
    expect(normalizeOrderedListStyle(null)).toBe('decimal');
  });

  it('emits no extra attributes for default decimal lists and semantic HTML + CSS vars for fancy styles', () => {
    expect(buildOrderedListHtmlAttributes('decimal', 1)).toEqual({});
    expect(buildOrderedListHtmlAttributes('lower-alpha', 1)).toEqual({
      'data-list-style': 'lower-alpha',
      type: 'a',
    });
    expect(buildOrderedListHtmlAttributes('lower-roman', 1)).toEqual({
      'data-list-style': 'lower-roman',
      type: 'i',
    });
    expect(buildOrderedListHtmlAttributes('paren-lower-alpha', 3)).toEqual({
      'data-list-style': 'paren-lower-alpha',
      style: '--folio-list-start-offset: 2',
    });
    expect(buildOrderedListHtmlAttributes('legal', 4)).toEqual({
      'data-list-style': 'legal',
      style: '--folio-list-start-offset: 3',
    });
  });

  it('parses ordered list styles from data-list-style, HTML type, and inline style attributes', () => {
    const fakeEl = (attrs: Record<string, string>, listStyleType = '') =>
      ({
        getAttribute: (k: string) => attrs[k] ?? null,
        style: { listStyleType },
      }) as unknown as HTMLElement;

    expect(
      parseOrderedListStyleFromElement(fakeEl({ 'data-list-style': 'legal' }))
    ).toBe('legal');
    expect(parseOrderedListStyleFromElement(fakeEl({ type: 'a' }))).toBe(
      'lower-alpha'
    );
    expect(parseOrderedListStyleFromElement(fakeEl({ type: 'i' }))).toBe(
      'lower-roman'
    );
    expect(
      parseOrderedListStyleFromElement(fakeEl({}, 'upper-alpha'))
    ).toBe('upper-alpha');
    expect(parseOrderedListStyleFromElement(fakeEl({}))).toBe('decimal');
  });
});

describe('image captions and collage layout helpers', () => {
  it('avoids screen-reader double reads when a caption is visible and falls back to caption when hidden', () => {
    // Single image (or lightbox) with visible <figcaption> and blank explicit alt -> alt=""
    expect(
      getEffectiveImageAlt(
        { alt: '', caption: 'Kyoto temple courtyard at dusk' },
        true
      )
    ).toBe('');

    // Visible caption + distinct explicit alt -> preserves explicit alt
    expect(
      getEffectiveImageAlt(
        {
          alt: 'Wooden veranda overlooking a gravel garden',
          caption: 'Kyoto temple courtyard at dusk',
        },
        true
      )
    ).toBe('Wooden veranda overlooking a gravel garden');

    // Collage grid tile (caption hidden) + blank explicit alt -> falls back to caption
    expect(
      getEffectiveImageAlt(
        { alt: '', caption: 'Kyoto temple courtyard at dusk' },
        false
      )
    ).toBe('Kyoto temple courtyard at dusk');

    // Collage grid tile + explicit alt -> prefers explicit alt over caption
    expect(
      getEffectiveImageAlt(
        {
          alt: 'Wooden veranda overlooking a gravel garden',
          caption: 'Kyoto temple courtyard at dusk',
        },
        false
      )
    ).toBe('Wooden veranda overlooking a gravel garden');
  });

  it('packs collage images into balanced 1-to-3 column rows preserving indices', () => {
    const makeImg = (id: string, aspectRatio: number): GalleryImage => ({
      id,
      src: `assets/${id}.jpg`,
      alt: id,
      aspectRatio,
    });

    expect(packGalleryRows([])).toEqual([]);
    expect(packGalleryRows([makeImg('a', 1.5)]).map((r) => r.length)).toEqual([
      1,
    ]);
    expect(
      packGalleryRows([makeImg('a', 1.5), makeImg('b', 1.2)]).map(
        (r) => r.length
      )
    ).toEqual([2]);

    // 3 images: wide lead image gets its own row, portrait lead image packs 3-across
    const wideThree = packGalleryRows([
      makeImg('a', 1.6),
      makeImg('b', 1.2),
      makeImg('c', 1.1),
    ]);
    expect(wideThree.map((r) => r.length)).toEqual([1, 2]);
    expect(wideThree.flat().map((item) => item.index)).toEqual([0, 1, 2]);

    const portraitThree = packGalleryRows([
      makeImg('a', 0.8),
      makeImg('b', 1.2),
      makeImg('c', 1.1),
    ]);
    expect(portraitThree.map((r) => r.length)).toEqual([3]);

    // 4 -> [1, 3], 5 -> [2, 3], 6 -> [3, 3]
    expect(
      packGalleryRows([
        makeImg('1', 1.5),
        makeImg('2', 1.5),
        makeImg('3', 1.5),
        makeImg('4', 1.5),
      ]).map((r) => r.length)
    ).toEqual([1, 3]);
    expect(
      packGalleryRows([
        makeImg('1', 1.5),
        makeImg('2', 1.5),
        makeImg('3', 1.5),
        makeImg('4', 1.5),
        makeImg('5', 1.5),
      ]).map((r) => r.length)
    ).toEqual([2, 3]);
  });
});


