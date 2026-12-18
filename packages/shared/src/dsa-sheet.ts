/**
 * DSA sheet import: turns the rows of a spreadsheet such as
 *
 *   Pattern | Question                         | Link 1 | Link 2 | Link 3
 *           | 1. Pattern: Two Pointers         |        |        |
 *   Done    | Pair with Target Sum (easy)      | https://leetcode.com/… |
 *
 * into sections and problems. Pure and deterministic: the browser uses it for
 * the preview and the API validates the result with `dsaSheetImportSchema`.
 */
import { z } from 'zod';

export type SheetDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
export type SheetProgress = 'done' | 'attempted' | 'todo';

export interface SheetProblem {
  title: string;
  /** Null when the sheet does not say — the app then uses Medium. */
  difficulty: SheetDifficulty | null;
  progress: SheetProgress;
  links: string[];
  section: string | null;
  /** 1-based position among the problems of the sheet. */
  order: number;
  /** Spreadsheet row number (1-based) — for messages. */
  row: number;
}

export interface SheetParseResult {
  problems: SheetProblem[];
  sections: { name: string; total: number; done: number }[];
  /** Rows that looked like problems but were skipped, with the reason. */
  warnings: string[];
}

const SECTION_RE = /^\s*(?:\d+\s*[.)-]\s*)?pattern\s*[:\-–]\s*(.+?)\s*$/i;
const DIFF_RE = /\s*[([]\s*(easy|medium|med|hard)\s*[)\]]\s*$/i;
const DONE_RE = /^(done|solved|completed?|yes|y|true|✓|✔|✅|x|1)$/i;
const ATTEMPTED_RE = /^(attempted|partial|revise|revision|in progress|doing|tried|wip)$/i;
const URL_RE = /^https?:\/\/\S+$/i;

/** A cell as read from a workbook: plain value, or text with a hyperlink target. */
export type SheetCell = string | number | boolean | null | undefined | { text: string; url?: string | null };

const cellText = (v: unknown): string => (v !== null && typeof v === 'object' && 'text' in v ? String((v as { text: unknown }).text ?? '') : v === null || v === undefined ? '' : String(v));
const cellUrl = (v: unknown): string => (v !== null && typeof v === 'object' && 'url' in v ? String((v as { url: unknown }).url ?? '') : '');
const clean = (v: unknown) => cellText(v).replace(/\s+/g, ' ').trim();

