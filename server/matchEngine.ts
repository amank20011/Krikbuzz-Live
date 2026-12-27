import type {
  BallOutcomeType,
  BatterStat,
  BowlerStat,
  CommentaryEntry,
  InningsState,
  MatchSnapshot,
  MatchSummary,
  PredictionPickType,
  WicketMethod,
} from '../src/types/match.ts';

export function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function calcRunRate(runs: number, balls: number): string {
  if (balls <= 0) return '0.00';
  return ((runs * 6) / balls).toFixed(2);
}

export function calcWinProbability(match: MatchSnapshot): number {
  const inn = match.secondInnings;
  const maxBalls = inn.maxOvers * 6;
  const runsNeeded = match.target - inn.runs;
  const ballsRemaining = maxBalls - inn.balls;
  const wicketsInHand = 10 - inn.wickets;

  if (runsNeeded <= 0) return 100;
  if (wicketsInHand <= 0 || ballsRemaining <= 0) return 0;

  const rrr = (runsNeeded * 6) / ballsRemaining;
  const baseParRate = match.format === 'ODI' ? 6.5 : 9.8;
  const rateDiff = baseParRate - rrr; // positive favors batting side
  const wicketFactor = (wicketsInHand - 5) * 6.5;
  const ballsFactor = Math.min(1, ballsRemaining / 36);
  const raw = 50 + rateDiff * (6.2 + (1 - ballsFactor) * 5.2) + wicketFactor;

  return Math.max(2, Math.min(98, Math.round(raw)));
}

export function getMatchSummary(match: MatchSnapshot): MatchSummary {
  const lastBall = match.commentary.find((c) => !c.isOverSummary);
  return {
    id: match.id,
    series: match.series,
    title: match.title,
    format: match.format,
    venue: match.venue,
    city: match.city,
    status: match.status,
    resultText: match.resultText,
    tossText: match.tossText,
    seq: match.seq,
    cycle: match.cycle ?? 1,
    teamA: match.teamA,
    teamB: match.teamB,
    firstInnings: {
      teamCode: match.firstInnings.teamCode,
      runs: match.firstInnings.runs,
      wickets: match.firstInnings.wickets,
      overs: formatOvers(match.firstInnings.balls),
    },
    secondInnings: {
      teamCode: match.secondInnings.teamCode,
      runs: match.secondInnings.runs,
      wickets: match.secondInnings.wickets,
      overs: formatOvers(match.secondInnings.balls),
    },
    target: match.target,
    winProbTeamB: match.winProbTeamB,
    watchers: match.watchers,
    autoFeedEnabled: match.autoFeedEnabled,
    feedIntervalMs: match.feedIntervalMs,
    lastBallLabel: lastBall?.overLabel,
    lastOutcome: lastBall?.outcome,
    updatedAt: match.updatedAt,
  };
}

function getStriker(inn: InningsState): BatterStat {
  const found = inn.batters.find((b) => b.status === 'not out' && b.onStrike);
  if (found) return found;
  const firstNotOut = inn.batters.find((b) => b.status === 'not out');
  if (firstNotOut) {
    firstNotOut.onStrike = true;
    return firstNotOut;
  }
  const fallback = inn.batters[0];
  fallback.status = 'not out';
  fallback.onStrike = true;
  return fallback;
}

function getNonStriker(inn: InningsState, strikerId: string): BatterStat | undefined {
  return inn.batters.find((b) => b.status === 'not out' && b.id !== strikerId);
}

function swapStrike(inn: InningsState): void {
  const active = inn.batters.filter((b) => b.status === 'not out');
  if (active.length < 2) return;
  for (const b of active) {
    b.onStrike = !b.onStrike;
  }
}

function getActiveBowler(inn: InningsState): BowlerStat {
  const found = inn.bowlers.find((b) => b.active);
  if (found) return found;
  inn.bowlers[0].active = true;
  return inn.bowlers[0];
}

function rotateBowler(inn: InningsState): void {
  const currentIdx = inn.bowlers.findIndex((b) => b.active);
  const maxBowlerBalls = Math.ceil((inn.maxOvers * 6) / 5);
  for (let offset = 1; offset <= inn.bowlers.length; offset++) {
    const candidate = inn.bowlers[(currentIdx + offset) % inn.bowlers.length];
    if (candidate.oversBalls < maxBowlerBalls) {
      if (currentIdx >= 0) inn.bowlers[currentIdx].active = false;
      candidate.active = true;
      return;
    }
  }
}

