import type { Channel, Video } from '../core/types';

/* Two invented channels for the "Try a demo" buttons and the tests. No real channel data. */

const DISCLAIMER =
  'Disclaimer: Copyright Disclaimer under Section 107 of the Copyright Act 1976, allowance is made for fair use for purposes such as criticism, comment and research.';

const repetitiveTitles = [
  'Battle Arena Ranked Full Gameplay | Intense Squad Match',
  'Battle Arena Ranked Full Match | Strategic Squad Fight',
  'Battle Arena Ranked Gameplay | Competitive Squad Battle',
  'Battle Arena Ranked Match | Tactical Squad Moments',
  'Battle Arena Ranked Full Gameplay | Close Round Battles',
  'Battle Arena Ranked Intense Match | Squad vs Squad',
  'Battle Arena Ranked Gameplay Highlights | Smart Squad Strategy',
  'Battle Arena Ranked Full Gameplay | Intense Survival Match',
  'Battle Arena Epic Comeback Gameplay | Best Winning Strategy',
  'Battle Arena Last Zone Intensity | 1 vs 4 Clutch Moments',
  'Battle Arena Training Ground Fights | Pro Skill Development',
  'Battle Arena Funny Moments & Epic Fails | Gameplay Special',
];

function day(d: string, hh: number): string {
  return `${d}T${String(hh).padStart(2, '0')}:00:00Z`;
}

export const demoRepetitive: Channel = {
  name: 'Demo: Repetitive gaming channel',
  handle: '@demo-repetitive',
  source: 'demo',
  videos: repetitiveTitles.map<Video>((title, i) => ({
    id: `r${i + 1}`,
    title,
    description:
      `In this video I show a ${['tough', 'close', 'fast', 'long'][i % 4]} match and the strategy used to win. ` +
      `Note: Original gameplay recorded with my own commentary. ${DISCLAIMER}`,
    durationSec: 601 + (i % 3) * 4,
    publishedAt: i < 8 ? day('2026-03-12', 8 + i) : day('2026-03-19', 8 + i),
    tags: ['battle arena', 'ranked', 'gameplay', 'squad', 'pro'],
    privacy: 'public',
  })),
};

export const demoHealthy: Channel = {
  name: 'Demo: Original tutorials channel',
  handle: '@demo-original',
  source: 'demo',
  videos: [
    ['How I fixed a slow laptop in 10 minutes (real repair)', 754, '2026-01-04', 'I open a five year old laptop, replace the thermal paste and show the before and after temperatures.'],
    ['Urdu voice assistant on Windows: first look', 512, '2026-01-11', 'A first walkthrough of setting up a voice assistant, including the mistakes I made on the way.'],
    ['Budget microphone test: three mics under $30 compared', 903, '2026-01-19', 'Same sentence recorded on three cheap microphones so you can hear the difference yourself.'],
    ['Why my YouTube views dropped (and what I changed)', 641, '2026-01-27', 'Looking at my own analytics, the three changes I tried and what actually worked.'],
    ['Building a PHP contact form from scratch', 1320, '2026-02-03', 'Step by step, plain PHP and PDO, with spam protection and email notifications.'],
    ['Desk setup tour 2026', 388, '2026-02-12', 'My desk, the tools I use daily, and the cheap upgrades that mattered most.'],
    ['Answering your questions about freelancing from Pakistan', 1105, '2026-02-21', 'Payments, first clients and pricing, answered from comments on the last video.'],
    ['I tried coding only with voice for a day', 826, '2026-03-02', 'A full day of programming by voice; the funny moments and the parts that actually work.'],
  ].map<Video>(([title, d, date, desc], i) => ({
    id: `h${i + 1}`,
    title: String(title),
    description: String(desc),
    durationSec: Number(d),
    publishedAt: `${date}T15:00:00Z`,
    tags: [['laptop', 'repair'], ['voice assistant', 'urdu'], ['microphone', 'review'], ['youtube', 'analytics'], ['php', 'tutorial'], ['desk setup'], ['freelancing', 'pakistan'], ['coding', 'voice']][i],
    privacy: 'public',
  })),
};