export function isHttpUrl(v: string): boolean {
  if (!URL_RE.test(v)) return false;
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

export function parseSheetDifficulty(title: string): { title: string; difficulty: SheetDifficulty | null } {
  const m = DIFF_RE.exec(title);
  if (!m) return { title, difficulty: null };
  const d = m[1]!.toLowerCase();
  return { title: title.slice(0, m.index).trim(), difficulty: d === 'easy' ? 'EASY' : d === 'hard' ? 'HARD' : 'MEDIUM' };
}

export function parseSheetProgress(cell: string): SheetProgress {
  const c = clean(cell);
  if (!c) return 'todo';
  if (DONE_RE.test(c)) return 'done';
  if (ATTEMPTED_RE.test(c)) return 'attempted';
  return 'todo';
}

/** Section heading such as "1. Pattern: Two Pointers" → "Two Pointers". */
export function parseSectionHeading(text: string): string | null {
  const m = SECTION_RE.exec(clean(text));
  return m ? m[1]!.trim() : null;
}

interface Columns {
  status: number;
  question: number;
  links: number[];
  headerRow: number;
}

function detectColumns(rows: string[][]): Columns {
  for (let r = 0; r < Math.min(rows.length, 15); r++) {
    const cells = rows[r]!.map((c) => clean(c).toLowerCase());
    const question = cells.findIndex((c) => /^(question|questions|problem|problems|problem name|title)$/.test(c));
    if (question < 0) continue;
    const links = cells.map((c, i) => (/^(link|url)\s*\d*$/.test(c) ? i : -1)).filter((i) => i >= 0);
    let status = cells.findIndex((c, i) => i !== question && /^(status|done|pattern|progress|solved)$/.test(c));
    if (status < 0) status = question > 0 ? question - 1 : -1;
    return { status, question, links, headerRow: r };
  }
  // No header: Status | Question | Link 1 | Link 2 | …
  const width = Math.max(0, ...rows.map((r) => r.length));
  return { status: 0, question: 1, links: Array.from({ length: Math.max(0, width - 2) }, (_, i) => i + 2), headerRow: -1 };
}

/** Parse the cell text of a sheet (first worksheet, top to bottom). */
export function parseDsaSheet(input: SheetCell[][] | unknown[][]): SheetParseResult {
  const raw = input.map((r) => (Array.isArray(r) ? (r as unknown[]) : []));
  const rows = raw.map((r) => r.map(clean));
  const cols = detectColumns(rows);
  const problems: SheetProblem[] = [];
  const warnings: string[] = [];
  const seen = new Set<string>();
  let section: string | null = null;

  for (let r = cols.headerRow + 1; r < rows.length; r++) {
    const row = rows[r]!;
    const q = row[cols.question] ?? '';
    const statusCell = cols.status >= 0 ? (row[cols.status] ?? '') : '';
    const linkCols = cols.links.length ? cols.links : row.map((_, i) => i).filter((i) => i !== cols.question && i !== cols.status);
    // A linked cell (e.g. "LeetCode" linking to the problem) counts by its target; a linked title adds its link first.
    const linkCells = [cellUrl(raw[r]![cols.question]).trim(), ...linkCols.flatMap((i) => [cellUrl(raw[r]![i]).trim(), row[i] ?? ''])];
    const links = [...new Set(linkCells.filter(isHttpUrl))];

    const heading = parseSectionHeading(q) ?? (links.length === 0 && !q ? parseSectionHeading(statusCell) : null);
    if (heading) {
      section = heading;
      continue;
    }
    if (!q) continue;
    if (/^(question|questions|problem)s?$/i.test(q)) continue;

    const { title, difficulty } = parseSheetDifficulty(q);
    if (!title) continue;
    if (title.length > 300) {
      warnings.push(`Row ${r + 1}: title longer than 300 characters — skipped.`);
      continue;
    }
    const key = `${(section ?? '').toLowerCase()}|${title.toLowerCase()}|${links[0] ?? ''}`;
    if (seen.has(key)) {
      warnings.push(`Row ${r + 1}: "${title}" repeats in the same section — skipped.`);
      continue;
    }
    seen.add(key);
    problems.push({ title, difficulty, progress: parseSheetProgress(statusCell), links: links.slice(0, 10), section, order: problems.length + 1, row: r + 1 });
  }

  const sectionMap = new Map<string, { name: string; total: number; done: number }>();
  for (const p of problems) {
    const name = p.section ?? 'Other';
    const s = sectionMap.get(name) ?? { name, total: 0, done: 0 };
    s.total++;
    if (p.progress === 'done') s.done++;
    sectionMap.set(name, s);
  }
  return { problems, sections: [...sectionMap.values()], warnings };
}

/** Parse CSV text (quoted fields supported) into rows of cells. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',' || ch === '\t') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export const dsaSheetImportSchema = z.object({
  problems: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(300),
        difficulty: z.enum(['EASY', 'MEDIUM', 'HARD']).nullable(),
        progress: z.enum(['done', 'attempted', 'todo']),
        links: z.array(z.string().url().max(2000).refine(isHttpUrl, 'Only http(s) links')).max(10),
        section: z.string().trim().max(120).nullable(),
        order: z.number().int().min(1),
      }),
    )
    .min(1, 'The sheet has no questions')
    .max(3000),
  /** Archive (never delete) active problems that are not in the sheet. */
  archiveMissing: z.boolean().default(true),
  /** False → preview only, nothing is written. */
  apply: z.boolean().default(false),
});
export type DsaSheetImport = z.infer<typeof dsaSheetImportSchema>;

export interface DsaSheetImportResult {
  applied: boolean;
  created: number;
  updated: number;
  unchanged: number;
  markedSolved: number;
  archived: number;
  restored: number;
  archivedTitles: string[];
}
