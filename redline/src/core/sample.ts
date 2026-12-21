import { PDFDocument, StandardFonts, rgb, type PDFPage, type PDFFont } from 'pdf-lib';

/**
 * Invented sample shop drawing in two revisions, so people can try the tool
 * without using real project documents. Nothing here comes from a real project.
 */
const W = 1191, H = 842; // A3 landscape, points

function sheet(page: PDFPage, font: PDFFont, bold: PDFFont, rev: 'P01' | 'P02') {
  const ink = rgb(0.1, 0.1, 0.12), thin = rgb(0.55, 0.57, 0.6);
  // Frame and title block.
  page.drawRectangle({ x: 20, y: 20, width: W - 40, height: H - 40, borderColor: ink, borderWidth: 1.5 });
  const tbx = W - 300;
  page.drawRectangle({ x: tbx, y: 20, width: 280, height: 200, borderColor: ink, borderWidth: 1.2 });
  for (const yy of [60, 100, 140, 180]) page.drawLine({ start: { x: tbx, y: yy }, end: { x: W - 20, y: yy }, thickness: 0.6, color: ink });
  const t = (s: string, x: number, y: number, size = 9, f = font, c = ink) => page.drawText(s, { x, y, size, font: f, color: c });
  t('SAMPLE TOWER - DEMO ONLY', tbx + 10, 195, 11, bold);
  t('Ground floor - pump room layout', tbx + 10, 158, 10);
  t('Shop drawing', tbx + 10, 118, 10);
  t('Drawing no.', tbx + 10, 84, 7, font, thin); t('DEMO-SUB-ZZ-00-SD-M-2101', tbx + 10, 70, 9.5, bold);
  t('Rev', tbx + 210, 84, 7, font, thin); t(rev, tbx + 210, 70, 12, bold);
  t('Scale 1:50 @ A3', tbx + 10, 38, 8); t(rev === 'P01' ? 'Issued for review' : 'Re-issued with site changes', tbx + 120, 38, 8);

  // Grid.
  const gx = [90, 330, 570, 810], gy = [700, 500, 300, 110];
  gx.forEach((x, i) => {
    page.drawLine({ start: { x, y: 80 }, end: { x, y: 760 }, thickness: 0.5, color: thin, dashArray: [10, 4, 2, 4] });
    page.drawCircle({ x, y: 785, size: 12, borderColor: ink, borderWidth: 0.8 }); t(String(i + 1), x - 3, 781, 10, bold);
  });
  gy.forEach((y, i) => {
    page.drawLine({ start: { x: 60, y }, end: { x: 860, y }, thickness: 0.5, color: thin, dashArray: [10, 4, 2, 4] });
    page.drawCircle({ x: 40, y, size: 12, borderColor: ink, borderWidth: 0.8 }); t('ABCD'[i]!, 36, y - 4, 10, bold);
  });

  // Walls of the pump room.
  const wall = (x: number, y: number, w: number, h: number) => page.drawRectangle({ x, y, width: w, height: h, color: rgb(0.2, 0.2, 0.24) });
  wall(90, 690, 720, 12); wall(90, 110, 720, 12); wall(90, 110, 12, 592); wall(798, 110, 12, 592);
  // Internal wall: moves 60pt to the right in P02.
  const iw = rev === 'P01' ? 450 : 510;
  wall(iw, 300, 10, 402);
  // Door in the internal wall.
  page.drawRectangle({ x: iw - 1, y: 360, width: 12, height: 70, color: rgb(1, 1, 1) });

  // Pumps.
  const pump = (x: number, y: number, label: string) => {
    page.drawRectangle({ x, y, width: 90, height: 60, borderColor: ink, borderWidth: 1 });
    page.drawCircle({ x: x + 45, y: y + 30, size: 18, borderColor: ink, borderWidth: 0.8 });
    t(label, x + 8, y - 14, 8);
  };
  pump(150, 560, 'P-01 duty pump');
  pump(150, 420, 'P-02 standby pump');
  if (rev === 'P02') pump(620, 560, 'P-03 jockey pump (added)');

  // Pipe run: in P02 the riser shifts down.
  const pipeY = rev === 'P01' ? 650 : 620;
  page.drawLine({ start: { x: 240, y: 590 }, end: { x: 330, y: 590 }, thickness: 3, color: rgb(0.1, 0.35, 0.8) });
  page.drawLine({ start: { x: 330, y: 590 }, end: { x: 330, y: pipeY }, thickness: 3, color: rgb(0.1, 0.35, 0.8) });
  page.drawLine({ start: { x: 330, y: pipeY }, end: { x: 760, y: pipeY }, thickness: 3, color: rgb(0.1, 0.35, 0.8) });
  t(rev === 'P01' ? '150 dia. header at +3.10' : '150 dia. header at +2.85', 520, pipeY + 8, 8);

  // Tank.
  page.drawRectangle({ x: 560, y: 160, width: 200, height: 110, borderColor: ink, borderWidth: 1, borderDashArray: [6, 3] });
  t('Break tank 20 m3 (by others)', 575, 252, 9);

  // Notes.
  t('Notes', 900, 740, 10, bold);
  const notes = ['1. All dimensions in mm unless noted.', '2. Do not scale.', '3. Sample drawing for PlanMark.', '   Not a real project.'];
  notes.forEach((n, i) => t(n, 900, 722 - i * 14, 8));
}

export async function samplePdf(rev: 'P01' | 'P02'): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  sheet(doc.addPage([W, H]), font, bold, rev);
  doc.setCreator('Vynoriq PlanMark');
  doc.setTitle(`DEMO-SUB-ZZ-00-SD-M-2101 ${rev}`);
  doc.setProducer('Vynoriq PlanMark');
  return doc.save();
}

export const SAMPLE_NAME = (rev: 'P01' | 'P02') => `DEMO-SUB-ZZ-00-SD-M-2101_${rev}.pdf`;
