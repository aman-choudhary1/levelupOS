/**
 * YouTube playlist import.
 *  - With YOUTUBE_API_KEY: official YouTube Data API v3 (reliable).
 *  - Without a key: reads the public playlist page (ytInitialData) and follows
 *    continuation pages. This depends on YouTube's page format and may need
 *    updating if YouTube changes it — the official API path is unaffected.
 * Only the playlist id is sent to YouTube; no personal data.
 */
import { AppError } from '../lib/http.js';

export interface YtVideo {
  videoId: string;
  title: string;
  durationSeconds: number | null;
  thumbnailUrl: string | null;
  position: number;
}
export interface YtPlaylist {
  playlistId: string;
  title: string;
  channelTitle: string | null;
  thumbnailUrl: string | null;
  videos: YtVideo[];
}

const ID_RE = /^[A-Za-z0-9_-]{10,64}$/;
const MAX_VIDEOS = 2000;

/** Accepts a playlist URL (playlist?list=…, watch?v=…&list=…, youtu.be/…?list=…) or a bare id. */
export function parsePlaylistId(input: string): string | null {
  const s = input.trim();
  if (ID_RE.test(s) && /^(PL|UU|LL|FL|OL|RD)/.test(s)) return s;
  try {
    const u = new URL(s);
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(u.hostname)) return null;
    const list = u.searchParams.get('list');
    return list && ID_RE.test(list) ? list : null;
  } catch {
    return null;
  }
}

/** "1:02:03" / "9:22" → seconds. */
export function parseClock(text: string | undefined | null): number | null {
  if (!text || !/^\d+(:\d{1,2}){1,2}$/.test(text.trim())) return null;
  return text
    .trim()
    .split(':')
    .map(Number)
    .reduce((acc, n) => acc * 60 + n, 0);
}

/** ISO-8601 duration (PT1H2M3S) → seconds. */
export function parseIsoDuration(d: string | undefined): number | null {
  const m = d?.match(/^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const [, days, h, mi, s] = m.map((x) => Number(x ?? 0));
  return days * 86400 + h * 3600 + mi * 60 + s;
}

const thumb = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

/* ───────────── no-key path: public page ───────────── */
type Json = Record<string, unknown>;

/** Collect video items + the continuation token that belongs to the video list (not comments). */
export function extractFromYtData(data: unknown): { items: Omit<YtVideo, 'position'>[]; continuation: string | null } {
  const items: Omit<YtVideo, 'position'>[] = [];
  let continuation: string | null = null;
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      const hasVideos = node.some((x) => x && typeof x === 'object' && ('lockupViewModel' in x || 'playlistVideoRenderer' in x));
      for (const el of node) {
        if (hasVideos && el && typeof el === 'object') {
          const e = el as Json;
          const lockup = e.lockupViewModel as Json | undefined;
          const legacy = e.playlistVideoRenderer as Json | undefined;
          const cont = (e.continuationItemRenderer ?? e.continuationItemViewModel) as Json | undefined;
          if (lockup && lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' && typeof lockup.contentId === 'string') {
            const meta = (lockup.metadata as Json)?.lockupMetadataViewModel as Json | undefined;
            const title = ((meta?.title as Json)?.content as string) ?? 'Untitled video';
            const badge = JSON.stringify(lockup.contentImage ?? {}).match(/"thumbnailBadgeViewModel":\{"text":"([\d:]+)"/);
            items.push({ videoId: lockup.contentId, title, durationSeconds: parseClock(badge?.[1]), thumbnailUrl: thumb(lockup.contentId) });
            continue;
          }
          if (legacy && typeof legacy.videoId === 'string') {
            const t = legacy.title as Json;
            const title = ((t?.runs as Json[])?.[0]?.text as string) ?? (t?.simpleText as string) ?? 'Untitled video';
            items.push({ videoId: legacy.videoId, title, durationSeconds: legacy.lengthSeconds ? Number(legacy.lengthSeconds) : null, thumbnailUrl: thumb(legacy.videoId) });
            continue;
          }
          if (cont) {
            const token = JSON.stringify(cont).match(/"continuationCommand":\{"token":"([^"]+)"/)?.[1];
            if (token) continuation = token;
            continue;
          }
        }
        visit(el);
      }
    } else if (node && typeof node === 'object') {
      for (const v of Object.values(node as Json)) visit(v);
    }
  };
  visit(data);
  return { items, continuation };
}

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

async function getJson(url: string, init?: RequestInit): Promise<unknown> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new AppError(502, 'YOUTUBE_ERROR', `YouTube returned ${res.status}`);
  return res.json();
}

