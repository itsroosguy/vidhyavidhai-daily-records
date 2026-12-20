import React, { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { DailyRecord } from '../types/domain';
import { formatShortDate } from '../utils/date';
import { RecordDetailDialog } from './RecordDetailDialog';

interface MyRecordsViewProps {
  records: DailyRecord[];
  loading: boolean;
  onRefresh: () => void;
  onArchive: (submissionId: string) => void;
}

export const MyRecordsView: React.FC<MyRecordsViewProps> = ({
  records,
  loading,
  onRefresh,
  onArchive,
}) => {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<DailyRecord | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter(
      (r) =>
        r.submissionId.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.remarks.toLowerCase().includes(q) ||
        r.recordDate.includes(q),
    );
  }, [records, search]);

  return (
    <div className="w-full max-w-[920px] mx-auto space-y-4">
      <div className="vv-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#0A1B2C]">My Submissions</h1>
            <p className="text-xs text-[#33475B] mt-0.5">
              Showing only your records ({records.length} total).
            </p>
          </div>
          <button type="button" onClick={onRefresh} disabled={loading} className="vv-btn-secondary text-xs py-2 px-3">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            placeholder="Search date, district, ID, or remarks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="vv-input pl-10"
          />
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] px-4 py-10 text-center text-sm text-[#33475B]">
            {loading ? 'Loading your records...' : 'No submissions found yet.'}
          </div>
        ) : (
          <div className="vv-table-wrapper rounded-xl border border-[#DFD7C2]" tabIndex={0} role="region" aria-label="My submitted records">
            <table className="vv-table">
              <thead>
                <tr>
                  <th>Date & ID</th>
                  <th>District</th>
                  <th>Duration</th>
                  <th>Voice Recordings</th>
                  <th>Remarks</th>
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
                      <div className="font-semibold text-[#0A1B2C] text-xs">{formatShortDate(rec.recordDate)}</div>
                      <div className="text-[11px] font-medium text-[#006BB8] vv-num">{rec.submissionId}</div>
                    </th>
                    <td data-label="District">{rec.district}</td>
                    <td data-label="Duration" className="vv-num font-medium">{rec.duration}</td>
                    <td data-label="Recordings" className="vv-num font-semibold">{rec.voiceCount}</td>
                    <td data-label="Remarks" className="text-xs text-[#33475B] max-w-[240px] truncate">
                      {rec.remarks || '—'}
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
