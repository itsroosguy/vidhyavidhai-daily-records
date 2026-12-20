import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Save, ShieldCheck, AlertTriangle } from 'lucide-react';
import type { AppSettings, ServerHealth } from '../types/domain';
import { apiClient, getActiveEndpoint, isLiveMode } from '../services/apiClient';

interface AdminSetupViewProps {
  token: string;
  health: ServerHealth | null;
  onRefreshHealth: () => void;
}

export const AdminSetupView: React.FC<AdminSetupViewProps> = ({
  token,
  health,
  onRefreshHealth,
}) => {
  const [settings, setSettings] = useState<AppSettings>({
    PROGRAMME_NAME: 'Vidhya Vidhai Daily Records',
    DRIVE_MASTER_FOLDER_ID: '',
    MAX_UPLOAD_MB: '15',
  });
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  useEffect(() => {
    apiClient
      .getSettings(token)
      .then((s) => setSettings((prev) => ({ ...prev, ...s })))
      .catch(() => {});
  }, [token]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setStatusMsg('');
    try {
      const updated = await apiClient.updateSettings(token, settings);
      setSettings((prev) => ({ ...prev, ...updated }));
      setStatusMsg('Settings saved to Google Sheets.');
      onRefreshHealth();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="w-full max-w-[920px] mx-auto space-y-5">
      <div className="vv-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#0A1B2C]">Google Sheet Connection & Setup</h1>
            <p className="text-xs text-[#33475B] mt-0.5">
              Zero OAuth tokens, zero 7-day expiry — runs directly inside your Google Sheet via Apps Script.
            </p>
          </div>
          <button type="button" onClick={onRefreshHealth} className="vv-btn-secondary text-xs py-2 px-3">
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Test connection
          </button>
        </div>

        <div className={`rounded-xl border p-4 text-sm flex items-start gap-3 ${isLiveMode() ? 'bg-[#ECFDF5] border-[#047857]/30 text-[#065F46]' : 'bg-[#FFFBEB] border-[#B45309]/35 text-[#92400E]'}`}>
          {isLiveMode() ? (
            <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-1 min-w-0">
            <p className="font-semibold">
              {isLiveMode() ? 'Connected to live Google Apps Script' : 'Currently running in Local Demo Mode'}
            </p>
            <p className="text-xs break-all">
              {isLiveMode()
                ? `Endpoint: ${getActiveEndpoint()} · Records: ${health?.recordCount ?? 0} · Users: ${health?.userCount ?? 0}`
                : 'Set VITE_APPS_SCRIPT_URL in Vercel/Netlify environment variables (and redeploy) to connect your live Google Sheet.'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4 pt-2">
          <div>
            <label htmlFor="set-prog" className="block text-sm font-medium text-[#0A1B2C] mb-1">
              Programme Name
            </label>
            <input
              id="set-prog"
              type="text"
              value={settings.PROGRAMME_NAME}
              onChange={(e) => setSettings({ ...settings, PROGRAMME_NAME: e.target.value })}
              className="vv-input"
            />
          </div>
          <div>
            <label htmlFor="set-drive" className="block text-sm font-medium text-[#0A1B2C] mb-1">
              Google Drive Master Folder ID or URL (optional)
            </label>
            <p className="text-xs text-[#33475B] mb-1.5">
              Leave blank to use External Links only (recommended if Drive storage is near 15 GB). Uploaded files stay strictly private.
            </p>
            <input
              id="set-drive"
              type="text"
              placeholder="Paste Drive folder URL or ID..."
              value={settings.DRIVE_MASTER_FOLDER_ID}
              onChange={(e) => setSettings({ ...settings, DRIVE_MASTER_FOLDER_ID: e.target.value })}
              className="vv-input"
            />
          </div>
          <div>
            <label htmlFor="set-mb" className="block text-sm font-medium text-[#0A1B2C] mb-1">
              Max single upload size (MB)
            </label>
            <input
              id="set-mb"
              type="number"
              min={1}
              max={25}
              value={settings.MAX_UPLOAD_MB}
              onChange={(e) => setSettings({ ...settings, MAX_UPLOAD_MB: e.target.value })}
              className="vv-input max-w-[140px] vv-num"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={saving} className="vv-btn-primary text-sm">
              <Save className="w-4 h-4" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
            {statusMsg && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#047857]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                {statusMsg}
              </span>
            )}
          </div>
        </form>
      </div>

      <div className="vv-card p-5 space-y-3 text-sm text-[#243647]">
        <h2 className="text-base font-semibold text-[#0A1B2C]">Quick 5-Minute Live Setup</h2>
        <ol className="list-decimal list-inside space-y-2">
          <li>Create a new Google Sheet (keep General Access set to <strong>Restricted</strong>).</li>
          <li>Click <strong>Extensions → Apps Script</strong>, paste <code>apps-script/Code.gs</code>, and save.</li>
          <li>Click <strong>Run → setupDatabase</strong> and approve the one-time Google prompt.</li>
          <li>Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong>).</li>
          <li>Copy the Web app URL (ends in <code>/exec</code>) into <code>VITE_APPS_SCRIPT_URL</code> on your Vercel or Netlify temp site and redeploy.</li>
          <li>Open your temp site URL — it guides you through <strong>First-time Admin Setup</strong> automatically.</li>
        </ol>
      </div>
    </div>
  );
};