function buildCommentaryCopy(
  outcome: BallOutcomeType,
  batter: string,
  bowler: string,
  venue: string,
  wicketMethod?: WicketMethod,
): { headline: string; text: string; speedKph: number } {
  const isSpin = /Zampa|Chawla|Glenn|Kuldeep|Axar|Jadeja|Dean|Ecclestone|Radha/.test(bowler);
  const speedKph = isSpin
    ? 82 + Math.floor(Math.random() * 14)
    : 132 + Math.floor(Math.random() * 15);

  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

  switch (outcome) {
    case '0':
      return {
        headline: pick(['Sharp dot ball', 'Beaten on the crease', 'No run — pressure builds']),
        text: pick([
          `Back of a length around off stump. ${batter} defends solidly into the off side, unable to pierce the ring.`,
          `Tight line outside off stump at ${speedKph} kph. ${batter} looks to force it through cover but finds the fielder.`,
          `Excellent yorker-length delivery right under the bat. Dug out straight back to ${bowler}.`,
        ]),
        speedKph,
      };
    case '1':
      return {
        headline: pick(['Quick single taken', 'Rotated cleanly to deep square', 'Tapped into the gap']),
        text: pick([
          `Length ball tucked smoothly off the hips to deep square leg. Calm strike rotation from ${batter}.`,
          `Punched toward long-off, easy single collected while keeping the scoreboard ticking.`,
          `Guided late down to third man with soft hands. ${bowler} stares down the pitch.`,
        ]),
        speedKph,
      };
    case '2':
      return {
        headline: pick(['Driven hard, brisk two', 'Great running between wickets', 'Placed in the deep pocket']),
        text: pick([
          `Fullish outside off, driven firmly into the wide gap between extra cover and long-off. Superb second run from the pair.`,
          `Clipped gracefully into deep mid-wicket where the boundary rider sweeps across just in time to save four.`,
        ]),
        speedKph,
      };
    case '3':
      return {
        headline: 'Three runs! Chased to the cushion',
        text: `Timed sweetly past backward point! Long chase from the sweeper across the ${venue} turf yields three valuable runs.`,
        speedKph,
      };
    case '4':
      return {
        headline: pick(['FOUR! Cracked past cover', 'FOUR! Pierces the gap', 'FOUR! Pure timing off the middle']),
        text: pick([
          `Width offered outside off and ${batter} punishes it — flat-batted through extra cover, racing away to the rope.`,
          `Low full toss on the stumps, clipped off the pads behind square leg with surgical precision for four.`,
          `Picks the length early and thumps it straight past ${bowler}. No fielder moves an inch!`,
        ]),
        speedKph,
      };
    case '6':
      return {
        headline: pick(['SIX! Launched high into the stands', 'SIX! Dispatched cleanly over long-on', 'SIX! Massive strike at the death']),
        text: pick([
          `Right in the slot and ${batter} clears the front leg to launch it deep over the long-on fence! Crowd erupts inside ${venue}.`,
          `Short ball sits up nicely — hooked effortlessly over deep square leg, clearing the rope by fifteen rows.`,
          `Clears the pitch distance with a crisp follow-through! Sails cleanly over extra cover for a monstrous maximum.`,
        ]),
        speedKph,
      };
    case 'W': {
      const method = wicketMethod ?? pick<WicketMethod>(['caught', 'bowled', 'lbw']);
      const headMap: Record<WicketMethod, string> = {
        caught: 'OUT! Taken safely in the deep',
        bowled: 'OUT! Shatters the stumps',
        lbw: 'OUT! Plumb in front',
        'run out': 'OUT! Direct hit at the striker’s end',
        stumped: 'OUT! Slick work behind the stumps',
      };
      const textMap: Record<WicketMethod, string> = {
        caught: `Big strike for ${bowler}! ${batter} goes for the lofted swing, gets it high off the toe-end and the fielder settles cleanly under the swirling ball.`,
        bowled: `What a delivery from ${bowler}! Sneaks right under the bat swing and sends the off-stump cartwheeling back. Crucial breakthrough!`,
        lbw: `Skids on sharply off the deck and raps ${batter} on the front pad in line with middle. Umpire raises the finger immediately!`,
        'run out': `Mix-up in the middle! Sharp pickup at point and a flat throw hits the stumps with ${batter} inches short of the crease.`,
        stumped: `Tossed up wider, draws ${batter} out of the crease and the keeper flashes the bails off in a blink.`,
      };
      return {
        headline: headMap[method],
        text: textMap[method],
        speedKph,
      };
    }
    case 'Wd':
      return {
        headline: 'Wide ball — extra run',
        text: `Strays well outside the tramline on the off side. ${bowler} has to reload this delivery.`,
        speedKph,
      };
    case 'Nb':
      return {
        headline: 'No-ball! Free hit next',
        text: `Overstepped the popping crease! Penalty run awarded and the crowd rises for the upcoming free hit.`,
        speedKph,
      };
  }
}

