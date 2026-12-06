import type { MessageKey } from '../i18n/messages';

export type ThemeSchemeId = 'paper' | 'sepia' | 'slate' | 'forest';
export type FontPairingId = 'editorial' | 'serif' | 'sans' | 'mono';

export interface ThemePreferences {
  scheme: ThemeSchemeId;
  fontPairing: FontPairingId;
  fontSizePx: number;
  lineHeight: number;
  measurePx: number;
  customCss: string;
}

export interface ThemeSchemeDefinition {
  id: ThemeSchemeId;
  labelKey: MessageKey;
  isDark: boolean;
  swatchBg: string;
  swatchSurface: string;
  swatchInk: string;
  swatchAccent: string;
  tokens: Record<string, string>;
}

export interface FontPairingDefinition {
  id: FontPairingId;
  labelKey: MessageKey;
  sample: string;
  bodyFont: string;
  headingFont: string;
}

export const THEME_STORAGE_KEY = 'folio_theme_prefs_v1';
export const MAX_CUSTOM_CSS_LENGTH = 16_000;

export const FONT_SIZE_OPTIONS = [14, 16, 18, 20] as const;
export const LINE_HEIGHT_OPTIONS = [
  { value: 1.5, labelKey: 'appearance.lineHeightCompact' as MessageKey },
  { value: 1.72, labelKey: 'appearance.lineHeightComfortable' as MessageKey },
  { value: 1.95, labelKey: 'appearance.lineHeightAiry' as MessageKey },
] as const;
export const MEASURE_OPTIONS = [
  { value: 660, labelKey: 'appearance.measureNarrow' as MessageKey },
  { value: 820, labelKey: 'appearance.measureEditorial' as MessageKey },
  { value: 1020, labelKey: 'appearance.measureWide' as MessageKey },
] as const;

export const THEME_SCHEMES: readonly ThemeSchemeDefinition[] = [
  {
    id: 'paper',
    labelKey: 'appearance.schemePaper',
    isDark: false,
    swatchBg: '#F7F8FA',
    swatchSurface: '#FFFFFF',
    swatchInk: '#181B22',
    swatchAccent: '#2563EB',
    tokens: {
      '--folio-canvas-bg': '#F7F8FA',
      '--folio-surface-bg': '#FFFFFF',
      '--folio-surface-border': '#E5E8EF',
      '--folio-ink': '#181B22',
      '--folio-ink-heading': '#0E1015',
      '--folio-ink-strong': '#0E1015',
      '--folio-accent': '#2563EB',
      '--folio-quote-bg': '#F8F9FB',
      '--folio-quote-border': '#E6E9EF',
      '--folio-quote-ink': '#343A46',
      '--folio-code-bg': '#F4F6F9',
      '--folio-code-border': '#E4E7EE',
    },
  },
  {
    id: 'sepia',
    labelKey: 'appearance.schemeSepia',
    isDark: false,
    swatchBg: '#F3ECE0',
    swatchSurface: '#FCF9F2',
    swatchInk: '#262018',
    swatchAccent: '#9A4A18',
    tokens: {
      '--folio-canvas-bg': '#F3ECE0',
      '--folio-surface-bg': '#FCF9F2',
      '--folio-surface-border': '#E4DAC9',
      '--folio-ink': '#262018',
      '--folio-ink-heading': '#1A150E',
      '--folio-ink-strong': '#1A150E',
      '--folio-accent': '#9A4A18',
      '--folio-quote-bg': '#F5EFE3',
      '--folio-quote-border': '#E2D6C3',
      '--folio-quote-ink': '#463A2C',
      '--folio-code-bg': '#F2EBDD',
      '--folio-code-border': '#E2D6C3',
    },
  },
  {
    id: 'slate',
    labelKey: 'appearance.schemeSlate',
    isDark: true,
    swatchBg: '#0D0F12',
    swatchSurface: '#14171E',
    swatchInk: '#E7EAF0',
    swatchAccent: '#60A5FA',
    tokens: {
      '--folio-canvas-bg': '#0D0F12',
      '--folio-surface-bg': '#14171E',
      '--folio-surface-border': '#202531',
      '--folio-ink': '#E7EAF0',
      '--folio-ink-heading': '#F6F8FB',
      '--folio-ink-strong': '#FFFFFF',
      '--folio-accent': '#60A5FA',
      '--folio-quote-bg': '#171B22',
      '--folio-quote-border': '#242934',
      '--folio-quote-ink': '#C7CEDB',
      '--folio-code-bg': '#101319',
      '--folio-code-border': '#242A36',
    },
  },
  {
    id: 'forest',
    labelKey: 'appearance.schemeForest',
    isDark: true,
    swatchBg: '#0B110F',
    swatchSurface: '#121A17',
    swatchInk: '#E4EFE9',
    swatchAccent: '#34D399',
    tokens: {
      '--folio-canvas-bg': '#0B110F',
      '--folio-surface-bg': '#121A17',
      '--folio-surface-border': '#20302A',
      '--folio-ink': '#E4EFE9',
      '--folio-ink-heading': '#F3FAF6',
      '--folio-ink-strong': '#FFFFFF',
      '--folio-accent': '#34D399',
      '--folio-quote-bg': '#15201C',
      '--folio-quote-border': '#22352E',
      '--folio-quote-ink': '#C2D8CE',
      '--folio-code-bg': '#0E1512',
      '--folio-code-border': '#1E2E28',
    },
  },
];

