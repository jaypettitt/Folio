import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Link2, Trash2, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { sanitizeLinkUrl } from '../sanitize';

export interface LinkModalProps {
  open: boolean;
  initialUrl: string;
  hasSelection: boolean;
  onClose: () => void;
  onSubmit: (url: string, label?: string) => void;
  onRemove: () => void;
}

export const LinkModal: React.FC<LinkModalProps> = ({
  open,
  initialUrl,
  hasSelection,
  onClose,
  onSubmit,
  onRemove,
}) => {
  const [url, setUrl] = useState(initialUrl);
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useDialogFocus(open, dialogRef, onClose, inputRef);

  useEffect(() => {
    if (open) {
      setUrl(initialUrl);
      setLabel('');
      setError(null);
    }
  }, [open, initialUrl]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = url.trim();
    if (!cleaned) {
      onRemove();
      return;
    }
    const safeUrl = sanitizeLinkUrl(cleaned);
    if (!safeUrl) {
      setError('Please enter a valid http, https, or mailto link.');
      return;
    }
    setError(null);
    onSubmit(safeUrl, label.trim() || undefined);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Edit link"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/55"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-5 shadow-2xl dark:border-[#2A303D] dark:bg-[#171B22]"
      >
        <div className="flex items-center justify-between pb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F4F6FA]">
            <Link2 className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>{initialUrl ? 'Edit link' : 'Insert link'}</span>
          </div>
          <div className="flex items-center gap-1">
            {sanitizeLinkUrl(url.trim()) && (
              <a
                href={sanitizeLinkUrl(url.trim()) ?? undefined}
                target={
                  /^https?:\/\//i.test(sanitizeLinkUrl(url.trim()) ?? '')
                    ? '_blank'
                    : undefined
                }
                rel={
                  /^https?:\/\//i.test(sanitizeLinkUrl(url.trim()) ?? '')
                    ? 'noopener noreferrer nofollow'
                    : undefined
                }
                className="flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#2563EB] transition-colors hover:bg-[#EFF4FF] dark:text-[#60A5FA] dark:hover:bg-[#1E2E4A]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-7 w-7 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="folio-link-url"
              className="mb-1.5 block text-xs font-medium text-[#525866] dark:text-[#9AA3B5]"
            >
              Destination URL
            </label>
            <input
              ref={inputRef}
              id="folio-link-url"
              type="text"
              value={url}
              aria-invalid={Boolean(error)}
              onChange={(e) => {
                setUrl(e.target.value);
                if (error) setError(null);
              }}
              placeholder="https://example.com"
              className="w-full rounded-lg border border-[#D8DDE6] bg-[#FFFFFF] px-3 py-2 text-sm text-[#111318] placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none dark:border-[#2E3544] dark:bg-[#11141A] dark:text-[#F4F6FA] dark:placeholder-[#5D6678] dark:focus:border-[#60A5FA]"
            />
            {error && (
              <p role="alert" className="mt-1.5 text-xs text-[#DC2626] dark:text-[#F87171]">
                {error}
              </p>
            )}
          </div>

          {!hasSelection && !initialUrl && (
            <div>
              <label
                htmlFor="folio-link-label"
                className="mb-1.5 block text-xs font-medium text-[#525866] dark:text-[#9AA3B5]"
              >
                Link text
              </label>
              <input
                id="folio-link-label"
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Display text (optional)"
                className="w-full rounded-lg border border-[#D8DDE6] bg-[#FFFFFF] px-3 py-2 text-sm text-[#111318] placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none dark:border-[#2E3544] dark:bg-[#11141A] dark:text-[#F4F6FA] dark:placeholder-[#5D6678] dark:focus:border-[#60A5FA]"
              />
            </div>
          )}
        </div>

        <div className="mt-5 flex items-center justify-between">
          {initialUrl ? (
            <button
              type="button"
              onClick={onRemove}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-[#DC2626] transition-colors hover:bg-[#FEF2F2] dark:text-[#F87171] dark:hover:bg-[#2B191C]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove link
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-4 py-2 text-xs font-medium text-[#525866] transition-colors hover:bg-[#F1F3F7] dark:text-[#9AA3B5] dark:hover:bg-[#232834]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              Apply
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
