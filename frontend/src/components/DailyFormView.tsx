import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  Upload,
} from 'lucide-react';
import { DISTRICT_OPTIONS, MAX_FILES_PER_RECORD, MAX_FILE_SIZE_MB } from '../config/defaults';
import type { DailyRecord, DailyRecordInput, PendingUploadFile, UserProfile } from '../types/domain';
import { clearDraft, createEmptyRecordInput, loadDraft, saveDraft } from '../services/storage';
import { apiClient } from '../services/apiClient';
import { normalizeDurationInput, validateDailyRecord, type FieldErrors } from '../utils/validation';
import { generateClientKey, getNowIstDateTime } from '../utils/date';

interface DailyFormViewProps {
  token: string;
  user: UserProfile;
  onRecordSubmitted: (record: DailyRecord) => void;
}

const DURATION_PRESETS = ['00:15', '00:30', '00:45', '01:00', '01:30', '02:00'];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

export const DailyFormView: React.FC<DailyFormViewProps> = ({
  token,
  user,
  onRecordSubmitted,
}) => {
  const [form, setForm] = useState<DailyRecordInput>(() => loadDraft(user.email) ?? createEmptyRecordInput());
  const [files, setFiles] = useState<PendingUploadFile[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number; current: string } | null>(null);
  const [submitError, setSubmitError] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<DailyRecord | null>(null);
  const [submittedDisplay, setSubmittedDisplay] = useState<string>(() => getNowIstDateTime());

  const hasDriveFolder = Boolean(user.driveFolderUrl?.trim());
  const maxBytes = MAX_FILE_SIZE_MB * 1024 * 1024;

  useEffect(() => {
    saveDraft(user.email, form);
  }, [user.email, form]);

  useEffect(() => {
    const timer = window.setInterval(() => setSubmittedDisplay(getNowIstDateTime()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const handleDurationBlur = () => {
    const raw = form.duration.trim();
    const m = /^(\d{1,2}):(\d{1,2})$/.exec(raw);
    if (m) {
      setForm((prev) => ({
        ...prev,
        duration: `${m[1].padStart(2, '0')}:${m[2].padStart(2, '0')}`,
      }));
    } else if (/^\d{1,4}$/.test(raw) && raw.length >= 3) {
      const mins = raw.slice(-2);
      const hrs = raw.slice(0, -2).padStart(2, '0');
      setForm((prev) => ({ ...prev, duration: `${hrs}:${mins}` }));
    }
  };

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    if (!list || list.length === 0) return;
    setSubmitError('');

    const remaining = MAX_FILES_PER_RECORD - files.length;
    if (remaining <= 0) {
      setSubmitError(`Maximum ${MAX_FILES_PER_RECORD} files allowed per entry.`);
      e.target.value = '';
      return;
    }

    const picked = Array.from(list);
    if (picked.length > remaining) {
      setSubmitError(`Only the first ${remaining} files were added (max ${MAX_FILES_PER_RECORD} per entry).`);
    }

    const valid: PendingUploadFile[] = [];
    for (const f of picked.slice(0, remaining)) {
      if (f.size > maxBytes) {
        setSubmitError(`${f.name} is larger than ${MAX_FILE_SIZE_MB} MB and was skipped.`);
        continue;
      }
      valid.push({
        id: generateClientKey(),
        file: f,
        status: 'pending',
      });
    }
    if (valid.length > 0) setFiles((prev) => [...prev, ...valid]);
    e.target.value = '';
  };

  const uploadQueuedFiles = async (record: DailyRecord, queue: PendingUploadFile[]) => {
    let latestRecord = { ...record };
    const total = queue.length;
    let completed = 0;

    for (const item of queue) {
      if (item.status === 'done') {
        completed++;
        continue;
      }
      setUploadProgress({ done: completed, total, current: item.file.name });
      setFiles((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, status: 'uploading', error: undefined } : x)),
      );
      try {
        const base64Data = await readFileAsBase64(item.file);
        const res = await apiClient.uploadAttachment(token, record.submissionId, {
          fileName: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          base64Data,
        });
        latestRecord = {
          ...latestRecord,
          uploadFolderUrl: res.uploadFolderUrl,
          uploadedFiles: res.uploadedCount,
        };
        completed++;
        setFiles((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'done' } : x)));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload failed.';
        setFiles((prev) => prev.map((x) => (x.id === item.id ? { ...x, status: 'error', error: msg } : x)));
      }
    }

    setUploadProgress(null);
    setLastSubmitted(latestRecord);
    onRecordSubmitted(latestRecord);
    return completed === total;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const validation = validateDailyRecord(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSubmitting(true);
    try {
      const result = await apiClient.submitRecord(token, form);
      const saved = result.record;
      setLastSubmitted(saved);
      onRecordSubmitted(saved);

      let allUploaded = true;
      if (files.length > 0 && hasDriveFolder) {
        allUploaded = await uploadQueuedFiles(saved, files);
      }

      if (allUploaded) {
        clearDraft(user.email);
        setForm({ ...createEmptyRecordInput(), district: form.district });
        setFiles([]);
        setErrors({});
        setSubmittedDisplay(getNowIstDateTime());
      } else {
        setSubmitError('Record saved! Some files failed to upload — tap "Retry failed files" below.');
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save your record. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetryFailed = async () => {
    if (!lastSubmitted) return;
    setSubmitError('');
    setSubmitting(true);
    const failedOnly = files.filter((f) => f.status === 'error' || f.status === 'pending');
    const ok = await uploadQueuedFiles(lastSubmitted, failedOnly);
    setSubmitting(false);
    if (ok) {
      clearDraft(user.email);
      setForm({ ...createEmptyRecordInput(), district: form.district });
      setFiles([]);
      setErrors({});
      setSubmittedDisplay(getNowIstDateTime());
    } else {
      setSubmitError('Some files still failed. Please check your connection and try again.');
    }
  };

  const failedCount = files.filter((f) => f.status === 'error').length;

  return (
    <div className="w-full max-w-[620px] mx-auto space-y-4">
      {lastSubmitted && (
        <div
          role="status"
          aria-live="polite"
          className="vv-card border-[#047857]/35 bg-[#ECFDF5] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#065F46]">Saved to Google Sheet!</h2>
              <p className="text-xs text-[#047857] mt-0.5 vv-num">
                ID: <strong>{lastSubmitted.submissionId}</strong> · {lastSubmitted.district} ·{' '}
                {lastSubmitted.voiceCount} recordings · {lastSubmitted.duration}
                {lastSubmitted.uploadedFiles ? ` · ${lastSubmitted.uploadedFiles} file(s) uploaded` : ''}
              </p>
              {lastSubmitted.uploadFolderUrl && (
                <a
                  href={lastSubmitted.uploadFolderUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#006BB8] underline mt-1"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  Open {lastSubmitted.recordDate} Drive folder
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastSubmitted(null)}
            className="vv-btn-secondary text-xs py-1.5 px-3 self-start sm:self-center"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New entry
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="vv-card p-5 sm:p-7 space-y-5">
        <div className="border-b border-[#DFD7C2] pb-3.5">
          <h1 className="text-xl font-semibold text-[#0A1B2C]">Daily Voice Recording Entry</h1>
          <p className="text-xs text-[#33475B] mt-1">
            Fill in today’s details, attach up to {MAX_FILES_PER_RECORD} recordings, and tap Submit.
          </p>
        </div>

        {submitError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#BE123C]/30 bg-[#FFF1F2] px-4 py-3 text-sm text-[#9F1239]"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        <div>
          <label htmlFor="rec-date" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Date <span className="text-[#006BB8]">*</span>
          </label>
          <input
            id="rec-date"
            type="date"
            required
            value={form.recordDate}
            onChange={(e) => setForm({ ...form, recordDate: e.target.value })}
            aria-invalid={Boolean(errors.recordDate)}
            className="vv-input vv-num"
          />
          {errors.recordDate && <p className="text-xs text-[#BE123C] mt-1">{errors.recordDate}</p>}
        </div>

        <div>
          <label htmlFor="rec-fac" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Facilitator Name <span className="text-xs font-normal text-[#5F7082]">(auto-added)</span>
          </label>
          <input id="rec-fac" type="text" readOnly value={user.name} className="vv-input font-medium" />
        </div>

        <div>
          <label htmlFor="rec-district" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            District <span className="text-[#006BB8]">*</span>
          </label>
          <select
            id="rec-district"
            required
            value={form.district}
            onChange={(e) => setForm({ ...form, district: e.target.value })}
            aria-invalid={Boolean(errors.district)}
            className="vv-input"
          >
            <option value="">Select district...</option>
            {DISTRICT_OPTIONS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          {errors.district && <p className="text-xs text-[#BE123C] mt-1">{errors.district}</p>}
        </div>

        <div>
          <label htmlFor="rec-duration" className="block text-sm font-medium text-[#0A1B2C] mb-1">
            Duration (HH:MM) <span className="text-[#006BB8]">*</span>
          </label>
          <p className="text-xs text-[#33475B] mb-1.5">
            Total time spent recording (e.g. 00:45 or 01:30).
          </p>
          <div className="relative">
            <Clock className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              id="rec-duration"
              type="text"
              inputMode="numeric"
              required
              placeholder="00:00"
              maxLength={5}
              value={form.duration}
              onChange={(e) => setForm({ ...form, duration: normalizeDurationInput(e.target.value) })}
              onBlur={handleDurationBlur}
              aria-invalid={Boolean(errors.duration)}
              className="vv-input vv-num pl-10 font-medium tracking-wide"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 mt-2">
            {DURATION_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setForm({ ...form, duration: preset })}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium vv-num border cursor-pointer transition-colors ${
                  form.duration === preset
                    ? 'bg-[#0A1B2C] text-[#FAF8F2] border-[#0A1B2C]'
                    : 'bg-white text-[#243647] border-[#C7BEA7] hover:bg-[#E8F6FF]'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
          {errors.duration && <p className="text-xs text-[#BE123C] mt-1">{errors.duration}</p>}
        </div>

        <div>
          <label htmlFor="rec-count" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            No. of Voice Recordings Collected <span className="text-[#006BB8]">*</span>
          </label>
          <input
            id="rec-count"
            type="number"
            min={0}
            max={10000}
            step={1}
            inputMode="numeric"
            required
            placeholder="e.g. 10"
            value={form.voiceCount}
            onChange={(e) => setForm({ ...form, voiceCount: e.target.value })}
            aria-invalid={Boolean(errors.voiceCount)}
            className="vv-input vv-num"
          />
          {errors.voiceCount && <p className="text-xs text-[#BE123C] mt-1">{errors.voiceCount}</p>}
        </div>

        <div>
          <label htmlFor="rec-remarks" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Remarks <span className="text-xs font-normal text-[#5F7082]">(optional)</span>
          </label>
          <textarea
            id="rec-remarks"
            rows={3}
            placeholder="Any new comments or notes..."
            value={form.remarks}
            onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            className="vv-input resize-y"
          />
        </div>

        {/* Upload up to 25 files into personal Drive folder / YYYY-MM-DD */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-[#0A1B2C]">
              Upload Files to Drive <span className="text-xs font-normal text-[#5F7082]">(up to {MAX_FILES_PER_RECORD})</span>
            </span>
            <span className="text-xs font-semibold text-[#006BB8] vv-num">
              {files.length} / {MAX_FILES_PER_RECORD}
            </span>
          </div>

          {hasDriveFolder ? (
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#5F7082] bg-[#FAF8F2] px-4 py-4 text-center cursor-pointer hover:border-[#0284C7] hover:bg-[#F7FBFF] transition-colors">
              <Upload className="w-4 h-4 text-[#006BB8]" aria-hidden="true" />
              <span className="text-sm font-medium text-[#0A1B2C]">
                Tap to select voice recordings, photos, or docs
              </span>
              <span className="text-xs text-[#33475B]">
                Saves into your personal Drive folder → <strong>{form.recordDate}</strong> (max {MAX_FILE_SIZE_MB} MB per file)
              </span>
              <input
                type="file"
                multiple
                accept="audio/*,video/*,image/*,application/pdf,.m4a,.mp3,.wav,.ogg,.opus,.aac,.3gp,.amr,.doc,.docx,.txt,.csv,.xls,.xlsx"
                onChange={handleFilePick}
                disabled={submitting}
                className="sr-only"
              />
            </label>
          ) : (
            <div className="rounded-xl bg-[#FFFBEB] border border-[#B45309]/30 px-3.5 py-2.5 text-xs text-[#92400E]">
              Your Google Drive folder isn’t linked yet — ask your admin to add your Drive link under <strong>Users</strong>. You can still submit your daily counts now.
            </div>
          )}

          {uploadProgress && (
            <div className="rounded-xl bg-[#E8F6FF] border border-[#0284C7]/30 p-3 space-y-1.5">
              <div className="flex justify-between text-xs font-medium text-[#006BB8] vv-num">
                <span className="truncate">Uploading: {uploadProgress.current}</span>
                <span>{uploadProgress.done} / {uploadProgress.total}</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                <div
                  className="h-full bg-[#1EA7FF] transition-all"
                  style={{ width: `${Math.round((uploadProgress.done / Math.max(uploadProgress.total, 1)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {files.length > 0 && (
            <ul className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
              {files.map((item) => (
                <li
                  key={item.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                    item.status === 'done'
                      ? 'bg-[#ECFDF5] border-[#047857]/30 text-[#065F46]'
                      : item.status === 'error'
                        ? 'bg-[#FFF1F2] border-[#BE123C]/30 text-[#9F1239]'
                        : 'bg-white border-[#DFD7C2] text-[#0A1B2C]'
                  }`}
                >
                  <span className="truncate">
                    {item.file.name}{' '}
                    <span className="opacity-70 vv-num">
                      ({(item.file.size / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                    {item.status === 'done' && ' · Uploaded'}
                    {item.status === 'uploading' && ' · Uploading...'}
                    {item.error && ` · ${item.error}`}
                  </span>
                  {!submitting && item.status !== 'done' && (
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((x) => x.id !== item.id))}
                      aria-label={`Remove ${item.file.name}`}
                      className="text-[#BE123C] p-1 hover:bg-[#FFF1F2] rounded cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {failedCount > 0 && lastSubmitted && !submitting && (
            <button
              type="button"
              onClick={handleRetryFailed}
              className="vv-btn-secondary text-xs w-full border-[#BE123C]/35 text-[#BE123C]"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry {failedCount} failed file(s)
            </button>
          )}
        </div>

        <div>
          <label htmlFor="rec-submitted" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Submitted Date <span className="text-xs font-normal text-[#5F7082]">(auto-fixed IST)</span>
          </label>
          <input id="rec-submitted" type="text" readOnly value={submittedDisplay} className="vv-input vv-num text-sm" />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#DFD7C2]">
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              clearDraft(user.email);
              setForm(createEmptyRecordInput());
              setFiles([]);
              setErrors({});
            }}
            className="vv-btn-secondary text-sm"
          >
            Clear
          </button>
          <button type="submit" disabled={submitting} className="vv-btn-accent min-w-[190px]">
            <Send className="w-4 h-4" aria-hidden="true" />
            {submitting
              ? uploadProgress
                ? `Uploading ${uploadProgress.done}/${uploadProgress.total}...`
                : 'Submitting...'
              : files.length > 0 && hasDriveFolder
                ? `Submit & Upload (${files.length})`
                : 'Submit Record'}
          </button>
        </div>
      </form>
    </div>
  );
};
