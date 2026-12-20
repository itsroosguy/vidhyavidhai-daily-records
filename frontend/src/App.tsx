import React, { useCallback, useEffect, useState } from 'react';
import { AppHeader, type ActiveTab } from './components/AppHeader';
import { AuthView } from './components/AuthView';
import { DailyFormView } from './components/DailyFormView';
import { MyRecordsView } from './components/MyRecordsView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AdminUsersView } from './components/AdminUsersView';
import { AdminSetupView } from './components/AdminSetupView';
import { ChangePasswordDialog } from './components/ChangePasswordDialog';
import { SEED_SCHOOLS } from './data/schools';
import { apiClient } from './services/apiClient';
import { loadSession, saveSession } from './services/storage';
import type { DailyRecord, SchoolDirectoryItem, ServerHealth, UserProfile } from './types/domain';

export const App: React.FC = () => {
  const [token, setToken] = useState<string | null>(() => loadSession()?.token ?? null);
  const [user, setUser] = useState<UserProfile | null>(() => loadSession()?.user ?? null);
  const [health, setHealth] = useState<ServerHealth | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('form');
  const [records, setRecords] = useState<DailyRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [schools, setSchools] = useState<SchoolDirectoryItem[]>(SEED_SCHOOLS);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [pwdDialogOpen, setPwdDialogOpen] = useState(false);

  const refreshHealth = useCallback(async () => {
    try {
      const h = await apiClient.ping();
      setHealth(h);
    } catch {
      // Keep previous health state if temporarily offline
    }
  }, []);

  const refreshRecords = useCallback(async (authToken: string) => {
    setLoadingRecords(true);
    try {
      const data = await apiClient.listRecords(authToken);
      setRecords(data);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/expired|sign in|unauthorized/i.test(msg)) {
        saveSession(null);
        setToken(null);
        setUser(null);
      }
    } finally {
      setLoadingRecords(false);
    }
  }, []);

  const refreshUsers = useCallback(async (authToken: string) => {
    setLoadingUsers(true);
    try {
      const data = await apiClient.listUsers(authToken);
      setUsers(data);
    } catch {
      // Ignore if non-admin
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  useEffect(() => {
    if (!token || !user) return;
    apiClient
      .me(token)
      .then((verified) => {
        setUser(verified);
        saveSession({ token, user: verified });
        if (verified.role === 'admin') {
          setActiveTab((prev) => (prev === 'form' ? 'admin_records' : prev));
          refreshUsers(token);
        }
        refreshRecords(token);
        apiClient.listSchools(token).then(setSchools).catch(() => {});
      })
      .catch(() => {
        saveSession(null);
        setToken(null);
        setUser(null);
      });
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    saveSession({ token: newToken, user: newUser });
    setToken(newToken);
    setUser(newUser);
    setActiveTab(newUser.role === 'admin' ? 'admin_records' : 'form');
    refreshHealth();
  };

  const handleSignOut = () => {
    saveSession(null);
    setToken(null);
    setUser(null);
    setRecords([]);
    setUsers([]);
    setActiveTab('form');
  };

  const handleArchive = async (submissionId: string) => {
    if (!token) return;
    await apiClient.archiveRecord(token, submissionId);
    setRecords((prev) => prev.filter((r) => r.submissionId !== submissionId));
    refreshHealth();
  };

  if (!token || !user) {
    return <AuthView health={health} onAuthenticated={handleAuthenticated} />;
  }

  const isAdmin = user.role === 'admin';
  const safeTab: ActiveTab =
    !isAdmin && activeTab.startsWith('admin_') ? 'form' : activeTab;

  return (
    <div className="min-h-dvh flex flex-col">
      <AppHeader
        user={user}
        health={health}
        activeTab={safeTab}
        onSelectTab={setActiveTab}
        onOpenPasswordDialog={() => setPwdDialogOpen(true)}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 w-full px-4 sm:px-6 pb-12">
        {safeTab === 'form' && (
          <DailyFormView
            token={token}
            user={user}
            health={health}
            schools={schools}
            onRecordSubmitted={(rec) => {
              setRecords((prev) => [rec, ...prev.filter((r) => r.submissionId !== rec.submissionId)]);
              refreshHealth();
            }}
          />
        )}

        {safeTab === 'my_records' && (
          <MyRecordsView
            records={records.filter((r) => r.facilitatorEmail.toLowerCase() === user.email.toLowerCase())}
            loading={loadingRecords}
            onRefresh={() => refreshRecords(token)}
            onArchive={handleArchive}
          />
        )}

        {isAdmin && safeTab === 'admin_records' && (
          <AdminDashboardView
            records={records}
            loading={loadingRecords}
            onRefresh={() => refreshRecords(token)}
            onArchive={handleArchive}
          />
        )}

        {isAdmin && safeTab === 'admin_users' && (
          <AdminUsersView
            token={token}
            users={users}
            loading={loadingUsers}
            onRefresh={() => refreshUsers(token)}
          />
        )}

        {isAdmin && safeTab === 'admin_setup' && (
          <AdminSetupView
            token={token}
            health={health}
            onRefreshHealth={refreshHealth}
          />
        )}
      </main>

      <ChangePasswordDialog
        open={pwdDialogOpen}
        token={token}
        onClose={() => setPwdDialogOpen(false)}
      />
    </div>
  );
};
