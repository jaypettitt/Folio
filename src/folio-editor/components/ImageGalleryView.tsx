import React, { useMemo, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Plus,
  X,
} from 'lucide-react';
import {
  type GalleryImage,
  type ImageGalleryOptions,
  makeImageId,
} from '../imageGallery';
import { defaultImageAdapter } from '../imageStore';
import { isAllowedRasterImageFile } from '../sanitize';

interface IndexedImage {
  img: GalleryImage;
  index: number;
}

/**
 * Packs N images into Google Keep–style balanced rows (1 to 3 per row):
 * 1 -> [1], 2 -> [2], 3 -> [1, 2] (if first is wide) or [3],
 * 4 -> [1, 3], 5 -> [2, 3], 6 -> [3, 3], 7 -> [1, 3, 3], etc.
 */
function packGalleryRows(images: GalleryImage[]): IndexedImage[][] {
  const n = images.length;
  if (n === 0) return [];

  const indexed: IndexedImage[] = images.map((img, index) => ({ img, index }));
  const rows: IndexedImage[][] = [];

  if (n === 1) return [indexed];
  if (n === 2) return [indexed];
  if (n === 3) {
    if ((images[0].aspectRatio || 1.5) >= 1.35) {
      return [[indexed[0]], [indexed[1], indexed[2]]];
    }
    return [indexed];
  }

  let cursor = 0;
  const remainder = n % 3;
  if (remainder === 1) {
    rows.push([indexed[0]]);
    cursor = 1;
  } else if (remainder === 2) {
    rows.push([indexed[0], indexed[1]]);
    cursor = 2;
  }

  while (cursor < n) {
    rows.push(indexed.slice(cursor, cursor + 3));
    cursor += 3;
  }

  return rows;
}

