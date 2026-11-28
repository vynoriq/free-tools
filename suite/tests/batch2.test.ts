import { at, groupWords, retime, srt, stamp, toWords, vtt } from '../src/tools/caption-maker/core';
import { bitrateFor, scaleTo } from '../src/kit/media';
import { cleanHtml, kindOf, landscapeFor, trimGrid } from '../src/tools/office-to-pdf/core';
import { enhance, rtlShare, tidy } from '../src/tools/urdu-ocr/core';

describe('Caption Maker', () => {
  const words = toWords([
    { text: ' Assalam', timestamp: [0, 0.5] }, { text: ' o', timestamp: [0.5, 0.6] }, { text: ' Alaikum.', timestamp: [0.6, 1.2] },
    { text: ' Aaj', timestamp: [2.5, 2.8] }, { text: ' hum', timestamp: [2.8, 3.0] }, { text: ' baat', timestamp: [3.0, 3.3] },
    { text: ' karenge', timestamp: [3.3, 3.8] }, { text: ' video', timestamp: [3.8, 4.1] }, { text: ' ke', timestamp: [4.1, 4.2] }, { text: ' baare', timestamp: [4.2, 4.5] },
    { text: ' ', timestamp: [4.5, 4.6] },
  ]);
  it('cleans words', () => { expect(words).toHaveLength(10); expect(words[0]!.text).toBe('Assalam'); });
  it('groups into short lines, splitting at sentence ends, pauses and word limits', () => {
    const lines = groupWords(words, 4);
    expect(lines.map((l) => l.text)).toEqual(['Assalam o Alaikum.', 'Aaj hum baat karenge', 'video ke baare']);
  });
  it('writes SRT and VTT', () => {
    const lines = groupWords(words, 4);
    expect(stamp(3661.5, ',')).toBe('01:01:01,500');
    expect(srt(lines)).toContain('1\n00:00:00,000 --> 00:00:01,200\nAssalam o Alaikum.\n');
    expect(vtt(lines).startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:01.200')).toBe(true);
  });
  it('finds the spoken word and re-times edits', () => {
    const lines = groupWords(words, 4);
    expect(at(lines, 3.1)).toMatchObject({ word: 2 });
    expect(at(lines, 9).line).toBeNull();
    const r = retime(lines[1]!, 'Aaj ham baat karein ge');
    expect(r.words).toHaveLength(5);
    expect(r.words[4]!.end).toBeCloseTo(lines[1]!.end);
  });
});

describe('Video sizes', () => {
  it('works out a bitrate that fits the target', () => {
    const b = bitrateFor(15, 60);
    expect((b + 96000) * 60 / 8 / 1048576).toBeLessThan(15);
    expect(bitrateFor(15, 0)).toBe(1_500_000);
  });
  it('scales by the short side with even numbers', () => {
    expect(scaleTo(1920, 1080, 720)).toEqual({ w: 1280, h: 720 });
    expect(scaleTo(1080, 1920, 720)).toEqual({ w: 720, h: 1280 });
    expect(scaleTo(641, 359, 720)).toEqual({ w: 642, h: 360 });
  });
});

describe('Office to PDF', () => {
  it('knows file kinds', () => {
    expect(kindOf('Report.DOCX')).toBe('docx');
    expect(kindOf('data.csv')).toBe('sheet');
    expect(kindOf('x.png', 'image/png')).toBe('image');
    expect(kindOf('old.doc')).toBe('other');
  });
  it('trims empty edges of a sheet', () => {
    expect(trimGrid([['', '', ''], ['', 'A', 'B', ''], ['', '1', '', ''], ['', '', '', '']])).toEqual([['A', 'B'], ['1', '']]);
    expect(landscapeFor(9)).toBe(true);
  });
  it('removes anything active from HTML', () => {
    const out = cleanHtml('<p onclick="x()">Hi</p><script>alert(1)</script><a href="javascript:evil()">l</a>');
    expect(out).toBe('<p>Hi</p><a href="#">l</a>');
  });
});

describe('Urdu OCR', () => {
  it('tidies text', () => {
    expect(tidy('یہ  ایک | جملہ ہے ۔\n\n\n\nاگلا')).toBe('یہ ایک جملہ ہے۔\n\nاگلا');
  });
  it('measures how much is Urdu script', () => {
    expect(rtlShare('سلام hello')).toBeCloseTo(4 / 9);
    expect(rtlShare('123')).toBe(0);
  });
  it('stretches contrast', () => {
    const px = new Uint8ClampedArray([100, 100, 100, 255, 150, 150, 150, 255]);
    enhance(px);
    expect([px[0], px[4]]).toEqual([0, 255]);
  });
});
