/**
 * Public entry point for the self-contained Folio rich-text editor package.
 * Import the scoped editor stylesheet alongside this module:
 *   import './folio-editor/folio-editor.css';
 */

export { FolioEditor, type FolioEditorProps } from './FolioEditor';
export {
  EditorToolbar,
  type EditorToolbarProps,
} from './components/EditorToolbar';
export {
  WysiwygSurface,
  type EditorOverlayContext,
  type WysiwygSurfaceProps,
} from './components/WysiwygSurface';
export {
  SelectionBubble,
  type SelectionBubbleProps,
} from './components/SelectionBubble';
export { ImageGalleryView } from './components/ImageGalleryView';
export {
  InsertImageModal,
  type InsertImageModalProps,
} from './components/InsertImageModal';
export {
  ImageLightbox,
  type ImageLightboxProps,
} from './components/ImageLightbox';
export { LinkModal, type LinkModalProps } from './components/LinkModal';
export { LinkPopover, type LinkPopoverProps } from './components/LinkPopover';

export { useDialogFocus } from './hooks/useDialogFocus';

export {
  BidiDirection,
  bidiPluginKey,
  type BidiDirectionOptions,
  type TextDirectionMode,
} from './bidiDirection';
export {
  buildMoveTransaction,
  collectMovableBlockRefs,
  findDropTarget,
  findHoveredBlock,
  findMatchingBlock,
  getDraggableBlocks,
  getHandleBounds,
  getHandleLeft,
  moveDraggableBlock,
  type DraggableBlock,
  type DraggableKind,
  type DropPlacement,
  type DropTarget,
  type FlatIndentConfig,
  type MovableBlockRef,
} from './blockDrag';
export {
  FancyOrderedList,
  ORDERED_LIST_STYLE_OPTIONS,
  buildOrderedListHtmlAttributes,
  getActiveOrderedListAttrs,
  normalizeOrderedListStyle,
  parseOrderedListStyleFromElement,
  type ActiveOrderedListInfo,
  type OrderedListStyle,
  type OrderedListStyleOption,
} from './fancyOrderedList';
export {
  ImageGallery,
  getEffectiveImageAlt,
  makeImageId,
  packGalleryRows,
  type GalleryImage,
  type ImageGalleryOptions,
  type IndexedGalleryImage,
} from './imageGallery';
export {
  createLocalImageStore,
  defaultImageAdapter,
  defaultImageStore,
  drainLegacyLocalStorageAssets,
  getStoredAssetDataUrl,
  hasLocalPastedAssets,
  hydrateAssetCache,
  registerDataUrl,
  registerImageFile,
  registerImportedAsset,
  resolveImageSrc,
  setAssetPersistenceHandler,
  toMarkdownImageSrc,
  type AssetPersistCallback,
  type ImageStorageAdapter,
  type LocalImageStore,
  type MarkdownImageMode,
  type StoredImageResult,
} from './imageStore';
export {
  KeyboardBlockMove,
  type KeyboardBlockMoveOptions,
} from './keyboardBlockMove';
export {
  looksLikeMarkdown,
  markdownToHtml,
  parseHtmlWithEditorSchema,
  preprocessEmptyTaskItems,
  prosemirrorToMarkdown,
} from './markdown';
export { MarkdownLinkInputRule } from './markdownLinkRule';
export {
  isAllowedRasterImageFile,
  sanitizeImageSrc,
  sanitizeLinkUrl,
} from './sanitize';
export {
  SmartInlineDrop,
  type SmartInlineDropOptions,
} from './smartInlineDrop';
export {
  CUSTOM_CSS_PLACEHOLDER,
  FONT_PAIRINGS,
  FONT_SIZE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  MAX_CUSTOM_CSS_LENGTH,
  MEASURE_OPTIONS,
  THEME_SCHEMES,
  THEME_STORAGE_KEY,
  buildExportableThemeFile,
  buildThemeCss,
  getDefaultThemePreferences,
  getFontPairing,
  getThemeScheme,
  parseThemePreferences,
  sanitizeCustomCss,
  type FontPairingDefinition,
  type FontPairingId,
  type SanitizedCssResult,
  type ThemePreferences,
  type ThemeSchemeDefinition,
  type ThemeSchemeId,
} from './themeConfig';
export {
  TOOLBAR_GROUPS,
  TOOLBAR_ITEMS,
  TOOLBAR_STORAGE_KEY,
  applyToolbarPreset,
  countVisibleToolbarItems,
  getActiveToolbarPreset,
  getDefaultToolbarPreferences,
  hasVisibleInGroup,
  parseToolbarPreferences,
  type ToolbarGroupId,
  type ToolbarItemDefinition,
  type ToolbarItemId,
  type ToolbarPreferences,
  type ToolbarPresetId,
} from './toolbarConfig';
export { countMultilingualWords } from './wordCount';
export {
  EDITOR_EN_MESSAGES,
  getEditorLocale,
  registerEditorLocaleMessages,
  setEditorLocale,
  tEditor,
  type EditorMessageCatalog,
  type EditorMessageKey,
} from './i18n';
