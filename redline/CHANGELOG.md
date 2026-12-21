# PlanMark changelog

## Unreleased

- New workspace look in dark and light, matching vynoriq.com.
- One view bar under the drawing: sheet, zoom, fit page, fit width, rotate left, rotate right. Rotating changes only the view.
- Properties panel and markups list can be folded away.
- Stamps: choose the wording before placing. Stamps are larger on big sheets.
- Large sheets stay sharp when zoomed in.
- Line, Arrow and Polyline now show their length in Properties and in the markups list. Tick "Show length on the drawing" to print it. They never count in the take-off.
- If a sheet has no scale, choose it right in the Properties panel.
- Start page heading now reads "PlanMark: free PDF measuring tool, markup and revision compare".
- The PlanMark icon is now in the Help window, the PDF log footer and the phone home screen.
- Password-protected PDFs open after asking for the password. Clearer messages for damaged files.

## 2.0 — December 2026

A bigger update for everyday plan review. Everything from 0.4 still works, and markups saved in the browser or in `.planmark.json` files open unchanged.

**Workspace**
- Side panel with five tabs: Sheets, Tool Chest, Layers, Bookmarks and Search. Opens and closes from the tab strip; on phones it is a bottom panel.
- Version badge and a Help window with every shortcut (`?`).
- Any colour (colour picker), opacity (100/75/50/25 %) and text size for text, callouts and Cloud+ notes.

**Tool Chest and symbols**
- Save any markup as a reusable tool (look, wording, symbol, take-off group and height or depth). Import and export the chest as a JSON file.
- Ready-made tools: blockwork wall, floor slab, floor tiles, skirting, doors, light fittings, query cloud, clash cloud, highlight.
- 20 vector symbols (drafting, building services, review): north arrow, grid bubble, section and detail marks, level datum, revision triangle, door and window tags, column, spot level, light, socket, switch, smoke detector, sprinkler, extinguisher, check, cross, query, pin.

**Measure**
- New: Polylength (`W`), Perimeter (`B`) and Angle (`X`). Polylength and perimeter take a height for wall areas.
- Feet and inches: switch units in the status bar or the Drawing panel; architectural and engineering scales (1/8" = 1'-0", 1" = 20' …) in the Scale menu; calibrate in mm, m, ft or in.

**Review**
- Layers: add, hide, lock, delete; new markups go on the active layer; hidden layers are left out of the PDF.
- Lock a single markup against changes.
- Comments under every markup (author and date), shown in the list, the CSV, the Excel file, the log page and the PDF comments.
- Markups list: filter by type, layer and author; tick rows to change status, move layer or delete many at once; layer and comment columns.
- Search the drawing text; jump to each result or add a highlight on all of them.
- Bookmarks: the PDF's own bookmarks plus your own.
- Snapshot (`D`): copy any area with its markups as a PNG.

**Compare**
- Overlay compare: two revisions on one sheet, red = only in the old one, blue = only in the new one, grey = same. Works after "Open new revision" or with any other PDF.
- The sample drawing has a one-click "Try it: sample revision P02".

**Export**
- Excel workbook (.xlsx) with Markups and Take-off sheets (written in the browser, no library).
- Summary PDF: the markups list and take-off totals without the drawing.
- Marked PDF options: log page, PDF comments other readers can list, include void markups, leave out hidden layers, and "Keep it editable in PlanMark" (the clean drawing and the markups ride inside the PDF; open it in PlanMark to keep editing).

**Works with other PDF programs**
- Marked PDF can keep markups as real PDF annotations (Square, Circle, Polygon, PolyLine, Line, Ink, FreeText, Stamp, with replies) instead of flattening them; other PDF programs can select, move, edit and reply to them, and PlanMark reopens them exactly.
- Opening a PDF that already has markups from another program offers to bring them in; on save they are replaced, not doubled.
- XFDF export and import (the markup exchange format of common PDF programs).

**Drawing sets**
- Add PDFs to make one set (sheet names kept), save chosen sheets (e.g. `1-3, 5`) as a new PDF with or without markups, stamp every sheet in one step, use one sheet's scale on all, and link a markup to another sheet (double-click jumps there).

**Take-off**
- Cutouts in areas (openings are taken off), unit rates and currency per take-off group with cost in the panel, Excel, CSV and summary, your own Markups list columns, and a take-off legend placed on the sheet.

**Arabic text**
- Notes, stamps, callouts, symbols and comments can be written in Arabic (or Urdu). On screen and in the exported PDF the letters join and read right to left; the PDF uses the browser's text engine and the bundled Noto Naskh Arabic font (SIL Open Font Licence), with an invisible Unicode text layer so the Arabic can be selected, copied and searched in any PDF reader.

**Look**
- The same design as the Vynoriq desktop apps (Planner Pro, Commercial, DocControl): near-black base, Inter, gradient actions, glowing active tools and tabs, card panels.

**Phones and tablets**
- Bottom bar with Panels, Details and Markups; larger touch targets; tested at 1920×1080, 1366×768, 768×1024 and 375×812.

**Tests**
- 33 new automated tests (65 in total): new measurements, units, symbols, Tool Chest, project file, Excel zip, overlay, text search, PDF comments, editable PDF, summary PDF, PDF annotations both ways, XFDF, drawing sets, cutouts and cost, Arabic text.

## 0.4
Take-off groups with height and depth (wall area, volume), take-off CSV, Cloud+ note, oval and free clouds, callout, ellipse, polygon, polyline, highlight, fill and dashed styles, own stamps.

## 0.3
Workspace with tool rail, properties panel, sortable markups list, sheet thumbnails; length, area and count; calibrate; new revision with carry-over and Find changes; marked PDF with log page; CSV.
