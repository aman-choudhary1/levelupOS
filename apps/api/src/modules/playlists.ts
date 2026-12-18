import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, PlaylistVideo } from '@prisma/client';
import { prisma } from '../db.js';
import { AppError, body, badRequest, conflict, defined, notFound, ok, param, query } from '../lib/http.js';
import { ownerId } from '../middleware.js';
import { fetchPlaylist, parsePlaylistId } from '../services/youtube.js';

const createSchema = z.object({
  url: z.string().trim().min(5).max(2000),
  roadmapId: z.string().uuid().nullish(),
  category: z.string().trim().max(60).nullish(),
  logStudyTime: z.boolean().default(false),
});
const updateSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    category: z.string().trim().max(60).nullable(),
    roadmapId: z.string().uuid().nullable(),
    notes: z.string().max(20_000).nullable(),
    logStudyTime: z.boolean(),
    archived: z.boolean(),
  })
  .partial();
const videoSchema = z.object({ watched: z.boolean().optional(), notes: z.string().max(5000).nullable().optional() });
const markSchema = z.object({ watched: z.boolean(), upToPosition: z.number().int().min(0).optional() });

/** Progress summary over videos still in the playlist. */
export function playlistStats(videos: Pick<PlaylistVideo, 'watched' | 'removed' | 'durationSeconds' | 'position' | 'title' | 'videoId' | 'id'>[]) {
  const live = videos.filter((v) => !v.removed).sort((a, b) => a.position - b.position);
  const watched = live.filter((v) => v.watched);
  const sum = (l: typeof live) => l.reduce((s, v) => s + (v.durationSeconds ?? 0), 0);
  const totalSeconds = sum(live);
  const watchedSeconds = sum(watched);
  const next = live.find((v) => !v.watched) ?? null;
  return {
    total: live.length,
    watched: watched.length,
    remaining: live.length - watched.length,
    totalSeconds,
    watchedSeconds,
    remainingSeconds: totalSeconds - watchedSeconds,
    percent: live.length ? Math.round((watched.length / live.length) * 1000) / 10 : 0,
    next: next ? { id: next.id, videoId: next.videoId, title: next.title, position: next.position } : null,
  };
}

async function own(owner: string, id: string) {
  const p = await prisma.playlist.findFirst({ where: { id, ownerId: owner } });
  if (!p) throw notFound('Playlist');
  return p;
}

