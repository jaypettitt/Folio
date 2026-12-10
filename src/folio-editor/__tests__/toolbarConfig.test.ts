import { describe, expect, it } from 'vitest';
import { registerEditorLocaleMessages, tEditor } from '../i18n';
import {
  TOOLBAR_ITEMS,
  applyToolbarPreset,
  countVisibleToolbarItems,
  getActiveToolbarPreset,
  getDefaultToolbarPreferences,
  hasVisibleInGroup,
  parseToolbarPreferences,
} from '../toolbarConfig';

describe('toolbarConfig', () => {
  it('returns calm defaults with smartSpacing tucked away and all preset enabling every item', () => {
    const defaults = getDefaultToolbarPreferences();
    expect(defaults.smartSpacing).toBe(false);
    expect(defaults.markdownToggle).toBe(true);
    expect(countVisibleToolbarItems(defaults)).toBe(TOOLBAR_ITEMS.length - 1);

    const all = applyToolbarPreset('all');
    expect(countVisibleToolbarItems(all)).toBe(TOOLBAR_ITEMS.length);
    expect(getActiveToolbarPreset(all)).toBe('all');
  });

  it('applies presets and detects custom combinations accurately', () => {
    const minimal = applyToolbarPreset('minimal');
    expect(getActiveToolbarPreset(minimal)).toBe('minimal');
    expect(minimal.bold).toBe(true);
    expect(minimal.italic).toBe(true);
    expect(minimal.underline).toBe(false);
    expect(minimal.strike).toBe(false);

    const markdown = applyToolbarPreset('markdown');
    expect(getActiveToolbarPreset(markdown)).toBe('markdown');
    expect(markdown.codeBlock).toBe(true);
    expect(markdown.underline).toBe(false);

    const custom = {
      ...getDefaultToolbarPreferences(),
      underline: false,
      strike: false,
    };
    expect(getActiveToolbarPreset(custom)).toBe('custom');
  });

  it('validates persisted JSON against known boolean keys and ignores junk data', () => {
    expect(parseToolbarPreferences(null)).toEqual(
      getDefaultToolbarPreferences()
    );
    expect(parseToolbarPreferences('not-valid-json')).toEqual(
      getDefaultToolbarPreferences()
    );
    expect(parseToolbarPreferences('[]')).toEqual(
      getDefaultToolbarPreferences()
    );

    const parsed = parseToolbarPreferences(
      JSON.stringify({
        underline: false,
        strike: false,
        bold: 'yes',
        unknownTool: false,
      })
    );

    expect(parsed.underline).toBe(false);
    expect(parsed.strike).toBe(false);
    expect(parsed.bold).toBe(true);
    expect('unknownTool' in parsed).toBe(false);
  });

  it('reports whether any tool in a group is visible for clean divider rendering', () => {
    const prefs = {
      ...getDefaultToolbarPreferences(),
      bold: false,
      italic: false,
      underline: false,
      strike: false,
      inlineCode: false,
      link: false,
    };
    expect(
      hasVisibleInGroup(prefs, [
        'bold',
        'italic',
        'underline',
        'strike',
        'inlineCode',
        'link',
      ])
    ).toBe(false);
    expect(hasVisibleInGroup(prefs, ['bulletList', 'orderedList'])).toBe(true);
  });
});

describe('self-contained editor i18n dictionary', () => {
  it('interpolates named placeholders and falls back cleanly to English', () => {
    expect(tEditor('customizer.visibleSummary', { visible: 6, total: 17 })).toBe(
      '6 of 17 tools shown'
    );

    registerEditorLocaleMessages('es', {
      'toolbar.bold': 'Negrita',
      'customizer.visibleSummary':
        '{visible} de {total} herramientas visibles',
    });

    expect(tEditor('toolbar.bold', undefined, 'es-ES')).toBe('Negrita');
    expect(
      tEditor('customizer.visibleSummary', { visible: 5, total: 17 }, 'es')
    ).toBe('5 de 17 herramientas visibles');
    expect(tEditor('toolbar.italic', undefined, 'es')).toBe('Italic');
  });
});