export function classifyOutcomeForPrediction(outcome: BallOutcomeType): PredictionPickType {
  if (outcome === 'W') return 'wicket';
  if (outcome === '4' || outcome === '6') return 'boundary';
  if (outcome === '0') return 'dot';
  return 'runs';
}

export interface RecordBallResult {
  commentaryEntries: CommentaryEntry[];
  gradedPredictions: {
    clientId: string;
    userId?: string;
    author: string;
    targetBallKey: string;
    pick: PredictionPickType;
    actual: PredictionPickType;
    hit: boolean;
    pointsDelta: number;
  }[];
  matchCompleted: boolean;
}

export function applyBallDelivery(
  match: MatchSnapshot,
  outcome: BallOutcomeType,
  options?: {
    wicketMethod?: WicketMethod;
    customCommentary?: string;
    now?: number;
  },
): RecordBallResult {
  if (match.status === 'completed') {
    return { commentaryEntries: [], gradedPredictions: [], matchCompleted: true };
  }

  const now = options?.now ?? Date.now();
  const inn = match.secondInnings;
  const striker = getStriker(inn);
  const bowler = getActiveBowler(inn);
  const maxBalls = inn.maxOvers * 6;
  const isWide = outcome === 'Wd';
  const isNoBall = outcome === 'Nb';
  const isExtra = isWide || isNoBall;
  const isWicket = outcome === 'W';

  const runsOnBall =
    outcome === '0' || outcome === 'W'
      ? 0
      : outcome === 'Wd' || outcome === 'Nb'
        ? 1
        : Number(outcome);

  const ballKeyJustPlayed = `inn2:${inn.balls + (isExtra ? 1 : 1)}`;

  // Update scores & counters
  inn.runs += runsOnBall;
  bowler.runsConceded += runsOnBall;

  if (isWide) {
    inn.extras.wides += 1;
    bowler.wides += 1;
  } else if (isNoBall) {
    inn.extras.noBalls += 1;
    bowler.noBalls += 1;
    striker.balls += 1;
  } else {
    inn.balls += 1;
    bowler.oversBalls += 1;
    striker.balls += 1;
    inn.partnershipBalls += 1;

    if (outcome === '0' || outcome === 'W') {
      bowler.dots += 1;
    } else {
      striker.runs += runsOnBall;
      inn.partnershipRuns += runsOnBall;
      if (outcome === '4') striker.fours += 1;
      if (outcome === '6') striker.sixes += 1;
    }
  }

  if (!isExtra && outcome !== 'W') {
    // nothing else
  }

  const overLabel = isExtra
    ? `${Math.floor(inn.balls / 6)}.${inn.balls % 6}`
    : formatOvers(inn.balls);

  const currentOverNumber = isExtra
    ? Math.floor(inn.balls / 6) + 1
    : Math.ceil(inn.balls / 6);

  inn.currentOverBalls.push({
    label: outcome === '0' ? '•' : outcome,
    outcome,
    runs: runsOnBall,
    isExtra,
    isWicket,
  });

  // Ensure commentary copy
  const method = options?.wicketMethod ?? 'caught';
  const generated = buildCommentaryCopy(outcome, striker.shortName, bowler.shortName, match.venue, method);
  const commentaryText = options?.customCommentary?.trim()
    ? options.customCommentary.trim()
    : generated.text;

  // Handle wicket dismissal
  if (isWicket) {
    inn.wickets += 1;
    bowler.wickets += 1;
    striker.status = 'out';
    striker.onStrike = false;

    const dismissalText =
      method === 'bowled'
        ? `b ${bowler.shortName}`
        : method === 'lbw'
          ? `lbw b ${bowler.shortName}`
          : method === 'run out'
            ? `run out (${bowler.shortName})`
            : method === 'stumped'
              ? `st wk b ${bowler.shortName}`
              : `c field b ${bowler.shortName}`;

    striker.dismissal = dismissalText;
    inn.lastWicketText = `${striker.shortName} ${dismissalText} ${striker.runs} (${striker.balls})`;
    inn.fallOfWickets.push({
      wicketNumber: inn.wickets,
      runs: inn.runs,
      overs: overLabel,
      batterName: striker.shortName,
      dismissal: dismissalText,
    });
    inn.partnershipRuns = 0;
    inn.partnershipBalls = 0;

    // Bring next batter in
    const nextBatter = inn.batters.find((b) => b.status === 'yet to bat');
    if (nextBatter) {
      nextBatter.status = 'not out';
      nextBatter.onStrike = true;
    }
  }

  // Build commentary entry
  match.seq += 1;
  const ballEntry: CommentaryEntry = {
    id: `${match.id}-seq-${match.seq}`,
    seq: match.seq,
    overLabel,
    ballIndex: inn.balls,
    outcome,
    runs: runsOnBall,
    isBoundary: outcome === '4' || outcome === '6',
    isWicket,
    isExtra,
    bowler: bowler.shortName,
    batter: striker.shortName,
    headline: generated.headline,
    text: commentaryText,
    speedKph: generated.speedKph,
    timestamp: now,
  };

  const addedEntries: CommentaryEntry[] = [ballEntry];
  match.commentary.unshift(ballEntry);

  // Rotate strike on odd runs
  if (!isExtra && (outcome === '1' || outcome === '3')) {
    swapStrike(inn);
  }

  // Handle end of over
  const overCompleted = !isExtra && inn.balls > 0 && inn.balls % 6 === 0;
  if (overCompleted) {
    const overRuns = inn.currentOverBalls.reduce((sum, b) => sum + b.runs, 0);
    const overWickets = inn.currentOverBalls.filter((b) => b.isWicket).length;
    if (overRuns === 0) bowler.maidens += 1;

    inn.overHistory.push({
      overNumber: currentOverNumber,
      runs: overRuns,
      wickets: overWickets,
      cumulativeRuns: inn.runs,
      bowlerName: bowler.shortName,
      balls: inn.currentOverBalls.map((b) => b.label),
    });

    const activeBatters = inn.batters.filter((b) => b.status === 'not out');
    const battersSummary = activeBatters
      .map((b) => `${b.shortName.split(' ').slice(-1)[0]} ${b.runs}* (${b.balls})`)
      .join(' · ');
    const bowlerSummary = `${bowler.shortName} ${formatOvers(bowler.oversBalls)}-${bowler.maidens}-${bowler.runsConceded}-${bowler.wickets}`;

    const summaryEntry: CommentaryEntry = {
      id: `${match.id}-over-${currentOverNumber}-seq-${match.seq}`,
      seq: match.seq,
      overLabel: `${currentOverNumber}.0`,
      ballIndex: inn.balls,
      outcome: '0',
      runs: overRuns,
      isBoundary: false,
      isWicket: false,
      isExtra: false,
      isOverSummary: true,
      bowler: bowler.shortName,
      batter: striker.shortName,
      headline: `End of over ${currentOverNumber}`,
      text:
        inn.runs >= match.target
          ? `${overRuns} off the over — ${inn.teamName} seal the chase!`
          : `${overRuns} run${overRuns === 1 ? '' : 's'} and ${overWickets} wicket${overWickets === 1 ? '' : 's'} off over ${currentOverNumber}. Need ${Math.max(0, match.target - inn.runs)} off ${Math.max(0, maxBalls - inn.balls)} balls.`,
      timestamp: now + 1,
      overSummaryData: {
        overNumber: currentOverNumber,
        overRuns,
        overWickets,
        teamCode: inn.teamCode,
        totalScore: `${inn.runs}/${inn.wickets}`,
        crr: calcRunRate(inn.runs, inn.balls),
        battersSummary,
        bowlerSummary,
      },
    };
    match.commentary.unshift(summaryEntry);
    addedEntries.unshift(summaryEntry);
    inn.currentOverBalls = [];
    swapStrike(inn);
    rotateBowler(inn);
  }

  // Cap commentary history to keep payloads fast
  if (match.commentary.length > 90) {
    match.commentary = match.commentary.slice(0, 90);
  }

  // Grade active next-ball predictions
  const actualClass = classifyOutcomeForPrediction(outcome);
  const gradedPredictions: RecordBallResult['gradedPredictions'] = [];
  const remainingPredictions = [];
  const pickLabelMap: Record<PredictionPickType, string> = {
    dot: 'Dot',
    runs: '1–3 Runs',
    boundary: 'Boundary',
    wicket: 'Wicket',
  };

  for (const pred of match.activePredictions) {
    if (pred.targetBallKey === ballKeyJustPlayed || pred.targetBallKey === match.nextBallKey) {
      const hit = pred.pick === actualClass;
      const pointsDelta = hit ? (actualClass === 'wicket' ? 25 : actualClass === 'boundary' ? 15 : 10) : 0;
      gradedPredictions.push({
        clientId: pred.clientId,
        userId: pred.userId,
        author: pred.author,
        targetBallKey: pred.targetBallKey,
        pick: pred.pick,
        actual: actualClass,
        hit,
        pointsDelta,
      });

      let entry = match.leaderboard.find((l) => l.clientId === pred.clientId);
      if (!entry) {
        entry = {
          clientId: pred.clientId,
          author: pred.author,
          points: 0,
          streak: 0,
          correct: 0,
          total: 0,
        };
        match.leaderboard.push(entry);
      }
      entry.author = pred.author;
      entry.total += 1;
      entry.lastResult = hit ? 'hit' : 'miss';
      entry.lastPickLabel = pickLabelMap[pred.pick];
      if (hit) {
        entry.correct += 1;
        entry.streak += 1;
        entry.points += pointsDelta;
      } else {
        entry.streak = 0;
      }
    } else {
      remainingPredictions.push(pred);
    }
  }
  match.activePredictions = remainingPredictions;
  match.leaderboard.sort((a, b) => b.points - a.points || b.correct - a.correct);
  match.leaderboard = match.leaderboard.slice(0, 12);

  // Check match completion
  let matchCompleted = false;
  if (inn.runs >= match.target) {
    match.status = 'completed';
    const wktsLeft = 10 - inn.wickets;
    const ballsLeft = maxBalls - inn.balls;
    match.resultText = `${inn.teamName} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'} (${ballsLeft} ball${ballsLeft === 1 ? '' : 's'} remaining)`;
    match.autoFeedEnabled = false;
    matchCompleted = true;
  } else if (inn.wickets >= 10 || inn.balls >= maxBalls) {
    match.status = 'completed';
    const margin = match.target - 1 - inn.runs;
    if (margin === 0) {
      match.resultText = 'Match Tied — Super Over ahead';
    } else {
      match.resultText = `${match.firstInnings.teamName} won by ${margin} run${margin === 1 ? '' : 's'}`;
    }
    match.autoFeedEnabled = false;
    matchCompleted = true;
  }

  // Update win probability and nextBallKey
  match.winProbTeamB = calcWinProbability(match);
  match.nextBallKey = `inn2:${inn.balls + 1}`;
  match.updatedAt = now;

  // Slightly nudge watcher count organically during exciting balls
  if (outcome === '4' || outcome === '6' || outcome === 'W') {
    match.watchers += Math.floor(800 + Math.random() * 2400);
  } else {
    match.watchers += Math.floor(100 + Math.random() * 450);
  }

  return {
    commentaryEntries: addedEntries,
    gradedPredictions,
    matchCompleted,
  };
}

export function getActivePlayers(match: MatchSnapshot): {
  striker: BatterStat;
  nonStriker: BatterStat | undefined;
  bowler: BowlerStat;
} {
  const inn = match.secondInnings;
  const striker = getStriker(inn);
  const nonStriker = getNonStriker(inn, striker.id);
  const bowler = getActiveBowler(inn);
  return { striker, nonStriker, bowler };
}
