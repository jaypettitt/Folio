import type { JSONContent } from '@tiptap/core';
import { describe, expect, it } from 'vitest';
import {
  FOLIO_CONTENT_ELEMENT_ID,
  FOLIO_DOC_SCRIPT_ID,
  buildPortableHtmlDocument,
  computeHtmlContentHash,
  countImagesInDocJson,
  deriveTitleFromDocJson,
  docJsonToHtml,
  docJsonToReadableText,
  remapAssetPathsInDocJson,
  sanitizeProseMirrorDoc,
  verifyEmbeddedFolioEnvelope,
} from '../htmlDocument';

const SAMPLE_LEGAL_DOC: JSONContent = {
  type: 'doc',
  content: [
    {
      type: 'heading',
      attrs: { level: 1 },
      content: [{ type: 'text', text: 'Master Services Agreement' }],
    },
    {
      type: 'orderedList',
      attrs: { start: 1, listStyle: 'legal' },
      content: [
        {
          type: 'listItem',
          content: [
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Definitions and Scope' }],
            },
            {
              type: 'orderedList',
              attrs: { start: 1, listStyle: 'decimal' },
              content: [
                {
                  type: 'listItem',
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Confidential Information' }],
                    },
                    {
                      type: 'orderedList',
                      attrs: { start: 1, listStyle: 'paren-lower-alpha' },
                      content: [
                        {
                          type: 'listItem',
                          content: [
                            {
                              type: 'paragraph',
                              content: [{ type: 'text', text: 'Written disclosures' }],
                            },
                          ],
                        },
                        {
                          type: 'listItem',
                          content: [
                            {
                              type: 'paragraph',
                              content: [{ type: 'text', text: 'Oral disclosures' }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

function extractBetween(html: string, startMarker: string, endMarker: string): string {
  const startIdx = html.indexOf(startMarker);
  if (startIdx === -1) return '';
  const bodyStart = startIdx + startMarker.length;
  const endIdx = html.indexOf(endMarker, bodyStart);
  if (endIdx === -1) return '';
  return html.slice(bodyStart, endIdx);
}

describe('dual-payload portable HTML document', () => {
  it('round-trips untouched Folio HTML back to lossless ProseMirror JSON via checksum match', () => {
    const html = buildPortableHtmlDocument({
      title: 'Master Services Agreement',
      docJson: SAMPLE_LEGAL_DOC,
    });

    const visibleHtml = extractBetween(
      html,
      `<main id="${FOLIO_CONTENT_ELEMENT_ID}" class="folio-document">`,
      '</main>'
    );
    const scriptJson = extractBetween(
      html,
      `<script type="application/json" id="${FOLIO_DOC_SCRIPT_ID}">`,
      '</script>'
    );

    expect(visibleHtml).toContain('data-list-style="legal"');
    expect(visibleHtml).toContain('data-list-style="paren-lower-alpha"');

    const verified = verifyEmbeddedFolioEnvelope(scriptJson, visibleHtml);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.title).toBe('Master Services Agreement');
      expect(verified.docJson).toEqual(SAMPLE_LEGAL_DOC);
    }

    // Cross-platform CRLF line endings must not falsely invalidate the checksum
    const crlfVisible = visibleHtml.replace(/\n/g, '\r\n');
    expect(computeHtmlContentHash(crlfVisible)).toBe(
      computeHtmlContentHash(visibleHtml)
    );
  });

  it('detects external edits to the visible HTML via checksum mismatch', () => {
    const html = buildPortableHtmlDocument({
      title: 'Master Services Agreement',
      docJson: SAMPLE_LEGAL_DOC,
    });

    const visibleHtml = extractBetween(
      html,
      `<main id="${FOLIO_CONTENT_ELEMENT_ID}" class="folio-document">`,
      '</main>'
    );
    const scriptJson = extractBetween(
      html,
      `<script type="application/json" id="${FOLIO_DOC_SCRIPT_ID}">`,
      '</script>'
    );

    const externallyEdited = visibleHtml.replace(
      'Written disclosures',
      'Written disclosures (revised by counsel)'
    );
    const verified = verifyEmbeddedFolioEnvelope(scriptJson, externallyEdited);
    expect(verified).toEqual({ valid: false, checksumMismatch: true });
  });

  it('safely escapes </script> sequences inside embedded ProseMirror JSON', () => {
    const trickyDoc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Closing tag test </script><script>alert(1)</script>',
            },
          ],
        },
      ],
    };

    const html = buildPortableHtmlDocument({
      title: 'Escape Test',
      docJson: trickyDoc,
    });

    // Exactly one closing </script> tag (the real folio-doc script tag)
    expect(html.match(/<\/script>/gi)?.length).toBe(1);

    const visibleHtml = extractBetween(
      html,
      `<main id="${FOLIO_CONTENT_ELEMENT_ID}" class="folio-document">`,
      '</main>'
    );
    const scriptJson = extractBetween(
      html,
      `<script type="application/json" id="${FOLIO_DOC_SCRIPT_ID}">`,
      '</script>'
    );
    const verified = verifyEmbeddedFolioEnvelope(scriptJson, visibleHtml);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.docJson).toEqual(trickyDoc);
    }
  });

  it('sanitizes unsafe links and SVG image sources inside ProseMirror JSON documents', () => {
    const hostileDoc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: 'Click me',
              marks: [
                { type: 'link', attrs: { href: 'javascript:alert(1)' } },
                { type: 'bold' },
              ],
            },
          ],
        },
        {
          type: 'imageGallery',
          attrs: {
            images: [
              {
                id: 'bad',
                src: 'data:image/svg+xml;base64,PHN2Zy8+',
                alt: 'Bad',
                aspectRatio: 1.5,
              },
              {
                id: 'good',
                src: 'assets/photo-1.png',
                alt: 'Good',
                aspectRatio: 1.5,
              },
            ],
          },
        },
      ],
    };

    const safe = sanitizeProseMirrorDoc(hostileDoc);
    expect(safe.content?.[0].content?.[0].marks).toEqual([{ type: 'bold' }]);
    expect(safe.content?.[1].attrs?.images).toHaveLength(1);
    expect(safe.content?.[1].attrs?.images[0].id).toBe('good');
  });

  it('inlines local assets in exported HTML and remaps colliding asset paths cleanly', () => {
    const docWithImg: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'imageGallery',
          attrs: {
            images: [
              {
                id: 'img1',
                src: 'assets/chart.png',
                alt: 'Quarterly chart',
                aspectRatio: 1.5,
              },
            ],
          },
        },
      ],
    };

    const tinyPng = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
    const html = docJsonToHtml(docWithImg, (path) =>
      path === 'assets/chart.png' ? tinyPng : undefined
    );
    expect(html).toContain(`src="${tinyPng}"`);
    expect(html).toContain('data-asset-path="assets/chart.png"');
    expect(countImagesInDocJson(docWithImg)).toBe(1);

    const remapped = remapAssetPathsInDocJson(
      docWithImg,
      new Map([['assets/chart.png', 'assets/chart-2.png']])
    );
    expect(remapped.content?.[0].attrs?.images[0].src).toBe('assets/chart-2.png');
  });

  it('formats hierarchical legal outlines and parenthesized letters in readable text and derives clean titles', () => {
    expect(deriveTitleFromDocJson(SAMPLE_LEGAL_DOC)).toBe(
      'Master Services Agreement'
    );

    const readable = docJsonToReadableText(SAMPLE_LEGAL_DOC);
    expect(readable).toContain('# Master Services Agreement');
    expect(readable).toContain('1. Definitions and Scope');
    expect(readable).toContain('1.1 Confidential Information');
    expect(readable).toContain('(a) Written disclosures');
    expect(readable).toContain('(b) Oral disclosures');
  });

  it('exports single images with visible figcaption and blank alt when explicit alt is empty, and round-trips losslessly', () => {
    const singleCaptionDoc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'imageGallery',
          attrs: {
            images: [
              {
                id: 'solo',
                src: 'assets/sunset.jpg',
                alt: '',
                caption: 'Harbor light at 6:40 PM',
                aspectRatio: 1.5,
              },
            ],
          },
        },
      ],
    };

    const html = buildPortableHtmlDocument({
      title: 'Evening Walk',
      docJson: singleCaptionDoc,
    });
    const visibleHtml = extractBetween(
      html,
      `<main id="${FOLIO_CONTENT_ELEMENT_ID}" class="folio-document">`,
      '</main>'
    );
    const scriptJson = extractBetween(
      html,
      `<script type="application/json" id="${FOLIO_DOC_SCRIPT_ID}">`,
      '</script>'
    );

    expect(visibleHtml).toContain('class="folio-figure"');
    expect(visibleHtml).toContain('<figcaption>Harbor light at 6:40 PM</figcaption>');
    // Avoids duplicating visible caption into alt
    expect(visibleHtml).toContain('alt=""');
    expect(visibleHtml).toContain('data-caption="Harbor light at 6:40 PM"');

    const verified = verifyEmbeddedFolioEnvelope(scriptJson, visibleHtml);
    expect(verified.valid).toBe(true);
    if (verified.valid) {
      expect(verified.docJson).toEqual(singleCaptionDoc);
    }

    expect(docJsonToReadableText(singleCaptionDoc)).toContain(
      'Harbor light at 6:40 PM'
    );
  });

  it('exports multi-image collages with balanced rows, hidden per-image captions, fallback alt, and optional collage caption', () => {
    const collageDoc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'imageGallery',
          attrs: {
            caption: 'Autumn field notes — Kyoto',
            images: [
              {
                id: 'img1',
                src: 'assets/a.jpg',
                alt: '',
                caption: 'Cedar gate entrance',
                aspectRatio: 1.6,
              },
              {
                id: 'img2',
                src: 'assets/b.jpg',
                alt: 'Stone lantern covered in moss',
                caption: 'North garden path',
                aspectRatio: 1.2,
              },
              {
                id: 'img3',
                src: 'assets/c.jpg',
                alt: '',
                aspectRatio: 1.1,
              },
            ],
          },
        },
      ],
    };

    const visibleHtml = docJsonToHtml(collageDoc);
    // Uses balanced collage rows (3 images with wide first image -> 2 rows)
    expect(visibleHtml).toContain('class="folio-gallery"');
    expect(visibleHtml.match(/class="folio-gallery-row"/g)?.length).toBe(2);
    // Only the shared collage-level caption renders as a visible <figcaption>
    expect(visibleHtml.match(/<figcaption>/g)?.length).toBe(1);
    expect(visibleHtml).toContain(
      '<figcaption>Autumn field notes — Kyoto</figcaption>'
    );
    // Per-image captions stay hidden in attributes, and blank alt falls back to hidden caption
    expect(visibleHtml).toContain('alt="Cedar gate entrance"');
    expect(visibleHtml).toContain('title="Cedar gate entrance"');
    expect(visibleHtml).toContain('data-caption="Cedar gate entrance"');
    // Explicit alt wins over hidden caption
    expect(visibleHtml).toContain('alt="Stone lantern covered in moss"');
    expect(visibleHtml).toContain('data-caption="North garden path"');

    const readable = docJsonToReadableText(collageDoc);
    expect(readable).toContain('Autumn field notes — Kyoto');
    expect(readable).toContain('Cedar gate entrance');
    expect(readable).toContain('North garden path');
  });
});

