import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Send, Loader2, AlertCircle, Mic, MicOff, Volume2, Square } from 'lucide-react';
import type { AskMessage, MatchSnapshot } from '../types/match.ts';

interface AskMatchPanelProps {
  match: MatchSnapshot;
  onAsk: (question: string) => Promise<{ ok: boolean; data?: AskMessage; error?: string }>;
}

interface SpeechRecognitionResultLike {
  transcript: string;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<SpeechRecognitionResultLike>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const SUGGESTIONS = [
  'Who is the top scorer in this match?',
  'What does the chasing side need right now?',
  'Who is bowling the most economical spell?',
  'Compare both innings at this stage.',
];

export function AskMatchPanel({ match, onAsk }: AskMatchPanelProps) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AskMessage[]>([]);
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceSupported = getSpeechRecognitionCtor() !== null;
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const submitQuestion = async (q: string) => {
    const clean = q.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError(null);
    setQuestion('');
    const result = await onAsk(clean);
    setLoading(false);
    if (!result.ok || !result.data) {
      setError(result.error || 'Could not answer your question right now.');
      return;
    }
    setHistory((prev) => [result.data!, ...prev].slice(0, 12));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  const handleToggleVoice = () => {
    setError(null);
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError('Voice input is not supported in this browser. Type your question instead.');
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      recognitionRef.current = rec;

      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim();
        if (transcript) {
          setQuestion(transcript);
          void submitQuestion(transcript);
        }
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setError('Microphone permission denied. Allow mic access to use voice Ask the Match.');
        } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
          setError('Could not capture voice question. Please try again.');
        }
        setListening(false);
      };

      rec.onend = () => {
        setListening(false);
      };

      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Could not start voice recognition on this device.');
    }
  };

  const handleToggleSpeak = (item: AskMessage) => {
    if (!ttsSupported) return;
    if (speakingId === item.id) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(item.answer);
    utter.lang = 'en-IN';
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(item.id);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-2xl font-bold text-slate-900">
              Ask the match
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Type or speak questions grounded in {match.series} stored scorecard data
            </p>
          </div>
          {listening && (
            <span
              role="status"
              aria-live="polite"
              className="text-xs font-semibold text-[#DC2626]"
            >
              Listening... speak your question
            </span>
          )}
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex items-center gap-2">
          <input
            type="text"
            aria-label="Ask a question about the match"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            disabled={loading}
            placeholder={
              listening ? 'Listening for your question...' : 'Ask about win chances, top scorer, bowlers...'
            }
            className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0B6E4F] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#0B6E4F]/20 disabled:opacity-60"
          />
          <button
            type="button"
            disabled={loading}
            onClick={handleToggleVoice}
            aria-pressed={listening}
            aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
            title={voiceSupported ? 'Ask by voice' : 'Voice input unavailable in this browser'}
            className={`flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl border transition-colors disabled:opacity-50 ${
              listening
                ? 'border-[#DC2626] bg-[#DC2626] text-white'
                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-[#0B6E4F]/40 hover:bg-[#0B6E4F]/[0.06] hover:text-[#0B6E4F]'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            aria-label="Ask question"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl bg-[#0B6E4F] text-white transition-colors hover:bg-[#095940] disabled:bg-slate-200 disabled:text-slate-400"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={loading}
              onClick={() => void submitQuestion(s)}
              className="rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:border-[#0B6E4F]/40 hover:bg-[#0B6E4F]/[0.05] hover:text-[#072B20] disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>

        {error && (
          <div
            role="alert"
            className="mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Answer History */}
      {history.length === 0 && !loading ? (
        <div className="rounded-2xl border border-slate-200/80 bg-white px-5 py-8 text-center text-sm text-slate-500">
          Tap the mic, pick a prompt above, or ask anything about the chase, top scorer, or recent overs.
        </div>
      ) : (
        <div aria-live="polite" className="space-y-3">
          {loading && (
            <div className="rounded-2xl border border-slate-200/80 bg-white px-4 py-4">
              <div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200" />
              <div className="mt-2.5 h-3 w-full animate-pulse rounded bg-slate-100" />
              <div className="mt-1.5 h-3 w-4/5 animate-pulse rounded bg-slate-100" />
            </div>
          )}
          {history.map((item) => {
            const isSpeaking = speakingId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-200/80 bg-white px-4 py-4 sm:px-5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{item.question}</h3>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-slate-400">
                      at {item.overLabel} ov
                    </span>
                    {ttsSupported && (
                      <button
                        type="button"
                        onClick={() => handleToggleSpeak(item)}
                        aria-label={isSpeaking ? 'Stop reading answer' : 'Read answer aloud'}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0B6E4F] hover:underline"
                      >
                        {isSpeaking ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5" />
                            Listen
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-700">{item.answer}</p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
