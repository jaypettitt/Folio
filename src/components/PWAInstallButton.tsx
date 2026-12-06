import React, { useCallback, useRef, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { t } from '../i18n/messages';

interface PWAInstallButtonProps {
  onInstalled?: () => void;
}

/**
 * Compact header action to install Folio as a standalone app.
 * Automatically hides once Folio is running in standalone mode, triggers the
 * native browser prompt on Chromium/Android/Desktop, and shows an accessible
 * Add-to-Home-Screen guide on iOS Safari.
 */
export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const closeGuide = useCallback(() => {
    setShowIOSGuide(false);
  }, []);

  useDialogFocus(showIOSGuide, dialogRef, closeGuide, closeButtonRef);

  if (isInstalled || (!isInstallable && !isIOS)) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await promptInstall();
      if (accepted) {
        onInstalled?.();
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={t('pwa.installAria')}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D9DEE7] bg-[#FFFFFF] px-3 py-2 text-xs font-medium whitespace-nowrap text-[#181B22] transition-colors hover:border-[#BFC7D6] hover:bg-[#F7F8FA] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:border-[#2A303E] dark:bg-[#191D26] dark:text-[#E7EAF0] dark:hover:border-[#3A4254] dark:hover:bg-[#222734]"
      >
        <Download className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('pwa.install')}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={closeGuide}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-dialog-title"
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[#E5E8EF] bg-[#FFFFFF] p-6 text-[#181B22] shadow-2xl outline-none dark:border-[#252B37] dark:bg-[#14171E] dark:text-[#E7EAF0]"
          >
            <div className="mb-3 flex items-start justify-between gap-4">
              <div>
                <h2
                  id="pwa-ios-dialog-title"
                  className="font-display text-lg font-semibold text-[#0E1015] dark:text-[#F8FAFC]"
                >
                  {t('pwa.iosTitle')}
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-[#525866] dark:text-[#9CA5B8]">
                  {t('pwa.iosSubtitle')}
                </p>
              </div>
              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeGuide}
                aria-label={t('pwa.closeAria')}
                className="rounded-lg p-1.5 text-[#525866] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:text-[#9CA5B8] dark:hover:bg-[#1F2430] dark:hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ol className="my-4 space-y-3 text-sm text-[#2C313C] dark:text-[#D5DBE6]">
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#EEF2FF] text-xs font-semibold text-[#2563EB] dark:bg-[#1E293B] dark:text-[#60A5FA]">
                  1
                </span>
                <span className="inline-flex flex-wrap items-center gap-1 leading-snug">
                  <Share
                    className="inline h-3.5 w-3.5 shrink-0 text-[#2563EB] dark:text-[#60A5FA]"
                    aria-hidden="true"
                  />
                  <span>{t('pwa.iosStep1')}</span>
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#EEF2FF] text-xs font-semibold text-[#2563EB] dark:bg-[#1E293B] dark:text-[#60A5FA]">
                  2
                </span>
                <span className="leading-snug">{t('pwa.iosStep2')}</span>
              </li>
            </ol>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={closeGuide}
                className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
              >
                {t('pwa.close')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
