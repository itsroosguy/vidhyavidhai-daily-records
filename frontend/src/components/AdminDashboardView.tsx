import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Paperclip, RefreshCw, Search } from 'lucide-react';
import { ACTIVITY_TYPE_OPTIONS, DISTRICT_OPTIONS } from '../config/defaults';
import type { DailyRecord, RecordFilters } from '../types/domain';
import { downloadCsvExport, downloadExcelExport } from '../services/exportService';
import { formatShortDate, getMonthStartIstISO, getTodayIstISO, shiftIsoDate } from '../utils/date';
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
    activityType: '',
    followUpOnly: false,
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
      if (filters.activityType && r.activityType !== filters.activityType) return false;
      if (filters.followUpOnly && r.followUpNeeded !== 'Yes') return false;
      if (q) {
        const hay = `${r.submissionId} ${r.schoolName} ${r.udiseCode} ${r.facilitatorName} ${r.facilitatorEmail} ${r.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, filters]);

  const kpis = useMemo(() => {
    const activeFacilitators = new Set(filtered.map((r) => r.facilitatorEmail.toLowerCase())).size;
    const totalParticipants = filtered.reduce((sum, r) => sum + (r.participants || 0), 0);
    const followUps = filtered.filter((r) => r.followUpNeeded === 'Yes').length;
    const withFiles = filtered.filter((r) => r.attachmentLinks.length > 0 || Boolean(r.externalLink)).length;
    const todayTotal = records.filter((r) => r.recordDate === today).length;
    return {
      total: filtered.length,
      todayTotal,
      activeFacilitators,
      totalParticipants,
      followUps,
      withFiles,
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
      setExportMessage(`Downloaded ${filename} (${filtered.length} records)`);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : 'Excel export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleCsvExport = () => {
    const filename = downloadCsvExport(filtered, filters.dateFrom, filters.dateTo);
    setExportMessage(`Downloaded ${filename} (${filtered.length} records)`);
  };

  return (
    <div className="w-full max-w-[1160px] mx-auto space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          { label: 'Filtered Records', value: kpis.total, sub: `${kpis.todayTotal} today` },
          { label: 'Active Facilitators', value: kpis.activeFacilitators, sub: 'in selected range' },
          { label: 'Total Participants', value: kpis.totalParticipants, sub: 'students / attendees' },
          { label: 'With Files / Links', value: kpis.withFiles, sub: 'attachments attached' },
          { label: 'Follow-ups Needed', value: kpis.followUps, sub: 'flagged Yes' },
        ].map((card) => (
          <div key={card.label} className="vv-card p-4">
            <p className="text-xs font-medium text-[#33475B]">{card.label}</p>
            <p className="text-2xl font-semibold text-[#0A1B2C] vv-num mt-1">{card.value}</p>
            <p className="text-[11px] text-[#5F7082] mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Filters + Export card */}
      <div className="vv-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#0A1B2C]">All Records & Daily Excel Export</h1>
            <p className="text-xs text-[#33475B] mt-0.5">
              Every submission writes live to Google Sheets. Use Export Excel (.xlsx) for formatted daily reports.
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
            <button
              type="button"
              onClick={handleExcelExport}
              disabled={exporting || filtered.length === 0}
              className="vv-btn-accent text-xs py-2 px-4"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              {exporting ? 'Preparing...' : `Export Excel (${filtered.length})`}
            </button>
          </div>
        </div>

        {exportMessage && (
          <p role="status" className="text-xs font-medium text-[#047857] bg-[#ECFDF5] border border-[#047857]/25 rounded-lg px-3 py-2">
            {exportMessage}
          </p>
        )}

        {/* Quick date presets */}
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

        {/* Filter inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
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
                <option key={email} value={email}>
                  {name}
                </option>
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
          <div>
            <label htmlFor="flt-act" className="block text-xs font-medium text-[#33475B] mb-1">Activity</label>
            <select
              id="flt-act"
              value={filters.activityType}
              onChange={(e) => setFilters({ ...filters, activityType: e.target.value })}
              className="vv-input py-2 text-sm"
            >
              <option value="">All activities</option>
              {ACTIVITY_TYPE_OPTIONS.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <label className="w-full flex items-center gap-2 rounded-xl border border-[#C7BEA7] bg-[#FAF8F2] px-3 py-2 text-xs font-medium text-[#0A1B2C] cursor-pointer">
              <input
                type="checkbox"
                checked={filters.followUpOnly}
                onChange={(e) => setFilters({ ...filters, followUpOnly: e.target.checked })}
                className="w-4 h-4 accent-[#006BB8]"
              />
              Follow-up only
            </label>
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            placeholder="Search by school, UDISE, facilitator, ID, or notes..."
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
          <div className="vv-table-wrapper rounded-xl border border-[#DFD7C2]" tabIndex={0} role="region" aria-label="Filtered records table">
            <table className="vv-table">
              <thead>
                <tr>
                  <th>ID & Date</th>
                  <th>Facilitator</th>
                  <th>School & District</th>
                  <th>Activity</th>
                  <th>Participants</th>
                  <th>Files</th>
                  <th>Follow-up</th>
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
                      <div className="text-xs font-semibold text-[#006BB8] vv-num">{rec.submissionId}</div>
                      <div className="text-xs font-normal text-[#33475B]">{formatShortDate(rec.recordDate)}</div>
                    </th>
                    <td data-label="Facilitator">
                      <div className="font-medium text-[#0A1B2C]">{rec.facilitatorName}</div>
                      <div className="text-xs text-[#33475B]">{rec.facilitatorEmail}</div>
                    </td>
                    <td data-label="School">
                      <div className="font-medium text-[#0A1B2C]">{rec.schoolName}</div>
                      <div className="text-xs text-[#33475B]">
                        {rec.district} {rec.udiseCode ? `· ${rec.udiseCode}` : ''}
                      </div>
                    </td>
                    <td data-label="Activity">{rec.activityType}</td>
                    <td data-label="Participants" className="vv-num font-semibold">{rec.participants}</td>
                    <td data-label="Files">
                      {rec.attachmentLinks.length + (rec.externalLink ? 1 : 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#006BB8]">
                          <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                          {rec.attachmentLinks.length + (rec.externalLink ? 1 : 0)}
                        </span>
                      ) : (
                        <span className="text-xs text-[#5F7082]">—</span>
                      )}
                    </td>
                    <td data-label="Follow-up">
                      {rec.followUpNeeded === 'Yes' ? (
                        <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium bg-[#FFFBEB] border border-[#B45309]/30 text-[#B45309]">
                          Yes
                        </span>
                      ) : (
                        <span className="text-xs text-[#33475B]">No</span>
                      )}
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
