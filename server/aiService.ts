import { GoogleGenAI } from '@google/genai';
import type { CommentaryEntry, MatchSnapshot } from '../src/types/match.ts';

const MODEL = 'gemini-helium';

// Cooldown tracker so hitting an upstream 429 rate limit never stalls the live feed or floods logs
let geminiCooldownUntil = 0;

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.toLowerCase().includes('rate limit') || msg.toLowerCase().includes('quota');
}

function noteQuotaError(err: unknown): void {
  const msg = err instanceof Error ? err.message : String(err);
  const retryMatch = msg.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i);
  if (retryMatch && (retryMatch[1] || retryMatch[2] || retryMatch[3])) {
    const secs =
      (Number(retryMatch[1] || 0) * 3600) +
      (Number(retryMatch[2] || 0) * 60) +
      Number(retryMatch[3] || 0);
    // Cap backoff at 10 minutes so fresh quota or upgraded tier recovers quickly
    geminiCooldownUntil = Date.now() + Math.min(secs, 600) * 1000;
  } else {
    geminiCooldownUntil = Date.now() + 60_000;
  }
}

export function getGeminiStatus(): { configured: boolean; coolingDown: boolean } {
  return {
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    coolingDown: Date.now() < geminiCooldownUntil,
  };
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function buildMatchContext(match: MatchSnapshot): string {
  const first = match.firstInnings;
  const inn = match.secondInnings;
  const maxBalls = inn.maxOvers * 6;
  const ballsLeft = Math.max(0, maxBalls - inn.balls);
  const runsNeeded = Math.max(0, match.target - inn.runs);
  const crr1 = first.balls > 0 ? ((first.runs * 6) / first.balls).toFixed(2) : '0.00';
  const crr2 = inn.balls > 0 ? ((inn.runs * 6) / inn.balls).toFixed(2) : '0.00';
  const rrr = ballsLeft > 0 ? ((runsNeeded * 6) / ballsLeft).toFixed(2) : '0.00';

  const formatBatters = (list: MatchSnapshot['firstInnings']['batters'], teamCode: string) =>
    list
      .filter((b) => b.status !== 'yet to bat' || b.balls > 0 || b.runs > 0)
      .map(
        (b) =>
          `${b.name} (${teamCode})${b.onStrike ? '*' : ''}: ${b.runs} (${b.balls}b, ${b.fours}x4, ${b.sixes}x6) [${b.status}${b.dismissal ? ` — ${b.dismissal}` : ''}]`,
      )
      .join('; ');

  const formatBowlers = (list: MatchSnapshot['firstInnings']['bowlers'], teamCode: string) =>
    list
      .map(
        (b) =>
          `${b.name} (${teamCode})${b.active ? '*' : ''}: ${formatOvers(b.oversBalls)}-${b.maidens}-${b.runsConceded}-${b.wickets} (wd ${b.wides}, nb ${b.noBalls}, dots ${b.dots})`,
      )
      .join('; ');

  const allBatters = [
    ...first.batters.map((b) => ({ ...b, team: first.teamCode })),
    ...inn.batters.map((b) => ({ ...b, team: inn.teamCode })),
  ].sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  const topScorer = allBatters[0];

  const allBowlers = [
    ...first.bowlers.map((b) => ({ ...b, team: inn.teamCode })),
    ...inn.bowlers.map((b) => ({ ...b, team: first.teamCode })),
  ].sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);
  const topBowler = allBowlers[0];

  const fow1 = first.fallOfWickets.map((f) => `${f.wicketNumber}-${f.runs} (${f.batterName}, ${f.overs})`).join(', ');
  const fow2 = inn.fallOfWickets.map((f) => `${f.wicketNumber}-${f.runs} (${f.batterName}, ${f.overs})`).join(', ');

  const recentOvers2 = inn.overHistory
    .slice(-10)
    .map((o) => `Ov ${o.overNumber} (${o.bowlerName}): ${o.runs}r/${o.wickets}w [${o.balls.join(' ')}] -> total ${o.cumulativeRuns}`)
    .join('\n');

  const recentBalls = match.commentary
    .filter((c) => !c.isOverSummary)
    .slice(0, 12)
    .map((c) => `seq#${c.seq} ${c.overLabel} ${c.bowler} to ${c.batter}: ${c.outcome} (${c.runs}r)`)
    .join('\n');

  return [
    `Match: ${match.series} — ${match.title} (${match.format}) at ${match.venue}, ${match.city}.`,
    `Toss: ${match.tossText}. Status: ${match.status}${match.resultText ? ` (${match.resultText})` : ''}.`,
    `Computed Match Leaders: Top scorer overall = ${topScorer ? `${topScorer.name} (${topScorer.team}) ${topScorer.runs} off ${topScorer.balls}b` : 'None'}. Leading wicket-taker = ${topBowler ? `${topBowler.name} (${topBowler.team}) ${topBowler.wickets}/${topBowler.runsConceded}` : 'None'}.`,
    `1st Innings: ${first.teamName} (${first.teamCode}) ${first.runs}/${first.wickets} (${formatOvers(first.balls)}/${first.maxOvers} ov, CRR ${crr1}). Extras: wd ${first.extras.wides}, nb ${first.extras.noBalls}, b ${first.extras.byes}, lb ${first.extras.legByes}.`,
    `1st Innings Batters: ${formatBatters(first.batters, first.teamCode) || 'None'}.`,
    `1st Innings Bowlers (${inn.teamCode}): ${formatBowlers(first.bowlers, inn.teamCode) || 'None'}.`,
    `1st Innings Fall of Wickets: ${fow1 || 'None recorded'}.`,
    `2nd Innings: ${inn.teamName} (${inn.teamCode}) ${inn.runs}/${inn.wickets} (${formatOvers(inn.balls)}/${inn.maxOvers} ov, CRR ${crr2}). Target: ${match.target}. Extras: wd ${inn.extras.wides}, nb ${inn.extras.noBalls}, b ${inn.extras.byes}, lb ${inn.extras.legByes}.`,
    `Chase Equation: Need ${runsNeeded} off ${ballsLeft} balls (RRR ${rrr}). Current partnership: ${inn.partnershipRuns} (${inn.partnershipBalls}). Last wicket: ${inn.lastWicketText ?? 'None yet'}.`,
    `Win probability (${match.teamB.name}): ${match.winProbTeamB}%.`,
    `2nd Innings Batters: ${formatBatters(inn.batters, inn.teamCode) || 'None'}.`,
    `2nd Innings Bowlers (${first.teamCode}): ${formatBowlers(inn.bowlers, first.teamCode) || 'None'}.`,
    `2nd Innings Fall of Wickets: ${fow2 || 'None recorded'}.`,
    `Recent Completed Overs (2nd Innings):\n${recentOvers2 || 'None yet.'}`,
    `Recent Deliveries:\n${recentBalls || 'None yet.'}`,
  ].join('\n');
}

