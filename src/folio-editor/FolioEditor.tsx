import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Extensions, JSONContent } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Underline from '@tiptap/extension-underline';
import { type Editor, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Copy } from 'lucide-react';
import {
  BidiDirection,
  bidiPluginKey,
  type TextDirectionMode,
} from './bidiDirection';
import type { FlatIndentConfig } from './blockDrag';
import { EditorToolbar, type ViewMode } from './components/EditorToolbar';
import { ImageLightbox } from './components/ImageLightbox';
import { InsertImageModal } from './components/InsertImageModal';
import { LinkModal } from './components/LinkModal';
import {
  type EditorOverlayContext,
  WysiwygSurface,
} from './components/WysiwygSurface';
import { FancyOrderedList } from './fancyOrderedList';
import { tEditor } from './i18n';
import { type GalleryImage, ImageGallery } from './imageGallery';
import { type ImageStorageAdapter, defaultImageAdapter } from './imageStore';
import { KeyboardBlockMove } from './keyboardBlockMove';
import { markdownToHtml, prosemirrorToMarkdown } from './markdown';
import { MarkdownLinkInputRule } from './markdownLinkRule';
import { sanitizeLinkUrl } from './sanitize';
import { SmartInlineDrop } from './smartInlineDrop';
import {
  type ToolbarPreferences,
  getDefaultToolbarPreferences,
} from './toolbarConfig';

export interface FolioEditorProps {
  /** Controlled Markdown content (clean CommonMark + GFM). Omit when using JSON mode (`jsonValue` / `onJsonChange`). */
  value?: string;
  /** Fired whenever the user edits the document in Markdown mode (or if also provided in JSON mode). */
  onChange?: (markdown: string) => void;
  /** Controlled ProseMirror / Tiptap JSON content for structured-content hosts (preserves custom node IDs & metadata). */
  jsonValue?: JSONContent;
  /** Fired whenever the user edits the document in structured ProseMirror JSON mode. */
  onJsonChange?: (doc: JSONContent) => void;
  /** Unique identifier of the active note/task so switching documents resets editor state cleanly. */
  documentKey?: string;
  /** Additional Tiptap extensions (custom nodes, marks, plugins) registered alongside Folio's built-in extensions. */
  extraExtensions?: Extensions;
  /** When true, omits Folio's built-in TaskList/TaskItem extensions and task button so the host can supply its own task nodes. */
  disableBuiltInTaskList?: boolean;
  /** Extra toolbar actions/controls rendered inside the editor toolbar. */
  extraToolbarActions?:
    | React.ReactNode
    | ((editor: Editor | null) => React.ReactNode);
  /** Optional render prop for host overlays inside the editor surface (e.g. slash command menus, task inspectors). */
  renderOverlay?: (context: EditorOverlayContext) => React.ReactNode;
  /** Optional pluggable image storage adapter (defaults to Folio's built-in local asset store). */
  imageAdapter?: ImageStorageAdapter;
  /** Optional schema-agnostic configuration enabling flat indented subtree drag-and-drop and keyboard reordering. */
  flatIndent?: FlatIndentConfig;
  /** Optional callback invoked when the underlying Tiptap Editor instance becomes available or unmounts. */
  onEditorReady?: (editor: Editor | null) => void;
  /** Optional toolbar visibility preferences. */
  toolbarPrefs?: ToolbarPreferences;
  /** Override whether the Markdown source toggle is shown (defaults to true in Markdown mode, false in JSON mode). */
  showMarkdownToggle?: boolean;
  /** Optional callback to open toolbar customization UI. */
  onOpenCustomizeToolbar?: () => void;
  /** Optional callback for accessible status feedback messages. */
  onFeedback?: (message: string) => void;
  /** Optional placeholder shown on empty documents. */
  placeholder?: string;
  /** Compact embedded mode for dropping Folio inside another app (e.g. a task detail panel). */
  embedded?: boolean;
  /** Optional imperative ref populated with a focus() helper for Skip-to-editor or shortcuts. */
  focusRef?: React.MutableRefObject<(() => void) | null>;
}

const EMPTY_DOC_JSON: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph' }],
};

/**
 * Self-contained, embeddable Folio rich-text editor component.
 * Supports either Markdown (`value` / `onChange`) or structured ProseMirror JSON
 * (`jsonValue` / `onJsonChange`), pluggable image storage, custom Tiptap extensions,
 * toolbar/overlay slots, RTL/BiDi, and schema-agnostic flat indented block dragging.
 */
