"""Add the one-job PDF tools (merge-pdf, split-pdf, ...) to the suite.
Writes src/tools/<slug>/main.ts for each tool and adds/updates its entry in tools.json.
Run: py -3.12 pdf_suite.py   then   py -3.12 make_pages.py
"""
import io, json, os

HERE = os.path.dirname(os.path.abspath(__file__))

# slug, mode, name, tagline, h1 title, lead, action button, "instead of", meta description, keywords
T = [
 ('merge-pdf', 'merge', 'Merge PDF', 'Combine PDFs into one file',
  'Merge PDF files into one, free.', 'Put several PDFs together in the order you want. No limit on files, no sign-up, and nothing is uploaded.',
  'Merge PDFs', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'Merge PDF files online free: combine several PDFs into one in any order. No limits, no sign-up, files never leave your device.', 'merge pdf combine pdf join pdf'),
 ('split-pdf', 'split', 'Split PDF', 'Split a PDF into several files',
  'Split a PDF into separate files.', 'Every page as its own PDF, every few pages, or the exact ranges you choose. Downloaded together as one ZIP.',
  'Split PDF', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'Split PDF free: one file per page, every N pages, or custom ranges like 1-3, 4-6. Download as a ZIP. Nothing uploaded.', 'split pdf separate pdf pages divide pdf'),
 ('compress-pdf', 'compress', 'Compress PDF', 'Make a PDF smaller for email',
  'Compress a PDF to a smaller size.', 'Shrink big scans so they fit in an email or WhatsApp. Choose strong, balanced or light compression and see how much you saved.',
  'Compress PDF', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'Compress PDF free: reduce PDF file size for email and WhatsApp with strong, balanced or light compression. Runs in your browser.', 'compress pdf reduce pdf size shrink pdf'),
 ('rotate-pdf', 'rotate', 'Rotate PDF', 'Turn PDF pages the right way up',
  'Rotate PDF pages.', 'Turn every page, or only the pages you click, by 90° or 180°, and save the PDF the right way up.',
  'Rotate', 'Adobe Acrobat, iLovePDF',
  'Rotate PDF pages free: turn all pages or only the ones you choose by 90 or 180 degrees, then save. No upload, no sign-up.', 'rotate pdf turn pdf pages'),
 ('delete-pdf-pages', 'delete', 'Delete PDF Pages', 'Remove pages from a PDF',
  'Delete pages from a PDF.', 'See every page, click the ones you do not need, and download the PDF without them.',
  'Remove pages', 'Adobe Acrobat, iLovePDF',
  'Delete pages from a PDF free: click the pages to remove and download the rest. Works in your browser, nothing uploaded.', 'delete pdf pages remove pages from pdf'),
 ('extract-pdf-pages', 'extract', 'Extract PDF Pages', 'Save chosen pages as a new PDF',
  'Extract pages from a PDF.', 'Pick the pages you want and save them as a new PDF, in page order.',
  'Extract pages', 'Adobe Acrobat, iLovePDF',
  'Extract PDF pages free: choose pages and save them as a new PDF. Click thumbnails or type ranges like 2-5. No upload.', 'extract pdf pages select pages save'),
 ('add-page-numbers', 'numbers', 'Add Page Numbers', 'Number the pages of a PDF',
  'Add page numbers to a PDF.', 'Write "Page 1 of 9", "Page 1" or just "1" on every page, in the corner you choose. Skip the cover if you like.',
  'Add numbers', 'Adobe Acrobat, iLovePDF',
  'Add page numbers to PDF free: Page 1 of 9 style, any corner, start number and skip the cover page. Nothing uploaded.', 'add page numbers to pdf number pdf pages'),
 ('watermark-pdf', 'watermark', 'Watermark PDF', 'Stamp text like DRAFT on every page',
  'Add a watermark to a PDF.', 'Stamp DRAFT, CONFIDENTIAL or your company name across every page, in any colour and transparency.',
  'Add watermark', 'Adobe Acrobat, iLovePDF',
  'Watermark PDF free: add DRAFT, CONFIDENTIAL or any text diagonally or as a header or footer, with colour and opacity. No upload.', 'watermark pdf add text stamp draft confidential'),
 ('jpg-to-pdf', 'jpg2pdf', 'JPG to PDF', 'Turn pictures into one PDF',
  'Convert JPG and PNG pictures to PDF.', 'Put photos, scans and screenshots into one PDF on A4 or Letter pages, in the order you choose.',
  'Make PDF', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'JPG to PDF free: convert photos, scans and PNG images into one PDF on A4 or Letter. Reorder pictures, no upload, no sign-up.', 'jpg to pdf image to pdf png to pdf photo to pdf'),
 ('pdf-to-jpg', 'pdf2jpg', 'PDF to JPG', 'Save PDF pages as JPG pictures',
  'Convert PDF pages to JPG images.', 'Every page, or the pages you choose, saved as sharp JPG pictures at the quality you pick.',
  'Convert to JPG', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'PDF to JPG free: turn PDF pages into high-quality JPG images at 100, 150 or 220 dpi. Download as a ZIP. Nothing uploaded.', 'pdf to jpg pdf to image convert pdf pages'),
 ('pdf-to-png', 'pdf2png', 'PDF to PNG', 'Save PDF pages as PNG pictures',
  'Convert PDF pages to PNG images.', 'Lossless PNG pictures of your PDF pages, ideal for drawings, diagrams and slides.',
  'Convert to PNG', 'iLovePDF, Adobe Acrobat',
  'PDF to PNG free: convert PDF pages to lossless PNG images for drawings and slides. Choose quality and pages. No upload.', 'pdf to png convert pdf to image lossless'),
 ('pdf-to-text', 'pdf2text', 'PDF to Text', 'Copy all the text out of a PDF',
  'Extract text from a PDF.', 'Copy the text of every page into a plain .txt file, page by page, ready to edit or search.',
  'Extract text', 'Adobe Acrobat, online converters',
  'PDF to text free: extract the text of every page into a .txt file in your browser. Nothing uploaded, no sign-up.', 'pdf to text extract text from pdf pdf to txt'),
 ('sign-pdf', 'sign', 'Sign PDF', 'Draw or type your signature on a PDF',
  'Sign a PDF online, free.', 'Draw your signature or type your name, then place it on the last page, the first page or every page, with today\'s date.',
  'Sign PDF', 'DocuSign, Adobe Acrobat Sign',
  'Sign PDF free: draw or type your signature and place it on any page with the date. No account and your document is never uploaded.', 'sign pdf electronic signature e-sign pdf'),
 ('grayscale-pdf', 'grayscale', 'Grayscale PDF', 'Turn a colour PDF black and white',
  'Convert a PDF to black and white.', 'Make a grayscale copy of a colour PDF for cheaper printing or a cleaner look.',
  'Convert to grayscale', 'Adobe Acrobat, online converters',
  'Grayscale PDF free: convert a colour PDF to black and white for printing. Choose quality, runs in your browser, no upload.', 'grayscale pdf black and white pdf convert colour'),
 ('crop-pdf', 'crop', 'Crop PDF', 'Trim the margins of every page',
  'Crop the margins of a PDF.', 'Trim the same margin from every page in millimetres, for example to remove scanner edges.',
  'Crop PDF', 'Adobe Acrobat, iLovePDF',
  'Crop PDF free: trim margins from every page in millimetres to remove white space or scanner edges. Nothing uploaded.', 'crop pdf trim pdf margins'),
 ('repair-pdf', 'repair', 'Repair PDF', 'Fix a damaged or corrupt PDF',
  'Repair a damaged PDF.', 'Rebuild a PDF that will not open, shows errors or lost its structure. If the structure is beyond saving, the readable pages are re-drawn into a clean new file.',
  'Repair PDF', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'Repair PDF free: fix a corrupt or damaged PDF that will not open. Rebuilds the file in your browser, nothing uploaded, no sign-up.', 'repair pdf fix corrupt pdf damaged pdf recover'),
 ('organize-pdf', 'organize', 'Organize PDF', 'Drag pages into a new order',
  'Reorder PDF pages.', 'See every page as a thumbnail and drag them into the order you want, then save a new PDF.',
  'Save new order', 'iLovePDF, Smallpdf, Adobe Acrobat',
  'Organize PDF free: drag and drop pages to reorder a PDF, see thumbnails of every page. Works in your browser, nothing uploaded.', 'organize pdf reorder pdf pages rearrange'),
 ('resize-pdf', 'resize', 'Resize PDF', 'Fit every page to A4, Letter or A3',
  'Resize PDF pages to A4, Letter or A3.', 'Mixed page sizes from scans or many sources become one clean paper size, with each page scaled to fit and centred.',
  'Resize PDF', 'Adobe Acrobat, Sejda',
  'Resize PDF free: change page size to A4, US Letter, A3 or Legal and fit every page. In your browser, nothing uploaded, no watermark.', 'resize pdf a4 change pdf page size letter'),
 ('n-up-pdf', 'nup', 'N-up PDF', 'Put 2 or 4 pages on one sheet',
  'Print 2 or 4 PDF pages per sheet.', 'Place 2 pages side by side or 4 in a grid on each sheet to save paper when printing or reviewing.',
  'Make sheets', 'Adobe Acrobat print dialog, Sejda',
  'N-up PDF free: put 2 or 4 pages on one sheet (2-up, 4-up) to save paper. In your browser, nothing uploaded.', 'n-up pdf 2 pages per sheet 4 up pdf'),
 ('reverse-pdf', 'reverse', 'Reverse PDF', 'Flip the page order, last to first',
  'Reverse the page order of a PDF.', 'The last page becomes the first. Handy when a scanner fed a stack in the wrong order.',
  'Reverse pages', 'iLovePDF, Sejda',
  'Reverse PDF free: flip the order of all pages, last page first. In your browser, nothing uploaded, no sign-up.', 'reverse pdf page order flip pdf'),
 ('add-blank-page', 'blank', 'Add Blank Page', 'Insert empty pages anywhere',
  'Add blank pages to a PDF.', 'Insert empty pages at the start, the end, after a chosen page or after every page, for notes or double-sided printing.',
  'Add pages', 'Adobe Acrobat, Sejda',
  'Add blank page to PDF free: insert empty pages at the start, end, after any page or after every page. Nothing uploaded.', 'add blank page to pdf insert page'),
 ('pdf-metadata', 'meta', 'Edit PDF Metadata', 'Change title, author and keywords',
  'Edit PDF title, author and keywords.', 'See and change the document properties that show in search results and viewers, for a clean file before you send it.',
  'Save properties', 'Adobe Acrobat, PDF-XChange',
  'Edit PDF metadata free: change the title, author, subject and keywords of a PDF. In your browser, nothing uploaded.', 'edit pdf metadata pdf properties title author'),
]

