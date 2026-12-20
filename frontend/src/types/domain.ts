export type UserRole = 'admin' | 'facilitator';

export interface UserProfile {
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
  hasPassword?: boolean;
  createdAt?: string;
  lastLoginAt?: string;
}

export interface SchoolDirectoryItem {
  udiseCode: string;
  schoolName: string;
  district: string;
  schoolType: string;
  pinCode: string;
}

export interface PendingAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  base64Data: string;
}

export interface DailyRecordInput {
  clientSubmissionKey: string;
  recordDate: string; // YYYY-MM-DD
  district: string;
  schoolName: string;
  udiseCode: string;
  activityType: string;
  gradeClass: string;
  participants: string;
  language: string;
  summary: string;
  followUpNeeded: 'No' | 'Yes';
  followUpDetails: string;
  externalLink: string;
  attachments: PendingAttachment[];
}

export interface DailyRecord {
  submissionId: string;
  recordDate: string; // YYYY-MM-DD
  facilitatorName: string;
  facilitatorEmail: string;
  district: string;
  schoolName: string;
  udiseCode: string;
  activityType: string;
  gradeClass: string;
  participants: number;
  language: string;
  summary: string;
  followUpNeeded: 'No' | 'Yes';
  followUpDetails: string;
  attachmentLinks: string[];
  externalLink: string;
  submittedAtIst: string;
  status: string;
  clientSubmissionKey: string;
}

export interface ServerHealth {
  ok: boolean;
  mode: 'live' | 'demo';
  service: string;
  timezone: string;
  programmeName: string;
  driveConfigured: boolean;
  maxUploadMb: number;
  recordCount: number;
  userCount: number;
  needsAdminBootstrap: boolean;
  serverTimeIst: string;
}

export interface AppSettings {
  PROGRAMME_NAME: string;
  DRIVE_MASTER_FOLDER_ID: string;
  MAX_UPLOAD_MB: string;
}

export interface RecordFilters {
  dateFrom: string;
  dateTo: string;
  facilitatorEmail: string;
  district: string;
  activityType: string;
  followUpOnly: boolean;
  search: string;
}
