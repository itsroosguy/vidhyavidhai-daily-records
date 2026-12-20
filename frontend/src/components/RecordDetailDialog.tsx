import React, { useEffect, useRef } from 'react';
import { ExternalLink, FolderOpen, Trash2, X } from 'lucide-react';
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
    if (record && !dialog.open) dialog.showModal();
    else if (!record && dialog.open) dialog.close();
  }, [record]);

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
      className="vv-dialog max-w-[520px]"
    >
      {record && (
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#DFD7C2]">
            <div>
              <p className="text-xs font-semibold text-[#006BB8] vv-num">{record.submissionId}</p>
              <h2 id="record-detail-title" className="text-lg font-semibold text-[#0A1B2C] mt-0.5">
                {record.facilitatorName}
              </h2>
              <p className="text-xs text-[#33475B] mt-0.5">
                {formatShortDate(record.recordDate)} · {record.district}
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

          <dl className="grid grid-cols-2 gap-4 py-4 text-sm">
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Date</dt>
              <dd className="font-medium text-[#0A1B2C]">{formatShortDate(record.recordDate)}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">District</dt>
              <dd className="font-medium text-[#0A1B2C]">{record.district}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Duration (HH:MM)</dt>
              <dd className="text-lg font-semibold text-[#0A1B2C] vv-num">{record.duration}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#33475B]">Voice Recordings Collected</dt>
              <dd className="text-lg font-semibold text-[#0A1B2C] vv-num">{record.voiceCount}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs font-medium text-[#33475B] mb-1">Remarks</dt>
              <dd className="rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] p-3 text-[#0A1B2C] whitespace-pre-wrap">
                {record.remarks || 'No remarks added.'}
              </dd>
            </div>
            {(record.uploadFolderUrl || (record.uploadedFiles ?? 0) > 0) && (
              <div className="col-span-2">
                <dt className="text-xs font-medium text-[#33475B] mb-1">Uploaded Drive Folder</dt>
                <dd className="rounded-xl bg-[#E8F6FF] border border-[#0284C7]/25 p-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#0A1B2C] vv-num">
                    {record.uploadedFiles || 0} file(s) uploaded into {record.recordDate} folder
                  </span>
                  {record.uploadFolderUrl && (
                    <a
                      href={record.uploadFolderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#006BB8] underline shrink-0"
                    >
                      <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                      Open
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </dd>
              </div>
            )}
            <div className="col-span-2 text-xs text-[#33475B] pt-1">
              Facilitator email: <span className="font-medium">{record.facilitatorEmail}</span>
              <br />
              Submitted Date (IST): <span className="vv-num font-medium">{record.submittedAtIst}</span>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#DFD7C2]">
            {canArchive ? (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(`Archive record ${record.submissionId}?`)) {
                    onArchive(record.submissionId);
                  }
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-[#BE123C]/30 text-[#BE123C] hover:bg-[#FFF1F2] cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Archive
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
