import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Download,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  CUSTOM_CSS_PLACEHOLDER,
  FONT_PAIRINGS,
  FONT_SIZE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  MAX_CUSTOM_CSS_LENGTH,
  MEASURE_OPTIONS,
  THEME_SCHEMES,
  type ThemePreferences,
  getDefaultThemePreferences,
} from '../editor/themeConfig';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { t } from '../i18n/messages';

interface AppearanceModalProps {
  open: boolean;
  prefs: ThemePreferences;
  cssWarnings: string[];
  onChange: (next: ThemePreferences) => void;
  onExportCss: () => void;
  onImportCss: (cssText: string) => void;
  onReset: () => void;
  onClose: () => void;
}

export const AppearanceModal: React.FC<AppearanceModalProps> = ({
  open,
  prefs,
  cssWarnings,
  onChange,
  onExportCss,
  onImportCss,
  onReset,
  onClose,
}) => {
  const [tab, setTab] = useState<'controls' | 'css'>('controls');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, closeBtnRef);

  if (!open) return null;

  const defaults = getDefaultThemePreferences();
  const isDefault =
    prefs.scheme === defaults.scheme &&
    prefs.fontPairing === defaults.fontPairing &&
    prefs.fontSizePx === defaults.fontSizePx &&
    prefs.lineHeight === defaults.lineHeight &&
    prefs.measurePx === defaults.measurePx &&
    prefs.customCss.trim() === '';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportCss(reader.result.slice(0, MAX_CUSTOM_CSS_LENGTH));
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="appearance-modal-title"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/55"
    >
      <div className="flex max-h-[88vh] w-full max-w-xl flex-col rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] shadow-2xl dark:border-[#2A303D] dark:bg-[#171B22]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#EEF0F5] px-6 py-4 dark:border-[#222733]">
          <div>
            <h2
              id="appearance-modal-title"
              className="font-display text-lg font-semibold tracking-tight text-[#111318] dark:text-[#F4F6FA]"
            >
              {t('appearance.title')}
            </h2>
            <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#8E98AB]">
              {t('appearance.subtitle')}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t('appearance.close')}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="border-b border-[#EEF0F5] px-6 py-2.5 dark:border-[#222733]">
          <div
            role="tablist"
            aria-label={t('appearance.title')}
            className="inline-flex items-center gap-0.5 rounded-lg bg-[#F1F3F7] p-0.5 dark:bg-[#1E232E]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'controls'}
              onClick={() => setTab('controls')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                tab === 'controls'
                  ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                  : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>{t('appearance.tabControls')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'css'}
              onClick={() => setTab('css')}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                tab === 'css'
                  ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                  : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" />
              <span>{t('appearance.tabCustomCss')}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {tab === 'controls' ? (
            <>
              {/* Color Schemes */}
              <section aria-label={t('appearance.colorScheme')}>
                <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                  {t('appearance.colorScheme')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {THEME_SCHEMES.map((scheme) => {
                    const active = prefs.scheme === scheme.id;
                    return (
                      <button
                        key={scheme.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ ...prefs, scheme: scheme.id })}
                        className={`flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] ${
                          active
                            ? 'border-[#2563EB] bg-[#F8FAFF] text-[#111318] dark:border-[#60A5FA] dark:bg-[#161E2E] dark:text-[#F4F6FA]'
                            : 'border-[#E6E9EF] bg-[#FFFFFF] text-[#2E3440] hover:border-[#CFD6E3] dark:border-[#242934] dark:bg-[#13161C] dark:text-[#D5DBE5] dark:hover:border-[#343C4E]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          <span
                            aria-hidden="true"
                            style={{ backgroundColor: scheme.swatchBg }}
                            className="flex h-7 w-9 shrink-0 items-center justify-center rounded-md border border-black/10 p-1 dark:border-white/10"
                          >
                            <span
                              style={{ backgroundColor: scheme.swatchSurface }}
                              className="flex h-full w-full items-center justify-center gap-1 rounded-[3px] shadow-xs"
                            >
                              <span
                                style={{ backgroundColor: scheme.swatchInk }}
                                className="h-1.5 w-1.5 rounded-full"
                              />
                              <span
                                style={{ backgroundColor: scheme.swatchAccent }}
                                className="h-1.5 w-1.5 rounded-full"
                              />
                            </span>
                          </span>
                          <span className="text-xs font-medium">
                            {t(scheme.labelKey)}
                          </span>
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Typeface Pairings */}
              <section aria-label={t('appearance.typeface')}>
                <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                  {t('appearance.typeface')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {FONT_PAIRINGS.map((pairing) => {
                    const active = prefs.fontPairing === pairing.id;
                    return (
                      <button
                        key={pairing.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          onChange({ ...prefs, fontPairing: pairing.id })
                        }
                        className={`flex flex-col rounded-lg border px-3 py-2.5 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#2563EB] ${
                          active
                            ? 'border-[#2563EB] bg-[#F8FAFF] text-[#111318] dark:border-[#60A5FA] dark:bg-[#161E2E] dark:text-[#F4F6FA]'
                            : 'border-[#E6E9EF] bg-[#FFFFFF] text-[#2E3440] hover:border-[#CFD6E3] dark:border-[#242934] dark:bg-[#13161C] dark:text-[#D5DBE5] dark:hover:border-[#343C4E]'
                        }`}
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span
                            style={{ fontFamily: pairing.headingFont }}
                            className="text-sm font-semibold"
                          >
                            {t(pairing.labelKey)}
                          </span>
                          {active && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]" />
                          )}
                        </div>
                        <span
                          style={{ fontFamily: pairing.bodyFont }}
                          className="mt-0.5 text-[11px] text-[#6B7280] dark:text-[#8E98AB]"
                        >
                          {pairing.sample}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Size, Line Spacing & Measure */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <section aria-label={t('appearance.textSize')}>
                  <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                    {t('appearance.textSize')}
                  </h3>
                  <div
                    role="group"
                    aria-label={t('appearance.textSize')}
                    className="grid grid-cols-4 gap-0.5 rounded-lg bg-[#F1F3F7] p-0.5 dark:bg-[#1E232E]"
                  >
                    {FONT_SIZE_OPTIONS.map((size) => {
                      const active = prefs.fontSizePx === size;
                      return (
                        <button
                          key={size}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChange({ ...prefs, fontSizePx: size })}
                          className={`rounded-md py-1.5 text-xs font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                            active
                              ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                              : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
                          }`}
                        >
                          {size}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section aria-label={t('appearance.lineHeight')}>
                  <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                    {t('appearance.lineHeight')}
                  </h3>
                  <div
                    role="group"
                    aria-label={t('appearance.lineHeight')}
                    className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#F1F3F7] p-0.5 dark:bg-[#1E232E]"
                  >
                    {LINE_HEIGHT_OPTIONS.map((opt) => {
                      const active = Math.abs(prefs.lineHeight - opt.value) < 0.02;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChange({ ...prefs, lineHeight: opt.value })
                          }
                          className={`rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                            active
                              ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                              : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
                          }`}
                        >
                          {t(opt.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section aria-label={t('appearance.measure')}>
                  <h3 className="mb-2 text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]">
                    {t('appearance.measure')}
                  </h3>
                  <div
                    role="group"
                    aria-label={t('appearance.measure')}
                    className="grid grid-cols-3 gap-0.5 rounded-lg bg-[#F1F3F7] p-0.5 dark:bg-[#1E232E]"
                  >
                    {MEASURE_OPTIONS.map((opt) => {
                      const active = prefs.measurePx === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            onChange({ ...prefs, measurePx: opt.value })
                          }
                          className={`rounded-md px-1 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                            active
                              ? 'bg-[#FFFFFF] text-[#111318] shadow-[0_1px_2px_rgba(15,23,42,0.08)] dark:bg-[#2B3242] dark:text-[#F8FAFC]'
                              : 'text-[#5A6270] hover:text-[#111318] dark:text-[#9AA3B5] dark:hover:text-[#E5E9F0]'
                          }`}
                        >
                          {t(opt.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </section>
              </div>
            </>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label
                  htmlFor="folio-custom-css-input"
                  className="text-xs font-semibold text-[#525866] dark:text-[#9AA3B5]"
                >
                  {t('appearance.customCssLabel')}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".css,text/css"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1 rounded-md border border-[#E2E6EE] px-2.5 py-1 text-[11px] font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:border-[#2C3342] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
                  >
                    <Upload className="h-3 w-3" />
                    <span>{t('appearance.importCss')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportCss}
                    className="flex items-center gap-1 rounded-md border border-[#E2E6EE] px-2.5 py-1 text-[11px] font-medium text-[#2E3440] transition-colors hover:bg-[#F3F5F8] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:border-[#2C3342] dark:text-[#D5DBE5] dark:hover:bg-[#232834]"
                  >
                    <Download className="h-3 w-3" />
                    <span>{t('appearance.exportCss')}</span>
                  </button>
                  {prefs.customCss.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => onChange({ ...prefs, customCss: '' })}
                      className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#F87171] dark:hover:bg-[#2D1A1D]"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t('appearance.clearCss')}</span>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-xs text-[#6B7280] dark:text-[#8E98AB]">
                {t('appearance.customCssHelp')}
              </p>

              <textarea
                id="folio-custom-css-input"
                dir="ltr"
                spellCheck={false}
                rows={9}
                maxLength={MAX_CUSTOM_CSS_LENGTH}
                value={prefs.customCss}
                placeholder={CUSTOM_CSS_PLACEHOLDER}
                onChange={(e) =>
                  onChange({ ...prefs, customCss: e.target.value })
                }
                className="w-full rounded-lg border border-[#D8DEE8] bg-[#F8F9FB] px-3.5 py-3 font-mono text-xs leading-relaxed text-[#181B22] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none dark:border-[#2B3140] dark:bg-[#101319] dark:text-[#E5E9F0] dark:placeholder:text-[#5C6678] dark:focus:border-[#60A5FA]"
              />

              {cssWarnings.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-[#F59E0B]/35 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[#261E10] dark:text-[#FCD34D]"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <div className="space-y-0.5">
                    {cssWarnings.map((warning) => (
                      <p key={warning}>{warning}</p>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#EEF0F5] px-6 py-3.5 dark:border-[#222733]">
          <button
            type="button"
            onClick={onReset}
            disabled={isDefault}
            className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-[#525866] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] disabled:cursor-not-allowed disabled:opacity-40 dark:text-[#9AA3B5] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('appearance.reset')}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
          >
            {t('appearance.done')}
          </button>
        </div>
      </div>
    </div>
  );
};
