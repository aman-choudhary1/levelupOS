/**
 * Import a DSA sheet (parsed in the browser by `parseDsaSheet`).
 *
 * Rules — progress in the app is never lost:
 * - A sheet row matches an existing problem by any of its links, then by title (case-insensitive).
 * - Matched problems get the sheet's section, order and links; status only moves *up*
 *   (sheet "Done" → Solved, "Attempted" → Attempted). Solved/mastered problems, attempts,
 *   code, notes and reviews are never reset.
 * - Archived problems that reappear in the sheet are restored.
 * - With `archiveMissing`, active problems that are not in the sheet are archived (not deleted —
 *   they come back on a later import or from the archive).
 * - Problems marked Done in the sheet are not given spaced reviews retroactively (that would put
 *   them all on one day); problems you solve in the app afterwards get reviews as usual.
 */
import type { DsaProblem, DsaStatus, Prisma } from '@prisma/client';
import type { DsaSheetImport, DsaSheetImportResult } from '@levelup/shared';
import { prisma } from '../db.js';

const solved = (s: DsaStatus) => s === 'SOLVED' || s === 'MASTERED';

export function normalizeProblemUrl(u: string | null | undefined): string | null {
  if (!u) return null;
  try {
    const url = new URL(u.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const path = url.pathname.replace(/\/(description|editorial|solutions?|submissions)\/?$/i, '').replace(/\/+$/, '').toLowerCase();
    return `${host}${path}`;
  } catch {
    return null;
  }
}

export function platformFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
  const known: Record<string, string> = {
    'leetcode.com': 'LeetCode',
    'geeksforgeeks.org': 'GeeksforGeeks',
    'codeforces.com': 'Codeforces',
    'hackerrank.com': 'HackerRank',
    'codechef.com': 'CodeChef',
    'naukri.com': 'Code360',
    'interviewbit.com': 'InterviewBit',
    'atcoder.jp': 'AtCoder',
    'youtube.com': 'YouTube',
    'youtu.be': 'YouTube',
  };
  return Object.entries(known).find(([h]) => host.endsWith(h))?.[1] ?? host;
}

const sameArr = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export async function importDsaSheet(owner: string, input: DsaSheetImport): Promise<DsaSheetImportResult> {
  const existing = await prisma.dsaProblem.findMany({ where: { ownerId: owner } });
  const byUrl = new Map<string, DsaProblem>();
  const byTitle = new Map<string, DsaProblem[]>();
  // Active problems win over archived ones when both match.
  for (const p of [...existing].sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)))) {
    for (const u of [p.url, ...p.links]) {
      const k = normalizeProblemUrl(u);
      if (k && !byUrl.has(k)) byUrl.set(k, p);
    }
    const t = p.title.trim().toLowerCase();
    byTitle.set(t, [...(byTitle.get(t) ?? []), p]);
  }

  const used = new Set<string>();
  const now = new Date();
  const creates: Prisma.DsaProblemCreateManyInput[] = [];
  const updates: { id: string; data: Prisma.DsaProblemUpdateInput }[] = [];
  const result: DsaSheetImportResult = { applied: input.apply, created: 0, updated: 0, unchanged: 0, markedSolved: 0, archived: 0, restored: 0, archivedTitles: [] };

  for (const row of input.problems) {
    let match: DsaProblem | undefined;
    for (const l of row.links) {
      const p = byUrl.get(normalizeProblemUrl(l) ?? '');
      if (p && !used.has(p.id)) {
        match = p;
        break;
      }
    }
    match ??= byTitle.get(row.title.toLowerCase())?.find((p) => !used.has(p.id));

    if (!match) {
      const url = row.links[0] ?? null;
      creates.push({
        ownerId: owner,
        title: row.title,
        url,
        links: row.links.slice(1),
        platform: platformFromUrl(url),
        difficulty: row.difficulty ?? 'MEDIUM',
        patterns: row.section ? [row.section] : [],
        sheetSection: row.section,
        sheetOrder: row.order,
        importedAt: now,
        status: row.progress === 'done' ? 'SOLVED' : row.progress === 'attempted' ? 'ATTEMPTED' : 'NOT_STARTED',
        solvedAt: row.progress === 'done' ? now : null,
      });
      result.created++;
      if (row.progress === 'done') result.markedSolved++;
      continue;
    }

    used.add(match.id);
    const data: Prisma.DsaProblemUpdateInput = {};
    const urlKeys = new Set(row.links.map(normalizeProblemUrl));
    const keepUrl = match.url && urlKeys.has(normalizeProblemUrl(match.url));
    const url = keepUrl ? match.url : (row.links[0] ?? match.url);
    const links = row.links.filter((l) => normalizeProblemUrl(l) !== normalizeProblemUrl(url));
    if (url !== match.url) {
      data.url = url;
      data.platform = platformFromUrl(url);
    }
    if (row.links.length && !sameArr(links, match.links)) data.links = links;
    if (row.section !== match.sheetSection) data.sheetSection = row.section;
    if (row.order !== match.sheetOrder) data.sheetOrder = row.order;
    if (row.section && !match.patterns.includes(row.section)) data.patterns = [...match.patterns, row.section];
    if (row.difficulty && row.difficulty !== match.difficulty) data.difficulty = row.difficulty;
    if (row.progress === 'done' && !solved(match.status)) {
      data.status = 'SOLVED';
      data.solvedAt = now;
      result.markedSolved++;
    } else if (row.progress === 'attempted' && match.status === 'NOT_STARTED') data.status = 'ATTEMPTED';
    if (match.archivedAt) {
      data.archivedAt = null;
      result.restored++;
    }
    if (Object.keys(data).length) {
      data.importedAt = now;
      updates.push({ id: match.id, data });
      result.updated++;
    } else result.unchanged++;
  }

  const toArchive = input.archiveMissing ? existing.filter((p) => !p.archivedAt && !used.has(p.id)) : [];
  result.archived = toArchive.length;
  result.archivedTitles = toArchive.slice(0, 50).map((p) => p.title);

  if (input.apply) {
    await prisma.$transaction(
      async (tx) => {
        if (creates.length) await tx.dsaProblem.createMany({ data: creates });
        for (const u of updates) await tx.dsaProblem.update({ where: { id: u.id }, data: u.data });
        if (toArchive.length) await tx.dsaProblem.updateMany({ where: { id: { in: toArchive.map((p) => p.id) } }, data: { archivedAt: now } });
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }
  return result;
}
