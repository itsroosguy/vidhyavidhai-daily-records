import fs from 'node:fs';
import path from 'node:path';

const backupPath = '/Users/roosstudiox/Documents/Vidya Vidhai/backups/supabase_full_backup_2026-12-20.json';
const repoRoot = '/Users/roosstudiox/Documents/vidhyavidhai-daily-records';

const raw = fs.readFileSync(backupPath, 'utf8');
const data = JSON.parse(raw);

// Clean schools list (no org IDs, no internal UUIDs)
const seenSchoolKeys = new Set();
const schools = (data.schools || [])
  .filter((s) => s && s.active !== false && String(s.school_name || '').trim())
  .map((s) => ({
    udiseCode: String(s.udise_code || '').trim(),
    schoolName: String(s.school_name || '').trim(),
    district: String(s.district || '').trim(),
    schoolType: String(s.school_type || '').trim(),
    pinCode: String(s.pin_code || '').trim(),
  }))
  .filter((s) => {
    const key = `${s.udiseCode}|${s.schoolName.toLowerCase()}`;
    if (seenSchoolKeys.has(key)) return false;
    seenSchoolKeys.add(key);
    return true;
  })
  .sort((a, b) => a.schoolName.localeCompare(b.schoolName));

// Clean user directory (names, emails, roles ONLY — zero passwords or UUIDs)
const seenEmails = new Set();
const users = (data.profiles || [])
  .filter((p) => p && String(p.email || '').trim() && p.active !== false)
  .map((p) => ({
    email: String(p.email).trim().toLowerCase(),
    name: String(p.full_name || String(p.email).split('@')[0]).trim(),
    role: String(p.role || '').trim().toLowerCase() === 'super_admin' ? 'admin' : 'facilitator',
  }))
  .filter((u) => {
    if (seenEmails.has(u.email)) return false;
    seenEmails.add(u.email);
    return true;
  })
  .sort((a, b) => {
    if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

const schoolsTs = `// Auto-generated from Vidya Vidhai school directory (${schools.length} active schools).
import type { SchoolDirectoryItem } from '../types/domain';

export const SEED_SCHOOLS: SchoolDirectoryItem[] = ${JSON.stringify(schools, null, 2)};
`;

const usersTs = `// Auto-generated from Vidya Vidhai user directory (${users.length} active accounts).
// Contains names, emails, and roles only — zero passwords or credentials.
export interface SeedUserEntry {
  email: string;
  name: string;
  role: 'admin' | 'facilitator';
}

export const SEED_USERS: SeedUserEntry[] = ${JSON.stringify(users, null, 2)};
`;

const csvEscape = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

const schoolsCsv = [
  'UDISE Code,School Name,District,School Type,PIN Code',
  ...schools.map((s) =>
    [s.udiseCode, s.schoolName, s.district, s.schoolType, s.pinCode].map(csvEscape).join(','),
  ),
].join('\n');

const usersCsv = [
  'Email,Name,Role',
  ...users.map((u) => [u.email, u.name, u.role].map(csvEscape).join(',')),
].join('\n');

fs.writeFileSync(path.join(repoRoot, 'frontend/src/data/schools.ts'), schoolsTs);
fs.writeFileSync(path.join(repoRoot, 'frontend/src/data/seedUsers.ts'), usersTs);
fs.writeFileSync(path.join(repoRoot, 'apps-script/schools-seed.csv'), schoolsCsv);
fs.writeFileSync(path.join(repoRoot, 'apps-script/users-seed.csv'), usersCsv);

console.log(`Extracted ${schools.length} schools and ${users.length} users (${users.filter((u) => u.role === 'admin').length} admins, ${users.filter((u) => u.role === 'facilitator').length} facilitators).`);
