export type UserRole = 'admin' | 'facilitator';

export interface UserProfile {
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  isSuperAdmin?: boolean;
  hasPassword?: boolean;
  driveFolderUrl?: string;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface PendingUploadFile {
  id: string;
  file: File;
  status: 'pending' | 'uploading' | 'done' | 'error';
  error?: string;
}

export interface DailyRecordInput {
  clientSubmissionKey: string;
  recordDate: string; // YYYY-MM-DD
  district: string;
  duration: string; // HH:MM (e.g. 00:45, 02:15)
  voiceCount: string; // raw string for clean empty vs 0 validation
  remarks: string;
}

export interface DailyRecord {
  submissionId: string;
  recordDate: string; // YYYY-MM-DD
  facilitatorName: string;
  facilitatorEmail: string;
  district: string;
  duration: string; // HH:MM
  voiceCount: number;
  remarks: string;
  submittedAtIst: string; // YYYY-MM-DD HH:MM:SS
  status: string;
  clientSubmissionKey: string;
  uploadFolderUrl?: string;
  uploadedFiles?: number;
}

export interface ServerHealth {
  ok: boolean;
  mode: 'live' | 'demo';
  service: string;
  timezone: string;
  programmeName: string;
  recordCount: number;
  userCount: number;
  maxFilesPerRecord?: number;
  maxFileSizeMb?: number;
  needsAdminBootstrap: boolean;
  serverTimeIst: string;
}

export interface AppSettings {
  PROGRAMME_NAME: string;
}

export interface RecordFilters {
  dateFrom: string;
  dateTo: string;
  facilitatorEmail: string;
  district: string;
  search: string;
}
