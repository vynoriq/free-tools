import { channelFromCsv, channelFromList, parseCsv } from '../src/data/csv';
import { fetchChannel, parseChannelInput, YouTubeError } from '../src/data/youtube';

describe('CSV import', () => {
  it('parses quotes, commas and newlines inside cells', () => {
    const rows = parseCsv('a,b\n"x, y","line1\nline2"\n');
    expect(rows).toEqual([['a', 'b'], ['x, y', 'line1\nline2']]);
  });

  it('reads a YouTube Studio style export and skips the Total row', () => {
    const csv = [
      'Content,Video title,Video publish time,Duration,Views',
      'Total,,,,735394',
      'abc123,"Ranked Match | Squad","Mar 12, 2026",601,2247',
      'def456,"Ranked Match | Duo","Mar 19, 2026",610,1609',
    ].join('\n');
    const ch = channelFromCsv(csv);
    expect(ch.videos).toHaveLength(2);
    expect(ch.videos[0]).toMatchObject({ id: 'abc123', title: 'Ranked Match | Squad', durationSec: 601, views: 2247 });
    expect(ch.videos[0]!.publishedAt?.startsWith('2026-03-1')).toBe(true);
    expect(ch.videos[0]!.description).toBeUndefined();
  });

  it('rejects a CSV with no title column', () => {
    expect(() => channelFromCsv('foo,bar\n1,2')).toThrow('csv-no-title');
  });

  it('reads a pasted list', () => {
    const ch = channelFromList('First video\t10:01\t2026-03-12\nSecond video');
    expect(ch.videos).toHaveLength(2);
    expect(ch.videos[0]!.durationSec).toBe(601);
  });
});

describe('YouTube input', () => {
  it('understands handles, URLs and channel ids', () => {
    expect(parseChannelInput('@ExampleChannel')).toEqual({ handle: '@ExampleChannel' });
    expect(parseChannelInput('ExampleChannel')).toEqual({ handle: '@ExampleChannel' });
    expect(parseChannelInput('https://www.youtube.com/@GamingPro/videos')).toEqual({ handle: '@GamingPro' });
    expect(parseChannelInput('https://youtube.com/channel/UCabcdefghijklmnopqrstuv')).toEqual({ id: 'UCabcdefghijklmnopqrstuv' });
    expect(() => parseChannelInput('  ')).toThrow(YouTubeError);
  });
});

describe('fetchChannel (mocked network)', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function mock(handler: (url: URL) => { status?: number; body: unknown }) {
    globalThis.fetch = (async (input: string) => {
      const r = handler(new URL(input));
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }) as typeof fetch;
  }

  it('walks channel → uploads → videos', async () => {
    mock((u) => {
      if (u.pathname.endsWith('/channels'))
        return { body: { items: [{ id: 'UC1', snippet: { title: 'My Channel', customUrl: '@me' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] } };
      if (u.pathname.endsWith('/playlistItems'))
        return { body: { items: [{ contentDetails: { videoId: 'v1' } }, { contentDetails: { videoId: 'v2' } }] } };
      return {
        body: {
          items: ['v1', 'v2'].map((id) => ({
            id,
            snippet: { title: `T ${id}`, description: 'd', publishedAt: '2026-03-12T10:00:00Z', tags: ['a'] },
            contentDetails: { duration: 'PT10M1S' },
            status: { privacyStatus: 'public' },
            statistics: { viewCount: '42' },
          })),
        },
      };
    });
    const ch = await fetchChannel('@mychannel', 'KEY');
    expect(ch.name).toBe('My Channel');
    expect(ch.videos).toHaveLength(2);
    expect(ch.videos[0]).toMatchObject({ id: 'v1', durationSec: 601, views: 42, privacy: 'public' });
  });

  it('turns a quota error into a clear code', async () => {
    mock(() => ({ status: 403, body: { error: { message: 'quota', errors: [{ reason: 'quotaExceeded' }] } } }));
    await expect(fetchChannel('@mychannel', 'KEY')).rejects.toMatchObject({ code: 'quota' });
  });

  it('turns a bad key into a clear code', async () => {
    mock(() => ({ status: 400, body: { error: { message: 'API key not valid', errors: [{ reason: 'keyInvalid' }] } } }));
    await expect(fetchChannel('@mychannel', 'KEY')).rejects.toMatchObject({ code: 'bad-key' });
  });

  it('reports a missing channel', async () => {
    mock(() => ({ body: { items: [] } }));
    await expect(fetchChannel('@nobody', 'KEY')).rejects.toMatchObject({ code: 'not-found' });
  });
});