export async function answerMatchQuestion(
  match: MatchSnapshot,
  question: string,
): Promise<{ answer: string; model: string; overLabel: string }> {
  const ai = getClient();
  const context = buildMatchContext(match);
  const snapshotOverLabel = formatOvers(match.secondInnings.balls);

  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction: [
        'You are the grounded cricket match analyst for Krikbuzz Live.',
        'STRICT RULES:',
        '1. Answer ONLY from the exact stored match data provided below.',
        '2. NEVER invent, estimate, or recall any number, player stat, career record, weather detail, umpire name, or external fact not explicitly present in the provided data.',
        '3. If the stored data cannot answer the question (for example: weather, umpires, pitch report, career averages, previous series, or future predictions), explicitly refuse by saying: "I cannot answer that from the stored match data." and optionally mention what IS available.',
        '4. Keep answers concise (1 to 3 clear sentences) with exact numbers.',
      ].join('\n'),
      input: `STORED MATCH DATA:\n${context}\n\nFAN QUESTION: ${question}`,
      generation_config: { thinking_level: 'minimal' },
      store: false,
    });

    const answer = interaction.output_text?.trim();
    if (!answer) {
      throw new Error('Gemini returned an empty response. Please try again.');
    }
    return {
      answer,
      model: MODEL,
      overLabel: snapshotOverLabel,
    };
  } catch (err) {
    if (isQuotaError(err)) noteQuotaError(err);
    throw err;
  }
}

