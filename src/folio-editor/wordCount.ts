/**
 * Counts words accurately across space-delimited scripts (Latin, Arabic, Hebrew,
 * Cyrillic) and non-space-delimited scripts (Chinese, Japanese, Thai).
 */
export function countMultilingualWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;

  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
      let count = 0;
      for (const seg of segmenter.segment(cleaned)) {
        if (seg.isWordLike) count += 1;
      }
      return count;
    } catch {
      // Fall through to Unicode script-aware fallback
    }
  }

  const cjkMatches = cleaned.match(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu
  );
  const withoutCjk = cleaned.replace(
    /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/gu,
    ' '
  );
  const spaceWords = withoutCjk.trim()
    ? withoutCjk.trim().split(/\s+/).filter(Boolean).length
    : 0;
  return spaceWords + (cjkMatches?.length ?? 0);
}
