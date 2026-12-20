// Public demo directory placeholders (real staff emails are never committed to public Git).
// Use Users -> Bulk Import CSV in the Admin tab to import apps-script/users-seed.csv directly.
export interface SeedUserEntry {
  email: string;
  name: string;
  role: 'admin' | 'facilitator';
}

export const SEED_USERS: SeedUserEntry[] = [
  {
    email: 'admin@example.org',
    name: 'Demo Admin',
    role: 'admin',
  },
  {
    email: 'facilitator@example.org',
    name: 'Demo Facilitator',
    role: 'facilitator',
  },
];
