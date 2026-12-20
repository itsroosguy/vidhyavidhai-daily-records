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
        r.schoolName.toLowerCase().includes(q) ||
        r.district.toLowerCase().includes(q) ||
        r.activityType.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q),
    );
  }, [records, search]);

  return (
    <div className="w-full max-w-[1000px] mx-auto space-y-4">
      <div className="vv-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#0A1B2C]">My Submissions</h1>
            <p className="text-xs text-[#33475B] mt-0.5">
              Showing only records submitted under your account ({records.length} total).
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
            placeholder="Search school, date, ID, or notes..."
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
                  <th>ID & Date</th>
                  <th>School</th>
                  <th>Activity</th>
                  <th>Participants</th>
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
                      <div className="font-semibold text-[#006BB8] vv-num text-xs">{rec.submissionId}</div>
                      <div className="text-xs text-[#33475B] font-normal">{formatShortDate(rec.recordDate)}</div>
                    </th>
                    <td data-label="School">
                      <div className="font-medium text-[#0A1B2C]">{rec.schoolName}</div>
                      <div className="text-xs text-[#33475B]">{rec.district}</div>
                    </td>
                    <td data-label="Activity">{rec.activityType}</td>
                    <td data-label="Participants" className="vv-num font-medium">{rec.participants}</td>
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
