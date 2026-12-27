import { useEffect, useState, type FormEvent } from 'react';
import { X, LogOut, Trophy } from 'lucide-react';
import type { AuthUser } from '../types/match.ts';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  user: AuthUser | null;
  onAuthenticated: (token: string, user: AuthUser) => void;
  onLogout: () => void;
}

export function AuthModal({
  open,
  onClose,
  user,
  onAuthenticated,
  onLogout,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [teamCode, setTeamCode] = useState('IND');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup';
      const payload =
        mode === 'login'
          ? { email, password }
          : { name: username, email, password, teamCode };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Authentication failed.');
        setSubmitting(false);
        return;
      }
      onAuthenticated(data.token as string, data.user as AuthUser);
      setPassword('');
      onClose();
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={user ? 'Fan profile' : 'Sign in to Krikbuzz Live'}
    >
      <button
        type="button"
        aria-label="Close dialog"
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            {user ? user.username : mode === 'login' ? 'Sign in' : 'Create fan account'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {user ? (
          <div className="space-y-5 p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="text-sm font-semibold text-slate-900">{user.email}</div>
                <div className="text-xs text-slate-500">
                  {user.role === 'admin' ? 'Admin' : 'Fan'} · Supporting {user.teamCode}
                </div>
              </div>
              <div className="text-right font-mono tabular-nums">
                <div className="inline-flex items-center gap-1 text-base font-bold text-[#0B6E4F]">
                  <Trophy className="h-4 w-4 text-[#B45309]" />
                  {user.points} pts
                </div>
                <div className="text-[11px] text-slate-500">
                  {user.correctPicks}/{user.totalPicks} right · Streak {user.streak}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onLogout();
                onClose();
              }}
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 p-5">
            <div className="flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`min-h-[36px] flex-1 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                }}
                className={`min-h-[36px] flex-1 rounded-lg text-xs font-semibold transition-colors ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Create account
              </button>
            </div>

            {mode === 'register' && (
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label htmlFor="auth-username" className="mb-1 block text-xs font-medium text-slate-700">
                    Fan username
                  </label>
                  <input
                    id="auth-username"
                    type="text"
                    required
                    minLength={2}
                    maxLength={24}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. Viru_Mumbai"
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#0B6E4F] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
                  />
                </div>
                <div>
                  <label htmlFor="auth-team" className="mb-1 block text-xs font-medium text-slate-700">
                    Team
                  </label>
                  <select
                    id="auth-team"
                    value={teamCode}
                    onChange={(e) => setTeamCode(e.target.value)}
                    className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white px-2 text-sm text-slate-900 focus:border-[#0B6E4F] focus:outline-none"
                  >
                    <option value="IND">IND</option>
                    <option value="AUS">AUS</option>
                    <option value="CSK">CSK</option>
                    <option value="MI">MI</option>
                    <option value="IND-W">IND-W</option>
                    <option value="ENG-W">ENG-W</option>
                  </select>
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="mb-1 block text-xs font-medium text-slate-700">
                Email
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#0B6E4F] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
              />
            </div>

            <div>
              <label htmlFor="auth-password" className="mb-1 block text-xs font-medium text-slate-700">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="min-h-[42px] w-full rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:border-[#0B6E4F] focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] w-full rounded-xl bg-[#0B6E4F] text-sm font-semibold text-white transition-colors hover:bg-[#095940] disabled:opacity-60"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </button>

            <p className="text-center text-[11px] text-slate-500">
              Sign in to save your predictions, climb the leaderboard, and join moderated fan chat.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
