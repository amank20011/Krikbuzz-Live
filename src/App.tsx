import { useCallback, useState } from 'react';
import { Radio, Sparkles, MessageSquare, Trophy } from 'lucide-react';
import { useMatchSync } from './hooks/useMatchSync.ts';
import { MatchStrip } from './components/MatchStrip.tsx';
import { HeroScoreboard } from './components/HeroScoreboard.tsx';
import { CommentaryFeed } from './components/CommentaryFeed.tsx';
import { ScorecardView } from './components/ScorecardView.tsx';
import { MatchCharts } from './components/MatchCharts.tsx';
import { AskMatchPanel } from './components/AskMatchPanel.tsx';
import { FanChatPanel } from './components/FanChatPanel.tsx';
import { PredictionsPanel } from './components/PredictionsPanel.tsx';
import { ScorerDrawer } from './components/ScorerDrawer.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { useWicketAlerts } from './hooks/useWicketAlerts.ts';
import type { AuthUser } from './types/match.ts';

type PrimaryTab = 'commentary' | 'scorecard' | 'charts' | 'ask';
type SideTab = 'chat' | 'predictions';
type MobileTab = 'live' | 'ask' | 'chat' | 'predict';

export default function App() {
  const [activeMatchId, setActiveMatchId] = useState('demo');
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('commentary');
  const [sideTab, setSideTab] = useState<SideTab>('chat');
  const [mobileTab, setMobileTab] = useState<MobileTab>('live');
  const [scorerOpen, setScorerOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);

  // Session token strictly held in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  const refreshUserStats = useCallback(() => {
    if (!authToken) return;
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) setAuthUser(data.user as AuthUser);
      })
      .catch(() => {});
  }, [authToken]);

  const sync = useMatchSync(activeMatchId, authToken, authUser, refreshUserStats);
  const match = sync.snapshot;
  const wicketAlerts = useWicketAlerts(sync.snapshot, sync.lastBallFlash);

  const handleAuthenticated = (token: string, user: AuthUser) => {
    setAuthToken(token);
    setAuthUser(user);
  };

  const handleLogout = () => {
    if (authToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthToken(null);
    setAuthUser(null);
  };

  const navigateTop = (target: 'live' | 'scorecard' | 'ask' | 'predictions') => {
    if (target === 'live') {
      setPrimaryTab('commentary');
      setMobileTab('live');
    } else if (target === 'scorecard') {
      setPrimaryTab('scorecard');
      setMobileTab('live');
    } else if (target === 'ask') {
      setPrimaryTab('ask');
      setMobileTab('ask');
    } else if (target === 'predictions') {
      setSideTab('predictions');
      setMobileTab('predict');
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F5F4] text-[#111827]">
      {/* Strict 3-Zone Top Bar Contract (52px mobile, 60px desktop) */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-[52px] max-w-[1360px] items-center justify-between gap-8 px-4 sm:h-[60px] sm:px-6">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => navigateTop('live')}
            className="font-display text-2xl font-bold tracking-tight text-[#072B20] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F] rounded"
          >
            Krikbuzz Live
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav
            aria-label="Match sections"
            className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex"
          >
            <button
              type="button"
              onClick={() => navigateTop('live')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                primaryTab === 'commentary'
                  ? 'border-[#0B6E4F] font-semibold text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Commentary
            </button>
            <button
              type="button"
              onClick={() => navigateTop('scorecard')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                primaryTab === 'scorecard'
                  ? 'border-[#0B6E4F] font-semibold text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Scorecard
            </button>
            <button
              type="button"
              onClick={() => navigateTop('ask')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                primaryTab === 'ask'
                  ? 'border-[#0B6E4F] font-semibold text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Ask the Match
            </button>
            <button
              type="button"
              onClick={() => navigateTop('predictions')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition-colors ${
                sideTab === 'predictions'
                  ? 'border-[#0B6E4F] font-semibold text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Leaderboard
            </button>
          </nav>

          {/* Zone 3: Single primary action (Auth) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="min-h-[38px] max-w-[160px] truncate rounded-lg bg-[#0B6E4F] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#095940] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B6E4F] focus-visible:ring-offset-2"
            >
              {authUser ? authUser.username : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      {/* Live Match Switcher Strip */}
      <MatchStrip
        summaries={sync.summaries}
        activeMatchId={activeMatchId}
        onSelectMatch={(id) => setActiveMatchId(id)}
      />

      <main className="pb-20 md:pb-12">
        {!match ? (
          <div className="mx-auto max-w-[1360px] px-4 py-12 sm:px-6">
            <div className="h-[240px] animate-pulse rounded-2xl bg-slate-200/80" />
            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="h-[420px] animate-pulse rounded-2xl bg-slate-200/70 lg:col-span-8" />
              <div className="h-[420px] animate-pulse rounded-2xl bg-slate-200/70 lg:col-span-4" />
            </div>
          </div>
        ) : (
          <>
            <HeroScoreboard
              match={match}
              status={sync.status}
              simulatedOffline={sync.simulatedOffline}
              onToggleOffline={sync.toggleSimulatedOffline}
              latencyMs={sync.latencyMs}
              lastBallFlash={sync.lastBallFlash}
              caughtUpNotice={sync.caughtUpNotice}
              onDismissCaughtUp={sync.dismissCaughtUp}
              onOpenScorer={() => setScorerOpen(true)}
              alertsEnabled={wicketAlerts.enabled}
              onToggleAlerts={() => void wicketAlerts.toggleAlerts()}
              alertNotice={wicketAlerts.alertNotice}
              onDismissAlertNotice={wicketAlerts.dismissAlertNotice}
            />

            {/* Main 2-Column Match Centre */}
            <section className="mx-auto mt-5 max-w-[1360px] px-4 sm:px-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                {/* Left Column: Commentary / Scorecard / Graphs / Ask the Match */}
                <div
                  className={`space-y-4 lg:col-span-8 ${
                    mobileTab === 'chat' || mobileTab === 'predict' ? 'hidden lg:block' : 'block'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3 overflow-x-auto feed-scroll">
                    <div className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1 shrink-0">
                      {(
                        [
                          ['commentary', 'Commentary'],
                          ['scorecard', 'Scorecard'],
                          ['charts', 'Graphs'],
                          ['ask', 'Ask Match'],
                        ] as [PrimaryTab, string][]
                      ).map(([tab, label]) => (
                        <button
                          key={tab}
                          type="button"
                          onClick={() => {
                            setPrimaryTab(tab);
                            setMobileTab(tab === 'ask' ? 'ask' : 'live');
                          }}
                          className={`min-h-[36px] rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            primaryTab === tab
                              ? 'bg-[#072B20] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <span className="hidden text-xs text-slate-500 sm:inline font-mono tabular-nums whitespace-nowrap">
                      {match.id === 'demo' ? `Demo cycle #${match.cycle ?? 1} · ` : ''}Seq #{match.seq}
                    </span>
                  </div>

                  {primaryTab === 'commentary' && (
                    <CommentaryFeed
                      match={match}
                      onEnhanceCommentary={sync.enhanceBallCommentary}
                      onRequestInningsSummary={sync.requestInningsSummary}
                    />
                  )}
                  {primaryTab === 'scorecard' && <ScorecardView match={match} />}
                  {primaryTab === 'charts' && <MatchCharts match={match} />}
                  {primaryTab === 'ask' && (
                    <AskMatchPanel match={match} onAsk={sync.askMatch} />
                  )}
                </div>

                {/* Right Rail: Moderated Fan Chat & Predictions/Leaderboard */}
                <aside
                  className={`space-y-4 lg:col-span-4 lg:sticky lg:top-[76px] ${
                    mobileTab === 'live' || mobileTab === 'ask' ? 'hidden lg:block' : 'block'
                  }`}
                >
                  <div className="flex items-center gap-1 rounded-xl border border-slate-200/80 bg-white p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSideTab('chat');
                        setMobileTab('chat');
                      }}
                      className={`min-h-[36px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        sideTab === 'chat'
                          ? 'bg-[#072B20] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Fan Chat ({match.chat.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSideTab('predictions');
                        setMobileTab('predict');
                      }}
                      className={`min-h-[36px] flex-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        sideTab === 'predictions'
                          ? 'bg-[#072B20] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Predict &amp; Board
                    </button>
                  </div>

                  {sideTab === 'chat' ? (
                    <FanChatPanel
                      match={match}
                      clientId={sync.clientId}
                      user={authUser}
                      onOpenAuth={() => setAuthOpen(true)}
                      status={sync.status}
                      bursts={sync.bursts}
                      onSendChat={sync.sendChat}
                      onSendReaction={sync.sendReaction}
                    />
                  ) : (
                    <PredictionsPanel
                      match={match}
                      clientId={sync.clientId}
                      user={authUser}
                      onOpenAuth={() => setAuthOpen(true)}
                      status={sync.status}
                      predictionToast={sync.predictionToast}
                      onPlacePrediction={sync.placePrediction}
                      onPlaceOverPrediction={sync.placeOverPrediction}
                      onVotePoll={sync.votePoll}
                    />
                  )}
                </aside>
              </div>
            </section>
          </>
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="hidden border-t border-slate-200/80 bg-white md:block">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between px-6 py-4 text-xs text-slate-500">
          <span>Krikbuzz Live · Real-time cricket match centre</span>
          <span>Live simulator runs match “demo” under every 3s · React, Express, MongoDB, ws &amp; Redis pub/sub</span>
        </div>
      </footer>

      {/* Mobile Thumb-Zone Bottom Tab Bar (56px height; 52 + 56 = 108px < 15% mobile viewport) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed right-0 bottom-0 left-0 z-40 border-t border-slate-200/90 bg-white/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="grid h-14 grid-cols-4 items-center">
          {(
            [
              ['live', 'Live', Radio],
              ['ask', 'Ask', Sparkles],
              ['chat', 'Chat', MessageSquare],
              ['predict', 'Predict', Trophy],
            ] as [MobileTab, string, typeof Radio][]
          ).map(([key, label, Icon]) => {
            const active = mobileTab === key;
            return (
              <button
                key={key}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  setMobileTab(key);
                  if (key === 'live') setPrimaryTab('commentary');
                  if (key === 'ask') setPrimaryTab('ask');
                  if (key === 'chat') setSideTab('chat');
                  if (key === 'predict') setSideTab('predictions');
                }}
                className={`flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-[#0B6E4F]' : 'text-slate-500'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 1.9} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Modals & Drawers */}
      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        user={authUser}
        onAuthenticated={handleAuthenticated}
        onLogout={handleLogout}
      />

      {match && (
        <ScorerDrawer
          open={scorerOpen}
          onClose={() => setScorerOpen(false)}
          match={match}
          isAdmin={authUser?.role === 'admin'}
          onOpenAuth={() => setAuthOpen(true)}
          onScoreBall={sync.scoreBall}
          onTriggerNextBall={sync.triggerNextBall}
          onToggleAutoFeed={sync.toggleAutoFeed}
          onSetPace={sync.setFeedPace}
          onResetMatch={sync.resetCurrentMatch}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
