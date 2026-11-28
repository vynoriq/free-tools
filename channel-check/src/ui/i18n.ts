import type { CheckId, Finding, Report, Severity } from '../core/types';
import { formatDuration } from '../core/text';

export type Lang = 'en' | 'ur';

type M = Finding['metrics'];
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: unknown) => Number(x ?? 0);

interface CheckText {
  /** Neutral name, used when nothing is wrong. */
  name: string;
  /** Sentence shown when the check passes. */
  ok: string;
  title: string;
  /** One sentence with the measured result. */
  result: (f: Finding) => string;
  why: string;
  fix: string[];
}

interface Dict {
  dir: 'ltr' | 'rtl';
  appName: string;
  tagline: string;
  h1: string;
  lead: string;
  tabs: { youtube: string; csv: string; list: string };
  channelLabel: string;
  channelPh: string;
  keyLabel: string;
  keyPh: string;
  rememberKey: string;
  keyHelpTitle: string;
  keyHelp: string[];
  csvLabel: string;
  csvHelp: string;
  csvDrop: string;
  listLabel: string;
  listPh: string;
  check: string;
  checking: (done: number, total: number) => string;
  demoLabel: string;
  emptyTitle: string;
  emptyText: string;
  demoBad: string;
  demoGood: string;
  privacy: string;
  errors: Record<string, string>;
  bands: Record<Report['band'], string>;
  bandLine: Record<Report['band'], string>;
  severity: Record<Severity, string>;
  score: string;
  videosChecked: (n: number, src: string) => string;
  sources: Record<Report['channel']['source'], string>;
  stripTitle: string;
  stripHelp: string;
  findingsTitle: string;
  notChecked: string;
  notCheckedWhy: string;
  showVideos: (n: number) => string;
  whatToChange: string;
  printReport: string;
  downloadJson: string;
  startOver: string;
  disclaimer: string;
  footer: string;
  checks: Record<CheckId, CheckText>;
}

