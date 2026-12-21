import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, FolderOpen, Lock, RefreshCw, UserPlus, Users } from 'lucide-react';
import type { UserProfile } from '../types/domain';
import { apiClient } from '../services/apiClient';

interface AdminUsersViewProps {
  token: string;
  users: UserProfile[];
  loading: boolean;
  onRefresh: () => void;
}

export const AdminUsersView: React.FC<AdminUsersViewProps> = ({
  token,
  users,
  loading,
  onRefresh,
}) => {
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [role, setRole] = useState<'admin' | 'facilitator'>('facilitator');
  const [driveFolderUrl, setDriveFolderUrl] = useState('');
  const [password, setPassword] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkPassword, setBulkPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage('');
    setError('');
    setSaving(true);
    try {
      await apiClient.upsertUser(token, {
        email,
        name,
        role,
        active: true,
        password: password || undefined,
        driveFolderUrl: driveFolderUrl.trim(),
      });
      setMessage(`Saved account for ${email}.`);
      setEmail('');
      setName('');
      setDriveFolderUrl('');
      setPassword('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save user.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditDriveLink = async (u: UserProfile) => {
    const nextUrl = window.prompt(
      `Paste the unique Google Drive folder link for ${u.name}:`,
      u.driveFolderUrl || '',
    );
    if (nextUrl === null) return;
    setMessage('');
    setError('');
    try {
      await apiClient.upsertUser(token, {
        email: u.email,
        name: u.name,
        role: u.role,
        active: u.active,
        driveFolderUrl: nextUrl.trim(),
      });
      setMessage(`Updated Drive folder link for ${u.name}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update Drive folder link.');
    }
  };

  const handleToggleRole = async (u: UserProfile) => {
    const nextRole = u.role === 'admin' ? 'facilitator' : 'admin';
    if (!window.confirm(`Change ${u.name}'s role to ${nextRole === 'admin' ? 'Admin' : 'Facilitator'}?`)) {
      return;
    }
    setMessage('');
    setError('');
    try {
      await apiClient.upsertUser(token, {
        email: u.email,
        name: u.name,
        role: nextRole,
        active: u.active,
      });
      setMessage(`${u.name} is now ${nextRole === 'admin' ? 'Admin' : 'Facilitator'}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change user role.');
    }
  };

  const handleToggleActive = async (u: UserProfile) => {
    setMessage('');
    setError('');
    try {
      await apiClient.upsertUser(token, {
        email: u.email,
        name: u.name,
        role: u.role,
        active: !u.active,
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update user status.');
    }
  };

  const handleResetPassword = async (u: UserProfile) => {
    const newPass = window.prompt(`Enter a new temporary password for ${u.name} (min 6 characters):`);
    if (!newPass) return;
    if (newPass.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setMessage('');
    setError('');
    try {
      await apiClient.upsertUser(token, {
        email: u.email,
        name: u.name,
        role: u.role,
        active: u.active,
        password: newPass,
      });
      setMessage(`Password updated for ${u.email}.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    }
  };

  const handleBulkCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkText(await file.text());
    e.target.value = '';
  };

  const handleImportSeedDirectory = async () => {
    setMessage('');
    setError('');
    if (bulkPassword.length < 6) {
      setError('Enter a temporary password (at least 6 characters) before importing.');
      return;
    }
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: Array<{
      email: string;
      name: string;
      role: 'admin' | 'facilitator';
      driveFolderUrl?: string;
    }> = [];
    for (const line of lines) {
      const parts = line.split(',').map((p) => p.replace(/^"|"$/g, '').trim());
      if (!parts[0] || parts[0].toLowerCase() === 'email') continue;
      parsed.push({
        email: parts[0].toLowerCase(),
        name: parts[1] || parts[0].split('@')[0],
        role: (parts[2] || '').toLowerCase() === 'admin' ? 'admin' : 'facilitator',
        driveFolderUrl: parts[3] || '',
      });
    }
    if (parsed.length === 0) {
      setError('Paste rows (email, name, role, drive_folder_url) or choose a CSV file first.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.bulkAddUsers(token, parsed, bulkPassword);
      setMessage(`Imported ${res.added} accounts (${res.skipped} already existed).`);
      setBulkPassword('');
      setBulkText('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-[1100px] mx-auto space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={handleAddUser} className="vv-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-[#006BB8]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0A1B2C]">Add / Update User</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="usr-name" className="block text-xs font-medium text-[#243647] mb-1">Full name</label>
              <input
                id="usr-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Vikneswari"
                className="vv-input py-2 text-sm"
              />
            </div>
            <div>
              <span className="block text-xs font-medium text-[#243647] mb-1">Role</span>
              <div
                role="radiogroup"
                aria-label="User role"
                className="grid grid-cols-2 gap-1 rounded-xl border border-[#C7BEA7] bg-[#F5F2E9] p-1"
              >
                {([
                  { id: 'facilitator', label: 'Facilitator' },
                  { id: 'admin', label: 'Admin' },
                ] as const).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={role === opt.id}
                    onClick={() => setRole(opt.id)}
                    className={`rounded-lg py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                      role === opt.id
                        ? 'bg-[#0A1B2C] text-[#FAF8F2] shadow-sm'
                        : 'text-[#243647] hover:bg-white/70'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="usr-email" className="block text-xs font-medium text-[#243647] mb-1">Email</label>
            <input
              id="usr-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@vidhyavidhai.org"
              className="vv-input py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="usr-drive" className="block text-xs font-medium text-[#243647] mb-1">
              Unique Google Drive Folder Link <span className="text-[#5F7082] font-normal">(for uploads)</span>
            </label>
            <input
              id="usr-drive"
              type="text"
              value={driveFolderUrl}
              onChange={(e) => setDriveFolderUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="vv-input py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="usr-pass" className="block text-xs font-medium text-[#243647] mb-1">
              Initial / Reset Password (min 6 chars)
            </label>
            <input
              id="usr-pass"
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Temporary password"
              className="vv-input py-2 text-sm"
            />
          </div>
          <button type="submit" disabled={saving} className="vv-btn-primary text-sm w-full">
            Save User
          </button>
        </form>

        <div className="vv-card p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#006BB8]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#0A1B2C]">Bulk Import Users (CSV)</h2>
          </div>
          <p className="text-xs text-[#33475B]">
            Upload CSV or paste <code>email, name, role, drive_folder_url</code> lines. Existing users keep their password and get their Drive link filled if missing.
          </p>
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            onChange={handleBulkCsvFile}
            className="block w-full text-xs text-[#243647] file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-[#C7BEA7] file:bg-white file:text-xs file:font-medium hover:file:bg-[#F5F2E9] cursor-pointer"
          />
          <textarea
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder="vikneswari@vidhyavidhai.org, Vikneswari, facilitator, https://drive.google.com/drive/folders/..."
            className="vv-input py-2 text-xs font-mono"
          />
          <div>
            <label htmlFor="bulk-pass" className="block text-xs font-medium text-[#243647] mb-1">
              Temporary password for imported users
            </label>
            <input
              id="bulk-pass"
              type="text"
              value={bulkPassword}
              onChange={(e) => setBulkPassword(e.target.value)}
              placeholder="e.g. set a shared temp password"
              className="vv-input py-2 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={handleImportSeedDirectory}
            className="vv-btn-accent text-sm w-full"
          >
            Import Missing Accounts
          </button>
          <p className="text-[11px] text-[#5F7082]">
            Tip: Make sure your Google account has <strong>Editor</strong> access on each Drive folder so uploads succeed.
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-[#BE123C]/30 bg-[#FFF1F2] px-4 py-2.5 text-sm text-[#9F1239]">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-[#047857]/30 bg-[#ECFDF5] px-4 py-2.5 text-sm text-[#065F46]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      <div className="vv-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#0A1B2C]">Accounts ({users.length})</h2>
          <button type="button" onClick={onRefresh} disabled={loading} className="vv-btn-secondary text-xs py-1.5 px-3">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>

        <div className="vv-table-wrapper rounded-xl border border-[#DFD7C2]" tabIndex={0} role="region" aria-label="User accounts">
          <table className="vv-table">
            <thead>
              <tr>
                <th>Name & Email</th>
                <th>Role</th>
                <th>Drive Folder</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.email}>
                  <th>
                    <div className="font-medium text-[#0A1B2C]">{u.name}</div>
                    <div className="text-xs font-normal text-[#33475B]">{u.email}</div>
                  </th>
                  <td data-label="Role">
                    {u.isSuperAdmin ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#0A1B2C] text-[#FAF8F2]">
                        <Lock className="w-3 h-3 text-[#1EA7FF]" aria-hidden="true" />
                        Super Admin
                      </span>
                    ) : (
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${u.role === 'admin' ? 'bg-[#E8F6FF] text-[#006BB8]' : 'bg-[#F5F2E9] text-[#243647]'}`}>
                        {u.role}
                      </span>
                    )}
                  </td>
                  <td data-label="Drive Folder">
                    {u.driveFolderUrl ? (
                      <a
                        href={u.driveFolderUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#006BB8] underline"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        Linked
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="text-xs text-[#B45309] font-medium">Not set</span>
                    )}
                  </td>
                  <td data-label="Status">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${u.active ? 'bg-[#ECFDF5] text-[#047857]' : 'bg-[#FFF1F2] text-[#BE123C]'}`}>
                      {u.active ? 'Active' : 'Disabled'}
                    </span>
                  </td>
                  <td data-label="Actions">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {u.isSuperAdmin ? (
                        <>
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#F5F2E9] border border-[#DFD7C2] text-[11px] font-medium text-[#33475B]">
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            Protected
                          </span>
                          <button
                            type="button"
                            onClick={() => handleEditDriveLink(u)}
                            className="px-2.5 py-1 rounded-lg border border-[#C7BEA7] bg-white text-xs font-medium hover:bg-[#E8F6FF] cursor-pointer"
                          >
                            Drive link
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleRole(u)}
                            className="px-2.5 py-1 rounded-lg border border-[#0284C7]/40 bg-[#E8F6FF] text-[#006BB8] text-xs font-medium hover:bg-[#D5EEFF] cursor-pointer"
                          >
                            {u.role === 'admin' ? 'Make Facilitator' : 'Make Admin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditDriveLink(u)}
                            className="px-2.5 py-1 rounded-lg border border-[#C7BEA7] bg-white text-xs font-medium hover:bg-[#E8F6FF] cursor-pointer"
                          >
                            Drive link
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResetPassword(u)}
                            className="px-2.5 py-1 rounded-lg border border-[#C7BEA7] bg-white text-xs font-medium hover:bg-[#F5F2E9] cursor-pointer"
                          >
                            Reset pwd
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className="px-2.5 py-1 rounded-lg border border-[#C7BEA7] bg-white text-xs font-medium hover:bg-[#F5F2E9] cursor-pointer"
                          >
                            {u.active ? 'Disable' : 'Enable'}
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
