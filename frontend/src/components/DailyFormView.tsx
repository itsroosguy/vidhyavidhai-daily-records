import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Plus, Send } from 'lucide-react';
import { DISTRICT_OPTIONS } from '../config/defaults';
import type { DailyRecord, DailyRecordInput, UserProfile } from '../types/domain';
import { clearDraft, createEmptyRecordInput, loadDraft, saveDraft } from '../services/storage';
import { apiClient } from '../services/apiClient';
import { normalizeDurationInput, validateDailyRecord, type FieldErrors } from '../utils/validation';
import { getNowIstDateTime } from '../utils/date';

interface DailyFormViewProps {
  token: string;
  user: UserProfile;
  onRecordSubmitted: (record: DailyRecord) => void;
}

const DURATION_PRESETS = ['00:15', '00:30', '00:45', '01:00', '01:30', '02:00'];

export const DailyFormView: React.FC<DailyFormViewProps> = ({
  token,
  user,
  onRecordSubmitted,
}) => {
  const [form, setForm] = useState<DailyRecordInput>(() => loadDraft(user.email) ?? createEmptyRecordInput());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [lastSubmitted, setLastSubmitted] = useState<DailyRecord | null>(null);
  const [submittedDisplay, setSubmittedDisplay] = useState<string>(() => getNowIstDateTime());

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    const validation = validateDailyRecord(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSubmitting(true);
    try {
      const result = await apiClient.submitRecord(token, form);
      setLastSubmitted(result.record);
      onRecordSubmitted(result.record);
      clearDraft(user.email);
      setForm({
        ...createEmptyRecordInput(),
        district: form.district,
      });
      setErrors({});
      setSubmittedDisplay(getNowIstDateTime());
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save your record. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[600px] mx-auto space-y-4">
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

      <form onSubmit={handleSubmit} noValidate className="vv-card p-5 sm:p-7 space-y-5">
        <div className="border-b border-[#DFD7C2] pb-3.5">
          <h1 className="text-xl font-semibold text-[#0A1B2C]">Daily Voice Recording Entry</h1>
          <p className="text-xs text-[#33475B] mt-1">
            Fill in today’s details and tap Submit. Saved directly to Google Sheets.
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

        {/* Date */}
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

        {/* Facilitator Name (Auto-added, read-only) */}
        <div>
          <label htmlFor="rec-fac" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Facilitator Name <span className="text-xs font-normal text-[#5F7082]">(auto-added)</span>
          </label>
          <input
            id="rec-fac"
            type="text"
            readOnly
            value={user.name}
            className="vv-input font-medium"
          />
        </div>

        {/* District */}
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
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          {errors.district && <p className="text-xs text-[#BE123C] mt-1">{errors.district}</p>}
        </div>

        {/* Duration (HH:MM) */}
        <div>
          <label htmlFor="rec-duration" className="block text-sm font-medium text-[#0A1B2C] mb-1">
            Duration (HH:MM) <span className="text-[#006BB8]">*</span>
          </label>
          <p className="text-xs text-[#33475B] mb-1.5">
            Total time spent recording (hours:minutes — e.g. 00:45 or 01:30).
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

        {/* No. of Voice Recordings Collected */}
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

        {/* Remarks */}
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

        {/* Submitted Date (Auto-fixed) */}
        <div>
          <label htmlFor="rec-submitted" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
            Submitted Date <span className="text-xs font-normal text-[#5F7082]">(auto-fixed IST)</span>
          </label>
          <input
            id="rec-submitted"
            type="text"
            readOnly
            value={submittedDisplay}
            className="vv-input vv-num text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#DFD7C2]">
          <button
            type="button"
            onClick={() => {
              clearDraft(user.email);
              setForm(createEmptyRecordInput());
              setErrors({});
            }}
            className="vv-btn-secondary text-sm"
          >
            Clear
          </button>
          <button type="submit" disabled={submitting} className="vv-btn-accent min-w-[180px]">
            <Send className="w-4 h-4" aria-hidden="true" />
            {submitting ? 'Submitting...' : 'Submit Record'}
          </button>
        </div>
      </form>
    </div>
  );
};
