import { PDFDocument } from 'pdf-lib';
import { nextTransmittalNo, parseDocName, transmittalPdf } from '../src/tools/transmittal-maker/core';

describe('Transmittal Maker', () => {
  it('reads number, revision and title from file names', () => {
    expect(parseDocName('PRJ01-ABC-ZZ-01-DR-A-1001_P02.pdf')).toEqual({ docNo: 'PRJ01-ABC-ZZ-01-DR-A-1001', rev: 'P02', title: '' });
    expect(parseDocName('PRJ01-ABC-ZZ-01-DR-A-1001_P02 Ground floor plan.pdf')).toEqual({ docNo: 'PRJ01-ABC-ZZ-01-DR-A-1001', rev: 'P02', title: 'Ground floor plan' });
    expect(parseDocName('DEMO-MEP-SD-2101 Rev 03.pdf')).toMatchObject({ docNo: 'DEMO-MEP-SD-2101', rev: '03' });
    expect(parseDocName('Method statement.docx')).toEqual({ docNo: 'Method statement', rev: '', title: '' });
  });
  it('counts transmittal numbers up', () => {
    expect(nextTransmittalNo(null)).toBe('TR-0001');
    expect(nextTransmittalNo('TR-0007')).toBe('TR-0008');
    expect(nextTransmittalNo('PRJ01-TRN-099')).toBe('PRJ01-TRN-100');
  });
  it('makes a PDF that runs onto more pages for long lists', async () => {
    const docs = Array.from({ length: 70 }, (_, i) => ({ docNo: `PRJ01-ABC-ZZ-01-DR-A-${1000 + i}`, rev: 'P01', title: 'Floor plan — level ' + i, format: 'PDF', copies: 1 }));
    const pdf = await transmittalPdf({ number: 'TR-0001', date: '2026-11-28', project: 'PRJ01 Sample Tower', company: 'DEMO Co', from: 'Contractor', to: 'Consultant',
      attention: 'Document controller', purpose: 'For Approval', respondBy: '', remarks: 'Please return comments within 14 days.', docs });
    const d = await PDFDocument.load(pdf);
    expect(d.getPageCount()).toBeGreaterThan(1);
  });
});
