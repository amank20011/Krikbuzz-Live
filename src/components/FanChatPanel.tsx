import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, AlertCircle, LogIn } from 'lucide-react';
import type { ConnectionStatus, FloatingBurst } from '../hooks/useMatchSync.ts';
import type { AuthUser, MatchSnapshot, ReactionType } from '../types/match.ts';

interface FanChatPanelProps {
  match: MatchSnapshot;
  clientId: string;
  user: AuthUser | null;
  onOpenAuth: () => void;
  status: ConnectionStatus;
  bursts: FloatingBurst[];
  onSendChat: (text: string) => Promise<{ ok: boolean; error?: string; needsAuth?: boolean }>;
  onSendReaction: (reaction: ReactionType) => void;
}

const REACTION_ITEMS: { key: ReactionType; label: string; tone: string }[] = [
  { key: 'four', label: '4!', tone: 'text-[#1D4ED8] hover:bg-[#1D4ED8]/10' },
  { key: 'six', label: '6!', tone: 'text-[#B45309] hover:bg-[#B45309]/10' },
  { key: 'wicket', label: 'W!', tone: 'text-[#DC2626] hover:bg-[#DC2626]/10' },
  { key: 'nerve', label: 'Tense', tone: 'text-[#0B6E4F] hover:bg-[#0B6E4F]/10' },
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function FanChatPanel({
  match,
  clientId,
  user,
  onOpenAuth,
  status,
  bursts,
  onSendChat,
  onSendReaction,
}: FanChatPanelProps) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [match.chat.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    setChatError(null);
    setSending(true);
    const result = await onSendChat(draft);
    setSending(false);
    if (!result.ok) {
      setChatError(result.error || 'Could not send message.');
      if (result.needsAuth) onOpenAuth();
      return;
    }
    setDraft('');
  };

  const isOffline = status !== 'live';

  return (
    <div className="relative flex h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white lg:h-[600px]">
      {/* Subtle floating live reactions overlay */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-4 bottom-24 z-20 flex flex-col items-end gap-1"
      >
        {bursts.slice(-4).map((b) => {
          const label =
            b.reaction === 'four'
              ? 'FOUR!'
              : b.reaction === 'six'
                ? 'SIX!'
                : b.reaction === 'wicket'
                  ? 'WICKET!'
                  : 'Tense!';
          const color =
            b.reaction === 'four'
              ? 'text-[#1D4ED8]'
              : b.reaction === 'six'
                ? 'text-[#B45309]'
                : b.reaction === 'wicket'
                  ? 'text-[#DC2626]'
                  : 'text-[#0B6E4F]';
          return (
            <span
              key={b.id}
              className={`animate-float-burst rounded-md bg-white/95 px-2 py-0.5 text-xs font-bold shadow-sm ${color}`}
            >
              {label} · {b.author}
            </span>
          );
        })}
      </div>

      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 px-4 py-3">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Live fan chat
          </h3>
          <p className="text-[11px] text-slate-500">
            {user ? (
              <>
                Posting as <span className="font-semibold text-slate-700">{user.username}</span> · 5 msgs/10s · AI moderated
              </>
            ) : (
              'AI moderated · 5 msgs/10s · Sign in to join'
            )}
          </p>
        </div>
        {!user && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-[#0B6E4F] hover:bg-[#0B6E4F]/[0.06] whitespace-nowrap shrink-0"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign in
          </button>
        )}
      </div>

      {/* Message List */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label="Live fan chat messages"
        className="feed-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3.5"
      >
        {match.chat.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            Be the first fan to drop a reaction on this over.
          </p>
        ) : (
          match.chat.map((msg) => {
            const isMine = msg.clientId === clientId || (user && msg.userId === user.id);
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                  <span className="font-semibold text-slate-700">{msg.author}</span>
                  <span aria-hidden="true">·</span>
                  <span>{msg.teamCode}</span>
                  {msg.replyToBall && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{msg.replyToBall}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatTime(msg.timestamp)}</span>
                </div>
                <div
                  className={`max-w-[88%] rounded-xl px-3 py-2 text-[13px] leading-relaxed ${
                    isMine
                      ? 'bg-[#0B6E4F] text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inline moderation or auth error feedback */}
      {chatError && (
        <div
          role="alert"
          className="flex items-start gap-2 border-t border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="flex-1">{chatError}</span>
        </div>
      )}

      {/* Quick Stadium Reactions */}
      <div className="flex items-center justify-between gap-1 border-t border-slate-100 bg-slate-50/50 px-3 py-2">
        {REACTION_ITEMS.map((item) => (
          <button
            key={item.key}
            type="button"
            disabled={isOffline}
            onClick={() => onSendReaction(item.key)}
            className={`flex min-h-[34px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-transparent text-xs font-semibold transition-colors disabled:opacity-50 ${item.tone}`}
          >
            <span>{item.label}</span>
            <span className="font-mono text-[11px] font-medium tabular-nums opacity-75">
              {match.reactionCounts[item.key] ?? 0}
            </span>
          </button>
        ))}
      </div>

      {/* Composer */}
      {user ? (
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-slate-200/70 bg-white p-3"
        >
          <input
            type="text"
            aria-label="Fan chat message"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (chatError) setChatError(null);
            }}
            disabled={isOffline || sending}
            maxLength={260}
            placeholder={
              isOffline ? 'Reconnect to post in live chat' : 'Add your take on this over...'
            }
            className="min-h-[42px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B6E4F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isOffline || sending || !draft.trim()}
            aria-label="Send chat message"
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-[#0B6E4F] text-white transition-colors hover:bg-[#095940] disabled:bg-slate-200 disabled:text-slate-400"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      ) : (
        <div className="border-t border-slate-200/70 bg-white p-3">
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[42px] w-full rounded-xl bg-[#0B6E4F] text-sm font-semibold text-white transition-colors hover:bg-[#095940]"
          >
            Sign in to chat with fans
          </button>
        </div>
      )}
    </div>
  );
}
