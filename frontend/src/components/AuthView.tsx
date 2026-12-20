import React, { useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck, UserRound } from 'lucide-react';
import vidhyaVidhaiLogo from '../assets/vidhya-vidhai-logo.png';
import type { ServerHealth, UserProfile } from '../types/domain';
import { apiClient, isLiveMode } from '../services/apiClient';
import { SEED_USERS } from '../data/seedUsers';

interface AuthViewProps {
  health: ServerHealth | null;
  onAuthenticated: (token: string, user: UserProfile) => void;
}

export const AuthView: React.FC<AuthViewProps> = ({ health, onAuthenticated }) => {
  const needsBootstrap = Boolean(health?.mode === 'live' && health.needsAdminBootstrap);
  const sampleAdmin = SEED_USERS.find((u) => u.role === 'admin')?.email ?? 'admin@vidhyavidhai.org';
  const sampleFac = SEED_USERS.find((u) => u.role === 'facilitator')?.email ?? 'facilitator@vidhyavidhai.org';

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const result = needsBootstrap
        ? await apiClient.bootstrapAdmin(email, name, password)
        : await apiClient.login(email, password);
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in right now.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="vv-auth-stage min-h-dvh flex items-center justify-center px-4 py-10">
      <main className="w-full max-w-[440px]">
        <div className="vv-card p-6 sm:p-8">
          <div className="flex flex-col items-center text-center mb-6">
            <img
              src={vidhyaVidhaiLogo}
              alt="Vidhya Vidhai Foundation"
              className="h-14 w-auto object-contain mb-3"
            />
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-[#E8F6FF] border border-[#0284C7]/25 text-[#006BB8] mb-3">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {isLiveMode() ? 'Connected to Google Sheets' : 'Local Demo Preview'}
            </span>
            <h1 className="text-xl sm:text-2xl font-semibold text-[#0A1B2C] tracking-tight">
              {needsBootstrap ? 'First-time Admin Setup' : 'Daily Records Sign In'}
            </h1>
            <p className="text-sm text-[#33475B] mt-1.5">
              {needsBootstrap
                ? 'Create the first administrator account in your Google Sheet to unlock the app.'
                : 'Sign in with your assigned email and password to submit or review daily records.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-2.5 rounded-xl border border-[#BE123C]/30 bg-[#FFF1F2] px-3.5 py-2.5 text-sm text-[#9F1239]"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {needsBootstrap && (
              <div>
                <label htmlFor="auth-name" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
                  Full name
                </label>
                <div className="relative">
                  <UserRound className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="auth-name"
                    type="text"
                    required
                    minLength={2}
                    autoComplete="name"
                    placeholder="e.g. Brintha Jayaprakash"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="vv-input pl-10"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
                Email address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@vidhyavidhai.org"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="vv-input pl-10"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-sm font-medium text-[#0A1B2C] mb-1.5">
                {needsBootstrap ? 'Create admin password (min 6 chars)' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#5F7082] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={needsBootstrap ? 6 : 1}
                  autoComplete={needsBootstrap ? 'new-password' : 'current-password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="vv-input pl-10"
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className="vv-btn-primary w-full mt-2">
              {loading ? (needsBootstrap ? 'Creating admin...' : 'Signing in...') : needsBootstrap ? 'Complete Setup & Sign In' : 'Sign In'}
              {!loading && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
            </button>
          </form>

          {!isLiveMode() && (
            <div className="mt-6 rounded-xl bg-[#F5F2E9] border border-[#DFD7C2] p-3.5 text-xs text-[#243647] space-y-2">
              <div className="flex items-center gap-1.5 font-semibold text-[#0A1B2C]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#047857]" aria-hidden="true" />
                Demo mode active (Google Sheet URL not set yet)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEmail(sampleAdmin);
                    setPassword('demo-admin-password');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-[#C7BEA7] text-[#0A1B2C] font-medium hover:border-[#0284C7] cursor-pointer"
                >
                  Fill Admin demo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEmail(sampleFac);
                    setPassword('demo-user-password');
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-[#C7BEA7] text-[#0A1B2C] font-medium hover:border-[#0284C7] cursor-pointer"
                >
                  Fill Facilitator demo
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-center text-xs text-[#33475B] mt-4">
          Need an account or password reset? Ask your Vidhya Vidhai programme administrator.
        </p>
      </main>
    </div>
  );
};