async function fetchViaPage(playlistId: string): Promise<YtPlaylist> {
  const res = await fetch(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=en`, {
    headers: { 'user-agent': UA, 'accept-language': 'en-US,en;q=0.9', cookie: 'CONSENT=YES+1' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new AppError(502, 'YOUTUBE_ERROR', `YouTube returned ${res.status}`);
  const html = await res.text();
  const raw = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
  if (!raw) throw new AppError(422, 'PLAYLIST_UNREADABLE', 'Could not read this playlist. Is it public or unlisted? (Private playlists cannot be imported.)');
  const data = JSON.parse(raw) as Json;
  const meta = (data.metadata as Json)?.playlistMetadataRenderer as Json | undefined;
  const title = (meta?.title as string) ?? 'YouTube playlist';
  const channelTitle = JSON.stringify(data.header ?? {}).match(/"ownerText":\{"runs":\[\{"text":"([^"]+)"/)?.[1] ?? null;
  const clientVersion = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/)?.[1] ?? '2.20240101.00.00';
  const apiKey = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
  let { items, continuation } = extractFromYtData(data);
  const all = [...items];
  let guard = 0;
  while (continuation && all.length < MAX_VIDEOS && guard++ < 40) {
    const next = await getJson(`https://www.youtube.com/youtubei/v1/browse?prettyPrint=false${apiKey ? `&key=${apiKey}` : ''}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion, hl: 'en' } }, continuation }),
    });
    // Continuation responses can echo the first page under `contents`; only read the appended items.
    ({ items, continuation } = extractFromYtData((next as Json).onResponseReceivedActions ?? next));
    if (!items.length) break;
    all.push(...items);
  }
  if (!all.length) throw new AppError(422, 'PLAYLIST_EMPTY', 'No videos found. The playlist may be private, empty or region-restricted.');
  const seen = new Set<string>();
  const videos = all.filter((v) => !seen.has(v.videoId) && seen.add(v.videoId)).map((v, i) => ({ ...v, position: i }));
  return { playlistId, title, channelTitle, thumbnailUrl: videos[0]?.thumbnailUrl ?? null, videos };
}

/* ───────────── official API path ───────────── */
async function fetchViaApi(playlistId: string, key: string): Promise<YtPlaylist> {
  const base = 'https://www.googleapis.com/youtube/v3';
  const pl = (await getJson(`${base}/playlists?part=snippet&id=${playlistId}&key=${key}`)) as { items?: { snippet: { title: string; channelTitle: string; thumbnails?: { medium?: { url: string } } } }[] };
  const sn = pl.items?.[0]?.snippet;
  if (!sn) throw new AppError(404, 'PLAYLIST_NOT_FOUND', 'Playlist not found or private');
  const videos: YtVideo[] = [];
  let pageToken = '';
  do {
    const page = (await getJson(`${base}/playlistItems?part=snippet,contentDetails&maxResults=50&playlistId=${playlistId}&key=${key}${pageToken ? `&pageToken=${pageToken}` : ''}`)) as {
      nextPageToken?: string;
      items: { contentDetails: { videoId: string }; snippet: { title: string } }[];
    };
    for (const it of page.items) {
      if (it.snippet.title === 'Private video' || it.snippet.title === 'Deleted video') continue;
      videos.push({ videoId: it.contentDetails.videoId, title: it.snippet.title, durationSeconds: null, thumbnailUrl: thumb(it.contentDetails.videoId), position: videos.length });
    }
    pageToken = page.nextPageToken ?? '';
  } while (pageToken && videos.length < MAX_VIDEOS);
  for (let i = 0; i < videos.length; i += 50) {
    const batch = videos.slice(i, i + 50);
    const det = (await getJson(`${base}/videos?part=contentDetails&id=${batch.map((v) => v.videoId).join(',')}&key=${key}`)) as { items: { id: string; contentDetails: { duration: string } }[] };
    const map = new Map(det.items.map((d) => [d.id, parseIsoDuration(d.contentDetails.duration)]));
    batch.forEach((v) => (v.durationSeconds = map.get(v.videoId) ?? null));
  }
  return { playlistId, title: sn.title, channelTitle: sn.channelTitle, thumbnailUrl: sn.thumbnails?.medium?.url ?? videos[0]?.thumbnailUrl ?? null, videos };
}

export async function fetchPlaylist(playlistId: string): Promise<YtPlaylist> {
  const key = process.env.YOUTUBE_API_KEY;
  try {
    return key ? await fetchViaApi(playlistId, key) : await fetchViaPage(playlistId);
  } catch (e) {
    if (e instanceof AppError) throw e;
    const name = e instanceof Error ? e.name : '';
    throw new AppError(502, 'YOUTUBE_UNREACHABLE', name === 'TimeoutError' ? 'YouTube took too long to respond. Try again.' : 'Could not reach YouTube. Check your internet connection.');
  }
}
