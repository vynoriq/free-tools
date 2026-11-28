# Vynoriq Monetization Auditor

**A free, open-source self-check for YouTube creators.** Monetization Auditor reads your uploads and shows the
patterns that most often lead to a *reused* or *repetitive content* rejection — copy-paste titles and
descriptions, the same length every time, "fair use" disclaimers, uploads in bulk — and tells you what to change.

- Runs 100% in your browser. Your API key, your files and your report never leave your computer.
- No AI and no black box: every result comes from a readable rule ([how it works](docs/HOW-IT-WORKS.md)).
- English and Urdu (اردو), light and dark, works on phones.
- Reads a channel with your own YouTube Data API key, a YouTube Studio CSV export (includes private videos), or a pasted list of titles.

> Monetization Auditor is not made by or affiliated with YouTube or Google. It cannot see what YouTube sees,
> and no tool can guarantee a monetization decision.

**Use it online:** https://vynoriq.com/tools/monetization-auditor/

## Run it yourself

```bash
npm install
npm run dev      # local development
npm test         # 20 unit tests for the engine and data readers
npm run build    # static site in dist/ — upload the folder to any web host
```

The build is plain static files (about 45 kB of JavaScript plus self-hosted fonts). Copy `dist/` to any folder
on any host; paths are relative.

## Project layout

```
src/core/      the engine: checks, scoring, text helpers (no DOM, no network)
src/data/      YouTube API reader, CSV and pasted-list readers, demo channels
src/ui/        the web interface and English/Urdu text
tests/         Vitest unit tests
docs/          how the checks decide
```

## Contributing

Issues and pull requests are welcome — especially new checks, better thresholds backed by real examples,
and translations. Please keep checks explainable: a check is a pure function from videos to a finding.

---

## اردو میں

**وینورِق مونیٹائزیشن آڈیٹر** یوٹیوب کریئیٹرز کے لیے ایک مفت، اوپن سورس ٹول ہے۔ یہ آپ کی ویڈیوز میں وہ پیٹرن
ڈھونڈتا ہے جن کی وجہ سے اکثر “ری یوزڈ” یا “ریپیٹیٹو کنٹینٹ” پر مونیٹائزیشن رک جاتی ہے: ایک جیسے ٹائٹل اور
ڈسکرپشن، ہر ویڈیو کی ایک جیسی لمبائی، “فیئر یوز” ڈسکلیمر، ایک ہی دن بہت سی اپ لوڈز — اور بتاتا ہے کہ کیا بدلیں۔

- سب کچھ آپ کے براؤزر میں چلتا ہے؛ آپ کی key اور فائل کہیں نہیں جاتیں۔
- کوئی AI نہیں؛ ہر نتیجہ ایک واضح اصول سے آتا ہے۔
- یہ یوٹیوب یا گوگل کا ٹول نہیں، اور کوئی ٹول مونیٹائزیشن کی گارنٹی نہیں دے سکتا۔

MIT License · © 2026 Vynoriq
