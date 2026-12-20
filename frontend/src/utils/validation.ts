import type { DailyRecordInput } from '../types/domain';
import { MAX_ATTACHMENTS_PER_RECORD } from '../config/defaults';

export interface FieldErrors {
  [field: string]: string;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function validateDailyRecord(input: DailyRecordInput): FieldErrors {
  const errors: FieldErrors = {};

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.recordDate.trim())) {
    errors.recordDate = 'Choose a valid record date.';
  }
  if (!input.district.trim()) {
    errors.district = 'Select a district.';
  }
  if (!input.schoolName.trim()) {
    errors.schoolName = 'Enter or choose a school name.';
  }
  const udise = input.udiseCode.replace(/\s+/g, '').trim();
  if (udise && !/^\d{11}$/.test(udise)) {
    errors.udiseCode = 'UDISE code must be exactly 11 digits (or leave blank).';
  }
  if (!input.activityType.trim()) {
    errors.activityType = 'Select an activity type.';
  }
  const rawParticipants = input.participants.trim();
  if (rawParticipants !== '') {
    const n = Number(rawParticipants);
    if (!Number.isInteger(n) || n < 0 || n > 10000) {
      errors.participants = 'Enter a whole number between 0 and 10,000.';
    }
  }
  if (input.summary.trim().length < 5) {
    errors.summary = 'Write a brief summary (at least 5 characters).';
  }
  if (input.followUpNeeded === 'Yes' && !input.followUpDetails.trim()) {
    errors.followUpDetails = 'Describe what follow-up is needed.';
  }
  const extLink = input.externalLink.trim();
  if (extLink && !/^https?:\/\//i.test(extLink)) {
    errors.externalLink = 'External link must start with https:// or http://';
  }
  if (input.attachments.length > MAX_ATTACHMENTS_PER_RECORD) {
    errors.attachments = `Attach up to ${MAX_ATTACHMENTS_PER_RECORD} files per entry.`;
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
