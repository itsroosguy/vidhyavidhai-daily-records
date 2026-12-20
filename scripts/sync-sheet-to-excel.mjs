/**
 * Syncs Google Sheet tabs ("Sheet1", "Lists", "Log", "Records", "Schools", "Settings")
 * into a local formatted Excel (.xlsx) workbook atomically.
 *
 * Intentionally excludes the "Users" tab so salted password hashes are never written to Excel.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ExcelJS = require('/Users/roosstudiox/Documents/vidhyavidhai-daily-records/frontend/node_modules/exceljs');

const SPREADSHEET_ID = '10ovTU2TAQTcTq5Z775V5R1AvddxddljhEMxHWBP6Aqc';
const OUT_DIR = '/Users/roosstudiox/Documents/vidhyavidhai-daily-records/exports';
const OUT_FILE = path.join(OUT_DIR, 'One_Millennials_Voice_Live.xlsx');
const TMP_FILE = path.join(OUT_DIR, '.One_Millennials_Voice_Live.tmp.xlsx');
const EXCLUDED_TABS = new Set(['Users']);

function nowIst() {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(new Date())
    .replace(',', '');
}

function parseReadAllJson(output) {
  const sections = [];
  const parts = output.split(/^--- (.+?) ---\r?\n/gm);
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i].trim();
    const rawJson = (parts[i + 1] || '').trim();
    if (!title || !rawJson) continue;
    let rows = [];
    try {
      rows = JSON.parse(rawJson);
    } catch {
      rows = [];
    }
    sections.push({ title, rows: Array.isArray(rows) ? rows : [] });
  }
  return sections;
}

function safeExcelName(name) {
  return String(name || 'Sheet')
    .replace(/[\\/*?:[\]]+/g, ' ')
    .trim()
    .slice(0, 31) || 'Sheet';
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const raw = execFileSync('gsheets', ['readonly', 'read-all', SPREADSHEET_ID, '--json'], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });

  const sections = parseReadAllJson(raw);
  if (sections.length === 0) {
    throw new Error('No tabs returned from gsheets readonly read-all.');
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vidhya Vidhai Daily Records Sync';
  wb.modified = new Date();

  const summaryRows = [];
  for (const sec of sections) {
    if (EXCLUDED_TABS.has(sec.title)) continue;

    const sheetName = safeExcelName(sec.title);
    const ws = wb.addWorksheet(sheetName, {
      views: [{ state: 'frozen', ySplit: 1 }],
    });

    const maxCols = Math.max(1, ...sec.rows.map((r) => (Array.isArray(r) ? r.length : 0)));
    for (let rIdx = 0; rIdx < sec.rows.length; rIdx++) {
      const srcRow = Array.isArray(sec.rows[rIdx]) ? sec.rows[rIdx] : [];
      const row = ws.addRow(srcRow.map((cell) => (cell === null || cell === undefined ? '' : String(cell))));
      if (rIdx === 0) {
        row.height = 26;
        row.eachCell((c) => {
          c.font = { bold: true, color: { argb: 'FFFAF8F2' }, size: 11 };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1B2C' } };
          c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
        });
      } else {
        row.eachCell((c) => {
          c.alignment = { vertical: 'top', wrapText: true };
        });
      }
    }

    for (let c = 1; c <= maxCols; c++) {
      const headerLen = String(sec.rows[0]?.[c - 1] || '').trim().length;
      let maxLen = Math.max(12, headerLen + 4);
      for (let r = 1; r < Math.min(sec.rows.length, 50); r++) {
        const len = String(sec.rows[r]?.[c - 1] || '').length;
        if (len > maxLen) maxLen = len;
      }
      ws.getColumn(c).width = Math.min(48, maxLen + 2);
    }

    if (sec.rows.length >= 1) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(sec.rows.length, 1), column: maxCols },
      };
    }

    const dataRowCount = Math.max(0, sec.rows.length - 1);
    summaryRows.push([sec.title, dataRowCount]);
  }

  const metaWs = wb.addWorksheet('Sync Info');
  metaWs.addRow(['Field', 'Value']).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFAF8F2' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A1B2C' } };
  });
  metaWs.addRow(['Source Google Sheet ID', SPREADSHEET_ID]);
  metaWs.addRow(['Last Synced (IST)', nowIst()]);
  metaWs.addRow(['Excluded for Security', 'Users (password hashes never exported)']);
  metaWs.addRow([]);
  metaWs.addRow(['Tab Name', 'Data Rows']).eachCell((c) => {
    c.font = { bold: true };
  });
  for (const [tabName, count] of summaryRows) {
    metaWs.addRow([tabName, count]);
  }
  metaWs.columns = [{ width: 30 }, { width: 46 }];

  await wb.xlsx.writeFile(TMP_FILE);
  fs.renameSync(TMP_FILE, OUT_FILE);

  console.log(`Synced ${summaryRows.length} tabs to ${OUT_FILE} at ${nowIst()} IST`);
  for (const [tabName, count] of summaryRows) {
    console.log(`  - ${tabName}: ${count} data rows`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
