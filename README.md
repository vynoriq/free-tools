<div align="center">

# Vynoriq Free Tools

**Free, open-source alternatives to the tools you pay for — in your browser.**
No account. No upload. No watermark. Works on phone and PC.

[**Open the tools → vynoriq.com/tools**](https://vynoriq.com/tools/) · MIT licence · Made in Pakistan 🇵🇰

![Vynoriq Tools hub](docs/tools-hub.jpg)

</div>

## Why

Paid apps charge a monthly fee for jobs your own computer can do. Every tool here runs **entirely in your browser** — your PDFs, photos, videos and schedules never leave your device. The code is open, so anyone can check that.

## The tools (21 live)

### Construction and engineering
| Tool | What it does | Free instead of |
|---|---|---|
| [PlanMark](https://vynoriq.com/tools/planmark/) | Mark up PDF drawings, take off length/area/count, compare revisions | Bluebeam Revu |
| [XER Viewer](https://vynoriq.com/tools/xer-viewer/) | Open Primavera P6 `.xer` files: Gantt, critical path, DCMA-style health check, compare two updates, Excel export | P6 licence, paid XER readers |
| [NameGuard](https://vynoriq.com/tools/nameguard/) | Check drawing and document file names against ISO 19650-style rules | manual checks |
| [Transmittal Maker](https://vynoriq.com/tools/transmittal-maker/) | Numbered transmittals as PDF, with a log | Aconex transmittals |
| [Notice Tracker](https://vynoriq.com/tools/notice-tracker/) | Contract notices and FIDIC time-bar dates | contract spreadsheets |
| [Title Block Reader](https://vynoriq.com/tools/title-block-reader/) | A drawing register from your PDFs | typing registers by hand |

### PDF and documents
| Tool | What it does | Free instead of |
|---|---|---|
| [PDF Studio](https://vynoriq.com/tools/pdf-studio/) | Merge, split, rotate, number, watermark and compress PDFs | Adobe Acrobat, iLovePDF Premium |
| [Office to PDF](https://vynoriq.com/tools/office-to-pdf/) | Word, Excel and pictures to PDF | paid converters |

### Images and design
| Tool | What it does | Free instead of |
|---|---|---|
| [Background Remover](https://vynoriq.com/tools/background-remover/) | Cut out people and products (AI runs on your device) | remove.bg |
| [Image Upscaler](https://vynoriq.com/tools/image-upscaler/) | Make small images sharp and large | Topaz Gigapixel |
| [Image Squeeze](https://vynoriq.com/tools/image-squeeze/) | Compress and resize photos in a batch | TinyPNG Pro |
| [Passport Photo](https://vynoriq.com/tools/passport-photo/) | Passport and visa photos at the right size | studio photo apps |

### Video and creators
| Tool | What it does | Free instead of |
|---|---|---|
| [Caption Maker](https://vynoriq.com/tools/caption-maker/) | Word-by-word captions for Shorts and Reels | Submagic, CapCut Pro |
| [Video Squeeze](https://vynoriq.com/tools/video-squeeze/) | Make videos small enough to send | paid compressors |
| [Monetization Auditor](https://vynoriq.com/tools/monetization-auditor/) | YouTube reused-content self-check (English / Urdu) | paid channel audits |
| [Thumbnail Check](https://vynoriq.com/tools/thumbnail-check/) | See your thumbnail before you post | paid thumbnail testers |
| [Link Page](https://vynoriq.com/tools/link-page/) | A free link-in-bio page | Linktree Pro |
| [GitHub Profile Check](https://vynoriq.com/tools/github-profile/) | Score and fix your GitHub profile, and get a profile README | paid profile reviews |

### Urdu
| Tool | What it does | Free instead of |
|---|---|---|
| [Urdu Writer](https://vynoriq.com/tools/urdu-writer/) | Type Urdu in Nastaliq | InPage |
| [Roman to Urdu](https://vynoriq.com/tools/roman-to-urdu/) | Roman Urdu into Urdu script | manual retyping |
| [Urdu OCR](https://vynoriq.com/tools/urdu-ocr/) | Copy Urdu text out of photos and scans | paid Urdu OCR |

![XER Viewer](docs/xer-viewer.jpg)

## What is in this repository

| Folder | What it is | Stack |
|---|---|---|
| [`suite/`](suite) | 17 tools in one Vite multi-page project (`tools.json` lists them) | TypeScript, Vite, Vitest, pdf-lib, pdf.js, transformers.js |
| [`redline/`](redline) | PlanMark — PDF markup and take-off | TypeScript, Vite, pdf.js, pdf-lib |
| [`naming-checker/`](naming-checker) | NameGuard | TypeScript, Vite |
| [`channel-check/`](channel-check) | Monetization Auditor | TypeScript, Vite |
| [`tools-hub/`](tools-hub) | The hub page at /tools (static HTML from Python) | Python 3 |

## Run it yourself

```bash
cd suite
npm install
npm run dev      # http://localhost:5173/pdf-studio/ etc.
npm test         # unit tests
npm run build    # static files in dist/
```

The same works in `redline/`, `naming-checker/` and `channel-check/`. Every build is plain static files — host them anywhere.

## Contributing

Issues and pull requests are welcome: bug reports, new tools, translations (Urdu, Hindi, Arabic…). Please keep the rules every tool follows:

- **Nothing is uploaded.** All work happens in the browser.
- **No accounts, no tracking inside the tools.**
- **No real project or client data** in examples and tests — use DEMO data.

## Licence

[MIT](suite/LICENSE) © 2026 Vynoriq. Third-party libraries keep their own licences.

<div align="center">
Built by <a href="https://vynoriq.com/about">Asad Mehmood</a> · <a href="https://vynoriq.com">vynoriq.com</a>
</div>