// Fast deterministic safety check for obvious slurs/threats/scams (runs before AI moderation)
const SEVERE_ABUSE_PATTERNS: RegExp[] = [
  /\b(kill yourself|kys|i will kill you|death threat|bomb threat)\b/i,
  /\b(nigger|faggot|kike|chink|bhenchod|madarchod|chutiya|bsdk|randi|gandu)\b/i,
  /\b(free crypto|airdrop scam|click here for money|whatsapp \+\d|telegram\.me\/)\b/i,
  /(https?:\/\/[^\s]*\.(ru|tk|ml|ga|xyz|click|zip)\b)/i,
];

export function hasObviousAbuse(text: string): string | null {
  for (const re of SEVERE_ABUSE_PATTERNS) {
    if (re.test(text)) {
      return 'Contains abusive language, threat, or suspicious spam link.';
    }
  }
  return null;
}

export async function moderateChatMessage(
  text: string,
  matchTitle: string,
): Promise<{ allowed: boolean; reason: string }> {
  const precheck = hasObviousAbuse(text);
  if (precheck) {
    return { allowed: false, reason: precheck };
  }

  const ai = getClient();
  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction:
        'You are a live sports fan-chat moderator for Krikbuzz Live. Allow passionate cricket banter, rivalry teasing, predictions, and emojis. Block hate speech, slurs, harassment, violent threats, explicit sexual content, phishing/scam links, or spam flooding. Reply strictly in JSON matching the schema.',
      input: `Match: ${matchTitle}\nFan chat message: "${text}"`,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            allowed: {
              type: 'boolean',
              description: 'True if the message is safe to broadcast in live fan chat.',
            },
            reason: {
              type: 'string',
              description: 'Short plain-English reason (under 14 words). Empty or "OK" if allowed.',
            },
          },
          required: ['allowed', 'reason'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Moderation response was empty.');
    }
    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    return {
      allowed: Boolean(parsed.allowed),
      reason: (parsed.reason ?? '').trim() || (parsed.allowed ? 'OK' : 'Flagged by live chat moderation.'),
    };
  } catch (err) {
    if (isQuotaError(err)) noteQuotaError(err);
    throw err;
  }
}

export interface BallOnlyData {
  overLabel: string;
  bowler: string;
  batter: string;
  outcome: string;
  runs: number;
  isWicket: boolean;
  isExtra: boolean;
  speedKph?: number;
}

/**
 * M6(a): Generate one crisp line of AI commentary from the ball data ONLY.
 * Never receives match score/context beyond the single delivery payload.
 */
export async function generateOneLineBallCommentary(
  ball: BallOnlyData,
): Promise<{ headline: string; text: string } | null> {
  if (!process.env.GEMINI_API_KEY?.trim() || Date.now() < geminiCooldownUntil) {
    return null;
  }

  const ai = getClient();
  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction:
        'Write exactly ONE crisp, punchy line of cricket commentary (max 22 words) and a 2-5 word headline using ONLY the single delivery data provided. Do NOT mention scores, teams, venues, targets, or anything not in the delivery data. Return valid JSON only.',
      input: JSON.stringify({
        over: ball.overLabel,
        bowler: ball.bowler,
        batter: ball.batter,
        outcome: ball.outcome,
        runs: ball.runs,
        wicket: ball.isWicket,
        extra: ball.isExtra,
        speedKph: ball.speedKph ?? null,
      }),
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short headline, 2 to 5 words.' },
            text: { type: 'string', description: 'Single vivid commentary line, max 22 words.' },
          },
          required: ['headline', 'text'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { headline?: string; text?: string };
    if (!parsed.headline || !parsed.text) return null;
    return {
      headline: parsed.headline.trim().slice(0, 80),
      text: parsed.text.trim().slice(0, 220),
    };
  } catch (err) {
    if (isQuotaError(err)) {
      noteQuotaError(err);
    }
    return null;
  }
}

