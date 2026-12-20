import { PROGRAMME_NAME } from '../config/defaults';
import { SEED_USERS } from '../data/seedUsers';
import type {
  AppSettings,
  DailyRecord,
  DailyRecordInput,
  ServerHealth,
  UserProfile,
} from '../types/domain';
import { getNowIstDateTime, getTodayIstISO } from '../utils/date';

const DEMO_DB_KEY = 'vv_voice_demo_db_v2';

interface DemoUser extends UserProfile {
  password: string;
}

interface DemoDb {
  users: DemoUser[];
  records: DailyRecord[];
  settings: AppSettings;
}

function getConfiguredEndpoint(): string {
  const raw = String(import.meta.env.VITE_APPS_SCRIPT_URL ?? '').trim();
  if (/^https:\/\/script\.google\.com\//i.test(raw)) return raw;
  return '';
}

export function isLiveMode(): boolean {
  return Boolean(getConfiguredEndpoint());
}

export function getActiveEndpoint(): string {
  return getConfiguredEndpoint();
}

function loadDemoDb(): DemoDb {
  try {
    const raw = localStorage.getItem(DEMO_DB_KEY);
    if (raw) return JSON.parse(raw) as DemoDb;
  } catch {
    // Re-seed below
  }

  const today = getTodayIstISO();
  const sampleAdmin = SEED_USERS.find((u) => u.role === 'admin') ?? {
    email: 'admin@example.org',
    name: 'Demo Admin',
    role: 'admin' as const,
  };
  const sampleFac = SEED_USERS.find((u) => u.role === 'facilitator') ?? {
    email: 'facilitator@example.org',
    name: 'Demo Facilitator',
    role: 'facilitator' as const,
  };

  const initial: DemoDb = {
    users: [
      {
        email: sampleAdmin.email,
        name: sampleAdmin.name,
        role: 'admin',
        active: true,
        hasPassword: true,
        password: 'demo-admin-password',
        createdAt: getNowIstDateTime(),
      },
      {
        email: sampleFac.email,
        name: sampleFac.name,
        role: 'facilitator',
        active: true,
        hasPassword: true,
        driveFolderUrl: 'https://drive.google.com/drive/folders/demo-facilitator-folder',
        password: 'demo-user-password',
        createdAt: getNowIstDateTime(),
      },
    ],
    records: [
      {
        submissionId: `OMV-${today.replace(/-/g, '')}-001`,
        recordDate: today,
        facilitatorName: sampleFac.name,
        facilitatorEmail: sampleFac.email,
        district: 'Nagapattinam',
        duration: '01:15',
        voiceCount: 12,
        remarks: 'Sample voice recording batch collected.',
        submittedAtIst: getNowIstDateTime(),
        status: 'SUBMITTED',
        clientSubmissionKey: 'demo-seed-1',
      },
    ],
    settings: { PROGRAMME_NAME },
  };

  saveDemoDb(initial);
  return initial;
}

function saveDemoDb(db: DemoDb): void {
  try {
    localStorage.setItem(DEMO_DB_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage errors
  }
}

async function callAppsScript<T>(payload: Record<string, unknown>): Promise<T> {
  const endpoint = getConfiguredEndpoint();
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`Could not reach Google Sheets backend (HTTP ${res.status}).`);
  }
  const text = await res.text();
  let json: Record<string, unknown>;
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new Error('Google Apps Script returned an unexpected response. Verify deployment access is "Anyone".');
  }

  if (!json.ok) {
    const msg = typeof json.error === 'string' ? json.error : 'Request failed.';
    const err = new Error(msg) as Error & { code?: string };
    err.code = typeof json.code === 'string' ? json.code : undefined;
    throw err;
  }

  return json as T;
}

