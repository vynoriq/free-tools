/* The full list of Vynoriq PDF tools, grouped like the big PDF sites, with each tool's own app icon
   (notch tile + V badge). Small on purpose: PDF Studio and every one-job PDF page import it. */
import { h } from '../../kit/kit';
import './catalog.css';

export interface PdfTool { slug: string; name: string; ico: string; text: string }

export const PDF_GROUPS: { title: string; tools: PdfTool[] }[] = [
  { title: 'Organize', tools: [
    { slug: 'merge-pdf', name: 'Merge PDF', ico: 'plus', text: 'Join PDFs into one file.' },
    { slug: 'split-pdf', name: 'Split PDF', ico: 'copy', text: 'Cut a PDF into parts.' },
    { slug: 'organize-pdf', name: 'Organize PDF', ico: 'copy', text: 'Drag pages into a new order.' },
    { slug: 'delete-pdf-pages', name: 'Delete pages', ico: 'trash', text: 'Remove pages you do not need.' },
    { slug: 'extract-pdf-pages', name: 'Extract pages', ico: 'file', text: 'Save chosen pages as a new PDF.' },
    { slug: 'rotate-pdf', name: 'Rotate PDF', ico: 'rotate', text: 'Turn pages the right way up.' },
    { slug: 'reverse-pdf', name: 'Reverse pages', ico: 'rotate', text: 'Last page first.' },
    { slug: 'add-blank-page', name: 'Add blank page', ico: 'plus', text: 'Insert empty pages anywhere.' },
  ] },
  { title: 'Optimize and repair', tools: [
    { slug: 'compress-pdf', name: 'Compress PDF', ico: 'download', text: 'Make big scans smaller.' },
    { slug: 'repair-pdf', name: 'Repair PDF', ico: 'check', text: 'Fix a damaged PDF.' },
    { slug: 'grayscale-pdf', name: 'Grayscale PDF', ico: 'print', text: 'Black and white for printing.' },
    { slug: 'resize-pdf', name: 'Resize to A4', ico: 'file', text: 'One paper size for every page.' },
    { slug: 'n-up-pdf', name: '2 or 4 pages per sheet', ico: 'print', text: 'Save paper when printing.' },
    { slug: 'crop-pdf', name: 'Crop PDF', ico: 'copy', text: 'Trim page margins.' },
  ] },
  { title: 'Convert', tools: [
    { slug: 'jpg-to-pdf', name: 'JPG to PDF', ico: 'image', text: 'Photos into one PDF.' },
    { slug: 'pdf-to-jpg', name: 'PDF to JPG', ico: 'image', text: 'Every page as a picture.' },
    { slug: 'pdf-to-png', name: 'PDF to PNG', ico: 'image', text: 'Sharp images of every page.' },
    { slug: 'pdf-to-text', name: 'PDF to Text', ico: 'file', text: 'Copy out all the text.' },
    { slug: 'office-to-pdf', name: 'Word / Excel to PDF', ico: 'file', text: 'Office files to PDF.' },
  ] },
  { title: 'Edit and sign', tools: [
    { slug: 'pdf-studio', name: 'PDF Studio', ico: 'file', text: 'All-in-one editor: merge, reorder, number, stamp.' },
    { slug: 'sign-pdf', name: 'Sign PDF', ico: 'edit', text: 'Draw your signature on a page.' },
    { slug: 'add-page-numbers', name: 'Page numbers', ico: 'edit', text: 'Add "Page 1 of 9".' },
    { slug: 'watermark-pdf', name: 'Watermark', ico: 'eye', text: 'Stamp DRAFT or CONFIDENTIAL.' },
    { slug: 'pdf-metadata', name: 'Edit PDF info', ico: 'edit', text: 'Title, author and keywords.' },
  ] },
];

export const PDF_TOOLS: PdfTool[] = PDF_GROUPS.flatMap((g) => g.tools);

/** Every PDF tool, grouped, with its app icon. `current` is marked, not linked. */
export function pdfToolsGrid(current: string, heading = `All ${PDF_TOOLS.length} free PDF tools`): HTMLElement {
  return h('nav', { class: 'pdf-cat', 'aria-label': 'All PDF tools' },
    h('div', { class: 'pdf-cat-head' }, h('h2', {}, heading),
      h('p', {}, 'Every tool is free: no paid plan, no sign-up, no watermark. Your files stay on your device.')),
    ...PDF_GROUPS.map((g) => h('section', {},
      h('h3', {}, g.title),
      h('div', { class: 'pdf-cat-grid' }, ...g.tools.map((t) => {
        const here = t.slug === current;
        return h(here ? 'span' : 'a', { class: here ? 'pdf-cat-card here' : 'pdf-cat-card', ...(here ? { 'aria-current': 'page' } : { href: `../${t.slug}/` }) },
          h('img', { src: `../icons/${t.slug}.webp?v=3`, alt: '', width: 44, height: 44, loading: 'lazy', decoding: 'async' }),
          h('span', {}, h('b', {}, t.name), h('small', {}, here ? 'You are here' : t.text)));
      })))));
}
