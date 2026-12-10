import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { type GalleryImage, makeImageId } from '../imageGallery';
import { type ImageStorageAdapter, defaultImageAdapter } from '../imageStore';
import { isAllowedRasterImageFile, sanitizeImageSrc } from '../sanitize';

export interface InsertImageModalProps {
  open: boolean;
  onClose: () => void;
  onInsert: (images: GalleryImage[]) => void;
  imageAdapter?: ImageStorageAdapter;
}

export const InsertImageModal: React.FC<InsertImageModalProps> = ({
  open,
  onClose,
  onInsert,
  imageAdapter = defaultImageAdapter,
}) => {
  const [url, setUrl] = useState('');
  const [alt, setAlt] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useDialogFocus(open, dialogRef, onClose);

  useEffect(() => {
    if (open) {
      setUrl('');
      setAlt('');
      setError(null);
      setIsDraggingOver(false);
      setIsProcessing(false);
    }
  }, [open]);

  if (!open) return null;

  const processFiles = async (files: FileList | File[]) => {
    const allFiles = Array.from(files);
    const imageFiles = allFiles.filter(isAllowedRasterImageFile);
    if (imageFiles.length === 0) {
      setError('Please choose PNG, JPEG, WebP, GIF, or AVIF image files.');
      return;
    }

    setError(null);
    setIsProcessing(true);
    try {
      const results: GalleryImage[] = [];
      for (const file of imageFiles) {
        const res = await imageAdapter.uploadFile(file);
        results.push({
          id: makeImageId(),
          src: res.assetPath,
          alt: res.alt,
          aspectRatio: res.aspectRatio,
        });
      }
      onInsert(results);
      onClose();
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const safeSrc = sanitizeImageSrc(url);
    if (!safeSrc) {
      setError('Please enter a valid http or https image URL.');
      return;
    }
    setError(null);
    onInsert([
      {
        id: makeImageId(),
        src: safeSrc,
        alt: alt.trim() || 'Image',
        aspectRatio: 1.5,
      },
    ]);
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Insert images"
      tabIndex={-1}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/55"
    >
      <div className="w-full max-w-md rounded-xl border border-[#E2E6EE] bg-[#FFFFFF] p-5 shadow-2xl dark:border-[#2A303D] dark:bg-[#171B22]">
        <div className="flex items-center justify-between pb-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F4F6FA]">
            <ImagePlus className="h-4 w-4 text-[#2563EB] dark:text-[#60A5FA]" />
            <span>Add images</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-7 w-7 items-center justify-center rounded-md text-[#6B7280] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] dark:text-[#9CA3AF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            if (e.dataTransfer.files) {
              void processFiles(e.dataTransfer.files);
            }
          }}
          onClick={() => fileInputRef.current?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-7 text-center transition-colors ${
            isDraggingOver
              ? 'border-[#2563EB] bg-[#EFF4FF]/70 dark:border-[#60A5FA] dark:bg-[#1E2E4A]/40'
              : 'border-[#CFD6E2] bg-[#F8F9FB] hover:border-[#9AA4B8] dark:border-[#2E3544] dark:bg-[#12151C] dark:hover:border-[#4A5568]'
          }`}
        >
          <Upload className="h-5 w-5 text-[#525866] dark:text-[#9AA3B5]" />
          <div className="text-sm font-medium text-[#181B22] dark:text-[#E7EAF0]">
            {isProcessing
              ? 'Preparing images…'
              : 'Choose one or more images, or drop them here'}
          </div>
          <p className="text-xs text-[#6B7280] dark:text-[#848E9F]">
            Multiple images automatically arrange into a balanced collage
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) {
                void processFiles(e.target.files);
              }
            }}
          />
        </div>

        <div className="my-4 flex items-center gap-3 text-xs text-[#8A93A5]">
          <div className="h-px flex-1 bg-[#ECEFF4] dark:bg-[#252B37]" />
          <span>or paste an image URL</span>
          <div className="h-px flex-1 bg-[#ECEFF4] dark:bg-[#252B37]" />
        </div>

        <form onSubmit={handleUrlSubmit} className="space-y-3">
          <input
            type="text"
            value={url}
            aria-label="Image URL"
            aria-invalid={Boolean(error)}
            onChange={(e) => {
              setUrl(e.target.value);
              if (error) setError(null);
            }}
            placeholder="https://example.com/photo.jpg"
            className="w-full rounded-lg border border-[#D8DDE6] bg-[#FFFFFF] px-3 py-2 text-sm text-[#111318] placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none dark:border-[#2E3544] dark:bg-[#11141A] dark:text-[#F4F6FA] dark:placeholder-[#5D6678] dark:focus:border-[#60A5FA]"
          />
          <input
            type="text"
            value={alt}
            aria-label="Image alt description"
            onChange={(e) => setAlt(e.target.value)}
            placeholder="Alt description (optional)"
            className="w-full rounded-lg border border-[#D8DDE6] bg-[#FFFFFF] px-3 py-2 text-sm text-[#111318] placeholder-[#9CA3AF] focus:border-[#2563EB] focus:outline-none dark:border-[#2E3544] dark:bg-[#11141A] dark:text-[#F4F6FA] dark:placeholder-[#5D6678] dark:focus:border-[#60A5FA]"
          />
          {error && (
            <p role="alert" className="text-xs text-[#DC2626] dark:text-[#F87171]">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-[#7A8291] dark:text-[#848E9F]">
              Tip: Paste screenshots anywhere with Ctrl/Cmd+V
            </span>
            <button
              type="submit"
              disabled={!url.trim()}
              className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[#3B82F6] dark:hover:bg-[#2563EB]"
            >
              Insert
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
