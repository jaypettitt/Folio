import { countMultilingualWords } from '../folio-editor';
import { docJsonToReadableText, isValidProseMirrorDoc } from './htmlDocument';

export type RevisionKind = 'auto' | 'manual' | 'restore';
export type RevisionFormat = 'markdown' | 'json';

/**
 * Compact reverse edit patch that transforms a newer document `newer` backwards
 * into an older document `older`:
 *   older === newer.slice(0, start) + insert + newer.slice(start + deleteCount)
 */
export interface ReverseDelta {
  start: number;
  deleteCount: number;
  insert: string;
}

export interface NoteRevision {
  id: string;
  noteId: string;
  /** Monotonically increasing sequence number per note (1, 2, 3...) */
  seq: number;
  createdAt: number;
  kind: RevisionKind;
  /** Payload serialization format; defaults to 'markdown' for legacy revisions */
  format?: RevisionFormat;
  label?: string;
  wordCount: number;
  addedWords: number;
  removedWords: number;
  /** Transforms the next newer revision (seq + 1) backwards into this revision */
  reverseDelta?: ReverseDelta;
  /** Full text stored on the newest revision and every KEYFRAME_INTERVAL revisions */
  snapshot?: string;
}

/**
 * Converts a stored revision payload (either ProseMirror JSON string or legacy
 * Markdown) into human-readable lines for word counting, previews, and diffs.
 */
export function extractReadableTextFromPayload(
  payload: string,
  format?: RevisionFormat
): string {
  const looksJson =
    format === 'json' || payload.trimStart().startsWith('{"type":"doc"');
  if (!looksJson) {
    return payload;
  }
  try {
    const parsed: unknown = JSON.parse(payload);
    if (isValidProseMirrorDoc(parsed)) {
      return docJsonToReadableText(parsed);
    }
  } catch {
    // Fall back to raw payload if not valid JSON
  }
  return payload;
}

export interface DiffLine {
  type: 'unchanged' | 'added' | 'removed';
  text: string;
}

export const KEYFRAME_INTERVAL = 20;
export const MAX_REVISIONS_PER_NOTE = 100;

/**
 * Computes the minimal single-span reverse delta that turns `newer` back into
 * `older`. Guarantees `applyReverseDelta(newer, delta) === older` for all strings.
 */
export function computeReverseDelta(newer: string, older: string): ReverseDelta {
  if (newer === older) {
    return { start: 0, deleteCount: 0, insert: '' };
  }

  let prefix = 0;
  const minLen = Math.min(newer.length, older.length);
  while (prefix < minLen && newer.charCodeAt(prefix) === older.charCodeAt(prefix)) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = minLen - prefix;
  while (
    suffix < maxSuffix &&
    newer.charCodeAt(newer.length - 1 - suffix) ===
      older.charCodeAt(older.length - 1 - suffix)
  ) {
    suffix += 1;
  }

  return {
    start: prefix,
    deleteCount: newer.length - prefix - suffix,
    insert: older.slice(prefix, older.length - suffix),
  };
}

/**
 * Applies a reverse delta to `newer` to reconstruct the exact preceding version.
 */
export function applyReverseDelta(newer: string, delta: ReverseDelta): string {
  return (
    newer.slice(0, delta.start) +
    delta.insert +
    newer.slice(delta.start + delta.deleteCount)
  );
}

/**
 * Reconstructs the exact Markdown text of any revision in a note's history by
 * starting from the nearest keyframe snapshot at or after `targetId` and
 * unwinding reverse deltas backwards one step at a time.
 */
export function reconstructRevisionText(
  revisions: readonly NoteRevision[],
  targetId: string
): string | null {
  if (revisions.length === 0) return null;

  const sorted = [...revisions].sort((a, b) => a.seq - b.seq);
  const targetIdx = sorted.findIndex((r) => r.id === targetId);
  if (targetIdx === -1) return null;

  const target = sorted[targetIdx];
  if (target.snapshot !== undefined) {
    return target.snapshot;
  }

  // Locate the nearest snapshot at or after the target revision
  let anchorIdx = -1;
  for (let i = targetIdx + 1; i < sorted.length; i += 1) {
    if (sorted[i].snapshot !== undefined) {
      anchorIdx = i;
      break;
    }
  }
  if (anchorIdx === -1) return null;

  let text = sorted[anchorIdx].snapshot!;
  for (let i = anchorIdx - 1; i >= targetIdx; i -= 1) {
    const delta = sorted[i].reverseDelta;
    if (!delta) return null;
    text = applyReverseDelta(text, delta);
  }
  return text;
}

/**
 * Computes approximate added/removed word counts between `older` and `newer`
 * using line-level diff hunks for intuitive timeline summaries.
 */
export function summarizeWordChanges(
  older: string,
  newer: string
): { addedWords: number; removedWords: number } {
  if (older === newer) return { addedWords: 0, removedWords: 0 };

  const diff = computeLineDiff(older, newer);
  let addedWords = 0;
  let removedWords = 0;
  for (const line of diff) {
    if (line.type === 'added') {
      addedWords += countMultilingualWords(line.text);
    } else if (line.type === 'removed') {
      removedWords += countMultilingualWords(line.text);
    }
  }
  return { addedWords, removedWords };
}

