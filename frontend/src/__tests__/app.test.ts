import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildExcelBuffer, buildExportFilename, buildSummaryGroups } from '../services/exportService';
import { csvCellEscape, validateDailyRecord } from '../utils/validation';
import { createEmptyRecordInput } from '../services/storage';
import type { DailyRecord } from '../types/domain';

describe('Validation & Export', () => {
  it('validates required daily record fields', () => {
    const empty = createEmptyRecordInput();
    const errs = validateDailyRecord(empty);
    expect(errs.district).toBeTruthy();
    expect(errs.schoolName).toBeTruthy();
    expect(errs.summary).toBeTruthy();
  });

  it('rejects non-11-digit UDISE and bad external URLs', () => {
    const input = {
      ...createEmptyRecordInput(),
      district: 'Cuddalore',
      schoolName: 'Test School',
      udiseCode: '12345',
      summary: 'Valid summary text',
      externalLink: 'ftp://bad.example.com',
    };
    const errs = validateDailyRecord(input);
    expect(errs.udiseCode).toBeTruthy();
    expect(errs.externalLink).toBeTruthy();
  });

  it('neutralizes CSV formula injection', () => {
    expect(csvCellEscape('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(csvCellEscape('Safe, value')).toBe('"Safe, value"');
  });

  it('builds a formatted 2-sheet Excel (.xlsx) workbook with summary totals', async () => {
    const records: DailyRecord[] = [
      {
        submissionId: 'VV-20261220-001',
        recordDate: '2026-12-20',
        facilitatorName: 'Priya S',
        facilitatorEmail: 'priya@vidhyavidhai.org',
        district: 'Cuddalore',
        schoolName: 'GHSS Cuddalore',
        udiseCode: '33180100101',
        activityType: 'Voice Record',
        gradeClass: '10-A',
        participants: 35,
        language: 'Tamil',
        summary: 'Great engagement from grade 10 students.',
        followUpNeeded: 'Yes',
        followUpDetails: 'Call headmaster Monday',
        attachmentLinks: ['https://drive.google.com/file/d/abc/view'],
        externalLink: '',
        submittedAtIst: '2026-12-20 14:30:00',
        status: 'SUBMITTED',
        clientSubmissionKey: 'k-1',
      },
    ];

    expect(buildExportFilename('xlsx', '2026-12-20', '2026-12-20')).toBe(
      'VidhyaVidhai_Daily_Records_2026-12-20.xlsx',
    );
    const groups = buildSummaryGroups(records);
    expect(groups.byDate[0].participants).toBe(35);
    expect(groups.byDate[0].followUps).toBe(1);

    const buffer = await buildExcelBuffer(records);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Records', 'Daily Summary']);
    expect(wb.getWorksheet('Records')?.rowCount).toBe(2);
    expect(wb.getWorksheet('Records')?.getCell('A2').value).toBe('VV-20261220-001');
  });
});
