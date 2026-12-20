import { RECORD_EXPORT_HEADERS } from '../config/defaults';
import type { DailyRecord } from '../types/domain';
import { csvCellEscape } from '../utils/validation';

export function buildExportFilename(extension: 'xlsx' | 'csv', dateFrom?: string, dateTo?: string): string {
  if (dateFrom && dateTo && dateFrom === dateTo) {
    return `VidhyaVidhai_Daily_Records_${dateFrom}.${extension}`;
  }
  if (dateFrom && dateTo) {
    return `VidhyaVidhai_Records_${dateFrom}_to_${dateTo}.${extension}`;
  }
  if (dateFrom) {
    return `VidhyaVidhai_Records_from_${dateFrom}.${extension}`;
  }
  if (dateTo) {
    return `VidhyaVidhai_Records_up_to_${dateTo}.${extension}`;
  }
  return `VidhyaVidhai_All_Records.${extension}`;
}

function recordToRow(r: DailyRecord): Array<string | number> {
  return [
    r.submissionId,
    r.recordDate,
    r.facilitatorName,
    r.facilitatorEmail,
    r.district,
    r.schoolName,
    r.udiseCode,
    r.activityType,
    r.gradeClass,
    r.participants,
    r.language,
    r.summary,
    r.followUpNeeded,
    r.followUpDetails,
    r.attachmentLinks.join('\n'),
    r.externalLink,
    r.submittedAtIst,
    r.status,
  ];
}

export interface DailySummaryGroup {
  byDate: Array<{ date: string; records: number; participants: number; followUps: number }>;
  byFacilitator: Array<{ name: string; email: string; records: number; participants: number }>;
  byDistrict: Array<{ district: string; records: number; participants: number }>;
}

export function buildSummaryGroups(records: DailyRecord[]): DailySummaryGroup {
  const dateMap = new Map<string, { date: string; records: number; participants: number; followUps: number }>();
  const facMap = new Map<string, { name: string; email: string; records: number; participants: number }>();
  const distMap = new Map<string, { district: string; records: number; participants: number }>();

  for (const r of records) {
    const d = dateMap.get(r.recordDate) ?? { date: r.recordDate, records: 0, participants: 0, followUps: 0 };
    d.records += 1;
    d.participants += r.participants || 0;
    if (r.followUpNeeded === 'Yes') d.followUps += 1;
    dateMap.set(r.recordDate, d);

    const facKey = r.facilitatorEmail.toLowerCase();
    const f = facMap.get(facKey) ?? { name: r.facilitatorName, email: r.facilitatorEmail, records: 0, participants: 0 };
    f.records += 1;
    f.participants += r.participants || 0;
    facMap.set(facKey, f);

    const distKey = r.district || 'Unspecified';
    const dist = distMap.get(distKey) ?? { district: distKey, records: 0, participants: 0 };
    dist.records += 1;
    dist.participants += r.participants || 0;
    distMap.set(distKey, dist);
  }

  return {
    byDate: [...dateMap.values()].sort((a, b) => b.date.localeCompare(a.date)),
    byFacilitator: [...facMap.values()].sort((a, b) => b.records - a.records || a.name.localeCompare(b.name)),
    byDistrict: [...distMap.values()].sort((a, b) => b.records - a.records),
  };
}

/**
 * Generates an Excel (.xlsx) workbook buffer (code-split lazy import of ExcelJS).
 */
export async function buildExcelBuffer(records: DailyRecord[]): Promise<ArrayBuffer> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vidhya Vidhai Daily Records';
  wb.created = new Date();

  const ws = wb.addWorksheet('Records', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const colWidths = [18, 13, 22, 28, 15, 32, 15, 20, 14, 14, 12, 42, 14, 28, 34, 32, 20, 12];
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
    cell.border = {
      bottom: { style: 'medium', color: { argb: 'FF1EA7FF' } },
    };
  });

  for (const rec of records) {
    const row = ws.addRow(recordToRow(rec));
    row.eachCell((cell, colNumber) => {
      cell.alignment = { vertical: 'top', wrapText: colNumber === 12 || colNumber === 14 || colNumber === 15 };
      if (colNumber === 1 || colNumber === 2 || colNumber === 7 || colNumber === 9 || colNumber === 17) {
        cell.numFmt = '@';
      }
      if (colNumber === 10) {
        cell.numFmt = '#,##0';
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFDFD7C2' } },
      };
    });
  }

  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(records.length + 1, 1), column: RECORD_EXPORT_HEADERS.length },
  };

  // Second sheet: Daily Summary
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
    for (const r of rows) {
      summaryWs.addRow(r);
    }
    summaryWs.addRow([]);
  };

  addSection(
    'By Date',
    ['Date', 'Records', 'Participants', 'Follow-ups'],
    groups.byDate.map((d) => [d.date, d.records, d.participants, d.followUps]),
  );
  addSection(
    'By District',
    ['District', 'Records', 'Participants'],
    groups.byDistrict.map((d) => [d.district, d.records, d.participants]),
  );
  addSection(
    'By Facilitator',
    ['Facilitator Name', 'Email', 'Records', 'Participants'],
    groups.byFacilitator.map((f) => [f.name, f.email, f.records, f.participants]),
  );

  summaryWs.columns = [{ width: 26 }, { width: 32 }, { width: 16 }, { width: 16 }];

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