export const FONT_PAIRINGS: readonly FontPairingDefinition[] = [
  {
    id: 'editorial',
    labelKey: 'appearance.fontEditorial',
    sample: 'Fraunces + DM Sans',
    headingFont: '"Fraunces", Georgia, "Noto Serif", serif',
    bodyFont:
      '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", "Noto Sans Arabic", "Noto Sans Hebrew", "Noto Sans CJK SC", sans-serif',
  },
  {
    id: 'serif',
    labelKey: 'appearance.fontSerif',
    sample: 'Fraunces + Georgia',
    headingFont: '"Fraunces", Georgia, "Noto Serif", serif',
    bodyFont:
      'Georgia, "Noto Serif", "Times New Roman", "Noto Sans Arabic", "Noto Sans Hebrew", serif',
  },
  {
    id: 'sans',
    labelKey: 'appearance.fontSans',
    sample: 'DM Sans',
    headingFont:
      '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", sans-serif',
    bodyFont:
      '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", "Noto Sans Arabic", "Noto Sans Hebrew", "Noto Sans CJK SC", sans-serif',
  },
  {
    id: 'mono',
    labelKey: 'appearance.fontMono',
    sample: 'JetBrains Mono',
    headingFont:
      '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    bodyFont:
      '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
  },
];

const SCHEME_IDS = new Set<ThemeSchemeId>(THEME_SCHEMES.map((s) => s.id));
const FONT_IDS = new Set<FontPairingId>(FONT_PAIRINGS.map((f) => f.id));

export function getDefaultThemePreferences(): ThemePreferences {
  return {
    scheme: 'paper',
    fontPairing: 'editorial',
    fontSizePx: 16,
    lineHeight: 1.72,
    measurePx: 820,
    customCss: '',
  };
}

export function getThemeScheme(id: ThemeSchemeId): ThemeSchemeDefinition {
  return THEME_SCHEMES.find((s) => s.id === id) ?? THEME_SCHEMES[0];
}

export function getFontPairing(id: FontPairingId): FontPairingDefinition {
  return FONT_PAIRINGS.find((f) => f.id === id) ?? FONT_PAIRINGS[0];
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Safely parses stored theme preferences, clamping numeric dimensions and
 * validating scheme/font identifiers against strict allowlists.
 */
export function parseThemePreferences(raw: string | null): ThemePreferences {
  const defaults = getDefaultThemePreferences();
  if (!raw) return defaults;

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return defaults;
    }
    const rec = parsed as Record<string, unknown>;

    const scheme =
      typeof rec.scheme === 'string' && SCHEME_IDS.has(rec.scheme as ThemeSchemeId)
        ? (rec.scheme as ThemeSchemeId)
        : defaults.scheme;

    const fontPairing =
      typeof rec.fontPairing === 'string' &&
      FONT_IDS.has(rec.fontPairing as FontPairingId)
        ? (rec.fontPairing as FontPairingId)
        : defaults.fontPairing;

    const fontSizePx = clampNumber(rec.fontSizePx, 12, 26, defaults.fontSizePx);
    const lineHeight = clampNumber(rec.lineHeight, 1.25, 2.4, defaults.lineHeight);
    const measurePx = clampNumber(rec.measurePx, 480, 1280, defaults.measurePx);
    const customCss =
      typeof rec.customCss === 'string'
        ? rec.customCss.slice(0, MAX_CUSTOM_CSS_LENGTH)
        : defaults.customCss;

    return {
      scheme,
      fontPairing,
      fontSizePx,
      lineHeight,
      measurePx,
      customCss,
    };
  } catch {
    return defaults;
  }
}