function createRevisionId(seq: number, now: number): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rev_${seq}_${now}_${Math.random().toString(36).slice(2, 8)}`;
}

export interface AppendRevisionResult {
  /** Full updated revision list (newest-first) */
  revisions: NoteRevision[];
  /** Subset of revisions that were created or mutated and must be persisted */
  toSave: NoteRevision[];
  /** IDs of ancient revisions pruned beyond MAX_REVISIONS_PER_NOTE */
  prunedIds: string[];
  /** The newly created revision */
  created: NoteRevision;
}

/**
 * Appends a new checkpoint to a note's hybrid reverse-delta history.
 * The newest revision always holds a full snapshot for instant reads, while
 * the previous head is compacted into a reverse delta (unless it lands on a
 * periodic keyframe boundary).
 */
export function appendRevision(
  existing: readonly NoteRevision[],
  noteId: string,
  nextContent: string,
  options: {
    kind: RevisionKind;
    format?: RevisionFormat;
    label?: string;
    now?: number;
  }
): AppendRevisionResult {
  const now = options.now ?? Date.now();
  const format: RevisionFormat = options.format ?? 'markdown';
  const sortedAsc = [...existing].sort((a, b) => a.seq - b.seq);
  const prevHead = sortedAsc[sortedAsc.length - 1];
  const nextSeq = prevHead ? prevHead.seq + 1 : 1;

  const toSave: NoteRevision[] = [];
  let addedWords = 0;
  let removedWords = 0;
  const nextReadable = extractReadableTextFromPayload(nextContent, format);

  if (prevHead) {
    const prevRaw =
      prevHead.snapshot ?? reconstructRevisionText(sortedAsc, prevHead.id) ?? '';
    const prevReadable = extractReadableTextFromPayload(
      prevRaw,
      prevHead.format
    );
    const stats = summarizeWordChanges(prevReadable, nextReadable);
    addedWords = stats.addedWords;
    removedWords = stats.removedWords;

    const keepKeyframe = prevHead.seq % KEYFRAME_INTERVAL === 0;
    const compactedPrev: NoteRevision = {
      ...prevHead,
      reverseDelta: computeReverseDelta(nextContent, prevRaw),
      snapshot: keepKeyframe ? prevRaw : undefined,
    };
    sortedAsc[sortedAsc.length - 1] = compactedPrev;
    toSave.push(compactedPrev);
  } else {
    addedWords = countMultilingualWords(nextReadable);
  }

  const created: NoteRevision = {
    id: createRevisionId(nextSeq, now),
    noteId,
    seq: nextSeq,
    createdAt: now,
    kind: options.kind,
    ...(format === 'json' ? { format } : {}),
    label: options.label?.trim() ? options.label.trim() : undefined,
    wordCount: countMultilingualWords(nextReadable),
    addedWords,
    removedWords,
    snapshot: nextContent,
  };

  sortedAsc.push(created);
  toSave.push(created);

  const prunedIds: string[] = [];
  while (sortedAsc.length > MAX_REVISIONS_PER_NOTE) {
    const dropped = sortedAsc.shift();
    if (dropped) {
      prunedIds.push(dropped.id);
    }
  }

  return {
    revisions: [...sortedAsc].sort((a, b) => b.seq - a.seq),
    toSave,
    prunedIds,
    created,
  };
}

/**
 * Computes a readable line-by-line diff between `older` and `newer`.
 * Uses an exact LCS table for typical notes and falls back to prefix/suffix
 * comparison on very large documents (> 600 changed lines) to stay instant.
 */
export function computeLineDiff(older: string, newer: string): DiffLine[] {
  if (older === newer) {
    if (!older) return [];
    return older.split('\n').map((text) => ({ type: 'unchanged', text }));
  }

  const a = older ? older.split('\n') : [];
  const b = newer ? newer.split('\n') : [];

  let prefix = 0;
  const minLen = Math.min(a.length, b.length);
  while (prefix < minLen && a[prefix] === b[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = minLen - prefix;
  while (
    suffix < maxSuffix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const head: DiffLine[] = a
    .slice(0, prefix)
    .map((text) => ({ type: 'unchanged', text }));
  const tail: DiffLine[] =
    suffix > 0
      ? a.slice(a.length - suffix).map((text) => ({ type: 'unchanged', text }))
      : [];

  const midA = a.slice(prefix, a.length - suffix);
  const midB = b.slice(prefix, b.length - suffix);

  if (midA.length === 0 && midB.length === 0) {
    return [...head, ...tail];
  }

  // Guard against quadratic DP on unusually huge documents
  if (midA.length * midB.length > 360_000) {
    const mid: DiffLine[] = [
      ...midA.map((text): DiffLine => ({ type: 'removed', text })),
      ...midB.map((text): DiffLine => ({ type: 'added', text })),
    ];
    return [...head, ...mid, ...tail];
  }

  const rows = midA.length;
  const cols = midB.length;
  const dp: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array<number>(cols + 1).fill(0)
  );

  for (let i = rows - 1; i >= 0; i -= 1) {
    for (let j = cols - 1; j >= 0; j -= 1) {
      if (midA[i] === midB[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const mid: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < rows && j < cols) {
    if (midA[i] === midB[j]) {
      mid.push({ type: 'unchanged', text: midA[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      mid.push({ type: 'removed', text: midA[i] });
      i += 1;
    } else {
      mid.push({ type: 'added', text: midB[j] });
      j += 1;
    }
  }
  while (i < rows) {
    mid.push({ type: 'removed', text: midA[i] });
    i += 1;
  }
  while (j < cols) {
    mid.push({ type: 'added', text: midB[j] });
    j += 1;
  }

  return [...head, ...mid, ...tail];
}
