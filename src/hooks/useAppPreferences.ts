import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  THEME_STORAGE_KEY,
  TOOLBAR_STORAGE_KEY,
  type ThemePreferences,
  type ToolbarItemId,
  type ToolbarPreferences,
  type ToolbarPresetId,
  applyToolbarPreset,
  buildExportableThemeFile,
  buildThemeCss,
  getDefaultThemePreferences,
  getDefaultToolbarPreferences,
  getThemeScheme,
  parseThemePreferences,
  parseToolbarPreferences,
} from '../folio-editor';
import { t } from '../i18n/messages';
import { downloadBlobFile } from '../storage/noteTransfer';

const THEME_STYLE_ELEMENT_ID = 'folio-custom-theme';

export function useAppPreferences(onFeedback: (message: string) => void) {
  const [themePrefs, setThemePrefs] = useState<ThemePreferences>(() => {
    try {
      return parseThemePreferences(localStorage.getItem(THEME_STORAGE_KEY));
    } catch {
      return getDefaultThemePreferences();
    }
  });

  const [toolbarPrefs, setToolbarPrefs] = useState<ToolbarPreferences>(() => {
    try {
      return parseToolbarPreferences(localStorage.getItem(TOOLBAR_STORAGE_KEY));
    } catch {
      return getDefaultToolbarPreferences();
    }
  });

  const themeCssResult = useMemo(() => buildThemeCss(themePrefs), [themePrefs]);
  const isDarkScheme = getThemeScheme(themePrefs.scheme).isDark;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkScheme);
    const themeColorMeta = document.querySelector<HTMLMetaElement>(
      'meta[name="theme-color"]'
    );
    if (themeColorMeta) {
      themeColorMeta.content = isDarkScheme ? '#13161C' : '#FFFFFF';
    }
  }, [isDarkScheme]);

  useEffect(() => {
    let styleEl = document.getElementById(
      THEME_STYLE_ELEMENT_ID
    ) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THEME_STYLE_ELEMENT_ID;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = themeCssResult.css;
  }, [themeCssResult.css]);

  const persistThemePrefs = useCallback((next: ThemePreferences) => {
    setThemePrefs(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep active theme in memory if local storage is unavailable
    }
  }, []);

  const handleResetTheme = useCallback(() => {
    persistThemePrefs(getDefaultThemePreferences());
    onFeedback(t('appearance.feedbackReset'));
  }, [onFeedback, persistThemePrefs]);

  const handleImportThemeCss = useCallback(
    (cssText: string) => {
      persistThemePrefs({ ...themePrefs, customCss: cssText });
      onFeedback(t('appearance.feedbackImported'));
    },
    [onFeedback, persistThemePrefs, themePrefs]
  );

  const handleExportThemeCss = useCallback(() => {
    const cssFile = buildExportableThemeFile(themePrefs);
    downloadBlobFile(
      new Blob([cssFile], { type: 'text/css;charset=utf-8' }),
      'folio-theme.css'
    );
    onFeedback(t('appearance.feedbackExported'));
  }, [onFeedback, themePrefs]);

  const persistToolbarPrefs = useCallback((next: ToolbarPreferences) => {
    setToolbarPrefs(next);
    try {
      localStorage.setItem(TOOLBAR_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Keep active preferences in memory if storage is unavailable
    }
  }, []);

  const handleToggleToolbarItem = useCallback(
    (id: ToolbarItemId) => {
      persistToolbarPrefs({ ...toolbarPrefs, [id]: !toolbarPrefs[id] });
    },
    [persistToolbarPrefs, toolbarPrefs]
  );

  const handleApplyToolbarPreset = useCallback(
    (preset: ToolbarPresetId) => {
      persistToolbarPrefs(applyToolbarPreset(preset));
      const presetLabelKey =
        preset === 'minimal' ? 'customizer.presetMinimal' : 'customizer.presetAll';
      onFeedback(
        t('customizer.feedbackPreset', { preset: t(presetLabelKey) })
      );
    },
    [onFeedback, persistToolbarPrefs]
  );

  const handleResetToolbarPrefs = useCallback(() => {
    persistToolbarPrefs(getDefaultToolbarPreferences());
    onFeedback(t('customizer.feedbackReset'));
  }, [onFeedback, persistToolbarPrefs]);

  return {
    themePrefs,
    toolbarPrefs,
    themeCssResult,
    persistThemePrefs,
    handleResetTheme,
    handleImportThemeCss,
    handleExportThemeCss,
    handleToggleToolbarItem,
    handleApplyToolbarPreset,
    handleResetToolbarPrefs,
  };
}
