import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { apiClient } from '../services/apiClient';

interface ChangePasswordDialogProps {
  open: boolean;
  token: string;
  onClose: () => void;
}

export const ChangePasswordDialog: React.FC<ChangePasswordDialogProps> = ({
  open,
  token,
  onClose,
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setError('');
      setSuccess('');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Safari fallback for closedby="any" light dismiss
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const handleClick = (event: MouseEvent) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!inside) dialog.close();
    };

    dialog.addEventListener('click', handleClick);
    return () => dialog.removeEventListener('click', handleClick);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      await apiClient.changePassword(token, currentPassword, newPassword);
      setSuccess('Password updated!');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={ref}
      closedby="any"
      aria-labelledby="pwd-dialog-title"
      onClose={onClose}
      className="vv-dialog max-w-[420px]"
    >
      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between pb-3 border-b border-[#DFD7C2]">
          <h2 id="pwd-dialog-title" className="text-base font-semibold text-[#0A1B2C]">
            Change Password
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg border border-[#DFD7C2] hover:bg-[#F5F2E9] cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 pt-4">
          {error && <p role="alert" className="text-xs text-[#BE123C] bg-[#FFF1F2] border border-[#BE123C]/25 rounded-lg p-2.5">{error}</p>}
          {success && <p role="status" className="text-xs text-[#047857] bg-[#ECFDF5] border border-[#047857]/25 rounded-lg p-2.5">{success}</p>}

          <div>
            <label htmlFor="cur-pwd" className="block text-xs font-medium text-[#243647] mb-1">Current password</label>
            <input
              id="cur-pwd"
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="vv-input py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-pwd" className="block text-xs font-medium text-[#243647] mb-1">New password (min 6 chars)</label>
            <input
              id="new-pwd"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="vv-input py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="cfm-pwd" className="block text-xs font-medium text-[#243647] mb-1">Confirm new password</label>
            <input
              id="cfm-pwd"
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="vv-input py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="vv-btn-secondary text-sm py-2 px-3.5">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="vv-btn-primary text-sm py-2 px-4">
              {saving ? 'Saving...' : 'Update'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
};
