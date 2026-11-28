# Vynoriq PlanMark

Free, open-source markup, take-off and revision compare for construction drawings.

Open a PDF shop drawing, cloud what changed on site, write what changed against each number, and hand over a marked PDF with a redline log page for the as-built submission. When the next revision arrives, your markups move onto it and **Find changes** clouds every area that differs between the two revisions.

Everything runs in your browser. Drawings are never uploaded.

**Live:** https://vynoriq.com/tools/planmark/

## What it does

- **Workspace:** tool rail, properties panel, a sortable markups list with quantity totals, sheet thumbnails, live measurements next to the cursor, coordinates in metres in the status bar, pan with Space or the Pan tool, zoom to the cursor with Ctrl + wheel. Works on phones too.

- **Markup tools:** cloud, box, arrow, line, pen, text and stamps (Approved, Approved as noted, Revise & resubmit, Rejected, As built, For information, Not for construction), in five colours. Every markup gets a numbered tag.
- **Measure:** length, area (with perimeter) and count. Set the scale per sheet from a list (1:1 to 1:2500) or calibrate it from a dimension you know. Quantities appear on the sheet, in the log and in the exports.
- **Edit:** drag to move, drag the handles to reshape, `Ctrl+C` / `Ctrl+V` to copy, `Ctrl+D` to duplicate.
- **Redline log:** one row per markup with the description of change, status (Open, Incorporated, Void), who and when. Filter by open items or by sheet.
- **New revision:** open the next revision of the drawing.
  - *Carry my markups over* puts every markup in the same place on the new sheet. Sheets of a different size are scaled.
  - *Find what changed* compares the two revisions page by page and adds an orange cloud on each changed area.
- **Export:**
  - Marked PDF: the original vector drawing with the markups drawn in, plus the redline log as the last page.
  - Redline log for Excel (CSV).
  - Markups file (`.planmark.json`) to continue later or send to a colleague.
- Autosaves in the browser, with undo and redo.
- Keyboard: `V` select, `C` cloud, `R` box, `A` arrow, `L` line, `P` pen, `T` text, `S` stamp, `M` length, `G` area, `N` count, `Enter` finish an area or count, `Esc` cancel, `Del` delete, `Ctrl+Z` / `Ctrl+Y`.

## How Find changes works

Both revisions are rendered at the same size. A pixel counts as changed only when it is dark in one revision and nothing dark lies within one pixel of it in the other, so anti-aliasing does not trigger clouds. Changed pixels are grouped into cells and nearby cells are joined into one region; each region becomes a cloud. No AI service or API key is used. The code is in `src/core/diff.ts`.

It works best on revisions of the same sheet at the same scale. If a sheet was re-plotted at a different position, every line moves and the whole sheet will be clouded.

## Run it yourself

```bash
npm ci
npm run dev      # local development
npm test         # unit tests
npm run build    # static site in dist/
```

The `dist/` folder is plain static files and works from any sub-folder.

## Limits in 0.3

- Text written on the drawing and the exported log use the standard PDF font, which only covers Latin characters.
- Scale from a ratio assumes the PDF was plotted at its true sheet size. If unsure, calibrate.
- Measurement is metric (mm, m, m²).
- Password-protected PDFs cannot be opened.

## Licence

MIT © 2026 Vynoriq. PDF.js (Apache 2.0) and pdf-lib (MIT) do the PDF work. The sample drawing is invented and is not from a real project.