const en: Dict = {
  dir: 'ltr',
  appName: 'Vynoriq Monetization Auditor',
  tagline: 'Free and open source',
  h1: 'See your channel the way a monetization reviewer might.',
  lead: 'Monetization Auditor looks at your uploads for the patterns that most often lead to a “reused” or “repetitive content” rejection: copy-paste titles and descriptions, the same length every time, uploads in bulk. You get a plain report and what to change.',
  tabs: { youtube: 'YouTube channel', csv: 'Studio export (CSV)', list: 'Paste titles' },
  channelLabel: 'Channel',
  channelPh: '@yourhandle or channel link',
  keyLabel: 'Your YouTube Data API key',
  keyPh: 'AIza…',
  rememberKey: 'Remember the key on this device',
  keyHelpTitle: 'How to get a free key (5 minutes)',
  keyHelp: [
    'Open console.cloud.google.com and create a project.',
    'Go to “APIs & Services → Library”, search “YouTube Data API v3” and press Enable.',
    'Go to “Credentials → Create credentials → API key” and copy the key.',
    'Optional but wise: restrict the key to the YouTube Data API v3.',
  ],
  csvLabel: 'YouTube Studio export',
  csvHelp: 'In YouTube Studio open Analytics → Advanced mode → Content, choose a long date range, then Export → CSV and pick “Table data.csv”. Works for private videos too. Studio exports have no descriptions, so description checks are skipped.',
  csvDrop: 'Choose a CSV file or drop it here',
  listLabel: 'One video title per line',
  listPh: 'My first video title\nMy second video title\n…',
  check: 'Check channel',
  checking: (d, t) => (t ? `Reading videos… ${d} of about ${t}` : 'Reading videos…'),
  demoLabel: 'No channel handy? Try a made-up one:',
  emptyTitle: 'Your report appears here',
  emptyText: 'Enter your channel, or open a demo to see what a report looks like. Red bars in a report are videos that share a pattern.',
  demoBad: 'Repetitive gaming channel',
  demoGood: 'Original tutorials channel',
  privacy: 'Everything runs in your browser. Your key, your file and your report never touch our server.',
  errors: {
    'bad-input': 'That doesn’t look like a channel. Use @handle, a youtube.com/@handle link or a UC… channel id.',
    'bad-key': 'YouTube refused the API key. Check that you copied it fully and that “YouTube Data API v3” is enabled for it.',
    quota: 'This key has used today’s free YouTube quota. Try again tomorrow or use a Studio CSV export.',
    'not-found': 'No channel found with that handle.',
    network: 'Couldn’t reach YouTube. Check your internet connection and try again.',
    api: 'YouTube returned an error. Try again in a minute.',
    'csv-empty': 'The CSV has no video rows.',
    'csv-no-title': 'The CSV has no “Video title” column. Export “Table data.csv” from Studio Analytics.',
    'list-empty': 'Paste at least three titles, one per line.',
    'too-few': 'Add at least three videos so patterns can be compared.',
  },
  bands: { low: 'Low risk', medium: 'Some risk', high: 'High risk' },
  bandLine: {
    low: 'Nothing here looks mass-produced. Keep adding your own voice, commentary and editing.',
    medium: 'A reviewer could see a pattern in parts of the channel. Fix the items below before you apply.',
    high: 'Several patterns line up the way repetitive or reused channels usually look. Fix these before you apply or re-apply.',
  },
  severity: { high: 'High', medium: 'Medium', low: 'Low', ok: 'Fine' },
  score: 'Risk score',
  videosChecked: (n, s) => `${n} videos checked · from ${s}`,
  sources: { 'youtube-api': 'YouTube', csv: 'a CSV file', demo: 'a demo channel', manual: 'a pasted list' },
  stripTitle: 'Your uploads at a glance',
  stripHelp: 'One bar per video, oldest on the left. Height is length. Coloured bars are part of a flagged pattern.',
  findingsTitle: 'What we found',
  notChecked: 'Not checked',
  notCheckedWhy: 'Not enough data in this source to check this.',
  showVideos: (n) => `Show the ${n} videos`,
  whatToChange: 'What to change',
  printReport: 'Save as PDF',
  downloadJson: 'Download data (JSON)',
  startOver: 'Check another channel',
  disclaimer: 'Monetization Auditor is a free self-review tool. It is not made by or affiliated with YouTube or Google, it cannot see what YouTube sees, and no tool can guarantee a monetization decision. Use the report to improve your channel, then decide.',
  footer: 'Made by Vynoriq · Open source under the MIT license',
  checks: {
    'title-templates': {
      name: 'Title variety',
      ok: 'Titles are varied; no template stands out.',
      title: 'Titles follow one template',
      result: (f: Finding) => {
        const m: M = f.metrics;
        const parts = [`${num(m.similarTitles)} of ${num(m.total)} titles are near-copies of each other`];
        if (m.opening) parts.push(`${num(m.openingCount)} start with “${m.opening}”`);
        return parts.join('; ') + '.';
      },
      why: 'When most titles are the same sentence with a word swapped, the channel reads as mass-produced even if each video is real.',
      fix: ['Write each title about what actually happens in that video.', 'Keep the game or series name, but vary the rest of the title.', 'Retitle your best-performing older videos first.'],
    },
    'description-boilerplate': {
      name: 'Description originality',
      ok: 'Descriptions are written for each video.',
      title: 'Descriptions are mostly copy-paste',
      result: (f: Finding) => {
        const m: M = f.metrics;
        const bits: string[] = [];
        if (num(m.repeatedSentences)) bits.push(`${num(m.repeatedSentences)} sentences repeat across many descriptions`);
        if (m.templateLabels) bits.push(`the same sections (${m.templateLabels}) appear in most of them`);
        bits.push(`a typical description has only ${num(m.medianUniqueWords)} words of its own`);
        return bits.join('; ') + '.';
      },
      why: 'Identical description blocks are an easy signal of templated uploads, and they say nothing about the video itself.',
      fix: ['Open each description with two or three sentences about that video only.', 'Keep shared links in one short line at the end.', 'Add chapters (0:00 …) so each description is specific.'],
    },
    'duration-uniformity': {
      name: 'Video length',
      ok: 'Video lengths vary naturally.',
      title: 'Every video is the same length',
      result: (f: Finding) =>
        `${num(f.metrics.near)} of ${num(f.metrics.total)} videos are ${formatDuration(num(f.metrics.medianSec))} long, give or take ${num(f.metrics.toleranceSec)} seconds.`,
      why: 'Real recordings vary in length. Cutting everything to one size looks like a production line.',
      fix: ['Let each video be as long as its content needs.', 'Cut dead time instead of padding to a fixed length.'],
    },
    'reuse-disclaimers': {
      name: 'Copyright disclaimers',
      ok: 'No copy-paste “fair use” disclaimers found.',
      title: '“Fair use” or copyright disclaimers',
      result: (f: Finding) => `${num(f.metrics.videos)} of ${num(f.metrics.total)} descriptions contain a phrase like “${f.metrics.phrase}”.`,
      why: 'These lines suggest the video relies on someone else’s material. They don’t protect you, and on your own footage they only raise the question.',
      fix: ['Remove copy-paste legal disclaimers from videos that are your own recording.', 'Where you use others’ clips, show your added value on screen: commentary, analysis, your face or voice.'],
    },
    'upload-bursts': {
      name: 'Upload rhythm',
      ok: 'Uploads are spread out, not dumped in batches.',
      title: 'Many uploads on the same day',
      result: (f: Finding) =>
        `${num(f.metrics.inBursts)} videos were published on ${num(f.metrics.burstDays)} day(s) with 4 or more uploads; the most in one day was ${num(f.metrics.maxPerDay)}.`,
      why: 'Dropping a batch at once looks like bulk publishing rather than a channel made by a person.',
      fix: ['Schedule uploads across the week instead of in one batch.', 'Aim for a steady rhythm you can keep, such as two or three a week.'],
    },
    'empty-descriptions': {
      name: 'Descriptions present',
      ok: 'Videos have descriptions.',
      title: 'Videos without a description',
      result: (f: Finding) => `${num(f.metrics.empty)} of ${num(f.metrics.total)} videos have no real description.`,
      why: 'Not a problem on its own, but a short honest description helps reviewers and viewers see what you made.',
      fix: ['Add two or three sentences about each video.'],
    },
    'tag-repetition': {
      name: 'Tags',
      ok: 'Tags differ from video to video.',
      title: 'Same tags on every video',
      result: (f: Finding) => `${num(f.metrics.same)} of ${num(f.metrics.total)} tagged videos share almost the same tag list.`,
      why: 'Identical tags add to the templated look and don’t help search.',
      fix: ['Use a few tags that describe each video specifically.'],
    },
  },
};

