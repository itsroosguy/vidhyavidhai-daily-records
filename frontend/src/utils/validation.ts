import type { DailyRecordInput } from '../types/domain';
import { DISTRICT_OPTIONS } from '../config/defaults';

export interface FieldErrors {
  [field: string]: string;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

/**
 * Validates HH:MM duration string (e.g. "00:30", "01:45", "12:00").
 * Allows 00:00 up to 99:59.
 */
export function isValidDuration(value: string): boolean {
  return /^\d{1,2}:[0-5]\d$/.test(value.trim());
}

export function durationToMinutes(value: string): number {
  const m = /^(\d{1,3}):([0-5]\d)$/.exec(String(value || '').trim());
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function minutesToDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function normalizeDurationInput(raw: string): string {
  const cleaned = raw.replace(/[^\d:]/g, '').slice(0, 5);
  return cleaned;
}

export function validateDailyRecord(input: DailyRecordInput): FieldErrors {
  const errors: FieldErrors = {};

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.recordDate.trim())) {
    errors.recordDate = 'Choose a valid date.';
  }
  if (!input.district.trim() || !(DISTRICT_OPTIONS as readonly string[]).includes(input.district.trim())) {
    errors.district = 'Select Nagapattinam, Cuddalore, or Sivagangai.';
  }
  if (!isValidDuration(input.duration)) {
    errors.duration = 'Enter duration as HH:MM (for example 00:45 or 01:30).';
  }
  const rawCount = input.voiceCount.trim();
  if (rawCount === '') {
    errors.voiceCount = 'Enter the number of voice recordings collected.';
  } else {
    const n = Number(rawCount);
    if (!Number.isInteger(n) || n < 0 || n > 10000) {
      errors.voiceCount = 'Enter a whole number between 0 and 10,000.';
    }
  }

  return errors;
}

export function csvCellEscape(val: unknown): string {
  const str = String(val ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return /[",\n\r]/.test(neutralized)
    ? `"${neutralized.replace(/"/g, '""')}"`
    : neutralized;
}
