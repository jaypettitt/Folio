import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { type GalleryImage, getEffectiveImageAlt } from '../imageGallery';
import { type ImageStorageAdapter, defaultImageAdapter } from '../imageStore';

export interface ImageLightboxProps {
  images: GalleryImage[];
  index: number;
  onChangeIndex: (next: number) => void;
  onUpdateMeta?: (
    index: number,
    meta: { alt: string; caption?: string }
  ) => void;
  /** Legacy callback supported for backward compatibility if `onUpdateMeta` is not supplied. */
  onUpdateAlt?: (index: number, nextAlt: string) => void;
  onClose: () => void;
  imageAdapter?: ImageStorageAdapter;
}

export const ImageLightbox: React.FC<ImageLightboxProps> = ({
  images,
  index,
  onChangeIndex,
  onUpdateMeta,
  onUpdateAlt,
  onClose,
  imageAdapter = defaultImageAdapter,
}) => {
  const current = images[index];
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);
  const altInputRef = useRef<HTMLInputElement | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const [captionValue, setCaptionValue] = useState(current?.caption ?? '');
  const [altValue, setAltValue] = useState(current?.alt ?? '');
  const [savedNotice, setSavedNotice] = useState(false);

  const canEditMeta = Boolean(onUpdateMeta || onUpdateAlt);
  const isDirty = Boolean(
    current &&
      (altValue.trim() !== (current.alt ?? '').trim() ||
        captionValue.trim() !== (current.caption ?? '').trim())
  );

  const emitMetaUpdate = (nextAlt: string, nextCaption: string) => {
    if (onUpdateMeta) {
      onUpdateMeta(index, { alt: nextAlt, caption: nextCaption });
    } else if (onUpdateAlt) {
      onUpdateAlt(index, nextAlt);
    }
  };

  const commitPendingMeta = () => {
    if (!current || !canEditMeta) return;
    if (
      altValue.trim() !== (current.alt ?? '').trim() ||
      captionValue.trim() !== (current.caption ?? '').trim()
    ) {
      emitMetaUpdate(altValue, captionValue);
    }
  };

  const handleClose = () => {
    commitPendingMeta();
    onClose();
  };

  const handleNavigate = (nextIndex: number) => {
    commitPendingMeta();
    onChangeIndex(nextIndex);
  };

  useDialogFocus(Boolean(current), dialogRef, handleClose, closeBtnRef);

  // Sync draft only when switching to a different image (not when saving the current one)
  useEffect(() => {
    setCaptionValue(current?.caption ?? '');
    setAltValue(current?.alt ?? '');
    setSavedNotice(false);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
      savedTimerRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, index]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowRight' && images.length > 1) {
        e.preventDefault();
        handleNavigate((index + 1) % images.length);
      }
      if (e.key === 'ArrowLeft' && images.length > 1) {
        e.preventDefault();
        handleNavigate((index - 1 + images.length) % images.length);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!current) return null;

  const displayedCaption = (current.caption ?? '').trim();
  const effectiveAlt = getEffectiveImageAlt(
    current,
    Boolean(displayedCaption)
  );

  const handleMetaSave = (e: React.FormEvent) => {
    e.preventDefault();
    emitMetaUpdate(altValue, captionValue);
    setAltValue(altValue.trim());
    setCaptionValue(captionValue.trim());
    setSavedNotice(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
      savedTimerRef.current = null;
    }, 1800);
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={displayedCaption || effectiveAlt || 'Image viewer'}
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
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
            {displayedCaption || current.alt || 'Image viewer'}
          </span>
        </div>

        <button
          ref={closeBtnRef}
          type="button"
          onClick={handleClose}
          aria-label="Close image viewer"
          className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) handleClose();
        }}
        className="relative flex w-full flex-1 flex-col items-center justify-center gap-3 py-4"
      >
        {images.length > 1 && (
          <button
            type="button"
            aria-label="Previous image"
            onClick={() =>
              handleNavigate((index - 1 + images.length) % images.length)
            }
            className="absolute left-0 z-10 flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:left-2"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        )}

        <figure className="flex flex-col items-center gap-2.5">
          <img
            src={imageAdapter.resolveSrc(current.src)}
            alt={effectiveAlt}
            referrerPolicy="no-referrer"
            className="max-h-[64vh] max-w-[86vw] rounded-lg object-contain shadow-2xl"
          />
          {displayedCaption && (
            <figcaption className="max-w-2xl px-4 text-center text-sm leading-relaxed text-[#E5E9F0]">
              {displayedCaption}
            </figcaption>
          )}
        </figure>

        {images.length > 1 && (
          <button
            type="button"
            aria-label="Next image"
            onClick={() => handleNavigate((index + 1) % images.length)}
            className="absolute right-0 z-10 flex h-11 w-11 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:right-2"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {canEditMeta && (
        <form
          onSubmit={handleMetaSave}
          onMouseDown={(e) => e.stopPropagation()}
          className="flex w-full max-w-2xl flex-col gap-2 rounded-xl border border-white/12 bg-white/8 p-3"
        >
          {onUpdateMeta && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="lightbox-caption-input"
                className="w-16 shrink-0 whitespace-nowrap text-xs font-medium text-[#CBD2DE]"
              >
                Caption
              </label>
              <input
                ref={captionInputRef}
                id="lightbox-caption-input"
                type="text"
                value={captionValue}
                onChange={(e) => {
                  setCaptionValue(e.target.value);
                  if (savedNotice) setSavedNotice(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && isDirty) {
                    e.preventDefault();
                    e.stopPropagation();
                    setCaptionValue(current.caption ?? '');
                    setAltValue(current.alt ?? '');
                    captionInputRef.current?.blur();
                  }
                }}
                placeholder="Caption (shown under single images and here in the lightbox)…"
                className="min-w-0 flex-1 select-text rounded-md bg-white/8 px-2.5 py-1.5 text-xs text-white placeholder-white/45 focus:bg-white/14 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <label
              htmlFor="lightbox-alt-input"
              className="w-16 shrink-0 whitespace-nowrap text-xs font-medium text-[#CBD2DE]"
            >
              Alt text
            </label>
            <input
              ref={altInputRef}
              id="lightbox-alt-input"
              type="text"
              value={altValue}
              onChange={(e) => {
                setAltValue(e.target.value);
                if (savedNotice) setSavedNotice(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && isDirty) {
                  e.preventDefault();
                  e.stopPropagation();
                  setCaptionValue(current.caption ?? '');
                  setAltValue(current.alt ?? '');
                  altInputRef.current?.blur();
                }
              }}
              placeholder="Screen-reader description (optional if caption is visible)…"
              className="min-w-0 flex-1 select-text rounded-md bg-white/8 px-2.5 py-1.5 text-xs text-white placeholder-white/45 focus:bg-white/14 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#60A5FA]"
            />
            <button
              type="submit"
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                savedNotice
                  ? 'bg-[#16A34A] hover:bg-[#15803D]'
                  : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
              }`}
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
          </div>
        </form>
      )}
    </div>
  );
};
