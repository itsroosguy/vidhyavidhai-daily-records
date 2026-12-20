import type { DailyRecordInput, UserProfile } from '../types/domain';
import { getTodayIstISO, generateClientKey } from '../utils/date';

const SESSION_KEY = 'vv_daily_session_v1';
const DRAFT_KEY_PREFIX = 'vv_voice_draft_v2_';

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
    duration: '00:00',
    voiceCount: '',
    remarks: '',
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
    };
  } catch {
    return null;
  }
}

export function saveDraft(email: string, draft: DailyRecordInput): void {
  try {
    localStorage.setItem(DRAFT_KEY_PREFIX + email.toLowerCase(), JSON.stringify(draft));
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