function stripDemoPassword(u: DemoUser): UserProfile {
  return {
    email: u.email,
    name: u.name,
    role: u.role,
    active: u.active,
    hasPassword: Boolean(u.password),
    driveFolderUrl: u.driveFolderUrl || '',
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

function demoTokenToUser(token: string, db: DemoDb): UserProfile {
  const email = token.replace(/^demo:/, '').trim().toLowerCase();
  const found = db.users.find((u) => u.email === email && u.active);
  if (!found) throw new Error('Your session expired. Please sign in again.');
  return stripDemoPassword(found);
}

function normalizeDuration(val: string): string {
  const parts = String(val || '00:00').trim().split(':');
  if (parts.length !== 2) return '00:00';
  return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
}

export const apiClient = {
  async ping(): Promise<ServerHealth> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      return {
        ok: true,
        mode: 'demo',
        service: 'local-demo-sandbox',
        timezone: 'Asia/Kolkata',
        programmeName: db.settings.PROGRAMME_NAME || PROGRAMME_NAME,
        recordCount: db.records.filter((r) => r.status !== 'ARCHIVED').length,
        userCount: db.users.length,
        needsAdminBootstrap: false,
        serverTimeIst: getNowIstDateTime(),
      };
    }

    const res = await callAppsScript<Omit<ServerHealth, 'mode'>>({ action: 'ping' });
    return { ...res, mode: 'live' };
  },

  async bootstrapAdmin(email: string, name: string, password: string): Promise<{ token: string; user: UserProfile }> {
    return callAppsScript({ action: 'bootstrapAdmin', email, name, password });
  },

  async login(email: string, password: string): Promise<{ token: string; user: UserProfile }> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const norm = email.trim().toLowerCase();
      const found = db.users.find((u) => u.email === norm && u.active && u.password === password);
      if (!found) throw new Error('Email or password is incorrect.');
      found.lastLoginAt = getNowIstDateTime();
      saveDemoDb(db);
      return { token: `demo:${found.email}`, user: stripDemoPassword(found) };
    }
    return callAppsScript({ action: 'login', email, password });
  },

  async me(token: string): Promise<UserProfile> {
    if (!isLiveMode()) return demoTokenToUser(token, loadDemoDb());
    const res = await callAppsScript<{ user: UserProfile }>({ action: 'me', token });
    return res.user;
  },

  async changePassword(token: string, currentPassword: string, newPassword: string): Promise<void> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      const target = db.users.find((u) => u.email === user.email);
      if (!target || target.password !== currentPassword) {
        throw new Error('Current password is incorrect.');
      }
      target.password = newPassword;
      saveDemoDb(db);
      return;
    }
    await callAppsScript({ action: 'changePassword', token, currentPassword, newPassword });
  },

  async submitRecord(
    token: string,
    record: DailyRecordInput,
  ): Promise<{ record: DailyRecord; duplicatePrevented?: boolean }> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      const existing = db.records.find((r) => r.clientSubmissionKey === record.clientSubmissionKey);
      if (existing) return { record: existing, duplicatePrevented: true };

      const compactDate = record.recordDate.replace(/-/g, '');
      const prefix = `OMV-${compactDate}-`;
      const maxSeq = db.records
        .filter((r) => r.submissionId.startsWith(prefix))
        .reduce((max, r) => Math.max(max, Number(r.submissionId.slice(prefix.length)) || 0), 0);
      const nextId = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;

      const created: DailyRecord = {
        submissionId: nextId,
        recordDate: record.recordDate,
        facilitatorName: user.name,
        facilitatorEmail: user.email,
        district: record.district.trim(),
        duration: normalizeDuration(record.duration),
        voiceCount: Number(record.voiceCount),
        remarks: record.remarks.trim(),
        submittedAtIst: getNowIstDateTime(),
        status: 'SUBMITTED',
        clientSubmissionKey: record.clientSubmissionKey,
      };
      db.records.unshift(created);
      saveDemoDb(db);
      return { record: created };
    }

    return callAppsScript({
      action: 'submitRecord',
      token,
      record: {
        ...record,
        duration: normalizeDuration(record.duration),
      },
    });
  },

  async uploadAttachment(
    token: string,
    submissionId: string,
    file: { fileName: string; mimeType: string; base64Data: string },
  ): Promise<{ uploadFolderUrl: string; uploadedCount: number }> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      const rec = db.records.find((r) => r.submissionId === submissionId);
      if (!rec) throw new Error('Record not found.');
      if (!user.driveFolderUrl) {
        throw new Error('No Drive folder link assigned to your account.');
      }
      const nextCount = (rec.uploadedFiles || 0) + 1;
      const folderUrl = `${user.driveFolderUrl}/${rec.recordDate}`;
      rec.uploadFolderUrl = folderUrl;
      rec.uploadedFiles = nextCount;
      saveDemoDb(db);
      return { uploadFolderUrl: folderUrl, uploadedCount: nextCount };
    }

    return callAppsScript({
      action: 'uploadAttachment',
      token,
      submissionId,
      file,
    });
  },

  async listRecords(token: string): Promise<DailyRecord[]> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      return db.records
        .filter((r) => r.status !== 'ARCHIVED')
        .filter((r) => user.role === 'admin' || r.facilitatorEmail === user.email)
        .sort((a, b) => b.recordDate.localeCompare(a.recordDate) || b.submittedAtIst.localeCompare(a.submittedAtIst));
    }
    const res = await callAppsScript<{ records: DailyRecord[] }>({ action: 'listRecords', token });
    return res.records;
  },

  async archiveRecord(token: string, submissionId: string): Promise<void> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      const rec = db.records.find((r) => r.submissionId === submissionId);
      if (!rec) throw new Error('Record not found.');
      if (user.role !== 'admin' && rec.facilitatorEmail !== user.email) {
        throw new Error('You can only delete your own records.');
      }
      rec.status = 'ARCHIVED';
      saveDemoDb(db);
      return;
    }
    await callAppsScript({ action: 'archiveRecord', token, submissionId });
  },

  async listUsers(token: string): Promise<UserProfile[]> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const user = demoTokenToUser(token, db);
      if (user.role !== 'admin') throw new Error('Admin access required.');
      return db.users.map(stripDemoPassword);
    }
    const res = await callAppsScript<{ users: UserProfile[] }>({ action: 'listUsers', token });
    return res.users;
  },

  async upsertUser(
    token: string,
    payload: {
      email: string;
      name: string;
      role: 'admin' | 'facilitator';
      active: boolean;
      password?: string;
      driveFolderUrl?: string;
    },
  ): Promise<UserProfile> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const actor = demoTokenToUser(token, db);
      if (actor.role !== 'admin') throw new Error('Admin access required.');
      const email = payload.email.trim().toLowerCase();
      const existing = db.users.find((u) => u.email === email);
      if (existing) {
        existing.name = payload.name.trim();
        existing.role = payload.role;
        existing.active = payload.active;
        if (payload.driveFolderUrl !== undefined) existing.driveFolderUrl = payload.driveFolderUrl.trim();
        if (payload.password) existing.password = payload.password;
        saveDemoDb(db);
        return stripDemoPassword(existing);
      }
      if (!payload.password || payload.password.length < 6) {
        throw new Error('Set an initial password (min 6 characters).');
      }
      const created: DemoUser = {
        email,
        name: payload.name.trim(),
        role: payload.role,
        active: payload.active,
        hasPassword: true,
        driveFolderUrl: payload.driveFolderUrl?.trim() || '',
        password: payload.password,
        createdAt: getNowIstDateTime(),
      };
      db.users.push(created);
      saveDemoDb(db);
      return stripDemoPassword(created);
    }
    const res = await callAppsScript<{ user: UserProfile }>({ action: 'upsertUser', token, ...payload });
    return res.user;
  },

  async bulkAddUsers(
    token: string,
    users: Array<{ email: string; name: string; role: 'admin' | 'facilitator'; driveFolderUrl?: string }>,
    defaultPassword: string,
  ): Promise<{ added: number; skipped: number }> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      const actor = demoTokenToUser(token, db);
      if (actor.role !== 'admin') throw new Error('Admin access required.');
      let added = 0;
      let skipped = 0;
      for (const u of users) {
        const email = u.email.trim().toLowerCase();
        if (!email || db.users.some((x) => x.email === email)) {
          skipped++;
          continue;
        }
        db.users.push({
          email,
          name: u.name.trim() || email.split('@')[0],
          role: u.role,
          active: true,
          hasPassword: true,
          driveFolderUrl: u.driveFolderUrl?.trim() || '',
          password: defaultPassword,
          createdAt: getNowIstDateTime(),
        });
        added++;
      }
      saveDemoDb(db);
      return { added, skipped };
    }
    return callAppsScript({ action: 'bulkAddUsers', token, users, defaultPassword });
  },

  async getSettings(token: string): Promise<AppSettings> {
    if (!isLiveMode()) return loadDemoDb().settings;
    const res = await callAppsScript<{ settings: AppSettings }>({ action: 'getSettings', token });
    return res.settings;
  },

  async updateSettings(token: string, settings: Partial<AppSettings>): Promise<AppSettings> {
    if (!isLiveMode()) {
      const db = loadDemoDb();
      db.settings = { ...db.settings, ...settings };
      saveDemoDb(db);
      return db.settings;
    }
    const res = await callAppsScript<{ settings: AppSettings }>({ action: 'updateSettings', token, settings });
    return res.settings;
  },
};
