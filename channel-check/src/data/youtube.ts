import type { Channel, Video } from '../core/types';
import { parseDuration } from '../core/text';

/*
 * Reads a channel's public uploads with the YouTube Data API v3 and the user's own API key.
 * Calls go straight from the browser to googleapis.com — nothing passes through our server.
 * Cost: about 1 quota unit per 50 videos (the free daily quota is 10,000 units).
 */

const API = 'https://www.googleapis.com/youtube/v3';

export type YouTubeErrorCode = 'bad-input' | 'bad-key' | 'quota' | 'not-found' | 'network' | 'api';

export class YouTubeError extends Error {
  constructor(public code: YouTubeErrorCode, message: string) {
    super(message);
  }
}

/** Accepts "@handle", "handle", a channel URL, or a "UC…" channel id. */
export function parseChannelInput(raw: string): { handle?: string; id?: string } {
  const s = raw.trim();
  if (!s) throw new YouTubeError('bad-input', 'empty');
  const id = /(UC[\w-]{22})/.exec(s)?.[1];
  if (id) return { id };
  const fromUrl = /youtube\.com\/(@[\w.\-]+)/i.exec(s)?.[1];
  if (fromUrl) return { handle: fromUrl };
  if (/^@?[\w.\-]{3,100}$/.test(s)) return { handle: s.startsWith('@') ? s : `@${s}` };
  throw new YouTubeError('bad-input', s);
}

async function get<T>(path: string, params: Record<string, string>, key: string, signal?: AbortSignal): Promise<T> {
  const q = new URLSearchParams({ ...params, key });
  let res: Response;
  try {
    res = await fetch(`${API}/${path}?${q}`, { signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new YouTubeError('network', String(e));
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason: string = body?.error?.errors?.[0]?.reason ?? '';
    if (/quota/i.test(reason)) throw new YouTubeError('quota', reason);
    if (/keyInvalid|API_KEY|forbidden|accessNotConfigured/i.test(reason) || res.status === 400 || res.status === 403)
      throw new YouTubeError('bad-key', body?.error?.message ?? reason);
    throw new YouTubeError('api', body?.error?.message ?? String(res.status));
  }
  return body as T;
}

interface ChannelsRes {
  items?: { id: string; snippet: { title: string; customUrl?: string }; contentDetails: { relatedPlaylists: { uploads: string } } }[];
}
interface PlaylistRes {
  nextPageToken?: string;
  items?: { contentDetails: { videoId: string } }[];
}
interface VideosRes {
  items?: {
    id: string;
    snippet: { title: string; description: string; publishedAt: string; tags?: string[] };
    contentDetails: { duration: string };
    status?: { privacyStatus?: string };
    statistics?: { viewCount?: string };
  }[];
}

export async function fetchChannel(
  input: string,
  key: string,
  opts: { maxVideos?: number; signal?: AbortSignal; onProgress?: (done: number, total: number) => void } = {},
): Promise<Channel> {
  if (!key.trim()) throw new YouTubeError('bad-key', 'missing');
  const max = opts.maxVideos ?? 200;
  const who = parseChannelInput(input);
  const ch = await get<ChannelsRes>(
    'channels',
    { part: 'snippet,contentDetails', ...(who.id ? { id: who.id } : { forHandle: who.handle! }) },
    key,
    opts.signal,
  );
  const c = ch.items?.[0];
  if (!c) throw new YouTubeError('not-found', input);

  const ids: string[] = [];
  let page: string | undefined;
  do {
    const pl = await get<PlaylistRes>(
      'playlistItems',
      { part: 'contentDetails', playlistId: c.contentDetails.relatedPlaylists.uploads, maxResults: '50', ...(page ? { pageToken: page } : {}) },
      key,
      opts.signal,
    );
    for (const it of pl.items ?? []) ids.push(it.contentDetails.videoId);
    page = pl.nextPageToken;
    opts.onProgress?.(ids.length, max);
  } while (page && ids.length < max);

  const videos: Video[] = [];
  const wanted = ids.slice(0, max);
  for (let i = 0; i < wanted.length; i += 50) {
    const vr = await get<VideosRes>(
      'videos',
      { part: 'snippet,contentDetails,status,statistics', id: wanted.slice(i, i + 50).join(','), maxResults: '50' },
      key,
      opts.signal,
    );
    for (const v of vr.items ?? []) {
      videos.push({
        id: v.id,
        title: v.snippet.title,
        description: v.snippet.description ?? '',
        durationSec: parseDuration(v.contentDetails.duration),
        publishedAt: v.snippet.publishedAt,
        tags: v.snippet.tags,
        views: v.statistics?.viewCount ? Number(v.statistics.viewCount) : undefined,
        privacy: (v.status?.privacyStatus as Video['privacy']) ?? 'public',
      });
    }
    opts.onProgress?.(videos.length, wanted.length);
  }
  return { name: c.snippet.title, handle: c.snippet.customUrl ?? who.handle, source: 'youtube-api', videos };
}
