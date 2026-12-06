import { describe, expect, it } from 'vitest';
import { looksLikeMarkdown } from '../markdown';
import {
  isAllowedRasterImageFile,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from '../sanitize';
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
    expect(sanitizeLinkUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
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
    const makeFile = (type: string) => ({ type } as File);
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
    expect(looksLikeMarkdown('Just a normal sentence without formatting.')).toBe(
      false
    );
    expect(looksLikeMarkdown('   ')).toBe(false);
  });
});
