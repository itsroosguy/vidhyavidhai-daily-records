import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Link as LinkIcon,
  Paperclip,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  ACTIVITY_TYPE_OPTIONS,
  DEFAULT_MAX_UPLOAD_MB,
  DISTRICT_OPTIONS,
  LANGUAGE_OPTIONS,
  MAX_ATTACHMENTS_PER_RECORD,
} from '../config/defaults';
import type {
  DailyRecord,
  DailyRecordInput,
  PendingAttachment,
  SchoolDirectoryItem,
  ServerHealth,
  UserProfile,
} from '../types/domain';
import { clearDraft, createEmptyRecordInput, loadDraft, saveDraft } from '../services/storage';
import { apiClient } from '../services/apiClient';
import { validateDailyRecord, type FieldErrors } from '../utils/validation';
import { generateClientKey } from '../utils/date';

interface DailyFormViewProps {
  token: string;
  user: UserProfile;
  health: ServerHealth | null;
  schools: SchoolDirectoryItem[];
  onRecordSubmitted: (record: DailyRecord) => void;
}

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
  health,
  schools,
  onRecordSubmitted,
}) => {
  const [form, setForm] = useState<DailyRecordInput>(() => loadDraft(user.email) ?? createEmptyRecordInput());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<DailyRecord | null>(null);

  const maxUploadMb = health?.maxUploadMb ?? DEFAULT_MAX_UPLOAD_MB;
  const maxBytes = maxUploadMb * 1024 * 1024;
  const driveEnabled = health?.mode === 'demo' || Boolean(health?.driveConfigured);

  useEffect(() => {
    saveDraft(user.email, form);
  }, [user.email, form]);

  const filteredSchools = useMemo(() => {
    if (!form.district || form.district === 'Other') return schools;
    const matches = schools.filter((s) => s.district.toLowerCase() === form.district.toLowerCase());
    return matches.length > 0 ? matches : schools;
  }, [schools, form.district]);

  const handleSchoolNameChange = (value: string) => {
    const matched = schools.find((s) => s.schoolName.toLowerCase() === value.trim().toLowerCase());
    setForm((prev) => ({
      ...prev,
      schoolName: value,
      udiseCode: matched?.udiseCode || prev.udiseCode,
      district: matched?.district && !prev.district ? matched.district : prev.district,
    }));
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setSubmitError('');

    const remaining = MAX_ATTACHMENTS_PER_RECORD - form.attachments.length;
    if (remaining <= 0) {
      setSubmitError(`You can attach up to ${MAX_ATTACHMENTS_PER_RECORD} files per entry.`);
      e.target.value = '';
      return;
    }

    const added: PendingAttachment[] = [];
    for (const file of Array.from(fileList).slice(0, remaining)) {
      if (file.size > maxBytes) {
        setSubmitError(
          `${file.name} is larger than ${maxUploadMb} MB. Upload large videos to Google Drive and paste the link below instead.`,
        );
        continue;
      }
      try {
        const base64Data = await readFileAsBase64(file);
        added.push({
          id: generateClientKey(),
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          base64Data,
        });
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Failed to read file.');
      }
    }

    if (added.length > 0) {
      setForm((prev) => ({ ...prev, attachments: [...prev.attachments, ...added] }));
    }
    e.target.value = '';
  };

  const removeAttachment = (id: string) => {
    setForm((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((a) => a.id !== id),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const validation = validateDailyRecord(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      const result = await apiClient.submitRecord(token, form);
      setLastSubmitted(result.record);
      onRecordSubmitted(result.record);
      clearDraft(user.email);
      setForm({
        ...createEmptyRecordInput(),
        district: form.district,
        language: form.language,
      });
      setErrors({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save your record. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[760px] mx-auto space-y-5">
      {lastSubmitted && (
        <div
          role="status"
          aria-live="polite"
          className="vv-card border-[#047857]/35 bg-[#ECFDF5] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#065F46]">Saved to Google Sheet!</h2>
              <p className="text-xs text-[#047857] mt-0.5">
                Submission ID: <strong className="vv-num">{lastSubmitted.submissionId}</strong> ·{' '}
                {lastSubmitted.schoolName}
              </p>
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

      <form onSubmit={handleSubmit} noValidate className="vv-card p-5 sm:p-7 space-y-6">
        <div className="border-b border-[#DFD7C2] pb-4">
          <h1 className="text-xl font-semibold text-[#0A1B2C]">Submit Daily Record</h1>
          <p className="text-sm text-[#33475B] mt-1">
            Logged in as <strong>{user.name}</strong> ({user.email}). Drafts save automatically on this device.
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

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="rec-date" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              Record Date <span className="text-[#006BB8]">*</span>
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
            <label htmlFor="rec-activity" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              Activity Type <span className="text-[#006BB8]">*</span>
            </label>
            <select
              id="rec-activity"
              required
              value={form.activityType}
              onChange={(e) => setForm({ ...form, activityType: e.target.value })}
              aria-invalid={Boolean(errors.activityType)}
              className="vv-input"
            >
              {ACTIVITY_TYPE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {errors.activityType && <p className="text-xs text-[#BE123C] mt-1">{errors.activityType}</p>}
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
              {DISTRICT_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            {errors.district && <p className="text-xs text-[#BE123C] mt-1">{errors.district}</p>}
          </div>

          <div>
            <label htmlFor="rec-language" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              Language
            </label>
            <select
              id="rec-language"
              value={form.language}
              onChange={(e) => setForm({ ...form, language: e.target.value })}
              className="vv-input"
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="sm:col-span-2">
            <label htmlFor="rec-school" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              School Name <span className="text-[#006BB8]">*</span>
            </label>
            <input
              id="rec-school"
              type="text"
              required
              list="vv-schools-list"
              placeholder="Start typing to pick from 241 schools..."
              value={form.schoolName}
              onChange={(e) => handleSchoolNameChange(e.target.value)}
              aria-invalid={Boolean(errors.schoolName)}
              className="vv-input"
            />
            <datalist id="vv-schools-list">
              {filteredSchools.map((s) => (
                <option key={`${s.udiseCode}-${s.schoolName}`} value={s.schoolName}>
                  {s.district} {s.udiseCode ? `· ${s.udiseCode}` : ''}
                </option>
              ))}
            </datalist>
            {errors.schoolName && <p className="text-xs text-[#BE123C] mt-1">{errors.schoolName}</p>}
          </div>

          <div>
            <label htmlFor="rec-udise" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              UDISE Code
            </label>
            <input
              id="rec-udise"
              type="text"
              inputMode="numeric"
              maxLength={11}
              placeholder="11 digits (optional)"
              value={form.udiseCode}
              onChange={(e) => setForm({ ...form, udiseCode: e.target.value.replace(/[^\d]/g, '') })}
              aria-invalid={Boolean(errors.udiseCode)}
              className="vv-input vv-num"
            />
            {errors.udiseCode && <p className="text-xs text-[#BE123C] mt-1">{errors.udiseCode}</p>}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="rec-grade" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              Grade / Class
            </label>
            <input
              id="rec-grade"
              type="text"
              placeholder="e.g. 9-A, 10-B"
              value={form.gradeClass}
              onChange={(e) => setForm({ ...form, gradeClass: e.target.value })}
              className="vv-input"
            />
          </div>

          <div>
            <label htmlFor="rec-participants" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
              Students / Participants
            </label>
            <input
              id="rec-participants"
              type="number"
              min={0}
              max={10000}
              step={1}
              inputMode="numeric"
              placeholder="e.g. 35"
              value={form.participants}
              onChange={(e) => setForm({ ...form, participants: e.target.value })}
              aria-invalid={Boolean(errors.participants)}
              className="vv-input vv-num"
            />
            {errors.participants && <p className="text-xs text-[#BE123C] mt-1">{errors.participants}</p>}
          </div>
        </div>

        <div>
          <label htmlFor="rec-summary" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Summary / Notes <span className="text-[#006BB8]">*</span>
          </label>
          <p className="text-xs text-[#33475B] mb-1.5">
            Key highlights, student voice/feedback, or session observations.
          </p>
          <textarea
            id="rec-summary"
            rows={4}
            required
            placeholder="Describe what happened today..."
            value={form.summary}
            onChange={(e) => setForm({ ...form, summary: e.target.value })}
            aria-invalid={Boolean(errors.summary)}
            className="vv-input resize-y"
          />
          {errors.summary && <p className="text-xs text-[#BE123C] mt-1">{errors.summary}</p>}
        </div>

        <div className="rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-[#0A1B2C]">Follow-up Needed?</span>
            <div className="inline-flex rounded-lg border border-[#C7BEA7] bg-white p-0.5">
              {(['No', 'Yes'] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      followUpNeeded: choice,
                      followUpDetails: choice === 'No' ? '' : form.followUpDetails,
                    })
                  }
                  className={`px-3.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    form.followUpNeeded === choice
                      ? 'bg-[#0A1B2C] text-[#FAF8F2]'
                      : 'text-[#243647] hover:bg-[#F5F2E9]'
                  }`}
                >
                  {choice}
                </button>
              ))}
            </div>
          </div>
          {form.followUpNeeded === 'Yes' && (
            <div>
              <label htmlFor="rec-followup" className="block text-xs font-medium text-[#0A1B2C] mb-1">
                Follow-up details <span className="text-[#006BB8]">*</span>
              </label>
              <textarea
                id="rec-followup"
                rows={2}
                placeholder="What needs follow-up and by when?"
                value={form.followUpDetails}
                onChange={(e) => setForm({ ...form, followUpDetails: e.target.value })}
                aria-invalid={Boolean(errors.followUpDetails)}
                className="vv-input"
              />
              {errors.followUpDetails && (
                <p className="text-xs text-[#BE123C] mt-1">{errors.followUpDetails}</p>
              )}
            </div>
          )}
        </div>

        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[#0A1B2C]">Attachments & Links (optional)</span>
            <span className="text-xs text-[#33475B]">Max {maxUploadMb} MB per file</span>
          </div>

          {driveEnabled ? (
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#5F7082] bg-[#FAF8F2] px-4 py-4 text-center cursor-pointer hover:border-[#0284C7] hover:bg-[#F7FBFF] transition-colors">
              <Paperclip className="w-4 h-4 text-[#006BB8]" aria-hidden="true" />
              <span className="text-sm font-medium text-[#0A1B2C]">
                Add photos, PDFs, docs, or short audio/video
              </span>
              <span className="text-xs text-[#33475B]">
                Saved privately under {user.name} / {form.recordDate}
              </span>
              <input
                type="file"
                multiple
                accept="image/*,audio/*,video/*,application/pdf,.doc,.docx,.txt,.csv"
                onChange={handleFilePick}
                className="sr-only"
              />
            </label>
          ) : (
            <p className="text-xs rounded-xl bg-[#FFFBEB] border border-[#B45309]/30 px-3.5 py-2.5 text-[#92400E]">
              Direct file uploads are paused until the admin adds a Drive folder ID in Sheet Setup. You can paste a Google Drive / YouTube link below anytime.
            </p>
          )}

          {form.attachments.length > 0 && (
            <ul className="space-y-2">
              {form.attachments.map((att) => (
                <li
                  key={att.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#DFD7C2] bg-white px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-[#0A1B2C]">
                    {att.fileName}{' '}
                    <span className="text-[#33475B] font-normal vv-num">
                      ({(att.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachment(att.id)}
                    aria-label={`Remove ${att.fileName}`}
                    className="text-[#BE123C] p-1 hover:bg-[#FFF1F2] rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div>
            <label htmlFor="rec-extlink" className="block text-xs font-medium text-[#243647] mb-1">
              External Link (recommended for large videos so Drive stays free)
            </label>
            <div className="relative">
              <LinkIcon className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
              <input
                id="rec-extlink"
                type="url"
                placeholder="https://drive.google.com/..."
                value={form.externalLink}
                onChange={(e) => setForm({ ...form, externalLink: e.target.value })}
                aria-invalid={Boolean(errors.externalLink)}
                className="vv-input pl-10"
              />
            </div>
            {errors.externalLink && <p className="text-xs text-[#BE123C] mt-1">{errors.externalLink}</p>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-[#DFD7C2]">
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Clear all fields in this draft?')) {
                clearDraft(user.email);
                setForm(createEmptyRecordInput());
                setErrors({});
              }
            }}
            className="vv-btn-secondary text-sm"
          >
            Clear draft
          </button>
          <button type="submit" disabled={submitting} className="vv-btn-accent min-w-[190px]">
            <Send className="w-4 h-4" aria-hidden="true" />
            {submitting ? 'Submitting...' : 'Submit Record'}
          </button>
        </div>
      </form>
    </div>
  );
};
