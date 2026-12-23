import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { deriveTitleFromDocJson } from '../htmlDocument';
import {
  buildNoteExportPayload,
  extractLocalAssetPaths,
  parseImportedZipBundle,
} from '../noteBundle';
import { slugifyFilename } from '../noteStore';

const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('noteStore pure helpers', () => {
  it('derives clean titles from JSON headings or prose while skipping image-only nodes', () => {
    expect(
      deriveTitleFromDocJson({
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { level: 1 },
            content: [{ type: 'text', text: 'Project Ideas' }],
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Details' }],
          },
        ],
      })
    ).toBe('Project Ideas');

    expect(
      deriveTitleFromDocJson({
        type: 'doc',
        content: [
          {
            type: 'imageGallery',
            attrs: {
              images: [
                { id: '1', src: 'assets/pic.jpg', alt: 'Photo', aspectRatio: 1.5 },
              ],
            },
          },
          {
            type: 'paragraph',
            content: [{ type: 'text', text: 'Ship v1' }],
          },
        ],
      })
    ).toBe('Ship v1');

    expect(
      deriveTitleFromDocJson({
        type: 'doc',
        content: [{ type: 'paragraph' }],
      })
    ).toBe('Untitled note');
  });

  it('builds safe filename slugs', () => {
    expect(slugifyFilename('Design Ideas: Q4!')).toBe('design-ideas-q4');
    expect(slugifyFilename('   ')).toBe('folio-note');
  });
});

describe('noteBundle export and import', () => {
  it('extracts only safe local assets/... paths', () => {
    const md = [
      '![A](assets/photo-1.webp)',
      '![B](https://example.com/remote.jpg)',
      '![C](assets/../secret.png)',
    ].join('\n');
    expect(extractLocalAssetPaths(md)).toEqual(['assets/photo-1.webp']);
  });

  it('exports plain .md when no local pasted assets are referenced', () => {
    const payload = buildNoteExportPayload(
      'Sprint Notes',
      '# Sprint Notes\n\nAll text.',
      () => undefined
    );
    expect(payload.isBundle).toBe(false);
    expect(payload.filename).toBe('sprint-notes.md');
    expect(payload.assetCount).toBe(0);
  });

  it('exports a portable .zip bundle when local images exist and round-trips cleanly', () => {
    const md = '# Mood Board\n\n![Coastal light](assets/coastal.png)\n';
    const payload = buildNoteExportPayload('Mood Board', md, (path) =>
      path === 'assets/coastal.png' ? TINY_PNG_DATA_URL : undefined
    );

    expect(payload.isBundle).toBe(true);
    expect(payload.filename).toBe('mood-board.zip');
    expect(payload.assetCount).toBe(1);

    const imported = parseImportedZipBundle(payload.data);
    expect(imported.markdown).toContain('# Mood Board');
    expect(imported.markdown).toContain('![Coastal light](assets/coastal.png)');
    expect(imported.assets).toHaveLength(1);
    expect(imported.assets[0].path).toBe('assets/coastal.png');
    expect(imported.assets[0].dataUrl).toBe(TINY_PNG_DATA_URL);
    expect(imported.skippedCount).toBe(0);
  });

  it('blocks path traversal and non-raster payloads during zip import', () => {
    const hostileZip = zipSync({
      'note.md': strToU8('# Safe Note\n\nHello'),
      '../escape.png': strToU8('bad'),
      'assets/vector.svg': strToU8('<svg onload="alert(1)"/>'),
      'assets/payload.html': strToU8('<script>alert(1)</script>'),
    });

    const imported = parseImportedZipBundle(hostileZip);
    expect(imported.markdown).toContain('# Safe Note');
    expect(imported.assets).toHaveLength(0);
    expect(imported.skippedCount).toBe(3);
  });

  it('throws a clear error if an archive has no Markdown file', () => {
    const emptyZip = zipSync({
      'assets/only-image.png': strToU8('fake'),
    });
    expect(() => parseImportedZipBundle(emptyZip)).toThrow(/No Markdown file/i);
  });
});
