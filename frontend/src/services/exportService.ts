import { RECORD_EXPORT_HEADERS } from '../config/defaults';
import type { DailyRecord } from '../types/domain';
import { csvCellEscape, durationToMinutes, minutesToDuration } from '../utils/validation';

export function buildExportFilename(extension: 'xlsx' | 'csv', dateFrom?: string, dateTo?: string): string {
  if (dateFrom && dateTo && dateFrom === dateTo) {
    return `OneMillennials_Voice_Records_${dateFrom}.${extension}`;
  }
  if (dateFrom && dateTo) {
    return `OneMillennials_Voice_Records_${dateFrom}_to_${dateTo}.${extension}`;
  }
  if (dateFrom) {
    return `OneMillennials_Voice_Records_from_${dateFrom}.${extension}`;
  }
  if (dateTo) {
    return `OneMillennials_Voice_Records_up_to_${dateTo}.${extension}`;
  }
  return `OneMillennials_Voice_All_Records.${extension}`;
}

function recordToRow(r: DailyRecord): Array<string | number> {
  return [
    r.submissionId,
    r.recordDate,
    r.facilitatorName,
    r.facilitatorEmail,
    r.district,
    r.duration,
    r.voiceCount,
    r.remarks,
    r.submittedAtIst,
    r.status,
    r.uploadFolderUrl || '',
    r.uploadedFiles || 0,
  ];
}

export interface DailySummaryGroup {
  byDate: Array<{ date: string; entries: number; voiceCount: number; durationMinutes: number }>;
  byDistrict: Array<{ district: string; entries: number; voiceCount: number; durationMinutes: number }>;
  byFacilitator: Array<{ name: string; email: string; entries: number; voiceCount: number; durationMinutes: number }>;
}

export function buildSummaryGroups(records: DailyRecord[]): DailySummaryGroup {
  const dateMap = new Map<string, { date: string; entries: number; voiceCount: number; durationMinutes: number }>();
  const distMap = new Map<string, { district: string; entries: number; voiceCount: number; durationMinutes: number }>();
  const facMap = new Map<string, { name: string; email: string; entries: number; voiceCount: number; durationMinutes: number }>();

  for (const r of records) {
    const mins = durationToMinutes(r.duration);

    const d = dateMap.get(r.recordDate) ?? { date: r.recordDate, entries: 0, voiceCount: 0, durationMinutes: 0 };
    d.entries += 1;
    d.voiceCount += r.voiceCount || 0;
    d.durationMinutes += mins;
    dateMap.set(r.recordDate, d);

    const distKey = r.district || 'Unspecified';
    const dist = distMap.get(distKey) ?? { district: distKey, entries: 0, voiceCount: 0, durationMinutes: 0 };
    dist.entries += 1;
    dist.voiceCount += r.voiceCount || 0;
    dist.durationMinutes += mins;
    distMap.set(distKey, dist);

    const facKey = r.facilitatorEmail.toLowerCase();
    const f = facMap.get(facKey) ?? {
      name: r.facilitatorName,
      email: r.facilitatorEmail,
      entries: 0,
      voiceCount: 0,
      durationMinutes: 0,
    };
    f.entries += 1;
    f.voiceCount += r.voiceCount || 0;
    f.durationMinutes += mins;
    facMap.set(facKey, f);
  }

  return {
    byDate: [...dateMap.values()].sort((a, b) => b.date.localeCompare(a.date)),
    byDistrict: [...distMap.values()].sort((a, b) => b.voiceCount - a.voiceCount),
    byFacilitator: [...facMap.values()].sort((a, b) => b.voiceCount - a.voiceCount || a.name.localeCompare(b.name)),
  };
}

export async function buildExcelBuffer(records: DailyRecord[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'One Millennials Voice · Daily Records';
  wb.created = new Date();

  const ws = wb.addWorksheet('Records', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const colWidths = [20, 14, 22, 28, 16, 16, 26, 38, 22, 13, 42, 15];
  ws.columns = RECORD_EXPORT_HEADERS.map((header, i) => ({
    header,
    key: `col_${i}`,
    width: colWidths[i] ?? 18,
  }));

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFAF8F2' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1B2C' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = { bottom: { style: 'medium', color: { argb: 'FF1EA7FF' } } };
  });

  for (const rec of records) {
    const row = ws.addRow(recordToRow(rec));
    row.eachCell((cell, colNumber) => {
      cell.alignment = { vertical: 'top', wrapText: colNumber === 8 };
      if (colNumber === 1 || colNumber === 2 || colNumber === 6 || colNumber === 9) {
        cell.numFmt = '@';
      }
      if (colNumber === 7 || colNumber === 12) {
        cell.numFmt = '#,##0';
      }
      cell.border = { bottom: { style: 'thin', color: { argb: 'FFDFD7C2' } } };
    });
  }

  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(records.length + 1, 1), column: RECORD_EXPORT_HEADERS.length },
  };

  // Summary tab
  const summaryWs = wb.addWorksheet('Daily Summary');
  const groups = buildSummaryGroups(records);

  const addSection = (title: string, headers: string[], rows: Array<Array<string | number>>) => {
    const tRow = summaryWs.addRow([title]);
    tRow.font = { bold: true, size: 12, color: { argb: 'FF006BB8' } };
    const hRow = summaryWs.addRow(headers);
    hRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFAF8F2' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1B2C' } };
    });
    for (const r of rows) summaryWs.addRow(r);
    summaryWs.addRow([]);
  };

  addSection(
    'By Date',
    ['Date', 'Entries', 'Voice Recordings', 'Total Duration (HH:MM)'],
    groups.byDate.map((d) => [d.date, d.entries, d.voiceCount, minutesToDuration(d.durationMinutes)]),
  );
  addSection(
    'By District',
    ['District', 'Entries', 'Voice Recordings', 'Total Duration (HH:MM)'],
    groups.byDistrict.map((d) => [d.district, d.entries, d.voiceCount, minutesToDuration(d.durationMinutes)]),
  );
  addSection(
    'By Facilitator',
    ['Facilitator Name', 'Email', 'Entries', 'Voice Recordings', 'Total Duration (HH:MM)'],
    groups.byFacilitator.map((f) => [
      f.name,
      f.email,
      f.entries,
      f.voiceCount,
      minutesToDuration(f.durationMinutes),
    ]),
  );

  summaryWs.columns = [{ width: 26 }, { width: 32 }, { width: 14 }, { width: 18 }, { width: 22 }];

  return (await wb.xlsx.writeBuffer()) as ArrayBuffer;
}

export async function downloadExcelExport(
  records: DailyRecord[],
  dateFrom?: string,
  dateTo?: string,
): Promise<string> {
  const buffer = await buildExcelBuffer(records);
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = buildExportFilename('xlsx', dateFrom, dateTo);
  triggerDownload(blob, filename);
  return filename;
}

export function downloadCsvExport(
  records: DailyRecord[],
  dateFrom?: string,
  dateTo?: string,
): string {
  const lines = [
    RECORD_EXPORT_HEADERS.map(csvCellEscape).join(','),
    ...records.map((r) => recordToRow(r).map(csvCellEscape).join(',')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const filename = buildExportFilename('csv', dateFrom, dateTo);
  triggerDownload(blob, filename);
  return filename;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