const ur: Dict = {
  dir: 'rtl',
  appName: 'وینورِق مونیٹائزیشن آڈیٹر',
  tagline: 'مفت اور اوپن سورس',
  h1: 'اپنا چینل ویسے دیکھیں جیسے مونیٹائزیشن کا جائزہ لینے والا دیکھ سکتا ہے۔',
  lead: 'مونیٹائزیشن آڈیٹر آپ کی ویڈیوز میں وہ چیزیں ڈھونڈتا ہے جن کی وجہ سے اکثر “ری یوزڈ” یا “ریپیٹیٹو کنٹینٹ” پر مونیٹائزیشن رک جاتی ہے: ایک جیسے ٹائٹل اور ڈسکرپشن، ہر ویڈیو کی ایک جیسی لمبائی، ایک ہی دن بہت سی اپ لوڈز۔ آپ کو سادہ رپورٹ ملتی ہے اور یہ بھی کہ کیا بدلنا ہے۔',
  tabs: { youtube: 'یوٹیوب چینل', csv: 'اسٹوڈیو فائل (CSV)', list: 'ٹائٹل پیسٹ کریں' },
  channelLabel: 'چینل',
  channelPh: '@handle یا چینل کا لنک',
  keyLabel: 'آپ کی YouTube Data API key',
  keyPh: 'AIza…',
  rememberKey: 'اس ڈیوائس پر key یاد رکھیں',
  keyHelpTitle: 'مفت key کیسے لیں (۵ منٹ)',
  keyHelp: [
    'console.cloud.google.com کھولیں اور ایک پروجیکٹ بنائیں۔',
    '“APIs & Services ← Library” میں “YouTube Data API v3” تلاش کریں اور Enable دبائیں۔',
    '“Credentials ← Create credentials ← API key” سے key بنا کر کاپی کریں۔',
    'بہتر ہے کہ key کو صرف YouTube Data API v3 تک محدود کر دیں۔',
  ],
  csvLabel: 'یوٹیوب اسٹوڈیو کی فائل',
  csvHelp: 'یوٹیوب اسٹوڈیو میں Analytics ← Advanced mode ← Content کھولیں، لمبی تاریخ منتخب کریں، پھر Export ← CSV کر کے “Table data.csv” لیں۔ پرائیویٹ ویڈیوز بھی شامل ہوتی ہیں۔ اس فائل میں ڈسکرپشن نہیں ہوتی، اس لیے ڈسکرپشن والی جانچ نہیں ہوگی۔',
  csvDrop: 'CSV فائل منتخب کریں یا یہاں چھوڑیں',
  listLabel: 'ہر لائن میں ایک ویڈیو کا ٹائٹل',
  listPh: 'میری پہلی ویڈیو کا ٹائٹل\nمیری دوسری ویڈیو کا ٹائٹل\n…',
  check: 'چینل چیک کریں',
  checking: (d, t) => (t ? `ویڈیوز پڑھی جا رہی ہیں… ${d} از ${t}` : 'ویڈیوز پڑھی جا رہی ہیں…'),
  demoLabel: 'چینل نہیں ہے؟ ایک فرضی چینل آزمائیں:',
  emptyTitle: 'آپ کی رپورٹ یہاں آئے گی',
  emptyText: 'اپنا چینل لکھیں، یا رپورٹ کا نمونہ دیکھنے کے لیے فرضی چینل کھولیں۔ رپورٹ میں سرخ پٹیاں وہ ویڈیوز ہیں جن میں ایک جیسا پیٹرن ہے۔',
  demoBad: 'ایک جیسی ویڈیوز والا گیمنگ چینل',
  demoGood: 'اپنی ٹیوٹوریلز والا چینل',
  privacy: 'سب کچھ آپ کے براؤزر میں چلتا ہے۔ آپ کی key، فائل اور رپورٹ ہمارے سرور پر کبھی نہیں جاتیں۔',
  errors: {
    'bad-input': 'یہ چینل نہیں لگتا۔ @handle، youtube.com/@handle لنک یا UC… والی چینل آئی ڈی لکھیں۔',
    'bad-key': 'یوٹیوب نے API key قبول نہیں کی۔ دیکھیں key پوری کاپی ہوئی ہے اور اس کے لیے “YouTube Data API v3” Enable ہے۔',
    quota: 'اس key کا آج کا مفت کوٹا ختم ہو گیا۔ کل دوبارہ کوشش کریں یا اسٹوڈیو کی CSV فائل استعمال کریں۔',
    'not-found': 'اس handle کا کوئی چینل نہیں ملا۔',
    network: 'یوٹیوب سے رابطہ نہیں ہو سکا۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔',
    api: 'یوٹیوب نے خرابی بتائی۔ ایک منٹ بعد دوبارہ کوشش کریں۔',
    'csv-empty': 'CSV میں کوئی ویڈیو نہیں ملی۔',
    'csv-no-title': 'CSV میں “Video title” والا کالم نہیں۔ اسٹوڈیو Analytics سے “Table data.csv” ایکسپورٹ کریں۔',
    'list-empty': 'کم از کم تین ٹائٹل پیسٹ کریں، ہر لائن میں ایک۔',
    'too-few': 'موازنے کے لیے کم از کم تین ویڈیوز چاہییں۔',
  },
  bands: { low: 'کم خطرہ', medium: 'کچھ خطرہ', high: 'زیادہ خطرہ' },
  bandLine: {
    low: 'یہاں کچھ بھی ایک جیسا یا بلک میں بنا ہوا نہیں لگتا۔ اپنی آواز، رائے اور ایڈیٹنگ جاری رکھیں۔',
    medium: 'چینل کے کچھ حصوں میں جائزہ لینے والے کو ایک جیسا پیٹرن نظر آ سکتا ہے۔ اپلائی کرنے سے پہلے نیچے والی چیزیں ٹھیک کریں۔',
    high: 'کئی پیٹرن ویسے ہی ہیں جیسے عام طور پر ری یوزڈ یا ریپیٹیٹو چینلز میں ہوتے ہیں۔ اپلائی یا دوبارہ اپلائی کرنے سے پہلے انہیں ٹھیک کریں۔',
  },
  severity: { high: 'زیادہ', medium: 'درمیانہ', low: 'کم', ok: 'ٹھیک' },
  score: 'خطرے کا اسکور',
  videosChecked: (n, s) => `${n} ویڈیوز چیک ہوئیں · ذریعہ: ${s}`,
  sources: { 'youtube-api': 'یوٹیوب', csv: 'CSV فائل', demo: 'فرضی چینل', manual: 'پیسٹ کی گئی فہرست' },
  stripTitle: 'آپ کی ویڈیوز ایک نظر میں',
  stripHelp: 'ہر ویڈیو کی ایک پٹی، پرانی دائیں طرف۔ اونچائی لمبائی ہے۔ رنگین پٹیاں کسی پکڑے گئے پیٹرن کا حصہ ہیں۔',
  findingsTitle: 'کیا ملا',
  notChecked: 'چیک نہیں ہوا',
  notCheckedWhy: 'اس ذریعے میں اس جانچ کے لیے کافی ڈیٹا نہیں۔',
  showVideos: (n) => `${n} ویڈیوز دکھائیں`,
  whatToChange: 'کیا بدلیں',
  printReport: 'PDF کے طور پر محفوظ کریں',
  downloadJson: 'ڈیٹا ڈاؤن لوڈ کریں (JSON)',
  startOver: 'دوسرا چینل چیک کریں',
  disclaimer: 'مونیٹائزیشن آڈیٹر اپنی جانچ کا ایک مفت ٹول ہے۔ یہ یوٹیوب یا گوگل کا بنایا ہوا یا ان سے منسلک نہیں، یہ وہ سب نہیں دیکھ سکتا جو یوٹیوب دیکھتا ہے، اور کوئی بھی ٹول مونیٹائزیشن کے فیصلے کی گارنٹی نہیں دے سکتا۔ رپورٹ سے چینل بہتر کریں، پھر فیصلہ کریں۔',
  footer: 'وینورِق کی طرف سے · MIT لائسنس کے تحت اوپن سورس',
  checks: {
    'title-templates': {
      name: 'ٹائٹلز میں تنوع',
      ok: 'ٹائٹل مختلف ہیں؛ کوئی سانچہ نظر نہیں آتا۔',
      title: 'ٹائٹل ایک ہی سانچے کے ہیں',
      result: (f: Finding) => {
        const m: M = f.metrics;
        let s = `${num(m.total)} میں سے ${num(m.similarTitles)} ٹائٹل تقریباً ایک دوسرے کی نقل ہیں`;
        if (m.opening) s += `؛ ${num(m.openingCount)} ٹائٹل “${m.opening}” سے شروع ہوتے ہیں`;
        return s + '۔';
      },
      why: 'جب زیادہ تر ٹائٹل ایک ہی جملہ ہوں اور صرف ایک لفظ بدلا ہو، تو اصلی ویڈیوز والا چینل بھی بلک میں بنا ہوا لگتا ہے۔',
      fix: ['ہر ٹائٹل اسی ویڈیو میں جو ہوا اس کے بارے میں لکھیں۔', 'گیم یا سیریز کا نام رکھیں، باقی ٹائٹل بدلیں۔', 'پہلے اپنی سب سے زیادہ دیکھی گئی پرانی ویڈیوز کے ٹائٹل بدلیں۔'],
    },
    'description-boilerplate': {
      name: 'ڈسکرپشن اپنی ہیں یا نہیں',
      ok: 'ہر ویڈیو کی ڈسکرپشن الگ لکھی گئی ہے۔',
      title: 'ڈسکرپشن زیادہ تر کاپی پیسٹ ہیں',
      result: (f: Finding) => {
        const m: M = f.metrics;
        const bits: string[] = [];
        if (num(m.repeatedSentences)) bits.push(`${num(m.repeatedSentences)} جملے کئی ڈسکرپشنز میں دہرائے گئے ہیں`);
        if (m.templateLabels) bits.push(`زیادہ تر میں ایک جیسے حصے (${m.templateLabels}) ہیں`);
        bits.push(`ایک عام ڈسکرپشن میں صرف ${num(m.medianUniqueWords)} الفاظ اپنے ہیں`);
        return bits.join('؛ ') + '۔';
      },
      why: 'ایک جیسے ڈسکرپشن بلاک سانچے والی اپ لوڈز کی آسان نشانی ہیں، اور ویڈیو کے بارے میں کچھ نہیں بتاتے۔',
      fix: ['ہر ڈسکرپشن صرف اسی ویڈیو کے بارے میں دو تین جملوں سے شروع کریں۔', 'مشترکہ لنکس آخر میں ایک چھوٹی لائن میں رکھیں۔', 'چیپٹرز (0:00 …) شامل کریں تاکہ ہر ڈسکرپشن الگ ہو۔'],
    },
    'duration-uniformity': {
      name: 'ویڈیو کی لمبائی',
      ok: 'ویڈیوز کی لمبائی قدرتی طور پر مختلف ہے۔',
      title: 'ہر ویڈیو کی لمبائی ایک جیسی ہے',
      result: (f: Finding) =>
        `${num(f.metrics.total)} میں سے ${num(f.metrics.near)} ویڈیوز تقریباً ${formatDuration(num(f.metrics.medianSec))} لمبی ہیں (${num(f.metrics.toleranceSec)} سیکنڈ کم یا زیادہ)۔`,
      why: 'اصلی ریکارڈنگ کی لمبائی بدلتی رہتی ہے۔ سب کو ایک ہی سائز پر کاٹنا فیکٹری جیسا لگتا ہے۔',
      fix: ['ہر ویڈیو کو اتنا لمبا رکھیں جتنا اس کا مواد ہے۔', 'مقررہ لمبائی پوری کرنے کے بجائے فالتو حصہ کاٹیں۔'],
    },
    'reuse-disclaimers': {
      name: 'کاپی رائٹ ڈسکلیمر',
      ok: 'کاپی پیسٹ “فیئر یوز” ڈسکلیمر نہیں ملے۔',
      title: '“فیئر یوز” یا کاپی رائٹ ڈسکلیمر',
      result: (f: Finding) => `${num(f.metrics.total)} میں سے ${num(f.metrics.videos)} ڈسکرپشنز میں “${f.metrics.phrase}” جیسی لائن ہے۔`,
      why: 'یہ لائنیں بتاتی ہیں کہ ویڈیو کسی اور کے مواد پر چلتی ہے۔ یہ آپ کو بچاتی نہیں، اور اپنی ریکارڈنگ پر صرف سوال کھڑا کرتی ہیں۔',
      fix: ['اپنی ریکارڈ کی ہوئی ویڈیوز سے کاپی پیسٹ قانونی ڈسکلیمر ہٹا دیں۔', 'جہاں دوسروں کے کلپ لیں، وہاں اپنا اضافہ اسکرین پر دکھائیں: تبصرہ، تجزیہ، اپنا چہرہ یا آواز۔'],
    },
    'upload-bursts': {
      name: 'اپ لوڈ کی رفتار',
      ok: 'اپ لوڈز وقفے سے ہیں، ایک ساتھ ڈھیر نہیں۔',
      title: 'ایک ہی دن بہت سی اپ لوڈز',
      result: (f: Finding) =>
        `${num(f.metrics.inBursts)} ویڈیوز ایسے ${num(f.metrics.burstDays)} دنوں میں آئیں جن میں ۴ یا زیادہ اپ لوڈز ہوئیں؛ ایک دن میں سب سے زیادہ ${num(f.metrics.maxPerDay)}۔`,
      why: 'ایک ساتھ ڈھیر ساری ویڈیوز ڈالنا انسان کے بنائے چینل کے بجائے بلک پبلشنگ لگتا ہے۔',
      fix: ['ایک ساتھ ڈالنے کے بجائے ویڈیوز ہفتے بھر میں شیڈول کریں۔', 'ایسی رفتار رکھیں جو چل سکے، جیسے ہفتے میں دو یا تین۔'],
    },
    'empty-descriptions': {
      name: 'ڈسکرپشن موجود ہیں',
      ok: 'ویڈیوز کی ڈسکرپشن موجود ہے۔',
      title: 'ڈسکرپشن کے بغیر ویڈیوز',
      result: (f: Finding) => `${num(f.metrics.total)} میں سے ${num(f.metrics.empty)} ویڈیوز کی کوئی اصل ڈسکرپشن نہیں۔`,
      why: 'اکیلے یہ مسئلہ نہیں، لیکن ایک چھوٹی سچی ڈسکرپشن دیکھنے والوں اور جائزہ لینے والوں کو بتاتی ہے کہ آپ نے کیا بنایا۔',
      fix: ['ہر ویڈیو کے بارے میں دو تین جملے لکھیں۔'],
    },
    'tag-repetition': {
      name: 'ٹیگز',
      ok: 'ہر ویڈیو کے ٹیگ الگ ہیں۔',
      title: 'ہر ویڈیو پر وہی ٹیگز',
      result: (f: Finding) => `${num(f.metrics.total)} میں سے ${num(f.metrics.same)} ویڈیوز کے ٹیگ تقریباً ایک جیسے ہیں۔`,
      why: 'ایک جیسے ٹیگ سانچے والا تاثر بڑھاتے ہیں اور سرچ میں مدد نہیں کرتے۔',
      fix: ['ہر ویڈیو کو بیان کرنے والے چند خاص ٹیگ لگائیں۔'],
    },
  },
};

export const DICTS: Record<Lang, Dict> = { en, ur };
export type { Dict };
