import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { Copy } from 'lucide-react';
import {
  BidiDirection,
  bidiPluginKey,
  type TextDirectionMode,
} from '../editor/bidiDirection';
import { type GalleryImage, ImageGallery } from '../editor/imageGallery';
import { KeyboardBlockMove } from '../editor/keyboardBlockMove';
import { markdownToHtml, prosemirrorToMarkdown } from '../editor/markdown';
import { MarkdownLinkInputRule } from '../editor/markdownLinkRule';
import { sanitizeLinkUrl } from '../editor/sanitize';
import { SmartInlineDrop } from '../editor/smartInlineDrop';
import {
  type ToolbarPreferences,
  getDefaultToolbarPreferences,
} from '../editor/toolbarConfig';
import { t } from '../i18n/messages';
import { EditorToolbar, type ViewMode } from './EditorToolbar';
import { ImageLightbox } from './ImageLightbox';
import { InsertImageModal } from './InsertImageModal';
import { LinkModal } from './LinkModal';
import { WysiwygSurface } from './WysiwygSurface';

export interface FolioEditorProps {
  /** Controlled Markdown content (clean CommonMark + GFM) */
  value: string;
  /** Fired whenever the user edits the document */
  onChange: (markdown: string) => void;
  /** Unique identifier of the active note/task so switching notes resets editor state cleanly */
  documentKey?: string;
  /** Optional toolbar visibility preferences */
  toolbarPrefs?: ToolbarPreferences;
  /** Optional callback to open toolbar customization UI */
  onOpenCustomizeToolbar?: () => void;
  /** Optional callback for accessible status feedback messages */
  onFeedback?: (message: string) => void;
  /** Optional placeholder shown on empty notes */
  placeholder?: string;
  /** Compact embedded mode for dropping Folio inside another app (e.g. a task detail panel) */
  embedded?: boolean;
  /** Optional imperative ref populated with a focus() helper for Skip-to-editor or shortcuts */
  focusRef?: React.MutableRefObject<(() => void) | null>;
}

/**
 * Self-contained, embeddable Folio writing component.
 * Accepts controlled Markdown (`value` / `onChange`) and encapsulates rich-text
 * editing, drag-and-drop reordering, auto-layout image collages, RTL/BiDi,
 * and optional raw Markdown editing.
 */
