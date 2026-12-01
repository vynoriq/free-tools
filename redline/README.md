# Vynoriq PlanMark

Free, open-source markup, take-off and revision compare for construction drawings.

Open a PDF shop drawing, cloud what changed on site, write what changed against each number, and hand over a marked PDF with a redline log page for the as-built submission. When the next revision arrives, your markups move onto it and **Find changes** clouds every area that differs between the two revisions.

Everything runs in your browser. Drawings are never uploaded.

**Live:** https://vynoriq.com/tools/planmark/

## What it does (2.0)

See [CHANGELOG.md](CHANGELOG.md) for what is new in 2.0.

- **Workspace:** tool rail, side panel (Sheets, Tool Chest, Layers, Bookmarks, Search), properties panel, Markups list, status bar with scale, units and zoom. Pan with Space or the Pan tool, zoom to the cursor with Ctrl + wheel. On phones and tablets the panels open from the bottom bar and two fingers pinch to zoom.
- **Markup tools:** cloud (box, oval, free, Cloud + note), callout, box, ellipse, polygon, arrow, line, polyline, pen, highlight, text, stamps (and your own), 20 symbols, snapshot. Any colour, line weight, opacity, text size, fill and dashes. Every markup gets a numbered tag.
- **Tool Chest:** save any markup as a tool and reuse it in one click; ready-made take-off tools; import and export the chest.
- **Measure:** length, polylength, area, perimeter, count and angle. Metric or feet and inches. Scale per sheet from a list (1:1 to 1:2500, 1/16" = 1'-0" to 1" = 100') or calibrate from a known dimension. Height and depth turn lengths into wall areas and areas into volumes, totalled per take-off group.
- **Review:** layers (hide, lock), lock single markups, status (Open, Incorporated, Void), comments under each markup, list filters by status, type, layer, author and sheet, bulk changes, text search, bookmarks.
- **Compare:** open the next revision: markups carry over, *Find changes* clouds every changed area, and the overlay shows both revisions in colour.
- **Export:** marked PDF (with the log page, PDF comments, and an option to keep it editable in PlanMark), Excel workbook, summary PDF, CSV log, take-off CSV, markups file (`.planmark.json`).
- Autosaves in the browser, with undo and redo. Press `?` for every shortcut.

## How Find changes works

Both revisions are rendered at the same size. A pixel counts as changed only when it is dark in one revision and nothing dark lies within one pixel of it in the other, so anti-aliasing does not trigger clouds. Changed pixels are grouped into cells and nearby cells are joined into one region; each region becomes a cloud. No AI service or API key is used. The code is in `src/core/diff.ts`.

It works best on revisions of the same sheet at the same scale. If a sheet was re-plotted at a different position, every line moves and the whole sheet will be clouded.

## Run it yourself

```bash
npm ci
npm run dev      # local development
npm test         # unit tests
node scripts/shots.mjs http://localhost:5173/ shots   # screenshots at 4 screen sizes (headless Chrome)
npm run build    # static site in dist/
```

The `dist/` folder is plain static files and works from any sub-folder.

## Limits in 2.0

- Arabic, Urdu and other non-Latin text is drawn into the exported PDF as a sharp picture with an invisible text layer on top (like an OCR'd scan), so it looks right, prints well, and can be selected, copied and searched.
- Scale from a ratio assumes the PDF was plotted at its true sheet size. If unsure, calibrate.
- No OCR: scanned drawings without text cannot be searched.
- Overlay compare needs two sheets of the same shape.
- Password-protected PDFs cannot be opened.

## Licence

MIT © 2026 Vynoriq. PDF.js (Apache 2.0) and pdf-lib (MIT) do the PDF work. Noto Naskh Arabic font: SIL Open Font Licence 1.1. The sample drawing is invented and is not from a real project.