export async function generateBallCommentary(
  _match: MatchSnapshot,
  entry: CommentaryEntry,
): Promise<{ headline: string; text: string }> {
  const ai = getClient();
  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction:
        'Write exactly ONE crisp, punchy line of cricket commentary (max 24 words) and a 2-5 word headline using ONLY the delivery data provided. Do NOT invent scores, venues, or facts not given. Return valid JSON only.',
      input: JSON.stringify({
        over: entry.overLabel,
        bowler: entry.bowler,
        batter: entry.batter,
        outcome: entry.outcome,
        runs: entry.runs,
        wicket: entry.isWicket,
        extra: entry.isExtra,
        speedKph: entry.speedKph ?? null,
      }),
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short punchy headline, 2 to 5 words.' },
            text: { type: 'string', description: 'Single vivid broadcast commentary line.' },
          },
          required: ['headline', 'text'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Commentary response was empty.');
    }
    const parsed = JSON.parse(raw) as { headline?: string; text?: string };
    if (!parsed.headline || !parsed.text) {
      throw new Error('Incomplete commentary JSON returned.');
    }
    return {
      headline: parsed.headline.trim().slice(0, 80),
      text: parsed.text.trim().slice(0, 220),
    };
  } catch (err) {
    if (isQuotaError(err)) noteQuotaError(err);
    throw err;
  }
}

/**
 * G2: Generate an AI innings summary with exactly 3 highlights when an innings ends,
 * strictly grounded in the stored match scorecard data.
 */
export async function generateInningsSummary(
  match: MatchSnapshot,
): Promise<{ headline: string; summary: string; highlights: [string, string, string] }> {
  const ai = getClient();
  const context = buildMatchContext(match);
  try {
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction: [
        'You are a sharp cricket broadcast editor for Krikbuzz Live.',
        'Write an end-of-innings summary with EXACTLY 3 punchy highlights using ONLY the stored match data provided.',
        'Never invent a number, stat, player, or event not in the data.',
        'Reply strictly in JSON matching the schema.',
      ].join('\n'),
      input: `STORED MATCH DATA:\n${context}\n\nSummarize the completed 2nd innings (${match.secondInnings.teamCode} ${match.secondInnings.runs}/${match.secondInnings.wickets} in ${formatOvers(match.secondInnings.balls)} ov).`,
      generation_config: { thinking_level: 'minimal' },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string', description: 'Short punchy summary headline, 4 to 8 words.' },
            summary: { type: 'string', description: '1 to 2 crisp sentences recapping the innings.' },
            highlights: {
              type: 'array',
              items: { type: 'string' },
              minItems: 3,
              maxItems: 3,
              description: 'Exactly 3 standout factual highlights with exact numbers from the match.',
            },
          },
          required: ['headline', 'summary', 'highlights'],
        },
      },
      store: false,
    });

    const raw = interaction.output_text?.trim();
    if (!raw) {
      throw new Error('Innings summary response was empty.');
    }
    const parsed = JSON.parse(raw) as {
      headline?: string;
      summary?: string;
      highlights?: string[];
    };
    const highlights = Array.isArray(parsed.highlights)
      ? parsed.highlights.map((h) => String(h).trim()).filter(Boolean).slice(0, 3)
      : [];
    if (!parsed.headline || !parsed.summary || highlights.length < 3) {
      throw new Error('Incomplete innings summary JSON returned.');
    }
    return {
      headline: parsed.headline.trim().slice(0, 100),
      summary: parsed.summary.trim().slice(0, 320),
      highlights: [
        highlights[0].slice(0, 180),
        highlights[1].slice(0, 180),
        highlights[2].slice(0, 180),
      ],
    };
  } catch (err) {
    if (isQuotaError(err)) noteQuotaError(err);
    throw err;
  }
}
