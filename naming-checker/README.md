# Vynoriq NameGuard

**Check every drawing and document file name against your project's naming convention — free, open source, in your browser.**

Drop a folder (sub-folders included) or paste a list of names. Each name is split into its fields —
project, originator, volume, level, type, role, number, revision — and every field that breaks the rule is
shown with the reason. Where the fix is mechanical (case, spaces, separators) you get the corrected name.

- **ISO 19650** convention with the UK National Annex type and role codes built in, plus a contractor-style
  preset (`PROJECT-DISC-TYPE-NUMBER_R01`). Every field, length, character set and code list is editable.
- Finds wrong codes, wrong lengths, letters where digits belong, missing or extra fields, spaces, lower case,
  illegal characters, bad revision suffixes and **duplicate document code + revision**.
- Export the result to CSV (opens in Excel) and save or load your convention as JSON to share with the team.
- **Nothing is uploaded.** Only file names are read, inside your browser.

> Not affiliated with BSI or ISO. Codes are the published UK National Annex defaults; check them against your
> project's information protocol.

**Use it online:** https://vynoriq.com/tools/nameguard/

## Run it yourself

```bash
npm install
npm run dev     # local development
npm test        # engine unit tests
npm run build   # static site in dist/ — copy it to any web host
```

## Use the engine in your own code

```ts
import { checkAll } from './src/core/check';
import { ISO19650_UK } from './src/core/convention';

const { results, summary } = checkAll(['PRJ01-ABC-ZZ-01-DR-A-0001_P01.pdf'], ISO19650_UK);
```

`src/core` has no DOM or network code, so it runs the same in Node, a browser or a desktop app.

Part of the **Vynoriq CDE** project — an open-source, AI-assisted common data environment for construction.

MIT License · © 2026 Vynoriq
