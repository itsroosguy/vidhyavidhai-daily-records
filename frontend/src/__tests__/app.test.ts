import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildExcelBuffer, buildExportFilename, buildSummaryGroups } from '../services/exportService';
import { csvCellEscape, durationToMinutes, minutesToDuration, validateDailyRecord } from '../utils/validation';
import { createEmptyRecordInput } from '../services/storage';
import type { DailyRecord } from '../types/domain';

describe('Voice Recording Validation & Export', () => {
  it('validates district and voice count fields', () => {
    const empty = createEmptyRecordInput();
    const errs = validateDailyRecord(empty);
    expect(errs.district).toBeTruthy();
    expect(errs.voiceCount).toBeTruthy();
    expect(errs.duration).toBeUndefined(); // defaults to 00:00
  });

  it('validates HH:MM duration and converts accurately', () => {
    expect(durationToMinutes('01:45')).toBe(105);
    expect(minutesToDuration(105)).toBe('01:45');
    expect(
      validateDailyRecord({
        ...createEmptyRecordInput(),
        district: 'Cuddalore',
        duration: '00:75',
        voiceCount: '4',
      }).duration,
    ).toBeTruthy();
  });

  it('neutralizes CSV formula injection', () => {
    expect(csvCellEscape('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
  });

  it('builds a formatted 2-sheet Excel (.xlsx) workbook with duration & recording totals', async () => {
    const records: DailyRecord[] = [
      {
        submissionId: 'OMV-20261220-001',
        recordDate: '2026-12-20',
        facilitatorName: 'Priya S',
        facilitatorEmail: 'priya@vidhyavidhai.org',
        district: 'Nagapattinam',
        duration: '01:30',
        voiceCount: 12,
        remarks: 'Good session',
        submittedAtIst: '2026-12-20 14:30:00',
        status: 'SUBMITTED',
        clientSubmissionKey: 'k-1',
      },
      {
        submissionId: 'OMV-20261220-002',
        recordDate: '2026-12-20',
        facilitatorName: 'Divya K',
        facilitatorEmail: 'divya@vidhyavidhai.org',
        district: 'Sivagangai',
        duration: '00:45',
        voiceCount: 8,
        remarks: '',
        submittedAtIst: '2026-12-20 16:00:00',
        status: 'SUBMITTED',
        clientSubmissionKey: 'k-2',
      },
    ];

    expect(buildExportFilename('xlsx', '2026-12-20', '2026-12-20')).toBe(
      'OneMillennials_Voice_Records_2026-12-20.xlsx',
    );
    const groups = buildSummaryGroups(records);
    expect(groups.byDate[0].voiceCount).toBe(20);
    expect(groups.byDate[0].durationMinutes).toBe(135);

    const buffer = await buildExcelBuffer(records);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Records', 'Daily Summary']);
    expect(wb.getWorksheet('Records')?.rowCount).toBe(3);
    expect(wb.getWorksheet('Records')?.getCell('A2').value).toBe('OMV-20261220-001');
  });
});