export const FolioEditor: React.FC<FolioEditorProps> = ({
  value = '',
  onChange,
  jsonValue,
  onJsonChange,
  documentKey = 'default',
  extraExtensions,
  disableBuiltInTaskList = false,
  extraToolbarActions,
  renderOverlay,
  imageAdapter = defaultImageAdapter,
  flatIndent,
  onEditorReady,
  toolbarPrefs: externalToolbarPrefs,
  showMarkdownToggle,
  onOpenCustomizeToolbar,
  onFeedback,
  placeholder = 'Start writing, paste an image, or type # for a heading, - for a list…',
  embedded = false,
  focusRef,
}) => {
  const isJsonMode = jsonValue !== undefined || onJsonChange !== undefined;
  const allowMarkdownToggle = showMarkdownToggle ?? !isJsonMode;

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

  const imageAdapterRef = useRef(imageAdapter);
  imageAdapterRef.current = imageAdapter;

  const flatIndentRef = useRef(flatIndent);
  flatIndentRef.current = flatIndent;

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const onJsonChangeRef = useRef(onJsonChange);
  onJsonChangeRef.current = onJsonChange;

  const onFeedbackRef = useRef(onFeedback);
  onFeedbackRef.current = onFeedback;

  const syncingExternalRef = useRef(false);
  const lastEmittedValueRef = useRef(value);
  const lastEmittedJsonRef = useRef<JSONContent | undefined>(jsonValue);
  const lastEmittedJsonHashRef = useRef<string | null>(null);
  const lastDocKeyRef = useRef(documentKey);

  const notify = useCallback((message: string) => {
    onFeedbackRef.current?.(message);
  }, []);

  const initialContent = useMemo(
    () =>
      isJsonMode
        ? (jsonValue ?? EMPTY_DOC_JSON)
        : markdownToHtml(value, imageAdapterRef.current),
    // Intentionally computed once for initial editor mount; subsequent external updates sync via effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const extensions = useMemo<Extensions>(() => {
    const builtIn: Extensions = [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: false,
        underline: false,
        dropcursor: {
          width: 2.5,
          color: '#2563EB',
        },
      }),
      FancyOrderedList,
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
      ...(disableBuiltInTaskList
        ? []
        : [
            TaskList,
            TaskItem.configure({
              nested: true,
            }),
          ]),
      Placeholder.configure({
        placeholder,
      }),
      ImageGallery.configure({
        getImageAdapter: () => imageAdapterRef.current,
        onOpenLightbox: (images, index, onUpdateAlt) =>
          setLightbox({ images, index, onUpdateAlt }),
        onImageFeedback: notify,
      }),
      BidiDirection.configure({
        getDirectionMode: () => textDirectionRef.current,
      }),
      KeyboardBlockMove.configure({
        onMoveFeedback: notify,
        getFlatIndent: () => flatIndentRef.current,
      }),
      MarkdownLinkInputRule,
      SmartInlineDrop.configure({
        isSmartSpacingEnabled: () => smartSpacingRef.current,
        onSmartDropFeedback: notify,
        getImageAdapter: () => imageAdapterRef.current,
      }),
    ];

    return extraExtensions ? [...builtIn, ...extraExtensions] : builtIn;
    // Registered on editor mount; dynamic extension swaps should key the FolioEditor component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useEditor({
    extensions,
    content: initialContent,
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

      if (onJsonChangeRef.current) {
        const nextJson = ed.getJSON();
        lastEmittedJsonRef.current = nextJson;
        lastEmittedJsonHashRef.current = null;
        onJsonChangeRef.current(nextJson);
      }

      if (onChangeRef.current) {
        const nextMd = prosemirrorToMarkdown(
          ed.state.doc,
          'asset-ref',
          imageAdapterRef.current
        );
        lastEmittedValueRef.current = nextMd;
        onChangeRef.current(nextMd);
      }
    },
  });

  // Notify host when underlying Tiptap editor instance mounts/unmounts
  useEffect(() => {
    onEditorReady?.(editor);
    return () => {
      onEditorReady?.(null);
    };
  }, [editor, onEditorReady]);

  // Keep Tiptap synced when switching documents (`documentKey`) or receiving external updates
  useEffect(() => {
    if (!editor) return;
    const keyChanged = documentKey !== lastDocKeyRef.current;

    if (isJsonMode) {
      const targetJson = jsonValue ?? EMPTY_DOC_JSON;
      let externalJsonChanged = targetJson !== lastEmittedJsonRef.current;

      // Avoid cursor resets if the host cloned an identical JSON object
      if (externalJsonChanged && !keyChanged && lastEmittedJsonRef.current) {
        if (lastEmittedJsonHashRef.current === null) {
          lastEmittedJsonHashRef.current = JSON.stringify(
            lastEmittedJsonRef.current
          );
        }
        if (JSON.stringify(targetJson) === lastEmittedJsonHashRef.current) {
          lastEmittedJsonRef.current = targetJson;
          externalJsonChanged = false;
        }
      }

      if (keyChanged || externalJsonChanged) {
        lastDocKeyRef.current = documentKey;
        lastEmittedJsonRef.current = targetJson;
        lastEmittedJsonHashRef.current = null;
        syncingExternalRef.current = true;
        editor.commands.setContent(targetJson, { emitUpdate: false });
        syncingExternalRef.current = false;
        if (keyChanged && viewMode === 'markdown') {
          setViewMode('write');
        }
      }
      return;
    }

    const externalValueChanged = value !== lastEmittedValueRef.current;
    if (keyChanged || (externalValueChanged && viewMode !== 'markdown')) {
      lastDocKeyRef.current = documentKey;
      lastEmittedValueRef.current = value;
      syncingExternalRef.current = true;
      editor.commands.setContent(
        markdownToHtml(value, imageAdapterRef.current),
        { emitUpdate: false }
      );
      syncingExternalRef.current = false;
      if (keyChanged && viewMode === 'markdown') {
        setViewMode('write');
      }
    }
  }, [documentKey, editor, isJsonMode, jsonValue, value, viewMode]);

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
    if (!allowMarkdownToggle) return;

    if (viewMode === 'markdown') {
      if (editor) {
        syncingExternalRef.current = true;
        editor.commands.setContent(
          markdownToHtml(value, imageAdapterRef.current),
          { emitUpdate: false }
        );
        syncingExternalRef.current = false;
        lastEmittedValueRef.current = value;
      }
      setViewMode('write');
    } else {
      if (editor) {
        const freshMd = prosemirrorToMarkdown(
          editor.state.doc,
          'asset-ref',
          imageAdapterRef.current
        );
        if (freshMd !== value) {
          lastEmittedValueRef.current = freshMd;
          onChange?.(freshMd);
        }
      }
      setViewMode('markdown');
    }
  }, [allowMarkdownToggle, editor, onChange, value, viewMode]);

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

  const resolvedExtraToolbar =
    typeof extraToolbarActions === 'function'
      ? extraToolbarActions(editor)
      : extraToolbarActions;

  const surface =
    viewMode === 'write' || !allowMarkdownToggle ? (
      editor && (
        <WysiwygSurface
          editor={editor}
          toolbarPrefs={toolbarPrefs}
          onOpenLinkModal={() => setLinkModalOpen(true)}
          onBlockFeedback={notify}
          flatIndent={flatIndent}
          disableBuiltInTaskList={disableBuiltInTaskList}
          renderOverlay={renderOverlay}
        />
      )
    ) : (
      <div className="flex flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-[#EEF0F5] px-6 py-2.5 text-xs font-medium text-[#6B7280] dark:border-[#202531] dark:text-[#8E98AB]">
          <span>{tEditor('toolbar.markdownSource')}</span>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#4B5563] transition-colors hover:bg-[#F1F3F7] hover:text-[#111318] focus-visible:outline-2 focus-visible:outline-[#2563EB] dark:text-[#A4AEBF] dark:hover:bg-[#232834] dark:hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{tEditor('toolbar.copyMarkdown')}</span>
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
            onChange?.(next);
          }}
          spellCheck={false}
          className="folio-bidi-plaintext min-h-[560px] w-full flex-1 resize-none bg-transparent px-6 py-7 font-mono text-[13.5px] leading-relaxed break-all text-[#1F2430] focus:outline-none dark:text-[#D9E0EC]"
        />
      </div>
    );

  return (
    <div
      className={
        embedded
          ? 'folio-sheet flex flex-col overflow-hidden rounded-xl border'
          : 'flex flex-1 flex-col'
      }
    >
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
        extraToolbarActions={resolvedExtraToolbar}
        hideTaskList={disableBuiltInTaskList}
        hideMarkdownToggle={!allowMarkdownToggle}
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
        imageAdapter={imageAdapter}
      />

      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          imageAdapter={imageAdapter}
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