export const ImageGalleryView: React.FC<NodeViewProps> = ({
  node,
  updateAttributes,
  deleteNode,
  extension,
  selected,
}) => {
  const images = useMemo(
    () =>
      Array.isArray(node.attrs.images)
        ? (node.attrs.images as GalleryImage[])
        : [],
    [node.attrs.images]
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inlineAltInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const updateAttributesRef = useRef(updateAttributes);
  updateAttributesRef.current = updateAttributes;
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropOverIdx, setDropOverIdx] = useState<number | null>(null);
  const [isExternalFileOver, setIsExternalFileOver] = useState(false);
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [editingAltIdx, setEditingAltIdx] = useState<number | null>(null);
  const [altDraft, setAltDraft] = useState('');

  const options = extension.options as ImageGalleryOptions;
  const imageAdapter = options.getImageAdapter?.() ?? defaultImageAdapter;
  const rows = useMemo(() => packGalleryRows(images), [images]);

  const handleImageLoad = (
    idx: number,
    e: React.SyntheticEvent<HTMLImageElement>
  ) => {
    const el = e.currentTarget;
    if (el.naturalWidth > 0 && el.naturalHeight > 0) {
      const measured = Number((el.naturalWidth / el.naturalHeight).toFixed(4));
      const curr = imagesRef.current[idx];
      if (curr && Math.abs((curr.aspectRatio || 1.5) - measured) > 0.04) {
        const next = imagesRef.current.map((item, i) =>
          i === idx ? { ...item, aspectRatio: measured } : item
        );
        updateAttributesRef.current({ images: next });
      }
    }
  };

  const handleUpdateAlt = (idx: number, nextAlt: string) => {
    const trimmed = nextAlt.trim();
    const next = imagesRef.current.map((item, i) =>
      i === idx ? { ...item, alt: trimmed } : item
    );
    imagesRef.current = next;
    updateAttributesRef.current({ images: next });
    options.onImageFeedback?.(
      trimmed ? 'Updated image alt text' : 'Cleared image alt text'
    );
  };

  const handleRemoveImage = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = images.filter((_, i) => i !== idx);
    if (next.length === 0) {
      deleteNode();
    } else {
      updateAttributes({ images: next });
    }
    setEditingAltIdx(null);
    options.onImageFeedback?.('Removed image');
  };

  const handleAppendFiles = async (fileList: FileList | File[]) => {
    const allFiles = Array.from(fileList);
    const imageFiles = allFiles.filter(isAllowedRasterImageFile);
    if (imageFiles.length === 0) {
      if (allFiles.some((f) => f.type.startsWith('image/'))) {
        options.onImageFeedback?.(
          'Only PNG, JPEG, WebP, GIF, and AVIF images are supported'
        );
      }
      return;
    }

    const adapter = options.getImageAdapter?.() ?? defaultImageAdapter;
    const added: GalleryImage[] = [];
    for (const file of imageFiles) {
      const res = await adapter.uploadFile(file);
      added.push({
        id: makeImageId(),
        src: res.assetPath,
        alt: res.alt,
        aspectRatio: res.aspectRatio,
      });
    }

    if (added.length > 0) {
      updateAttributes({ images: [...images, ...added] });
      options.onImageFeedback?.(
        added.length === 1
          ? 'Added image to mood board'
          : `Added ${added.length} images to mood board`
      );
    }
  };

  const handleTileReorder = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      toIdx >= images.length
    ) {
      return;
    }
    const next = [...images];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    updateAttributes({ images: next });
    options.onImageFeedback?.('Reordered image in collage');
  };

  const openInlineAltEditor = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingAltIdx(idx);
    setAltDraft(imagesRef.current[idx]?.alt ?? '');
    window.requestAnimationFrame(() => {
      inlineAltInputRef.current?.focus();
      inlineAltInputRef.current?.select();
    });
  };

  const commitInlineAlt = (idx: number) => {
    handleUpdateAlt(idx, altDraft);
    setEditingAltIdx(null);
  };

  return (
    <NodeViewWrapper
      as="figure"
      data-type="image-gallery"
      aria-label={
        images.length === 1
          ? `Image: ${images[0]?.alt || 'Untitled image'}`
          : `Image collage with ${images.length} images`
      }
      contentEditable={false}
      onDragOver={(e: React.DragEvent) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          e.stopPropagation();
          setIsExternalFileOver(true);
        }
      }}
      onDragLeave={(e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsExternalFileOver(false);
        }
      }}
      onDrop={(e: React.DragEvent) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          setIsExternalFileOver(false);
          void handleAppendFiles(e.dataTransfer.files);
        }
      }}
      className={`group/gallery relative my-4 select-none overflow-hidden rounded-xl transition-shadow ${
        isExternalFileOver
          ? 'ring-2 ring-[#2563EB] ring-offset-2 ring-offset-white dark:ring-[#60A5FA] dark:ring-offset-[#14171E]'
          : selected
            ? 'ring-2 ring-[#2563EB]/45 ring-offset-2 ring-offset-white dark:ring-[#60A5FA]/45 dark:ring-offset-[#14171E]'
            : ''
      }`}
    >
      <div className="flex flex-col gap-1.5">
        {rows.map((row, rowIdx) => {
          const isSingleRow = row.length === 1;
          return (
            <div key={rowIdx} className="flex w-full items-stretch gap-1.5">
              {row.map(({ img, index }) => {
                const resolvedSrc = imageAdapter.resolveSrc(img.src);
                const ratio = Math.max(
                  0.45,
                  Math.min(3.2, img.aspectRatio || 1.5)
                );
                const isFailed = Boolean(failedIds[img.id]);
                const isEditingAlt = editingAltIdx === index;

                return (
                  <div
                    key={img.id}
                    draggable={images.length > 1 && !isEditingAlt}
                    onDragStart={(e) => {
                      if (images.length <= 1 || isEditingAlt) return;
                      e.stopPropagation();
                      setDraggedIdx(index);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', String(index));
                    }}
                    onDragOver={(e) => {
                      if (draggedIdx !== null && draggedIdx !== index) {
                        e.preventDefault();
                        e.stopPropagation();
                        setDropOverIdx(index);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropOverIdx === index) setDropOverIdx(null);
                    }}
                    onDrop={(e) => {
                      if (draggedIdx !== null) {
                        e.preventDefault();
                        e.stopPropagation();
                        handleTileReorder(draggedIdx, index);
                        setDraggedIdx(null);
                        setDropOverIdx(null);
                      }
                    }}
                    onDragEnd={() => {
                      setDraggedIdx(null);
                      setDropOverIdx(null);
                    }}
                    style={
                      isSingleRow
                        ? { flex: '1 1 100%' }
                        : {
                            flex: `${ratio} 1 0%`,
                            aspectRatio: `${ratio}`,
                          }
                    }
                    className={`group/tile relative overflow-hidden rounded-md bg-[#EEF1F6] transition-all duration-150 dark:bg-[#1D222D] ${
                      isSingleRow ? 'max-h-[420px]' : ''
                    } ${draggedIdx === index ? 'opacity-40' : 'opacity-100'} ${
                      dropOverIdx === index
                        ? 'ring-2 ring-inset ring-[#2563EB] dark:ring-[#60A5FA]'
                        : ''
                    }`}
                  >
                    <button
                      type="button"
                      disabled={isFailed}
                      aria-label={
                        img.alt
                          ? `View full size: ${img.alt}`
                          : `View image ${index + 1} of ${images.length} full size`
                      }
                      onClick={() => {
                        if (!isFailed) {
                          options.onOpenLightbox?.(
                            images,
                            index,
                            handleUpdateAlt
                          );
                        }
                      }}
                      className="block h-full w-full cursor-zoom-in text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB]"
                    >
                      {isFailed ? (
                        <div className="flex h-full min-h-[140px] w-full flex-col items-center justify-center gap-2 px-4 py-6 text-center text-[#6B7280] dark:text-[#8E98AB]">
                          <ImageOff className="h-5 w-5 opacity-70" />
                          <span className="max-w-[200px] truncate text-xs font-medium">
                            {img.alt || 'Image unavailable'}
                          </span>
                        </div>
                      ) : (
                        <img
                          src={resolvedSrc}
                          alt={img.alt || ''}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onLoad={(e) => handleImageLoad(index, e)}
                          onError={() =>
                            setFailedIds((prev) => ({
                              ...prev,
                              [img.id]: true,
                            }))
                          }
                          className={`block w-full transition-transform duration-200 group-hover/tile:scale-[1.012] ${
                            isSingleRow
                              ? 'max-h-[420px] h-auto object-cover'
                              : 'h-full object-cover'
                          }`}
                        />
                      )}
                    </button>

                    {!isEditingAlt && (
                      <div
                        data-folio-gallery-control="true"
                        className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100"
                      >
                        {images.length > 1 && index > 0 && (
                          <button
                            type="button"
                            aria-label={`Move ${img.alt || 'image'} earlier in collage`}
                            title="Move earlier"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTileReorder(index, index - 1);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0E1015]/70 text-white backdrop-blur-xs transition-colors hover:bg-[#0E1015]/90 focus-visible:outline-2 focus-visible:outline-white"
                          >
                            <ChevronLeft className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {images.length > 1 && index < images.length - 1 && (
                          <button
                            type="button"
                            aria-label={`Move ${img.alt || 'image'} later in collage`}
                            title="Move later"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTileReorder(index, index + 1);
                            }}
                            className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0E1015]/70 text-white backdrop-blur-xs transition-colors hover:bg-[#0E1015]/90 focus-visible:outline-2 focus-visible:outline-white"
                          >
                            <ChevronRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Remove ${img.alt || 'image'}`}
                          title="Remove image"
                          onClick={(e) => handleRemoveImage(index, e)}
                          className="flex h-7 w-7 items-center justify-center rounded-md bg-[#0E1015]/70 text-white backdrop-blur-xs transition-colors hover:bg-[#DC2626] focus-visible:outline-2 focus-visible:outline-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      data-folio-gallery-control="true"
                      aria-label={
                        img.alt
                          ? `Edit alt text (currently: ${img.alt})`
                          : 'Add alt text description'
                      }
                      title={
                        img.alt
                          ? `Alt: ${img.alt} (click to edit)`
                          : 'Add alt text description'
                      }
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => openInlineAltEditor(index, e)}
                      className={`absolute bottom-2 left-2 flex h-7 items-center rounded-md px-2 text-[11px] font-medium text-white backdrop-blur-xs transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap ${
                        isEditingAlt
                          ? 'bg-[#2563EB] opacity-100'
                          : 'bg-[#0E1015]/72 opacity-0 hover:bg-[#0E1015]/92 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100'
                      }`}
                    >
                      {img.alt ? 'Alt ✓' : '+ Alt'}
                    </button>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>

      {editingAltIdx !== null && images[editingAltIdx] && (
        <form
          data-folio-alt-editor="true"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitInlineAlt(editingAltIdx);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="mt-2 flex items-center gap-2 rounded-lg border border-[#DCE1EB] bg-[#F7F8FA] px-2.5 py-2 dark:border-[#2A303D] dark:bg-[#1B202B]"
        >
          <label
            htmlFor={`inline-alt-input-${images[editingAltIdx].id}`}
            className="shrink-0 whitespace-nowrap text-xs font-medium text-[#4B5563] dark:text-[#A4AEBF]"
          >
            {images.length > 1
              ? `Image ${editingAltIdx + 1} alt`
              : 'Alt text'}
          </label>
          <input
            ref={inlineAltInputRef}
            id={`inline-alt-input-${images[editingAltIdx].id}`}
            type="text"
            aria-label="Image alternative text description"
            value={altDraft}
            onChange={(e) => setAltDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditingAltIdx(null);
              }
            }}
            placeholder="Describe this image for screen readers and Markdown…"
            className="min-w-0 flex-1 select-text cursor-text rounded-md border border-[#DCE1EB] bg-white px-2.5 py-1.5 text-xs text-[#181B22] placeholder-[#8A93A4] focus:border-[#2563EB] focus:outline-none dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#E7EAF0] dark:placeholder-[#6C778C] dark:focus:border-[#60A5FA]"
          />
          <button
            type="submit"
            aria-label="Save alt text"
            className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#2563EB] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            aria-label="Cancel editing alt text"
            onClick={() => setEditingAltIdx(null)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCE1EB] bg-white text-[#4B5563] transition-colors hover:bg-[#EEF1F6] dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#A4AEBF] dark:hover:bg-[#232936]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      )}

      {editingAltIdx === null && (
        <button
          type="button"
          data-folio-gallery-control="true"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            fileInputRef.current?.click();
          }}
          title="Add more images to this collage"
          className="absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-lg bg-[#0E1015]/75 px-2.5 py-1.5 text-xs font-medium text-white opacity-0 backdrop-blur-sm transition-opacity duration-150 hover:bg-[#0E1015]/92 group-hover/gallery:opacity-100 group-focus-within/gallery:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add images</span>
        </button>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            void handleAppendFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
    </NodeViewWrapper>
  );
};
