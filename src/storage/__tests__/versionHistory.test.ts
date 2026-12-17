import { describe, expect, it } from 'vitest';
import {
  KEYFRAME_INTERVAL,
  MAX_REVISIONS_PER_NOTE,
  type NoteRevision,
  appendRevision,
  applyReverseDelta,
  computeLineDiff,
  computeReverseDelta,
  reconstructRevisionText,
} from '../versionHistory';

describe('reverse-delta version history engine', () => {
  it('round-trips arbitrary edits losslessly across ASCII, emoji, RTL, and CJK text', () => {
    const pairs: [string, string][] = [
      ['', 'First draft'],
      ['First draft', ''],
      ['Same text', 'Same text'],
      ['Hello world', 'Hello Folio world!'],
      ['# Draft\n\n- Alpha\n- Beta', '# Final\n\n- Alpha\n- Gamma\n- Delta'],
      ['مرحبا بالعالم — سطر أول', 'مرحبا بالعالم — سطر معدل\nשלום עולם'],
      ['筆記測試 ✨🚀', '筆記更新內容 ✨🎉 結束'],
    ];

    for (const [older, newer] of pairs) {
      const delta = computeReverseDelta(newer, older);
      expect(applyReverseDelta(newer, delta)).toBe(older);
    }
  });

  it('compacts older revisions into reverse deltas while preserving periodic keyframes', () => {
    let revisions: NoteRevision[] = [];
    const expectedTexts: { id: string; seq: number; text: string }[] = [];

    for (let i = 1; i <= 25; i += 1) {
      const text = `# Note v${i}\n\nParagraph content for iteration ${i}.\n${
        i % 3 === 0 ? '- Extra bullet line\n' : ''
      }`;
      const res = appendRevision(revisions, 'note-1', text, {
        kind: i === 5 ? 'manual' : 'auto',
        label: i === 5 ? 'Milestone 5' : undefined,
        now: 1_700_000_000_000 + i * 60_000,
      });
      revisions = res.revisions;
      expectedTexts.push({ id: res.created.id, seq: res.created.seq, text });
    }

    // Verify newest revision holds a snapshot, intermediate revisions use reverse deltas,
    // and periodic keyframes (seq === KEYFRAME_INTERVAL) retain a snapshot.
    const bySeq = new Map(revisions.map((r) => [r.seq, r]));
    expect(bySeq.get(25)?.snapshot).toBeDefined();
    expect(bySeq.get(25)?.reverseDelta).toBeUndefined();

    expect(bySeq.get(1)?.snapshot).toBeUndefined();
    expect(bySeq.get(1)?.reverseDelta).toBeDefined();

    expect(bySeq.get(KEYFRAME_INTERVAL)?.snapshot).toBeDefined();
    expect(bySeq.get(KEYFRAME_INTERVAL)?.reverseDelta).toBeDefined();

    // Every single historical version must reconstruct bit-for-bit identically
    for (const entry of expectedTexts) {
      expect(reconstructRevisionText(revisions, entry.id)).toBe(entry.text);
    }
  });

  it('safely prunes ancient revisions past MAX_REVISIONS_PER_NOTE without breaking reconstruction', () => {
    let revisions: NoteRevision[] = [];
    const historyLog: { id: string; text: string }[] = [];

    for (let i = 1; i <= MAX_REVISIONS_PER_NOTE + 12; i += 1) {
      const text = `Line A\nRevision #${i}\nLine Z`;
      const res = appendRevision(revisions, 'note-prune', text, {
        kind: 'auto',
        now: i * 1000,
      });
      revisions = res.revisions;
      historyLog.push({ id: res.created.id, text });
    }

    expect(revisions.length).toBe(MAX_REVISIONS_PER_NOTE);

    // Every retained revision (oldest kept through newest) reconstructs cleanly
    const keptEntries = historyLog.slice(-MAX_REVISIONS_PER_NOTE);
    for (const entry of keptEntries) {
      expect(reconstructRevisionText(revisions, entry.id)).toBe(entry.text);
    }
  });

  it('produces readable line diffs distinguishing added, removed, and unchanged lines', () => {
    const older = ['# Heading', 'Keep me', 'Old line', 'Footer'].join('\n');
    const newer = ['# Heading', 'Keep me', 'New line', 'Added extra', 'Footer'].join('\n');

    const diff = computeLineDiff(older, newer);
    expect(diff).toEqual([
      { type: 'unchanged', text: '# Heading' },
      { type: 'unchanged', text: 'Keep me' },
      { type: 'removed', text: 'Old line' },
      { type: 'added', text: 'New line' },
      { type: 'added', text: 'Added extra' },
      { type: 'unchanged', text: 'Footer' },
    ]);
  });

  it('stores lossless ProseMirror JSON revisions while counting human words instead of JSON tokens', () => {
    const v1Json = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'orderedList',
          attrs: { start: 1, listStyle: 'decimal' },
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'First clause' }],
                },
              ],
            },
          ],
        },
      ],
    });
    const v2Json = JSON.stringify({
      type: 'doc',
      content: [
        {
          type: 'orderedList',
          attrs: { start: 1, listStyle: 'paren-lower-alpha' },
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: 'First clause revised' }],
                },
              ],
            },
          ],
        },
      ],
    });

    const first = appendRevision([], 'note-json', v1Json, {
      kind: 'auto',
      format: 'json',
      now: 1000,
    });
    const second = appendRevision(first.revisions, 'note-json', v2Json, {
      kind: 'manual',
      format: 'json',
      label: 'Switched to (a)',
      now: 2000,
    });

    // Word count reflects actual readable text ("1. First clause" / "(a) First clause revised"), not JSON keys
    expect(first.created.wordCount).toBeLessThanOrEqual(4);
    expect(second.created.wordCount).toBeLessThanOrEqual(5);
    expect(second.created.format).toBe('json');

    // Reconstructing v1 returns the exact lossless JSON string
    expect(reconstructRevisionText(second.revisions, first.created.id)).toBe(
      v1Json
    );
    expect(reconstructRevisionText(second.revisions, second.created.id)).toBe(
      v2Json
    );
  });
});