export function playlistRoutes() {
  const r = Router();

  r.get('/playlists', async (req, res) => {
    const q = query(req, z.object({ roadmapId: z.string().uuid().optional(), includeArchived: z.enum(['true', 'false']).optional() }));
    const lists = await prisma.playlist.findMany({
      where: { ownerId: ownerId(req), ...(q.roadmapId ? { roadmapId: q.roadmapId } : {}), ...(q.includeArchived === 'true' ? {} : { archivedAt: null }) },
      orderBy: { updatedAt: 'desc' },
      include: {
        roadmap: { select: { id: true, title: true } },
        videos: { select: { id: true, videoId: true, title: true, position: true, watched: true, removed: true, durationSeconds: true } },
      },
    });
    ok(res, lists.map(({ videos, ...p }) => ({ ...p, stats: playlistStats(videos) })));
  });

  r.post('/playlists', async (req, res) => {
    const owner = ownerId(req);
    const input = body(req, createSchema);
    const youtubeId = parsePlaylistId(input.url);
    if (!youtubeId) throw badRequest('That does not look like a YouTube playlist link. It should contain "list=…".');
    if (input.roadmapId && !(await prisma.roadmap.count({ where: { id: input.roadmapId, ownerId: owner } }))) throw notFound('Roadmap');
    const existing = await prisma.playlist.findUnique({ where: { ownerId_youtubeId: { ownerId: owner, youtubeId } } });
    if (existing) throw new AppError(409, 'CONFLICT', 'This playlist is already added', undefined, { id: existing.id });
    const yt = await fetchPlaylist(youtubeId);
    const created = await prisma.$transaction(async (tx) => {
      const p = await tx.playlist.create({
        data: {
          ownerId: owner,
          youtubeId,
          title: yt.title,
          channelTitle: yt.channelTitle,
          url: `https://www.youtube.com/playlist?list=${youtubeId}`,
          thumbnailUrl: yt.thumbnailUrl,
          roadmapId: input.roadmapId ?? null,
          category: input.category ?? null,
          logStudyTime: input.logStudyTime,
        },
      });
      await tx.playlistVideo.createMany({
        data: yt.videos.map((v) => ({ playlistId: p.id, videoId: v.videoId, position: v.position, title: v.title, durationSeconds: v.durationSeconds, thumbnailUrl: v.thumbnailUrl })),
        skipDuplicates: true,
      });
      return p;
    });
    ok(res, { ...created, imported: yt.videos.length }, 201);
  });

  r.get('/playlists/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const full = await prisma.playlist.findUniqueOrThrow({
      where: { id: p.id },
      include: { roadmap: { select: { id: true, title: true } }, videos: { orderBy: [{ removed: 'asc' }, { position: 'asc' }] } },
    });
    ok(res, { ...full, stats: playlistStats(full.videos) });
  });

  r.patch('/playlists/:id', async (req, res) => {
    const owner = ownerId(req);
    const p = await own(owner, param(req));
    const input = body(req, updateSchema);
    if (input.roadmapId && !(await prisma.roadmap.count({ where: { id: input.roadmapId, ownerId: owner } }))) throw notFound('Roadmap');
    const { archived, ...rest } = input;
    ok(res, await prisma.playlist.update({ where: { id: p.id }, data: defined({ ...rest, archivedAt: archived === undefined ? undefined : archived ? new Date() : null }) }));
  });

  r.delete('/playlists/:id', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    await prisma.playlist.delete({ where: { id: p.id } });
    ok(res, { deleted: true });
  });

  /** Re-fetch from YouTube: add new videos, update titles/order, flag removed ones. Watched state is kept. */
  r.post('/playlists/:id/sync', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const yt = await fetchPlaylist(p.youtubeId);
    const existing = await prisma.playlistVideo.findMany({ where: { playlistId: p.id } });
    const byId = new Map(existing.map((v) => [v.videoId, v]));
    const fresh = new Set(yt.videos.map((v) => v.videoId));
    let added = 0;
    await prisma.$transaction(
      async (tx) => {
        for (const v of yt.videos) {
          const cur = byId.get(v.videoId);
          if (cur) {
            await tx.playlistVideo.update({ where: { id: cur.id }, data: { position: v.position, title: v.title, durationSeconds: v.durationSeconds ?? cur.durationSeconds, thumbnailUrl: v.thumbnailUrl, removed: false } });
          } else {
            await tx.playlistVideo.create({ data: { playlistId: p.id, videoId: v.videoId, position: v.position, title: v.title, durationSeconds: v.durationSeconds, thumbnailUrl: v.thumbnailUrl } });
            added++;
          }
        }
        await tx.playlistVideo.updateMany({ where: { playlistId: p.id, videoId: { notIn: [...fresh] } }, data: { removed: true } });
        await tx.playlist.update({ where: { id: p.id }, data: { title: yt.title, channelTitle: yt.channelTitle ?? p.channelTitle, lastSyncedAt: new Date() } });
      },
      { timeout: 60_000 },
    );
    ok(res, { added, removed: existing.filter((v) => !fresh.has(v.videoId) && !v.removed).length, total: yt.videos.length });
  });

  /** Mark one video watched/unwatched (optionally logging its duration as study time). */
  r.patch('/playlist-videos/:id', async (req, res) => {
    const owner = ownerId(req);
    const v = await prisma.playlistVideo.findFirst({ where: { id: param(req), playlist: { ownerId: owner } }, include: { playlist: true } });
    if (!v) throw notFound('Video');
    const input = body(req, videoSchema);
    const data: Prisma.PlaylistVideoUpdateInput = defined({ notes: input.notes });
    if (input.watched !== undefined && input.watched !== v.watched) {
      data.watched = input.watched;
      data.watchedAt = input.watched ? new Date() : null;
      if (input.watched && v.playlist.logStudyTime && v.durationSeconds) {
        const endedAt = new Date();
        const startedAt = new Date(endedAt.getTime() - v.durationSeconds * 1000);
        const overlap = await prisma.studySession.count({ where: { ownerId: owner, status: 'FINISHED', startedAt: { lt: endedAt }, endedAt: { gt: startedAt } } });
        if (!overlap) {
          const s = await prisma.studySession.create({
            data: { ownerId: owner, kind: 'MANUAL', status: 'FINISHED', category: 'STUDY', label: `▶ ${v.title}`.slice(0, 200), startedAt, endedAt, activeSeconds: v.durationSeconds },
          });
          data.studySessionId = s.id;
        }
      } else if (!input.watched && v.studySessionId) {
        await prisma.studySession.deleteMany({ where: { id: v.studySessionId, ownerId: owner } });
        data.studySessionId = null;
      }
    }
    await prisma.playlist.update({ where: { id: v.playlistId }, data: { updatedAt: new Date() } });
    ok(res, await prisma.playlistVideo.update({ where: { id: v.id }, data }));
  });

  /** Bulk: mark everything (or everything up to a position) watched / unwatched. No study time is logged for bulk marks. */
  r.post('/playlists/:id/mark', async (req, res) => {
    const p = await own(ownerId(req), param(req));
    const { watched, upToPosition } = body(req, markSchema);
    const result = await prisma.playlistVideo.updateMany({
      where: { playlistId: p.id, removed: false, watched: !watched, ...(upToPosition !== undefined ? { position: { lte: upToPosition } } : {}) },
      data: { watched, watchedAt: watched ? new Date() : null },
    });
    await prisma.playlist.update({ where: { id: p.id }, data: { updatedAt: new Date() } });
    ok(res, { updated: result.count });
  });

  r.get('/playlists-check', async (req, res) => {
    const { url } = query(req, z.object({ url: z.string().max(2000) }));
    const id = parsePlaylistId(url);
    if (!id) throw badRequest('Not a playlist link');
    const existing = await prisma.playlist.findUnique({ where: { ownerId_youtubeId: { ownerId: ownerId(req), youtubeId: id } }, select: { id: true } });
    if (existing) throw conflict('Already added');
    ok(res, { youtubeId: id });
  });

  return r;
}
