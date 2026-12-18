import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractFromYtData, parseClock, parseIsoDuration, parsePlaylistId } from '../src/services/youtube.js';
import { prisma } from '../src/db.js';
import { createUser, login, resetDb } from './helpers.js';

const lockup = (id: string, title: string, dur: string) => ({
  lockupViewModel: {
    contentId: id,
    contentType: 'LOCKUP_CONTENT_TYPE_VIDEO',
    contentImage: { thumbnailViewModel: { overlays: [{ thumbnailBottomOverlayViewModel: { badges: [{ thumbnailBadgeViewModel: { text: dur } }] } }] } },
    metadata: { lockupMetadataViewModel: { title: { content: title } } },
  },
});
const page = (videos: ReturnType<typeof lockup>[]) => {
  const data = {
    metadata: { playlistMetadataRenderer: { title: 'System Design Course' } },
    header: { ownerText: { runs: [{ text: 'Some Channel' }] } },
    contents: { list: [...videos] },
    engagementPanels: [{ continuationItemRenderer: { continuationEndpoint: { continuationCommand: { token: 'COMMENTS' } } } }],
  };
  return `<html><script>var ytInitialData = ${JSON.stringify(data)};</script></html>`;
};

describe('youtube parsing', () => {
  it('parses playlist ids from common link shapes', () => {
    expect(parsePlaylistId('https://www.youtube.com/playlist?list=PLMCXHnjXnTnvo6alSjVkgxV-VH6EPyvoX')).toBe('PLMCXHnjXnTnvo6alSjVkgxV-VH6EPyvoX');
    expect(parsePlaylistId('https://youtube.com/watch?v=abc&list=PLabcdefghijk123')).toBe('PLabcdefghijk123');
    expect(parsePlaylistId('https://youtu.be/xyz?list=PLabcdefghijk123')).toBe('PLabcdefghijk123');
    expect(parsePlaylistId('https://evil.com/?list=PLabcdefghijk123')).toBeNull();
    expect(parsePlaylistId('https://www.youtube.com/watch?v=abc')).toBeNull();
  });
  it('parses durations', () => {
    expect(parseClock('9:22')).toBe(562);
    expect(parseClock('1:02:03')).toBe(3723);
    expect(parseClock('LIVE')).toBeNull();
    expect(parseIsoDuration('PT1H2M3S')).toBe(3723);
  });
  it('ignores comment continuations and keeps the video list one', () => {
    const r = extractFromYtData({ a: [lockup('v1', 'One', '1:00'), { continuationItemViewModel: { continuationCommand: { innertubeCommand: { continuationCommand: { token: 'NEXT' } } } } }], b: [{ continuationItemRenderer: { x: { continuationCommand: { token: 'COMMENTS' } } } }] });
    expect(r.items.map((v) => v.videoId)).toEqual(['v1']);
    expect(r.continuation).toBe('NEXT');
  });
});

describe('playlist tracking', () => {
  beforeEach(async () => {
    await resetDb();
    await createUser();
  });
  afterEach(() => vi.restoreAllMocks());

  it('imports, tracks progress, syncs without losing watched state, and logs study time', async () => {
    const c = await login();
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(page([lockup('aaaaaaaaaaa', 'Intro', '10:00'), lockup('bbbbbbbbbbb', 'Scaling', '20:00'), lockup('ccccccccccc', 'Caching', '30:00')])));
    const url = 'https://www.youtube.com/playlist?list=PLtest1234567890';
    const created = await c.post('/playlists', { url, logStudyTime: true });
    expect(created.status).toBe(201);
    expect(created.body.data.imported).toBe(3);
    expect(created.body.data.title).toBe('System Design Course');
    expect(created.body.data.channelTitle).toBe('Some Channel');
    expect((await c.post('/playlists', { url })).status).toBe(409);

    let detail = (await c.get(`/playlists/${created.body.data.id}`)).body.data;
    expect(detail.stats).toMatchObject({ total: 3, watched: 0, totalSeconds: 3600, percent: 0 });
    const intro = detail.videos[0];
    await c.patch(`/playlist-videos/${intro.id}`, { watched: true });
    detail = (await c.get(`/playlists/${created.body.data.id}`)).body.data;
    expect(detail.stats).toMatchObject({ watched: 1, remaining: 2, watchedSeconds: 600, percent: 33.3 });
    expect(detail.stats.next.title).toBe('Scaling');
    // watch time logged as a study session (10 min)
    expect(await prisma.studySession.count({ where: { label: { contains: 'Intro' } } })).toBe(1);
    // un-watching removes the logged session
    await c.patch(`/playlist-videos/${intro.id}`, { watched: false });
    expect(await prisma.studySession.count()).toBe(0);
    await c.patch(`/playlist-videos/${intro.id}`, { watched: true });

    // Sync: "Caching" removed upstream, "Queues" added; Intro stays watched.
    fetchMock.mockResolvedValue(new Response(page([lockup('aaaaaaaaaaa', 'Intro (updated)', '10:00'), lockup('bbbbbbbbbbb', 'Scaling', '20:00'), lockup('ddddddddddd', 'Queues', '5:00')])));
    const sync = await c.post(`/playlists/${created.body.data.id}/sync`);
    expect(sync.body.data).toMatchObject({ added: 1, removed: 1, total: 3 });
    detail = (await c.get(`/playlists/${created.body.data.id}`)).body.data;
    expect(detail.stats).toMatchObject({ total: 3, watched: 1, totalSeconds: 2100 });
    expect(detail.videos.find((v: { videoId: string }) => v.videoId === 'aaaaaaaaaaa')).toMatchObject({ watched: true, title: 'Intro (updated)' });

    // Bulk mark up to position 1
    await c.post(`/playlists/${created.body.data.id}/mark`, { watched: true, upToPosition: 1 });
    expect((await c.get(`/playlists/${created.body.data.id}`)).body.data.stats.watched).toBe(2);

    // Dashboard suggests continuing
    const dash = (await c.get('/dashboard')).body.data;
    expect(dash.nextActions.some((a: { id: string }) => a.id === 'playlist')).toBe(true);
    expect(dash.playlists[0].stats.percent).toBeCloseTo(66.7, 1);
  });

  it('rejects non-playlist links and private playlists clearly', async () => {
    const c = await login();
    expect((await c.post('/playlists', { url: 'https://www.youtube.com/watch?v=abc' })).status).toBe(400);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('<html>private</html>'));
    const r = await c.post('/playlists', { url: 'https://www.youtube.com/playlist?list=PLprivate12345' });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/public or unlisted/);
  });
});
