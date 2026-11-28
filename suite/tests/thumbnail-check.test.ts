import { checkThumb, imageStats, truncate } from '../src/tools/thumbnail-check/core';

describe('Thumbnail Check', () => {
  it('passes a proper thumbnail', () => {
    const c = checkThumb(1280, 720, 300_000, 'image/jpeg', 'How I built a bakery in 30 days');
    expect(c.every((x) => x.ok === true)).toBe(true);
  });
  it('flags shape, size and file problems', () => {
    const c = checkThumb(1080, 1080, 3 * 1024 * 1024, 'image/webp', 'THIS IS A VERY LOUD TITLE IN CAPITALS');
    const bad = c.filter((x) => x.ok !== true).map((x) => x.label);
    expect(bad).toEqual(expect.arrayContaining(['Shape is not 16:9', 'Over 2 MB', 'File type', 'Mostly capitals']));
  });
  it('measures brightness and contrast', () => {
    const px = new Uint8ClampedArray(4 * 4).fill(255);
    expect(imageStats(px, 2, 2)).toEqual({ brightness: 255, contrast: 0 });
  });
  it('truncates', () => {
    expect(truncate('abcdef', 4)).toBe('abc…');
    expect(truncate('abc', 4)).toBe('abc');
  });
});
