import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { t } from '../i18n/messages';

/**
 * Quiet, non-intrusive connectivity notice that appears only when offline so
 * writers know Folio continues saving locally without cluttering the UI online.
 */
export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 start-4 z-40 inline-flex items-center gap-2 rounded-lg border border-[#E2D6C3] bg-[#FCF9F2] px-3 py-2 text-xs font-medium text-[#5C3A14] shadow-md dark:border-[#3A3022] dark:bg-[#1E1A14] dark:text-[#F3D5A5]"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{t('pwa.offlineNotice')}</span>
    </div>
  );
};
