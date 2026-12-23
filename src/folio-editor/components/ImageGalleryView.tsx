import React, { useMemo, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  Captions,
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
  getEffectiveImageAlt,
  makeImageId,
  packGalleryRows,
} from '../imageGallery';
import { defaultImageAdapter } from '../imageStore';
import { isAllowedRasterImageFile } from '../sanitize';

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
  const collageCaption =
    typeof node.attrs.caption === 'string' ? node.attrs.caption : '';

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);
  const collageCaptionInputRef = useRef<HTMLInputElement | null>(null);
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const updateAttributesRef = useRef(updateAttributes);
  updateAttributesRef.current = updateAttributes;

  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dropOverIdx, setDropOverIdx] = useState<number | null>(null);
  const [isExternalFileOver, setIsExternalFileOver] = useState(false);
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});
  const [editingMetaIdx, setEditingMetaIdx] = useState<number | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [altDraft, setAltDraft] = useState('');
  const [editingCollageCaption, setEditingCollageCaption] = useState(false);
  const [collageCaptionDraft, setCollageCaptionDraft] = useState('');

  const options = extension.options as ImageGalleryOptions;
  const imageAdapter = options.getImageAdapter?.() ?? defaultImageAdapter;
  const rows = useMemo(() => packGalleryRows(images), [images]);
  const isSingleImage = images.length === 1;
  const singleCaption = isSingleImage ? (images[0]?.caption ?? '').trim() : '';
  const visibleCollageCaption = !isSingleImage ? collageCaption.trim() : '';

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

  const handleUpdateImageMeta = (
    idx: number,
    meta: { alt: string; caption?: string }
  ) => {
    const trimmedAlt = meta.alt.trim();
    const trimmedCaption = (meta.caption ?? '').trim();
    const next = imagesRef.current.map((item, i) => {
      if (i !== idx) return item;
      const updated: GalleryImage = {
        ...item,
        alt: trimmedAlt,
      };
      if (trimmedCaption) {
        updated.caption = trimmedCaption;
      } else {
        delete updated.caption;
      }
      return updated;
    });
    imagesRef.current = next;
    updateAttributesRef.current({ images: next });
    options.onImageFeedback?.('Updated image caption & alt text');
  };

  const handleRemoveImage = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = images.filter((_, i) => i !== idx);
    if (next.length === 0) {
      deleteNode();
    } else {
      updateAttributes({ images: next });
    }
    setEditingMetaIdx(null);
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

  const openInlineMetaEditor = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingCollageCaption(false);
    setEditingMetaIdx(idx);
    setCaptionDraft(imagesRef.current[idx]?.caption ?? '');
    setAltDraft(imagesRef.current[idx]?.alt ?? '');
    window.requestAnimationFrame(() => {
      captionInputRef.current?.focus();
      captionInputRef.current?.select();
    });
  };

  const commitInlineMeta = (idx: number) => {
    handleUpdateImageMeta(idx, { alt: altDraft, caption: captionDraft });
    setEditingMetaIdx(null);
  };

  const openCollageCaptionEditor = (e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingMetaIdx(null);
    setEditingCollageCaption(true);
    setCollageCaptionDraft(collageCaption);
    window.requestAnimationFrame(() => {
      collageCaptionInputRef.current?.focus();
      collageCaptionInputRef.current?.select();
    });
  };

  const commitCollageCaption = () => {
    const trimmed = collageCaptionDraft.trim();
    updateAttributes({ caption: trimmed });
    setEditingCollageCaption(false);
    options.onImageFeedback?.(
      trimmed ? 'Updated collage caption' : 'Cleared collage caption'
    );
  };

  const figureLabel = isSingleImage
    ? singleCaption || images[0]?.alt || 'Image'
    : visibleCollageCaption || `Image collage with ${images.length} images`;

  return (
    <NodeViewWrapper
      as="figure"
      data-type="image-gallery"
      aria-label={figureLabel}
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
      className={`group/gallery relative my-4 select-none rounded-xl transition-shadow ${
        isExternalFileOver
          ? 'ring-2 ring-[#2563EB] ring-offset-2 ring-offset-white dark:ring-[#60A5FA] dark:ring-offset-[#14171E]'
          : selected
            ? 'ring-2 ring-[#2563EB]/45 ring-offset-2 ring-offset-white dark:ring-[#60A5FA]/45 dark:ring-offset-[#14171E]'
            : ''
      }`}
    >
      <div className="relative overflow-hidden rounded-xl">
        <div className="flex flex-col gap-1.5">
          {rows.map((row, rowIdx) => {
            const isSingleRow = row.length === 1;
            const isUncroppedSingle = isSingleImage && isSingleRow;
            return (
              <div key={rowIdx} className="flex w-full items-stretch gap-1.5">
                {row.map(({ img, index }) => {
                  const resolvedSrc = imageAdapter.resolveSrc(img.src);
                  const ratio = Math.max(
                    0.45,
                    Math.min(3.2, img.aspectRatio || 1.5)
                  );
                  const isFailed = Boolean(failedIds[img.id]);
                  const isEditingMeta = editingMetaIdx === index;
                  const hasCaption = Boolean((img.caption ?? '').trim());
                  const hasAlt = Boolean((img.alt ?? '').trim());
                  const hasVisibleInlineCaption = isSingleImage && hasCaption;
                  const effectiveAlt = getEffectiveImageAlt(
                    img,
                    hasVisibleInlineCaption
                  );

                  const metaButtonLabel = isSingleImage
                    ? hasCaption
                      ? 'Caption ✓'
                      : hasAlt
                        ? 'Alt ✓'
                        : '+ Caption'
                    : hasCaption
                      ? 'Caption'
                      : hasAlt
                        ? 'Alt ✓'
                        : '+ Caption';

                  return (
                    <div
                      key={img.id}
                      draggable={images.length > 1 && !isEditingMeta}
                      onDragStart={(e) => {
                        if (images.length <= 1 || isEditingMeta) return;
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
                        isUncroppedSingle
                          ? undefined
                          : isSingleRow
                            ? { flex: '1 1 100%' }
                            : {
                                flex: `${ratio} 1 0%`,
                                aspectRatio: `${ratio}`,
                              }
                      }
                      className={`group/tile relative overflow-hidden rounded-md transition-all duration-150 ${
                        isUncroppedSingle
                          ? isFailed
                            ? 'w-full bg-[#EEF1F6] dark:bg-[#1D222D]'
                            : 'mx-auto w-fit max-w-full'
                          : `bg-[#EEF1F6] dark:bg-[#1D222D] ${isSingleRow ? 'max-h-[420px]' : ''}`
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
                          effectiveAlt
                            ? `View full size: ${effectiveAlt}`
                            : hasCaption
                              ? `View full size: ${img.caption}`
                              : `View image ${index + 1} of ${images.length} full size`
                        }
                        onClick={() => {
                          if (!isFailed) {
                            options.onOpenLightbox?.(
                              images,
                              index,
                              handleUpdateImageMeta
                            );
                          }
                        }}
                        className="block h-full w-full cursor-zoom-in text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#2563EB]"
                      >
                        {isFailed ? (
                          <div className="flex h-full min-h-[140px] w-full flex-col items-center justify-center gap-2 px-4 py-6 text-center text-[#6B7280] dark:text-[#8E98AB]">
                            <ImageOff className="h-5 w-5 opacity-70" />
                            <span className="max-w-[200px] truncate text-xs font-medium">
                              {effectiveAlt || 'Image unavailable'}
                            </span>
                          </div>
                        ) : (
                          <img
                            src={resolvedSrc}
                            alt={effectiveAlt}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onLoad={(e) => handleImageLoad(index, e)}
                            onError={() =>
                              setFailedIds((prev) => ({
                                ...prev,
                                [img.id]: true,
                              }))
                            }
                            className={`block transition-transform duration-200 group-hover/tile:scale-[1.012] ${
                              isUncroppedSingle
                                ? 'max-h-[540px] w-auto max-w-full rounded-md object-contain'
                                : isSingleRow
                                  ? 'max-h-[420px] h-auto w-full object-cover'
                                  : 'h-full w-full object-cover'
                            }`}
                          />
                        )}
                      </button>

                      {!isEditingMeta && (
                        <div
                          data-folio-gallery-control="true"
                          className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition-opacity duration-150 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100"
                        >
                          {images.length > 1 && index > 0 && (
                            <button
                              type="button"
                              aria-label={`Move ${effectiveAlt || 'image'} earlier in collage`}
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
                              aria-label={`Move ${effectiveAlt || 'image'} later in collage`}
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
                            aria-label={`Remove ${effectiveAlt || 'image'}`}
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
                          hasCaption
                            ? `View or edit caption and alt text (caption: ${img.caption})`
                            : hasAlt
                              ? `Add caption or edit alt text (alt: ${img.alt})`
                              : 'Add caption or alt text'
                        }
                        title={
                          hasCaption
                            ? `${img.caption} — click to view or edit`
                            : 'Add caption or alt text'
                        }
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => openInlineMetaEditor(index, e)}
                        className={`absolute bottom-2 left-2 flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium whitespace-nowrap text-white backdrop-blur-xs transition-opacity duration-150 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-white ${
                          isEditingMeta
                            ? 'bg-[#2563EB] opacity-100'
                            : !isSingleImage && hasCaption
                              ? 'bg-[#0E1015]/76 opacity-85 hover:bg-[#0E1015]/95 hover:opacity-100'
                              : 'bg-[#0E1015]/72 opacity-0 hover:bg-[#0E1015]/92 group-hover/tile:opacity-100 group-focus-within/tile:opacity-100'
                        }`}
                      >
                        {!isSingleImage && hasCaption && (
                          <Captions className="h-3 w-3 shrink-0" aria-hidden="true" />
                        )}
                        <span>{metaButtonLabel}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        {editingMetaIdx === null && !editingCollageCaption && (
          <div
            data-folio-gallery-control="true"
            className="absolute right-2.5 bottom-2.5 flex items-center gap-1.5 opacity-0 transition-opacity duration-150 group-hover/gallery:opacity-100 group-focus-within/gallery:opacity-100"
          >
            {!isSingleImage && (
              <button
                type="button"
                onMouseDown={(e) => e.stopPropagation()}
                onClick={openCollageCaptionEditor}
                title={
                  visibleCollageCaption
                    ? 'Edit collage caption'
                    : 'Add a caption below this collage'
                }
                className="flex items-center gap-1 rounded-lg bg-[#0E1015]/75 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white backdrop-blur-sm transition-colors hover:bg-[#0E1015]/92 focus-visible:outline-2 focus-visible:outline-white"
              >
                <Captions className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{visibleCollageCaption ? 'Collage caption' : '+ Collage caption'}</span>
              </button>
            )}
            <button
              type="button"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                fileInputRef.current?.click();
              }}
              title="Add more images to this collage"
              className="flex items-center gap-1 rounded-lg bg-[#0E1015]/75 px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-white backdrop-blur-sm transition-colors hover:bg-[#0E1015]/92 focus-visible:outline-2 focus-visible:outline-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add images</span>
            </button>
          </div>
        )}
      </div>

      {/* Visible caption below a single image (or optional shared caption below a collage) */}
      {isSingleImage && singleCaption && editingMetaIdx === null && (
        <figcaption className="mt-2 text-center">
          <button
            type="button"
            data-folio-gallery-control="true"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => openInlineMetaEditor(0, e)}
            title="Click to edit caption or alt text"
            className="inline-block max-w-prose rounded px-1.5 py-0.5 text-[13px] leading-snug text-[#5A6270] transition-colors hover:bg-[#F3F5F8] hover:text-[#181B22] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA5B8] dark:hover:bg-[#1E232E] dark:hover:text-[#E7EAF0]"
          >
            {singleCaption}
          </button>
        </figcaption>
      )}

      {!isSingleImage && visibleCollageCaption && !editingCollageCaption && editingMetaIdx === null && (
        <figcaption className="mt-2 text-center">
          <button
            type="button"
            data-folio-gallery-control="true"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={openCollageCaptionEditor}
            title="Click to edit collage caption"
            className="inline-block max-w-prose rounded px-1.5 py-0.5 text-[13px] leading-snug text-[#5A6270] transition-colors hover:bg-[#F3F5F8] hover:text-[#181B22] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#9CA5B8] dark:hover:bg-[#1E232E] dark:hover:text-[#E7EAF0]"
          >
            {visibleCollageCaption}
          </button>
        </figcaption>
      )}

      {/* Docked inline metadata editor for per-image Caption + Alt text */}
      {editingMetaIdx !== null && images[editingMetaIdx] && (
        <form
          data-folio-alt-editor="true"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitInlineMeta(editingMetaIdx);
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="mt-2 space-y-2 rounded-lg border border-[#DCE1EB] bg-[#F7F8FA] p-2.5 dark:border-[#2A303D] dark:bg-[#1B202B]"
        >
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={`inline-caption-input-${images[editingMetaIdx].id}`}
              className="w-20 shrink-0 whitespace-nowrap text-xs font-medium text-[#4B5563] dark:text-[#A4AEBF]"
            >
              {images.length > 1
                ? `Img ${editingMetaIdx + 1} caption`
                : 'Caption'}
            </label>
            <input
              ref={captionInputRef}
              id={`inline-caption-input-${images[editingMetaIdx].id}`}
              type="text"
              value={captionDraft}
              onChange={(e) => setCaptionDraft(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingMetaIdx(null);
                }
              }}
              placeholder={
                isSingleImage
                  ? 'Visible caption shown below this image…'
                  : 'Caption shown when opened (kept hidden on collage grid)…'
              }
              className="min-w-0 flex-1 select-text cursor-text rounded-md border border-[#DCE1EB] bg-white px-2.5 py-1.5 text-xs text-[#181B22] placeholder-[#8A93A4] focus:border-[#2563EB] focus:outline-none dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#E7EAF0] dark:placeholder-[#6C778C] dark:focus:border-[#60A5FA]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={`inline-alt-input-${images[editingMetaIdx].id}`}
              className="w-20 shrink-0 whitespace-nowrap text-xs font-medium text-[#4B5563] dark:text-[#A4AEBF]"
            >
              Alt text
            </label>
            <input
              id={`inline-alt-input-${images[editingMetaIdx].id}`}
              type="text"
              aria-label="Image alternative text description"
              value={altDraft}
              onChange={(e) => setAltDraft(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditingMetaIdx(null);
                }
              }}
              placeholder="Screen-reader description (leave blank to avoid repeating a visible caption)…"
              className="min-w-0 flex-1 select-text cursor-text rounded-md border border-[#DCE1EB] bg-white px-2.5 py-1.5 text-xs text-[#181B22] placeholder-[#8A93A4] focus:border-[#2563EB] focus:outline-none dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#E7EAF0] dark:placeholder-[#6C778C] dark:focus:border-[#60A5FA]"
            />
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="submit"
                aria-label="Save caption and alt text"
                className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#2563EB] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Save</span>
              </button>
              <button
                type="button"
                aria-label="Cancel editing metadata"
                onClick={() => setEditingMetaIdx(null)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCE1EB] bg-white text-[#4B5563] transition-colors hover:bg-[#EEF1F6] dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#A4AEBF] dark:hover:bg-[#232936]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Docked inline editor for optional shared collage caption */}
      {editingCollageCaption && !isSingleImage && (
        <form
          data-folio-alt-editor="true"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            commitCollageCaption();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="mt-2 flex items-center gap-2 rounded-lg border border-[#DCE1EB] bg-[#F7F8FA] px-2.5 py-2 dark:border-[#2A303D] dark:bg-[#1B202B]"
        >
          <label
            htmlFor="inline-collage-caption-input"
            className="shrink-0 whitespace-nowrap text-xs font-medium text-[#4B5563] dark:text-[#A4AEBF]"
          >
            Collage caption
          </label>
          <input
            ref={collageCaptionInputRef}
            id="inline-collage-caption-input"
            type="text"
            value={collageCaptionDraft}
            onChange={(e) => setCollageCaptionDraft(e.target.value)}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                setEditingCollageCaption(false);
              }
            }}
            placeholder="Optional caption shown beneath the entire collage…"
            className="min-w-0 flex-1 select-text cursor-text rounded-md border border-[#DCE1EB] bg-white px-2.5 py-1.5 text-xs text-[#181B22] placeholder-[#8A93A4] focus:border-[#2563EB] focus:outline-none dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#E7EAF0] dark:placeholder-[#6C778C] dark:focus:border-[#60A5FA]"
          />
          <button
            type="submit"
            className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#2563EB] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
          <button
            type="button"
            aria-label="Cancel editing collage caption"
            onClick={() => setEditingCollageCaption(false)}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#DCE1EB] bg-white text-[#4B5563] transition-colors hover:bg-[#EEF1F6] dark:border-[#2F3748] dark:bg-[#14171E] dark:text-[#A4AEBF] dark:hover:bg-[#232936]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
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
