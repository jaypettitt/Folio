import { mergeAttributes, Node } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { EditorView } from '@tiptap/pm/view';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { ImageGalleryView } from './components/ImageGalleryView';
import { type ImageStorageAdapter, defaultImageAdapter } from './imageStore';
import { isAllowedRasterImageFile } from './sanitize';

export interface GalleryImage {
  id: string;
  src: string;
  alt: string;
  aspectRatio: number;
}

export interface ImageGalleryOptions {
  /** Getter returning the active image storage adapter (defaults to Folio's built-in local store). */
  getImageAdapter: () => ImageStorageAdapter;
  onOpenLightbox?: (
    images: GalleryImage[],
    index: number,
    onUpdateAlt: (imgIndex: number, nextAlt: string) => void
  ) => void;
  onImageFeedback?: (message: string) => void;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageGallery: {
      insertImages: (images: GalleryImage[]) => ReturnType;
    };
  }
}

export function makeImageId(): string {
  return `img_${Math.random().toString(36).slice(2, 9)}`;
}

export const ImageGallery = Node.create<ImageGalleryOptions>({
  name: 'imageGallery',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: false,

  addOptions() {
    return {
      getImageAdapter: () => defaultImageAdapter,
      onOpenLightbox: undefined,
      onImageFeedback: undefined,
    };
  },

  addAttributes() {
    return {
      images: {
        default: [] as GalleryImage[],
        parseHTML: (element: HTMLElement) => {
          const raw = element.getAttribute('data-images');
          if (!raw) return [];
          try {
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
          } catch {
            return [];
          }
        },
        renderHTML: (attributes: { images: GalleryImage[] }) => {
          return {
            'data-images': JSON.stringify(attributes.images ?? []),
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: 'div[data-type="image-gallery"]',
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'image-gallery' }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageGalleryView, {
      stopEvent: ({ event }) => {
        const target = event.target as HTMLElement | null;
        if (!target) return false;
        if (target.closest('input, textarea, [data-folio-alt-editor]')) {
          return true;
        }
        if (
          target.closest('[data-folio-gallery-control]') &&
          (event.type === 'mousedown' ||
            event.type === 'pointerdown' ||
            event.type === 'click' ||
            event.type === 'keydown' ||
            event.type === 'keyup')
        ) {
          return true;
        }
        return false;
      },
    });
  },

  addCommands() {
    return {
      insertImages:
        (newImages: GalleryImage[]) =>
        ({ state, dispatch }) => {
          if (!newImages.length) return false;
          const { selection, doc, schema } = state;
          const galleryType = schema.nodes.imageGallery;
          if (!galleryType) return false;

          const tr = state.tr;

          // Case 1: Selection is directly on an existing imageGallery -> append to it
          const nodeAtFrom = doc.nodeAt(selection.from);
          if (nodeAtFrom && nodeAtFrom.type.name === 'imageGallery') {
            const existing = (nodeAtFrom.attrs.images as GalleryImage[]) ?? [];
            tr.setNodeMarkup(selection.from, undefined, {
              ...nodeAtFrom.attrs,
              images: [...existing, ...newImages],
            });
            dispatch?.(tr);
            return true;
          }

          // Case 2: Cursor is in an empty top-level paragraph right after an imageGallery -> merge into it
          const $from = selection.$from;
          if ($from.depth === 1) {
            const parent = $from.parent;
            const indexInDoc = $from.index(0);
            const prevNode = indexInDoc > 0 ? doc.child(indexInDoc - 1) : null;
            if (
              parent.type.name === 'paragraph' &&
              parent.content.size === 0 &&
              prevNode &&
              prevNode.type.name === 'imageGallery'
            ) {
              const prevPos = $from.before(1) - prevNode.nodeSize;
              const existing = (prevNode.attrs.images as GalleryImage[]) ?? [];
              tr.setNodeMarkup(prevPos, undefined, {
                ...prevNode.attrs,
                images: [...existing, ...newImages],
              });
              dispatch?.(tr);
              return true;
            }
          }

          // Case 3: Insert a brand new gallery block at the cursor's top-level boundary
          const galleryNode = galleryType.create({ images: newImages });
          let insertPos =
            $from.depth >= 1
              ? $from.after(1)
              : Math.min(selection.to, doc.content.size);

          if (
            $from.depth === 1 &&
            $from.parent.type.name === 'paragraph' &&
            $from.parent.content.size === 0
          ) {
            const paraStart = $from.before(1);
            const paraEnd = $from.after(1);
            tr.replaceWith(paraStart, paraEnd, galleryNode);
            insertPos = paraStart + galleryNode.nodeSize;
          } else {
            tr.insert(insertPos, galleryNode);
            insertPos += galleryNode.nodeSize;
          }

          if (insertPos >= tr.doc.content.size) {
            const trailingPara = schema.nodes.paragraph.create();
            tr.insert(insertPos, trailingPara);
            tr.setSelection(TextSelection.create(tr.doc, insertPos + 1));
          } else {
            try {
              tr.setSelection(TextSelection.near(tr.doc.resolve(insertPos)));
            } catch {
              // Keep safe selection
            }
          }

          tr.scrollIntoView();
          dispatch?.(tr);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    const options = this.options;

    const handleImageFiles = async (
      files: File[],
      targetGalleryPos?: number,
      dropPos?: number
    ) => {
      const imageFiles = files.filter(isAllowedRasterImageFile);
      if (imageFiles.length === 0) {
        if (files.some((f) => f.type.startsWith('image/'))) {
          options.onImageFeedback?.(
            'Only PNG, JPEG, WebP, GIF, and AVIF images are supported'
          );
        }
        return;
      }

      const adapter = options.getImageAdapter?.() ?? defaultImageAdapter;
      const uploaded: GalleryImage[] = [];
      for (const file of imageFiles) {
        const res = await adapter.uploadFile(file);
        uploaded.push({
          id: makeImageId(),
          src: res.assetPath,
          alt: res.alt,
          aspectRatio: res.aspectRatio,
        });
      }

      if (uploaded.length === 0) return;

      if (targetGalleryPos !== undefined) {
        const targetNode = editor.state.doc.nodeAt(targetGalleryPos);
        if (targetNode && targetNode.type.name === 'imageGallery') {
          const existing = (targetNode.attrs.images as GalleryImage[]) ?? [];
          const tr = editor.state.tr.setNodeMarkup(targetGalleryPos, undefined, {
            ...targetNode.attrs,
            images: [...existing, ...uploaded],
          });
          editor.view.dispatch(tr);
          options.onImageFeedback?.(
            uploaded.length === 1
              ? 'Added image to mood board'
              : `Added ${uploaded.length} images to mood board`
          );
          return;
        }
      }

      if (dropPos !== undefined) {
        try {
          const clamped = Math.max(
            0,
            Math.min(dropPos, editor.state.doc.content.size)
          );
          const tr = editor.state.tr.setSelection(
            TextSelection.near(editor.state.doc.resolve(clamped))
          );
          editor.view.dispatch(tr);
        } catch {
          // Insert at current selection as fallback
        }
      }

      editor.commands.insertImages(uploaded);
      options.onImageFeedback?.(
        uploaded.length === 1
          ? 'Pasted image'
          : `Added ${uploaded.length} images`
      );
    };

    return [
      new Plugin({
        key: new PluginKey('imageGalleryClipboardAndDrop'),
        props: {
          handlePaste(_view: EditorView, event: ClipboardEvent) {
            const clipboard = event.clipboardData;
            if (!clipboard) return false;

            const files: File[] = [];
            for (const item of Array.from(clipboard.items)) {
              if (item.kind === 'file' && item.type.startsWith('image/')) {
                const f = item.getAsFile();
                if (f) files.push(f);
              }
            }

            if (files.length === 0) return false;

            event.preventDefault();
            void handleImageFiles(files);
            return true;
          },

          handleDrop(view: EditorView, event: DragEvent) {
            const dt = event.dataTransfer;
            if (!dt || !dt.files || dt.files.length === 0) return false;

            const imageFiles = Array.from(dt.files).filter(
              isAllowedRasterImageFile
            );
            if (imageFiles.length === 0) return false;

            event.preventDefault();

            const coords = view.posAtCoords({
              left: event.clientX,
              top: event.clientY,
            });

            let targetGalleryPos: number | undefined;
            if (coords) {
              const maybeNode = view.state.doc.nodeAt(coords.pos);
              if (maybeNode?.type.name === 'imageGallery') {
                targetGalleryPos = coords.pos;
              } else if (coords.inside >= 0) {
                const insideNode = view.state.doc.nodeAt(coords.inside);
                if (insideNode?.type.name === 'imageGallery') {
                  targetGalleryPos = coords.inside;
                }
              }
            }

            void handleImageFiles(imageFiles, targetGalleryPos, coords?.pos);
            return true;
          },
        },
      }),
    ];
  },
});