export interface SanitizedCssResult {
  css: string;
  warnings: string[];
}

function decodeCssEscapesForCheck(input: string): string {
  return input.replace(/\\([0-9a-fA-F]{1,6})\s?/g, (_m, hex: string) => {
    const code = Number.parseInt(hex, 16);
    if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
    return String.fromCodePoint(code);
  });
}

/**
 * Sanitizes user-authored CSS schemes so custom typography, colors, spacing,
 * and `--folio-*` variables work cleanly while blocking external network
 * requests (`@import`, `url()`), legacy script bindings, and tag breakouts.
 */
export function sanitizeCustomCss(raw: string): SanitizedCssResult {
  const warnings: string[] = [];
  let css = raw
    .slice(0, MAX_CUSTOM_CSS_LENGTH)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');

  // Strip HTML tag injection sequences while preserving CSS child combinators (`>`)
  const withoutTags = css.replace(/<\/?[a-zA-Z][^>]*>?/g, '');
  if (withoutTags !== css) {
    warnings.push('HTML tags were removed from custom CSS.');
    css = withoutTags;
  }

  // Strip CSS hex-escape obfuscation if the decoded form contains blocked keywords
  const decodedCheck = decodeCssEscapesForCheck(css);
  if (
    decodedCheck !== css &&
    /(@import|url\s*\(|image-set\s*\(|expression\s*\(|javascript\s*:|behavior\s*:|-moz-binding\s*:)/i.test(
      decodedCheck
    )
  ) {
    warnings.push('Escaped external or scriptable CSS sequences were removed.');
    css = decodedCheck;
  }

  // Block @import, @charset, @namespace (prevents external stylesheet requests)
  const withoutAtRules = css.replace(
    /@(?:import|charset|namespace)\b[^;]*(?:;|$)/gi,
    ''
  );
  if (withoutAtRules !== css) {
    warnings.push('External @import rules are blocked to keep notes private.');
    css = withoutAtRules;
  }

  // Block url(...) and image-set(...) to prevent CSS-based network pings/exfiltration
  const withoutUrls = css.replace(/\b(?:url|image-set)\s*\([^)]*\)/gi, 'none');
  if (withoutUrls !== css) {
    warnings.push('External url() references are blocked to keep notes local.');
    css = withoutUrls;
  }

  // Block legacy scriptable CSS features
  const withoutScripts = css
    .replace(/\bexpression\s*\([^)]*\)/gi, '')
    .replace(/\b(?:behavior|-moz-binding)\s*:[^;}\n]*;?/gi, '')
    .replace(/javascript\s*:/gi, '');
  if (withoutScripts !== css) {
    warnings.push('Scriptable CSS directives were removed.');
    css = withoutScripts;
  }

  return { css: css.trim(), warnings };
}

/**
 * Builds the complete CSS block injected into Folio's managed theme stylesheet:
 * semantic `--folio-*` variables derived from the active scheme & typography
 * controls, followed by any sanitized user-authored custom CSS overrides.
 */
export function buildThemeCss(prefs: ThemePreferences): SanitizedCssResult {
  const scheme = getThemeScheme(prefs.scheme);
  const pairing = getFontPairing(prefs.fontPairing);
  const sanitized = sanitizeCustomCss(prefs.customCss);

  const lines: string[] = [':root {'];
  for (const [token, value] of Object.entries(scheme.tokens)) {
    lines.push(`  ${token}: ${value};`);
  }
  lines.push(`  --folio-font-body: ${pairing.bodyFont};`);
  lines.push(`  --folio-font-heading: ${pairing.headingFont};`);
  lines.push(`  --folio-font-size: ${prefs.fontSizePx}px;`);
  lines.push(`  --folio-line-height: ${prefs.lineHeight};`);
  lines.push(`  --folio-measure: ${prefs.measurePx}px;`);
  lines.push('}');

  const baseCss = lines.join('\n');
  const fullCss = sanitized.css
    ? `${baseCss}\n\n/* User custom CSS scheme */\n${sanitized.css}`
    : baseCss;

  return { css: fullCss, warnings: sanitized.warnings };
}

export function buildExportableThemeFile(prefs: ThemePreferences): string {
  const { css } = buildThemeCss(prefs);
  return `/* Folio Custom Theme Scheme */\n${css}\n`;
}

export const CUSTOM_CSS_PLACEHOLDER = `/* Override any --folio-* variable or editor style */
:root {
  --folio-accent: #7C3AED;
  --folio-measure: 740px;
}

.folio-editor h1 {
  letter-spacing: -0.03em;
}`;
