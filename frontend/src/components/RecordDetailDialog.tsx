import React, { useEffect, useRef } from 'react';
import { ExternalLink, Paperclip, Trash2, X } from 'lucide-react';
import type { DailyRecord } from '../types/domain';
import { formatShortDate } from '../utils/date';

interface RecordDetailDialogProps {
  record: DailyRecord | null;
  canArchive: boolean;
  onClose: () => void;
  onArchive: (submissionId: string) => void;
}

export const RecordDetailDialog: React.FC<RecordDetailDialogProps> = ({
  record,
  canArchive,
  onClose,
  onArchive,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (record && !dialog.open) {
      dialog.showModal();
    } else if (!record && dialog.open) {
      dialog.close();
    }
  }, [record]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };

    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      aria-labelledby="record-detail-title"
      onClose={onClose}
      className="vv-dialog"
    >
      {record && (
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#DFD7C2]">
            <div>
              <p className="text-xs font-semibold text-[#006BB8] vv-num">{record.submissionId}</p>
              <h2 id="record-detail-title" className="text-lg font-semibold text-[#0A1B2C] mt-0.5">
                {record.schoolName}
              </h2>
              <p className="text-xs text-[#33475B] mt-0.5">
                {formatShortDate(record.recordDate)} · {record.activityType}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close details"
              className="p-2 rounded-lg border border-[#DFD7C2] text-[#243647] hover:bg-[#F5F2E9] cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 py-4 text-sm">
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Facilitator</dt>
              <dd className="font-medium text-[#0A1B2C]">{record.facilitatorName}</dd>
              <dd className="text-xs text-[#33475B] break-all">{record.facilitatorEmail}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">District & UDISE</dt>
              <dd className="font-medium text-[#0A1B2C]">{record.district}</dd>
              <dd className="text-xs text-[#33475B] vv-num">{record.udiseCode || 'Not specified'}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Grade / Class & Language</dt>
              <dd className="text-[#0A1B2C]">
                {record.gradeClass || '—'} · {record.language || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Students / Participants</dt>
              <dd className="font-semibold text-[#0A1B2C] vv-num">{record.participants}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-medium text-[#33475B] mb-1">Summary / Notes</dt>
              <dd className="rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] p-3 text-[#0A1B2C] whitespace-pre-wrap">
                {record.summary}
              </dd>
            </div>
            {record.followUpNeeded === 'Yes' && (
              <div className="sm:col-span-2">
                <dt className="text-xs font-semibold text-[#B45309] mb-1">Follow-up Needed</dt>
                <dd className="rounded-xl bg-[#FFFBEB] border border-[#B45309]/30 p-3 text-[#92400E] whitespace-pre-wrap">
                  {record.followUpDetails}
                </dd>
              </div>
            )}
            {(record.attachmentLinks.length > 0 || record.externalLink) && (
              <div className="sm:col-span-2 space-y-2">
                <dt className="text-xs font-medium text-[#33475B]">Attachments & Links</dt>
                {record.attachmentLinks.map((url, idx) => (
                  <a
                    key={url + idx}
                    href={url.startsWith('http') ? url : undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-xs text-[#006BB8] underline break-all"
                  >
                    <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {url.startsWith('local-demo://') ? `${url.replace('local-demo://', '')} (demo upload)` : url}
                  </a>
                ))}
                {record.externalLink && (
                  <a
                    href={record.externalLink}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2 text-xs text-[#006BB8] underline break-all"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {record.externalLink}
                  </a>
                )}
              </div>
            )}
            <div className="sm:col-span-2 text-xs text-[#33475B] pt-1">
              Submitted at (IST): <span className="vv-num font-medium">{record.submittedAtIst}</span>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DFD7C2]">
            {canArchive ? (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Archive record ${record.submissionId}? It will be hidden from the dashboard but preserved in the Google Sheet.`)) {
                    onArchive(record.submissionId);
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-[#BE123C]/30 text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Archive record
              </button>
            ) : (
              <span />
            )}
            <button type="button" onClick={onClose} className="vv-btn-secondary text-sm py-2 px-4">
              Close
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
};
