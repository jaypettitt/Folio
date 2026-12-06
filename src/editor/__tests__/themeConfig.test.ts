import { describe, expect, it } from 'vitest';
import {
  buildExportableThemeFile,
  buildThemeCss,
  getDefaultThemePreferences,
  parseThemePreferences,
  sanitizeCustomCss,
} from '../themeConfig';

describe('parseThemePreferences', () => {
  it('returns Paper editorial defaults when input is missing or corrupt', () => {
    const defaults = getDefaultThemePreferences();
    expect(parseThemePreferences(null)).toEqual(defaults);
    expect(parseThemePreferences('{bad json')).toEqual(defaults);
    expect(parseThemePreferences('[]')).toEqual(defaults);
  });

  it('validates scheme and font pairing allowlists and clamps numeric bounds', () => {
    const parsed = parseThemePreferences(
      JSON.stringify({
        scheme: 'sepia',
        fontPairing: 'serif',
        fontSizePx: 18,
        lineHeight: 1.95,
        measurePx: 660,
        customCss: ':root { --folio-accent: #7C3AED; }',
      })
    );
    expect(parsed.scheme).toBe('sepia');
    expect(parsed.fontPairing).toBe('serif');
    expect(parsed.fontSizePx).toBe(18);
    expect(parsed.lineHeight).toBe(1.95);
    expect(parsed.measurePx).toBe(660);

    const clamped = parseThemePreferences(
      JSON.stringify({
        scheme: 'unknown-theme',
        fontPairing: 'comic-sans',
        fontSizePx: 999,
        lineHeight: 0.2,
        measurePx: 100,
      })
    );
    expect(clamped.scheme).toBe('paper');
    expect(clamped.fontPairing).toBe('editorial');
    expect(clamped.fontSizePx).toBe(26);
    expect(clamped.lineHeight).toBe(1.25);
    expect(clamped.measurePx).toBe(480);
  });
});

describe('sanitizeCustomCss', () => {
  it('preserves safe CSS variables, child combinators, and typography rules', () => {
    const input = `
      :root {
        --folio-accent: #7C3AED;
        --folio-measure: 740px;
      }
      .folio-editor > p {
        letter-spacing: 0.015em;
      }
    `;
    const result = sanitizeCustomCss(input);
    expect(result.warnings).toEqual([]);
    expect(result.css).toContain('--folio-accent: #7C3AED;');
    expect(result.css).toContain('.folio-editor > p');
  });

  it('strips @import, external url(), scriptable directives, and tag breakouts', () => {
    const hostile = `
      @import url("https://tracker.example/font.css");
      .folio-editor {
        background-image: url("https://tracker.example/pixel.png");
        width: expression(alert(1));
        behavior: url(xss.htc);
      }
      </style><script>alert(1)</script>
    `;
    const result = sanitizeCustomCss(hostile);
    expect(result.warnings.length).toBeGreaterThanOrEqual(3);
    expect(result.css).not.toMatch(/@import/i);
    expect(result.css).not.toMatch(/tracker\.example/i);
    expect(result.css).not.toMatch(/expression\s*\(/i);
    expect(result.css).not.toMatch(/behavior\s*:/i);
    expect(result.css).not.toMatch(/<\/?script/i);
    expect(result.css).not.toMatch(/<\/?style/i);
  });

  it('catches CSS hex-escape obfuscation hiding url() or @import', () => {
    const obfuscated = `.folio-editor { background: \\75 rl("https://evil.example/a.png"); }`;
    const result = sanitizeCustomCss(obfuscated);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.css).not.toContain('evil.example');
  });
});

describe('buildThemeCss and export', () => {
  it('emits semantic --folio-* variables and appends sanitized custom CSS', () => {
    const prefs = {
      ...getDefaultThemePreferences(),
      scheme: 'forest' as const,
      fontPairing: 'mono' as const,
      fontSizePx: 18,
      measurePx: 660,
      customCss: ':root { --folio-accent: #10B981; }',
    };
    const { css, warnings } = buildThemeCss(prefs);
    expect(warnings).toEqual([]);
    expect(css).toContain('--folio-canvas-bg: #0B110F;');
    expect(css).toContain('--folio-font-size: 18px;');
    expect(css).toContain('--folio-measure: 660px;');
    expect(css).toContain('--folio-accent: #10B981;');

    const exported = buildExportableThemeFile(prefs);
    expect(exported.startsWith('/* Folio Custom Theme Scheme */')).toBe(true);
  });
});
