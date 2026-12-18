import { describe, expect, it } from 'vitest';
import { dsaSheetImportSchema, parseCsv, parseDsaSheet, parseSectionHeading, parseSheetDifficulty, parseSheetProgress } from '../src/dsa-sheet.js';

const SHEET = [
  ['Pattern', 'Question', 'Link 1', 'Link 2', 'Link 3'],
  ['', '1. Pattern: Two Pointers', '', '', ''],
  ['Done', 'Pair with Target Sum (easy)', 'https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/description/', '', ''],
  ['Done', 'Rearrange 0 and 1', 'https://www.geeksforgeeks.org/problems/segregate-0s-and-1s5106/1', '', ''],
  [
    'Done',
    'Remove Duplicates (easy)',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-list/',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-array/description/',
    'https://leetcode.com/problems/remove-duplicates-from-sorted-array-ii/',
  ],
  ['', 'Squaring a Sorted Array (easy)', 'https://leetcode.com/problems/squares-of-a-sorted-array/'],
  ['', '2. Pattern: Fast & Slow pointers', '', '', ''],
  ['', 'LinkedList Cycle (Hard)', 'https://leetcode.com/problems/linked-list-cycle/'],
  ['', '', '', '', ''],
];

describe('DSA sheet import', () => {
  it('reads sections, titles, difficulty, progress and every link in order', () => {
    const r = parseDsaSheet(SHEET);
    expect(r.problems).toHaveLength(5);
    expect(r.sections).toEqual([
      { name: 'Two Pointers', total: 4, done: 3 },
      { name: 'Fast & Slow pointers', total: 1, done: 0 },
    ]);
    expect(r.problems[0]).toMatchObject({ title: 'Pair with Target Sum', difficulty: 'EASY', progress: 'done', section: 'Two Pointers', order: 1, row: 3 });
    expect(r.problems[1]).toMatchObject({ title: 'Rearrange 0 and 1', difficulty: null });
    expect(r.problems[2]!.links).toHaveLength(3);
    expect(r.problems[3]).toMatchObject({ progress: 'todo', order: 4 });
    expect(r.problems[4]).toMatchObject({ difficulty: 'HARD', section: 'Fast & Slow pointers' });
  });

  it('works without a header row and ignores non-URL link cells', () => {
    const r = parseDsaSheet([
      ['', 'Pattern: Sliding Window'],
      ['yes', 'Max Sum Subarray (medium)', 'see notes', 'https://example.com/a'],
    ]);
    expect(r.problems).toEqual([expect.objectContaining({ title: 'Max Sum Subarray', difficulty: 'MEDIUM', progress: 'done', links: ['https://example.com/a'], section: 'Sliding Window' })]);
  });

  it('uses hyperlink targets of linked cells (title or "LeetCode" text)', () => {
    const r = parseDsaSheet([
      ['Status', 'Question', 'Link 1', 'Link 2'],
      ['', { text: 'Two Sum', url: 'https://leetcode.com/problems/two-sum/' }, { text: 'GFG', url: 'https://www.geeksforgeeks.org/problems/key-pair5616/1' }, { text: 'https://a.dev/x', url: 'https://a.dev/x' }],
    ]);
    expect(r.problems[0]!.links).toEqual(['https://leetcode.com/problems/two-sum/', 'https://www.geeksforgeeks.org/problems/key-pair5616/1', 'https://a.dev/x']);
  });

  it('skips duplicates in a section with a warning', () => {
    const r = parseDsaSheet([...SHEET, ['', 'LinkedList Cycle (hard)', 'https://leetcode.com/problems/linked-list-cycle/']]);
    expect(r.problems).toHaveLength(5);
    expect(r.warnings[0]).toMatch(/repeats/);
  });

  it('helpers', () => {
    expect(parseSectionHeading('12) Pattern - Top K Elements')).toBe('Top K Elements');
    expect(parseSectionHeading('Pair with Target Sum')).toBeNull();
    expect(parseSheetDifficulty('Foo [Med]')).toEqual({ title: 'Foo', difficulty: 'MEDIUM' });
    expect(parseSheetProgress(' DONE ')).toBe('done');
    expect(parseSheetProgress('Revise')).toBe('attempted');
    expect(parseSheetProgress('later')).toBe('todo');
  });

  it('parses CSV with quotes, commas and CRLF', () => {
    expect(parseCsv('a,"b, c",d\r\n"x ""y""",z\n')).toEqual([
      ['a', 'b, c', 'd'],
      ['x "y"', 'z'],
    ]);
  });

  it('import schema rejects javascript links and empty sheets', () => {
    const base = { title: 't', difficulty: null, progress: 'todo', section: null, order: 1 };
    expect(dsaSheetImportSchema.safeParse({ problems: [{ ...base, links: ['javascript:alert(1)'] }] }).success).toBe(false);
    expect(dsaSheetImportSchema.safeParse({ problems: [] }).success).toBe(false);
    expect(dsaSheetImportSchema.parse({ problems: [{ ...base, links: ['https://a.dev/x'] }] })).toMatchObject({ archiveMissing: true, apply: false });
  });
});
