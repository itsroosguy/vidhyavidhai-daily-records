import React, { useMemo, useState } from 'react';
import { Download, ExternalLink, FileSpreadsheet, FolderOpen, RefreshCw, Search } from 'lucide-react';
import { DISTRICT_OPTIONS, GOOGLE_SHEET_RECORDS_URL } from '../config/defaults';
import type { DailyRecord, RecordFilters } from '../types/domain';
import { downloadCsvExport, downloadExcelExport } from '../services/exportService';
import { formatShortDate, getMonthStartIstISO, getTodayIstISO, shiftIsoDate } from '../utils/date';
import { durationToMinutes, minutesToDuration } from '../utils/validation';
import { RecordDetailDialog } from './RecordDetailDialog';

interface AdminDashboardViewProps {
  records: DailyRecord[];
  loading: boolean;
  onRefresh: () => void;
  onArchive: (submissionId: string) => void;
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  records,
  loading,
  onRefresh,
  onArchive,
}) => {
  const today = getTodayIstISO();
  const [filters, setFilters] = useState<RecordFilters>({
    dateFrom: today,
    dateTo: today,
    facilitatorEmail: '',
    district: '',
    search: '',
  });
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState('');
  const [selected, setSelected] = useState<DailyRecord | null>(null);

  const facilitators = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of records) {
      map.set(r.facilitatorEmail.toLowerCase(), r.facilitatorName || r.facilitatorEmail);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [records]);

  const filtered = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return records.filter((r) => {
      if (filters.dateFrom && r.recordDate < filters.dateFrom) return false;
      if (filters.dateTo && r.recordDate > filters.dateTo) return false;
      if (filters.facilitatorEmail && r.facilitatorEmail.toLowerCase() !== filters.facilitatorEmail) {
        return false;
      }
      if (filters.district && r.district !== filters.district) return false;
      if (q) {
        const hay = `${r.submissionId} ${r.facilitatorName} ${r.facilitatorEmail} ${r.district} ${r.remarks}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, filters]);

  const kpis = useMemo(() => {
    const totalVoice = filtered.reduce((sum, r) => sum + (r.voiceCount || 0), 0);
    const totalMinutes = filtered.reduce((sum, r) => sum + durationToMinutes(r.duration), 0);
    const activeFacilitators = new Set(filtered.map((r) => r.facilitatorEmail.toLowerCase())).size;
    const districtsCovered = new Set(filtered.map((r) => r.district)).size;
    const todayTotal = records.filter((r) => r.recordDate === today).length;
    return {
      entries: filtered.length,
      todayTotal,
      totalVoice,
      totalDuration: minutesToDuration(totalMinutes),
      activeFacilitators,
      districtsCovered,
    };
  }, [filtered, records, today]);

  const applyPreset = (preset: 'today' | 'yesterday' | '7d' | 'month' | 'all') => {
    if (preset === 'today') setFilters((f) => ({ ...f, dateFrom: today, dateTo: today }));
    else if (preset === 'yesterday') {
      const y = shiftIsoDate(today, -1);
      setFilters((f) => ({ ...f, dateFrom: y, dateTo: y }));
    } else if (preset === '7d') {
      setFilters((f) => ({ ...f, dateFrom: shiftIsoDate(today, -6), dateTo: today }));
    } else if (preset === 'month') {
      setFilters((f) => ({ ...f, dateFrom: getMonthStartIstISO(today), dateTo: today }));
    } else {
      setFilters((f) => ({ ...f, dateFrom: '', dateTo: '' }));
    }
  };

  const handleExcelExport = async () => {
    setExporting(true);
    setExportMessage('');
    try {
      const filename = await downloadExcelExport(filtered, filters.dateFrom, filters.dateTo);
      setExportMessage(`Downloaded ${filename} (${filtered.length} entries)`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Excel export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleCsvExport = () => {
    const filename = downloadCsvExport(filtered, filters.dateFrom, filters.dateTo);
    setExportMessage(`Downloaded ${filename} (${filtered.length} entries)`);
  };

  return (
    <div className="w-full max-w-[1120px] mx-auto space-y-5">
      {/* High-visibility Live Report Spotlight */}
      <div className="rounded-2xl bg-[#0A1B2C] text-[#FAF8F2] p-5 sm:p-6 shadow-[0_14px_34px_rgba(10,27,44,0.16)] border border-[#1EA7FF]/35 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="w-11 h-11 rounded-xl bg-[#1EA7FF]/18 border border-[#1EA7FF]/45 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5 text-[#1EA7FF]" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg sm:text-xl font-semibold text-white">Live Voice Records Report</h1>
            <p className="text-xs sm:text-sm text-[#CBD5E1] mt-0.5 vv-num">
              <strong className="text-white">{records.length}</strong> total submission(s) saved in Google Sheets ·{' '}
              <strong className="text-[#7DD3FC]">{kpis.totalVoice}</strong> voice recordings ({kpis.totalDuration}) in selected filter
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href={GOOGLE_SHEET_RECORDS_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-[#F5F2E9] text-[#0A1B2C] text-sm font-semibold py-2.5 px-4 transition-colors"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#047857]" aria-hidden="true" />
            Open Google Sheet
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={handleExcelExport}
            disabled={exporting || filtered.length === 0}
            className="vv-btn-accent text-sm py-2.5 px-4 disabled:opacity-50"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            {exporting ? 'Preparing...' : `Download Excel (${filtered.length})`}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Voice Recordings', value: kpis.totalVoice, sub: 'total collected' },
          { label: 'Total Duration', value: kpis.totalDuration, sub: 'hours:minutes' },
          { label: 'Entries', value: kpis.entries, sub: `${kpis.todayTotal} today` },
          { label: 'Active Facilitators', value: kpis.activeFacilitators, sub: 'submitted' },
          { label: 'Districts', value: `${kpis.districtsCovered}/3`, sub: 'covered' },
        ].map((card) => (
          <div key={card.label} className="vv-card p-4">
            <p className="text-xs font-medium text-[#33475B]">{card.label}</p>
            <p className="text-2xl font-semibold text-[#0A1B2C] vv-num mt-1">{card.value}</p>
            <p className="text-[11px] text-[#5F7082] mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="vv-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#0A1B2C]">Filter & Browse Entries</h2>
            <p className="text-xs text-[#33475B] mt-0.5">
              Use the quick dates or dropdowns below — Excel & CSV downloads match your current filters.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={onRefresh} disabled={loading} className="vv-btn-secondary text-xs py-2 px-3">
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleCsvExport}
              disabled={filtered.length === 0}
              className="vv-btn-secondary text-xs py-2 px-3"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              CSV
            </button>
          </div>
        </div>

        {exportMessage && (
          <p role="status" className="text-xs font-medium text-[#047857] bg-[#ECFDF5] border border-[#047857]/25 rounded-lg px-3 py-2">
            {exportMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[#33475B]">Quick date:</span>
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: 'Last 7 days' },
            { id: 'month', label: 'This month' },
            { id: 'all', label: 'All records' },
          ].map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id as 'today' | 'yesterday' | '7d' | 'month' | 'all')}
              className="px-3 py-1 rounded-full text-xs font-medium border border-[#C7BEA7] bg-white hover:bg-[#E8F6FF] hover:border-[#0284C7] cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label htmlFor="flt-from" className="block text-xs font-medium text-[#33475B] mb-1">From</label>
            <input
              id="flt-from"
              type="date"
              value={filters.dateFrom}
              onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
              className="vv-input py-2 text-sm vv-num"
            />
          </div>
          <div>
            <label htmlFor="flt-to" className="block text-xs font-medium text-[#33475B] mb-1">To</label>
            <input
              id="flt-to"
              type="date"
              value={filters.dateTo}
              onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
              className="vv-input py-2 text-sm vv-num"
            />
          </div>
          <div>
            <label htmlFor="flt-fac" className="block text-xs font-medium text-[#33475B] mb-1">Facilitator</label>
            <select
              id="flt-fac"
              value={filters.facilitatorEmail}
              onChange={(e) => setFilters({ ...filters, facilitatorEmail: e.target.value })}
              className="vv-input py-2 text-sm"
            >
              <option value="">All facilitators</option>
              {facilitators.map(([email, name]) => (
                <option key={email} value={email}>{name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="flt-dist" className="block text-xs font-medium text-[#33475B] mb-1">District</label>
            <select
              id="flt-dist"
              value={filters.district}
              onChange={(e) => setFilters({ ...filters, district: e.target.value })}
              className="vv-input py-2 text-sm"
            >
              <option value="">All districts</option>
              {DISTRICT_OPTIONS.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            placeholder="Search facilitator, district, ID, or remarks..."
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            className="vv-input pl-10 py-2 text-sm"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] px-4 py-12 text-center text-sm text-[#33475B]">
            {loading ? 'Loading records from Google Sheets...' : 'No records match your filters.'}
          </div>
        ) : (
          <div className="vv-table-wrapper rounded-xl border border-[#DFD7C2]" tabIndex={0} role="region" aria-label="Filtered voice records table">
            <table className="vv-table">
              <thead>
                <tr>
                  <th>Date & ID</th>
                  <th>Facilitator</th>
                  <th>District</th>
                  <th>Duration</th>
                  <th>Voice Recordings</th>
                  <th>Drive Files</th>
                  <th>Remarks</th>
                  <th>Submitted (IST)</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((rec) => (
                  <tr
                    key={rec.submissionId}
                    onClick={() => setSelected(rec)}
                    className="cursor-pointer"
                  >
                    <th>
                      <div className="text-xs font-semibold text-[#0A1B2C]">{formatShortDate(rec.recordDate)}</div>
                      <div className="text-[11px] font-medium text-[#006BB8] vv-num">{rec.submissionId}</div>
                    </th>
                    <td data-label="Facilitator">
                      <div className="font-medium text-[#0A1B2C]">{rec.facilitatorName}</div>
                      <div className="text-xs text-[#33475B]">{rec.facilitatorEmail}</div>
                    </td>
                    <td data-label="District">{rec.district}</td>
                    <td data-label="Duration" className="vv-num font-medium">{rec.duration}</td>
                    <td data-label="Recordings" className="vv-num font-semibold">{rec.voiceCount}</td>
                    <td data-label="Drive Files">
                      {rec.uploadFolderUrl ? (
                        <a
                          href={rec.uploadFolderUrl}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#006BB8] underline vv-num"
                        >
                          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                          {rec.uploadedFiles || 0}
                        </a>
                      ) : (
                        <span className="text-xs text-[#5F7082]">—</span>
                      )}
                    </td>
                    <td data-label="Remarks" className="text-xs text-[#33475B] max-w-[220px] truncate">
                      {rec.remarks || '—'}
                    </td>
                    <td data-label="Submitted" className="text-xs text-[#33475B] vv-num whitespace-nowrap">
                      {rec.submittedAtIst}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RecordDetailDialog
        record={selected}
        canArchive
        onClose={() => setSelected(null)}
        onArchive={(id) => {
          onArchive(id);
          setSelected(null);
        }}
      />
    </div>
  );
};
