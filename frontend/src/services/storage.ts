import type { DailyRecordInput, UserProfile } from '../types/domain';
import { getTodayIstISO, generateClientKey } from '../utils/date';

const SESSION_KEY = 'vv_daily_session_v1';
const DRAFT_KEY_PREFIX = 'vv_daily_draft_v1_';

export interface StoredSession {
  token: string;
  user: UserProfile;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed?.token || !parsed?.user?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: StoredSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function createEmptyRecordInput(): DailyRecordInput {
  return {
    clientSubmissionKey: generateClientKey(),
    recordDate: getTodayIstISO(),
    district: '',
    schoolName: '',
    udiseCode: '',
    activityType: 'Voice Record',
    gradeClass: '',
    participants: '',
    language: 'Tamil',
    summary: '',
    followUpNeeded: 'No',
    followUpDetails: '',
    externalLink: '',
    attachments: [],
  };
}

export function loadDraft(email: string): DailyRecordInput | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY_PREFIX + email.toLowerCase());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyRecordInput>;
    return {
      ...createEmptyRecordInput(),
      ...parsed,
      attachments: [], // Never persist base64 blobs in draft storage
    };
  } catch {
    return null;
  }
}

export function saveDraft(email: string, draft: DailyRecordInput): void {
  try {
    const safeDraft = { ...draft, attachments: [] };
    localStorage.setItem(DRAFT_KEY_PREFIX + email.toLowerCase(), JSON.stringify(safeDraft));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearDraft(email: string): void {
  try {
    localStorage.removeItem(DRAFT_KEY_PREFIX + email.toLowerCase());
  } catch {
    // Ignore
  }
}
