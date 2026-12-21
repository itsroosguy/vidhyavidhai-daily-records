import React from 'react';
import {
  ClipboardEdit,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  ListChecks,
  LogOut,
  Settings,
  ShieldCheck,
  Users,
  AlertTriangle,
} from 'lucide-react';
import vidhyaVidhaiMark from '../assets/vidhya-vidhai-mark.png';
import { GOOGLE_SHEET_RECORDS_URL } from '../config/defaults';
import type { ServerHealth, UserProfile } from '../types/domain';

export type ActiveTab = 'form' | 'my_records' | 'admin_records' | 'admin_users' | 'admin_setup';

interface AppHeaderProps {
  user: UserProfile;
  health: ServerHealth | null;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onOpenPasswordDialog: () => void;
  onSignOut: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  user,
  health,
  activeTab,
  onSelectTab,
  onOpenPasswordDialog,
  onSignOut,
}) => {
  const isAdmin = user.role === 'admin';
  const isLive = health?.mode === 'live';

  const tabs: Array<{ id: ActiveTab; label: string; icon: React.ReactNode }> = [
    { id: 'form', label: 'Daily Form', icon: <ClipboardEdit className="w-4 h-4" aria-hidden="true" /> },
    { id: 'my_records', label: 'My Submissions', icon: <ListChecks className="w-4 h-4" aria-hidden="true" /> },
    ...(isAdmin
      ? [
          {
            id: 'admin_records' as const,
            label: 'All Records & Excel',
            icon: <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />,
          },
          { id: 'admin_users' as const, label: 'Users', icon: <Users className="w-4 h-4" aria-hidden="true" /> },
          { id: 'admin_setup' as const, label: 'Sheet Setup', icon: <Settings className="w-4 h-4" aria-hidden="true" /> },
        ]
      : []),
  ];

  return (
    <header className="w-full max-w-[1160px] mx-auto px-4 sm:px-6 pt-4 pb-3">
      <div className="vv-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={vidhyaVidhaiMark}
            alt="Vidhya Vidhai"
            className="w-8 h-8 object-contain shrink-0"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="text-sm font-semibold text-[#0A1B2C] truncate">Vidhya Vidhai</span>
              <span className="text-[#C7BEA7]" aria-hidden="true">·</span>
              <span className="text-sm font-medium text-[#006BB8]">Daily Records</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-[#33475B]">
              <span className="truncate font-medium">{user.name}</span>
              {user.isSuperAdmin && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#0A1B2C] text-[#FAF8F2]">
                  Super Admin
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border ${
                  isLive
                    ? 'bg-[#ECFDF5] border-[#047857]/30 text-[#047857]'
                    : 'bg-[#FFFBEB] border-[#B45309]/35 text-[#92400E]'
                }`}
              >
                {isLive ? (
                  <>
                    <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                    Sheet Live
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    Demo Mode
                  </>
                )}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <a
              href={GOOGLE_SHEET_RECORDS_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1EA7FF] hover:bg-[#0D94EC] text-[#0A1B2C] hover:text-white text-xs font-semibold py-2 px-3.5 shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>View Report</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={onOpenPasswordDialog}
            className="vv-btn-secondary text-xs py-1.5 px-3"
            title="Change password"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Password</span>
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="vv-btn-secondary text-xs py-1.5 px-3"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="Primary navigation"
        className="mt-3 flex items-center gap-2 overflow-x-auto pb-1"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={active ? 'page' : undefined}
              className={`shrink-0 inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-medium border transition-colors cursor-pointer ${
                active
                  ? 'bg-[#0A1B2C] text-[#FAF8F2] border-[#0A1B2C]'
                  : 'bg-white text-[#243647] border-[#DFD7C2] hover:bg-[#F5F2E9]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
};