export const FolioEditor: React.FC<FolioEditorProps> = ({
  value,
  onChange,
  documentKey = 'default',
  toolbarPrefs: externalToolbarPrefs,
  onOpenCustomizeToolbar,
  onFeedback,
  placeholder = 'Start writing, paste an image, or type # for a heading, - for a list…',
  embedded = false,
  focusRef,
}) => {
  const toolbarPrefs = useMemo(
    () => externalToolbarPrefs ?? getDefaultToolbarPreferences(),
    [externalToolbarPrefs]
  );

  const [viewMode, setViewMode] = useState<ViewMode>('write');
  const [textDirection, setTextDirection] = useState<TextDirectionMode>('auto');
  const [smartSpacing, setSmartSpacing] = useState(true);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{
    images: GalleryImage[];
    index: number;
    onUpdateAlt: (imgIndex: number, nextAlt: string) => void;
  } | null>(null);

  const markdownTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const smartSpacingRef = useRef(smartSpacing);
  smartSpacingRef.current = smartSpacing;

  const textDirectionRef = useRef(textDirection);
  textDirectionRef.current = textDirection;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onFeedbackRef = useRef(onFeedback);
  onFeedbackRef.current = onFeedback;

  const syncingExternalRef = useRef(false);
  const lastEmittedValueRef = useRef(value);
  const lastDocKeyRef = useRef(documentKey);

  const notify = useCallback((message: string) => {
    onFeedbackRef.current?.(message);
  }, []);

  const initialHtml = useMemo(() => markdownToHtml(value), []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
        underline: false,
        dropcursor: {
          width: 2.5,
          color: '#2563EB',
        },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        isAllowedUri: (url) => sanitizeLinkUrl(url) !== null,
        HTMLAttributes: {
          rel: 'noopener noreferrer nofollow',
          target: '_blank',
        },
      }),
      TaskList,
      TaskItem.configure({
        nested: true,
      }),
      Placeholder.configure({
        placeholder,
      }),
      ImageGallery.configure({
        onOpenLightbox: (images, index, onUpdateAlt) =>
          setLightbox({ images, index, onUpdateAlt }),
        onImageFeedback: notify,
      }),
      BidiDirection.configure({
        getDirectionMode: () => textDirectionRef.current,
      }),
      KeyboardBlockMove.configure({
        onMoveFeedback: notify,
      }),
      MarkdownLinkInputRule,
      SmartInlineDrop.configure({
        isSmartSpacingEnabled: () => smartSpacingRef.current,
        onSmartDropFeedback: notify,
      }),
    ],
    content: initialHtml,
    shouldRerenderOnTransaction: true,
    editorProps: {
      attributes: {
        class: 'folio-editor',
        spellcheck: 'true',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Document editor',
      },
    },
    onUpdate: ({ editor: ed }) => {
      if (syncingExternalRef.current) return;
      const nextMd = prosemirrorToMarkdown(ed.state.doc, 'asset-ref');
      lastEmittedValueRef.current = nextMd;
      onChangeRef.current(nextMd);
    },
  });

  // Keep Tiptap synced when switching notes (`documentKey`) or loading external Markdown
  useEffect(() => {
    if (!editor) return;
    const keyChanged = documentKey !== lastDocKeyRef.current;
    const externalValueChanged = value !== lastEmittedValueRef.current;

    if (keyChanged || (externalValueChanged && viewMode !== 'markdown')) {
      lastDocKeyRef.current = documentKey;
      lastEmittedValueRef.current = value;
      syncingExternalRef.current = true;
      editor.commands.setContent(markdownToHtml(value), { emitUpdate: false });
      syncingExternalRef.current = false;
      if (keyChanged && viewMode === 'markdown') {
        setViewMode('write');
      }
    }
  }, [documentKey, editor, value, viewMode]);

  // Expose imperative focus handler for Skip-to-editor or parent host apps
  useEffect(() => {
    if (!focusRef) return;
    focusRef.current = () => {
      if (viewMode === 'markdown') {
        markdownTextareaRef.current?.focus();
      } else {
        editor?.commands.focus();
      }
    };
    return () => {
      focusRef.current = null;
    };
  }, [editor, focusRef, viewMode]);

  // Global keyboard shortcut for Ctrl/Cmd+K to insert/edit link
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        if (viewMode !== 'markdown' && editor && editor.isFocused) {
          e.preventDefault();
          setLinkModalOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editor, viewMode]);

  const handleToggleMarkdownView = useCallback(() => {
    if (viewMode === 'markdown') {
      if (editor) {
        syncingExternalRef.current = true;
        editor.commands.setContent(markdownToHtml(value), { emitUpdate: false });
        syncingExternalRef.current = false;
        lastEmittedValueRef.current = value;
      }
      setViewMode('write');
    } else {
      if (editor) {
        const freshMd = prosemirrorToMarkdown(editor.state.doc, 'asset-ref');
        if (freshMd !== value) {
          lastEmittedValueRef.current = freshMd;
          onChange(freshMd);
        }
      }
      setViewMode('markdown');
    }
  }, [editor, onChange, value, viewMode]);

  const handleTextDirectionChange = useCallback(
    (nextDir: TextDirectionMode) => {
      setTextDirection(nextDir);
      textDirectionRef.current = nextDir;
      if (editor) {
        editor.view.dispatch(editor.state.tr.setMeta(bidiPluginKey, nextDir));
      }
      notify(
        nextDir === 'auto'
          ? 'Text direction: Auto (detects RTL/LTR per paragraph)'
          : nextDir === 'rtl'
            ? 'Text direction: Right to left (RTL)'
            : 'Text direction: Left to right (LTR)'
      );
    },
    [editor, notify]
  );

  const handleCopyMarkdown = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(value);
      notify('Copied Markdown to clipboard');
    } catch {
      notify('Could not access clipboard');
    }
  }, [notify, value]);

  const handleLinkSubmit = (url: string, label?: string) => {
    if (!editor) return;
    const safeUrl = sanitizeLinkUrl(url);
    if (!safeUrl) {
      notify('Unsupported link URL');
      return;
    }

    const { empty } = editor.state.selection;
    if (empty && !editor.isActive('link')) {
      const text = label || safeUrl;
      editor
        .chain()
        .focus()
        .insertContent({
          type: 'text',
          text,
          marks: [{ type: 'link', attrs: { href: safeUrl } }],
        })
        .run();
    } else {
      editor
        .chain()
        .focus()
        .extendMarkRange('link')
        .setLink({ href: safeUrl })
        .run();
    }
    setLinkModalOpen(false);
  };

  const handleLinkRemove = () => {
    editor?.chain().focus().extendMarkRange('link').unsetLink().run();
    setLinkModalOpen(false);
  };

  const handleInsertImages = (images: GalleryImage[]) => {
    if (!editor || images.length === 0) return;
    editor.chain().focus().insertImages(images).run();
    notify(
      images.length === 1 ? 'Inserted image' : `Added ${images.length} images`
    );
  };

  const surface =
    viewMode === 'write' ? (
      editor && (
        <WysiwygSurface
          editor={editor}
          toolbarPrefs={toolbarPrefs}
          onOpenLinkModal={() => setLinkModalOpen(true)}
          onBlockFeedback={notify}
        />
      )
    ) : (
      <div className="flex flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-[#EEF0F5] px-6 py-2.5 text-xs font-medium text-[#6B7280] dark:border-[#202531] dark:text-[#8E98AB]">
          <span>{t('toolbar.markdownSource')}</span>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#4B5563] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#A4AEBF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{t('toolbar.copyMarkdown')}</span>
          </button>
        </div>
        <textarea
          ref={markdownTextareaRef}
          aria-label="Markdown source editor"
          dir={textDirection}
          value={value}
          onChange={(e) => {
            const next = e.target.value;
            lastEmittedValueRef.current = next;
            onChange(next);
          }}
          spellCheck={false}
          className="folio-bidi-plaintext min-h-[560px] w-full flex-1 resize-none bg-transparent px-6 py-7 font-mono text-[13.5px] leading-relaxed break-all text-[#1F2430] focus:outline-none dark:text-[#D9E0EC]"
        />
      </div>
    );

  return (
    <div className={embedded ? 'folio-sheet flex flex-col overflow-hidden rounded-xl border' : 'flex flex-1 flex-col'}>
      <EditorToolbar
        editor={editor}
        viewMode={viewMode}
        onToggleMarkdownView={handleToggleMarkdownView}
        textDirection={textDirection}
        onChangeTextDirection={handleTextDirectionChange}
        smartSpacing={smartSpacing}
        onToggleSmartSpacing={() => {
          setSmartSpacing((s) => {
            const next = !s;
            notify(
              next
                ? 'Smart inline spacing enabled'
                : 'Smart inline spacing disabled'
            );
            return next;
          });
        }}
        toolbarPrefs={toolbarPrefs}
        onOpenCustomizeToolbar={onOpenCustomizeToolbar}
        onOpenLinkModal={() => setLinkModalOpen(true)}
        onOpenImageModal={() => setImageModalOpen(true)}
        embedded={embedded}
      />

      {embedded ? (
        <div className="flex-1">{surface}</div>
      ) : (
        <main
          id="folio-editor-region"
          className="flex-1 px-4 py-6 sm:px-6 sm:py-8"
        >
          <div className="folio-measure-wrap mx-auto">
            <div className="folio-sheet rounded-2xl border">{surface}</div>
          </div>
        </main>
      )}

      <LinkModal
        open={linkModalOpen}
        initialUrl={editor?.getAttributes('link').href ?? ''}
        hasSelection={Boolean(editor && !editor.state.selection.empty)}
        onClose={() => setLinkModalOpen(false)}
        onSubmit={handleLinkSubmit}
        onRemove={handleLinkRemove}
      />

      <InsertImageModal
        open={imageModalOpen}
        onClose={() => setImageModalOpen(false)}
        onInsert={handleInsertImages}
      />

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onChangeIndex={(nextIndex) =>
            setLightbox((prev) => (prev ? { ...prev, index: nextIndex } : null))
          }
          onUpdateAlt={(imgIndex, nextAlt) => {
            lightbox.onUpdateAlt(imgIndex, nextAlt);
            setLightbox((prev) => {
              if (!prev) return null;
              return {
                ...prev,
                images: prev.images.map((item, idx) =>
                  idx === imgIndex ? { ...item, alt: nextAlt.trim() } : item
                ),
              };
            });
          }}
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
};
