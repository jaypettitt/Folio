import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import type { GalleryImage } from '../imageGallery';
import { type ImageStorageAdapter, defaultImageAdapter } from '../imageStore';

export interface ImageLightboxProps {
  images: GalleryImage[];
  index: number;
  onChangeIndex: (next: number) => void;
  onUpdateAlt?: (index: number, nextAlt: string) => void;
  onClose: () => void;
  imageAdapter?: ImageStorageAdapter;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  images,
  index,
  onChangeIndex,
  onUpdateAlt,
  onClose,
  imageAdapter = defaultImageAdapter,
}) => {
  const current = images[index];
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [altValue, setAltValue] = useState(current?.alt ?? '');
  const [savedNotice, setSavedNotice] = useState(false);

  useDialogFocus(Boolean(current), dialogRef, onClose, closeBtnRef);

  useEffect(() => {
    setAltValue(current?.alt ?? '');
    setSavedNotice(false);
  }, [current?.id, current?.alt, index]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' && images.length > 1) {
        onChangeIndex((index + 1) % images.length);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        onChangeIndex((index - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [images.length, index, onChangeIndex]);

  if (!current) return null;

  const handleAltSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateAlt?.(index, altValue);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={current.alt || 'Image viewer'}
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between bg-[#090B0F]/94 p-4 backdrop-blur-sm sm:p-6"
    >
      <div className="flex w-full max-w-5xl items-center justify-between text-sm text-[#E5E9F0]">
        <div className="flex items-center gap-2.5 text-xs text-[#CBD2DE] tabular-nums">
          {images.length > 1 && (
            <>
              <span>
                {index + 1} / {images.length}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span className="max-w-xs truncate sm:max-w-md">
            {current.alt || 'No alt text set'}
          </span>
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={onClose}
          aria-label="Close image viewer"
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="relative flex w-full flex-1 items-center justify-center py-4">
        {images.length > 1 && (
          <button
            type="button"
            aria-label="Previous image"
            onClick={() =>
              onChangeIndex((index - 1 + images.length) % images.length)
            }
            className="absolute left-0 z-10 flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-2"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <img
          src={imageAdapter.resolveSrc(current.src)}
          alt={current.alt || ''}
          referrerPolicy="no-referrer"
          className="max-h-[72vh] max-w-[86vw] rounded-lg object-contain shadow-2xl"
        />

        {images.length > 1 && (
          <button
            type="button"
            aria-label="Next image"
            onClick={() => onChangeIndex((index + 1) % images.length)}
            className="absolute right-0 z-10 flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-2"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {onUpdateAlt && (
        <form
          onSubmit={handleAltSave}
          className="flex w-full max-w-xl items-center gap-2 rounded-xl border border-white/12 bg-white/8 px-3 py-2"
        >
          <label
            htmlFor="lightbox-alt-input"
            className="shrink-0 whitespace-nowrap text-xs font-medium text-[#CBD2DE]"
          >
            Alt text
          </label>
          <input
            id="lightbox-alt-input"
            type="text"
            value={altValue}
            onChange={(e) => setAltValue(e.target.value)}
            placeholder="Describe this image for screen readers and Markdown…"
            className="min-w-0 flex-1 rounded-md bg-white/8 px-2.5 py-1.5 text-xs text-white placeholder-white/45 focus:bg-white/14 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
          />
          <button
            type="submit"
            className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {savedNotice ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Saved</span>
              </>
            ) : (
              <span>Save</span>
            )}
          </button>
        </form>
      )}
    </div>
  );
};