tools_path = os.path.join(HERE, 'tools.json')
tools = json.load(io.open(tools_path, encoding='utf-8'))
by_slug = {t['slug']: t for t in tools}
for slug, mode, name, tagline, title, lead, action, instead, meta, k in T:
    d = os.path.join(HERE, 'src', 'tools', slug)
    os.makedirs(d, exist_ok=True)
    cfg = dict(mode=mode, slug=slug, name=name, tagline=tagline, title=title, lead=lead, action=action)
    io.open(os.path.join(d, 'main.ts'), 'w', encoding='utf-8', newline='\n').write(
        "import { runPdfTool } from '../pdf-kit/ui';\n\n"
        f"runPdfTool({json.dumps(cfg, ensure_ascii=False)});\n")
    entry = by_slug.get(slug) or {}
    entry.update({'slug': slug, 'name': name, 'cat': 'pdf', 'tagline': tagline, 'title': f'{name} online free — no upload, no sign-up',
                  'instead': instead, 'text': lead, 'meta': meta, 'tags': [name], 'k': k, 'suite': 'pdf'})
    if slug not in by_slug:
        tools.append(entry)
        by_slug[slug] = entry
io.open(tools_path, 'w', encoding='utf-8', newline='\n').write(json.dumps(tools, ensure_ascii=False, indent=2) + '\n')
print('pdf tools:', len(T), '| tools.json now has', len(tools))
