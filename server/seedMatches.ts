import type {
  BallOutcomeType,
  BatterStat,
  BowlerStat,
  CommentaryEntry,
  InningsState,
  MatchSnapshot,
  OverRecord,
} from '../src/types/match.ts';

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function buildOverHistory(
  runsPerOver: number[],
  wicketsPerOver: number[],
  bowlers: string[],
): OverRecord[] {
  let cumulative = 0;
  return runsPerOver.map((runs, idx) => {
    cumulative += runs;
    const wickets = wicketsPerOver[idx] ?? 0;
    const balls: string[] = [];
    let remaining = runs;
    for (let b = 0; b < 6; b++) {
      if (wickets > 0 && b === 3) {
        balls.push('W');
      } else if (remaining >= 6 && b % 3 === 1) {
        balls.push('6');
        remaining -= 6;
      } else if (remaining >= 4 && b % 2 === 0) {
        balls.push('4');
        remaining -= 4;
      } else if (remaining > 0) {
        const take = Math.min(remaining, b === 5 ? remaining : 1);
        balls.push(String(take));
        remaining -= take;
      } else {
        balls.push('0');
      }
    }
    return {
      overNumber: idx + 1,
      runs,
      wickets,
      cumulativeRuns: cumulative,
      bowlerName: bowlers[idx % bowlers.length],
      balls,
    };
  });
}

function makeBatter(
  id: string,
  name: string,
  shortName: string,
  role: string,
  runs: number,
  balls: number,
  fours: number,
  sixes: number,
  status: BatterStat['status'],
  dismissal?: string,
  onStrike?: boolean,
): BatterStat {
  return { id, name, shortName, role, runs, balls, fours, sixes, status, dismissal, onStrike };
}

function makeBowler(
  id: string,
  name: string,
  shortName: string,
  oversBalls: number,
  maidens: number,
  runsConceded: number,
  wickets: number,
  dots: number,
  wides: number,
  noBalls: number,
  active?: boolean,
): BowlerStat {
  return {
    id,
    name,
    shortName,
    oversBalls,
    maidens,
    runsConceded,
    wickets,
    dots,
    wides,
    noBalls,
    active,
  };
}

function createIndAusMatch(): MatchSnapshot {
  const now = Date.now();
  const ausOvers = [8, 11, 9, 14, 10, 12, 7, 9, 11, 8, 10, 13, 8, 11, 14, 12, 9, 11, 13, 8];
  const ausWickets = [0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
  const indBowlersOrder = ['Arshdeep', 'Bumrah', 'Axar', 'Kuldeep', 'Hardik'];

  const firstInnings: InningsState = {
    teamCode: 'AUS',
    teamName: 'Australia',
    runs: 208,
    wickets: 6,
    balls: 120,
    maxOvers: 20,
    extras: { wides: 6, noBalls: 1, byes: 1, legByes: 3 },
    batters: [
      makeBatter('aus-1', 'Travis Head', 'T. Head', 'Opener', 42, 24, 5, 2, 'out', 'c Rinku b Arshdeep'),
      makeBatter('aus-2', 'Mitchell Marsh', 'M. Marsh', 'Captain', 18, 13, 2, 1, 'out', 'b Bumrah'),
      makeBatter('aus-3', 'Josh Inglis', 'J. Inglis', 'WK-Batter', 64, 37, 6, 3, 'out', 'c Suryakumar b Kuldeep'),
      makeBatter('aus-4', 'Glenn Maxwell', 'G. Maxwell', 'All-rounder', 31, 16, 2, 3, 'out', 'lbw b Axar'),
      makeBatter('aus-5', 'Marcus Stoinis', 'M. Stoinis', 'All-rounder', 29, 18, 3, 1, 'out', 'c Jurel b Bumrah'),
      makeBatter('aus-6', 'Tim David', 'T. David', 'Finisher', 11, 8, 0, 1, 'out', 'c Axar b Arshdeep'),
      makeBatter('aus-7', 'Matthew Wade', 'M. Wade', 'Batter', 2, 4, 0, 0, 'not out'),
    ],
    bowlers: [
      makeBowler('ind-b1', 'Arshdeep Singh', 'Arshdeep', 24, 0, 44, 2, 7, 3, 0),
      makeBowler('ind-b2', 'Jasprit Bumrah', 'Bumrah', 24, 0, 26, 2, 11, 0, 0),
      makeBowler('ind-b3', 'Axar Patel', 'Axar', 24, 0, 34, 1, 9, 1, 0),
      makeBowler('ind-b4', 'Kuldeep Yadav', 'Kuldeep', 24, 0, 39, 1, 8, 1, 0),
      makeBowler('ind-b5', 'Hardik Pandya', 'Hardik', 24, 0, 61, 0, 5, 1, 1),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 28, overs: '2.4', batterName: 'M. Marsh', dismissal: 'b Bumrah' },
      { wicketNumber: 2, runs: 64, overs: '5.5', batterName: 'T. Head', dismissal: 'c Rinku b Arshdeep' },
      { wicketNumber: 3, runs: 110, overs: '10.1', batterName: 'G. Maxwell', dismissal: 'lbw b Axar' },
      { wicketNumber: 4, runs: 158, overs: '15.2', batterName: 'J. Inglis', dismissal: 'c Suryakumar b Kuldeep' },
      { wicketNumber: 5, runs: 190, overs: '18.3', batterName: 'M. Stoinis', dismissal: 'c Jurel b Bumrah' },
      { wicketNumber: 6, runs: 204, overs: '19.4', batterName: 'T. David', dismissal: 'c Axar b Arshdeep' },
    ],
    overHistory: buildOverHistory(ausOvers, ausWickets, indBowlersOrder),
    currentOverBalls: [],
    partnershipRuns: 4,
    partnershipBalls: 2,
    lastWicketText: 'T. David c Axar b Arshdeep 11 (8)',
  };

  const indOvers = [10, 12, 8, 13, 11, 9, 7, 10, 11, 8, 9, 12, 10, 14, 10, 8, 12];
  const indWickets = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0];
  const ausBowlersOrder = ['Hazlewood', 'Starc', 'Ellis', 'Zampa', 'Stoinis'];

  const secondInnings: InningsState = {
    teamCode: 'IND',
    teamName: 'India',
    runs: 180,
    wickets: 4,
    balls: 104, // 17.2 overs
    maxOvers: 20,
    extras: { wides: 5, noBalls: 0, byes: 0, legByes: 1 },
    batters: [
      makeBatter('ind-1', 'Yashasvi Jaiswal', 'Y. Jaiswal', 'Opener', 26, 15, 3, 2, 'out', 'c Inglis b Starc'),
      makeBatter('ind-2', 'Shubman Gill', 'S. Gill', 'Opener', 34, 24, 4, 1, 'out', 'lbw b Zampa'),
      makeBatter('ind-3', 'Suryakumar Yadav', 'S. Yadav', 'Captain', 58, 29, 6, 3, 'out', 'c Head b Ellis'),
      makeBatter('ind-4', 'Tilak Varma', 'T. Varma', 'Batter', 14, 10, 1, 0, 'out', 'b Hazlewood'),
      makeBatter('ind-5', 'Hardik Pandya', 'H. Pandya', 'All-rounder', 27, 15, 2, 2, 'not out', undefined, true),
      makeBatter('ind-6', 'Rinku Singh', 'R. Singh', 'Finisher', 15, 11, 1, 1, 'not out', undefined, false),
      makeBatter('ind-7', 'Axar Patel', 'A. Patel', 'All-rounder', 0, 0, 0, 0, 'yet to bat'),
      makeBatter('ind-8', 'Dhruv Jurel', 'D. Jurel', 'WK-Batter', 0, 0, 0, 0, 'yet to bat'),
      makeBatter('ind-9', 'Arshdeep Singh', 'Arshdeep', 'Bowler', 0, 0, 0, 0, 'yet to bat'),
      makeBatter('ind-10', 'Kuldeep Yadav', 'Kuldeep', 'Bowler', 0, 0, 0, 0, 'yet to bat'),
      makeBatter('ind-11', 'Jasprit Bumrah', 'Bumrah', 'Bowler', 0, 0, 0, 0, 'yet to bat'),
    ],
    bowlers: [
      makeBowler('aus-b1', 'Mitchell Starc', 'Starc', 20, 0, 42, 1, 7, 2, 0, true),
      makeBowler('aus-b2', 'Josh Hazlewood', 'Hazlewood', 18, 0, 29, 1, 8, 1, 0),
      makeBowler('aus-b3', 'Nathan Ellis', 'Ellis', 18, 0, 31, 1, 6, 1, 0),
      makeBowler('aus-b4', 'Adam Zampa', 'Zampa', 24, 0, 37, 1, 8, 1, 0),
      makeBowler('aus-b5', 'Marcus Stoinis', 'Stoinis', 24, 0, 40, 0, 6, 0, 0),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 30, overs: '2.5', batterName: 'Y. Jaiswal', dismissal: 'c Inglis b Starc' },
      { wicketNumber: 2, runs: 70, overs: '6.4', batterName: 'S. Gill', dismissal: 'lbw b Zampa' },
      { wicketNumber: 3, runs: 108, overs: '10.3', batterName: 'S. Yadav', dismissal: 'c Head b Ellis' },
      { wicketNumber: 4, runs: 154, overs: '14.5', batterName: 'T. Varma', dismissal: 'b Hazlewood' },
    ],
    overHistory: buildOverHistory(indOvers, indWickets, ausBowlersOrder),
    currentOverBalls: [
      { label: '2', outcome: '2', runs: 2, isExtra: false, isWicket: false },
      { label: '4', outcome: '4', runs: 4, isExtra: false, isWicket: false },
    ],
    partnershipRuns: 26,
    partnershipBalls: 15,
    lastWicketText: 'T. Varma b Hazlewood 14 (10)',
  };

  const commentary: CommentaryEntry[] = [
    {
      id: 'ind-aus-seq-8',
      seq: 8,
      overLabel: '17.2',
      ballIndex: 104,
      outcome: '4',
      runs: 4,
      isBoundary: true,
      isWicket: false,
      isExtra: false,
      bowler: 'Starc',
      batter: 'H. Pandya',
      headline: 'Four! Whipped past mid-on',
      text: 'Full and drifting onto the pads at 142 kph. Hardik holds his base, flicks the wrists cleanly through wide mid-on and the Wankhede outfield does the rest.',
      speedKph: 142,
      timestamp: now - 16000,
    },
    {
      id: 'ind-aus-seq-7',
      seq: 7,
      overLabel: '17.1',
      ballIndex: 103,
      outcome: '2',
      runs: 2,
      isBoundary: false,
      isWicket: false,
      isExtra: false,
      bowler: 'Starc',
      batter: 'H. Pandya',
      headline: 'Crisp drive, hard two',
      text: 'Low full toss outside off, punched straight of deep extra cover. Maxwell sprints across to cut it off while Hardik turns aggressively for the second.',
      speedKph: 144,
      timestamp: now - 24000,
    },
    {
      id: 'ind-aus-seq-6',
      seq: 6,
      overLabel: '17.0',
      ballIndex: 102,
      outcome: '0',
      runs: 0,
      isBoundary: false,
      isWicket: false,
      isExtra: false,
      isOverSummary: true,
      bowler: 'Hazlewood',
      batter: 'R. Singh',
      headline: 'End of over 17',
      text: '12 runs off the over — India need 35 off the last 18 balls with two finishers set.',
      timestamp: now - 35000,
      overSummaryData: {
        overNumber: 17,
        overRuns: 12,
        overWickets: 0,
        teamCode: 'IND',
        totalScore: '174/4',
        crr: '10.24',
        battersSummary: 'Pandya 21* (13) · Rinku 15* (11)',
        bowlerSummary: 'Hazlewood 3-0-29-1',
      },
    },
    {
      id: 'ind-aus-seq-5',
      seq: 5,
      overLabel: '16.6',
      ballIndex: 102,
      outcome: '1',
      runs: 1,
      isBoundary: false,
      isWicket: false,
      isExtra: false,
      bowler: 'Hazlewood',
      batter: 'R. Singh',
      headline: 'Smart tap into cover',
      text: 'Hard length into the ribs, Rinku drops it softly near point and scampers across to keep Hardik on strike for the start of Starc’s over.',
      speedKph: 136,
      timestamp: now - 42000,
    },
    {
      id: 'ind-aus-seq-4',
      seq: 4,
      overLabel: '16.5',
      ballIndex: 101,
      outcome: '6',
      runs: 6,
      isBoundary: true,
      isWicket: false,
      isExtra: false,
      bowler: 'Hazlewood',
      batter: 'R. Singh',
      headline: 'SIX! Launched over deep square',
      text: 'Short of a length, not quite quick enough to rush Rinku. He swivels early and deposits it seven rows back over the backward square boundary.',
      speedKph: 134,
      timestamp: now - 54000,
    },
  ];

  return {
    id: 'demo',
    series: 'IND vs AUS · 5th T20I',
    title: 'India vs Australia',
    format: 'T20I',
    venue: 'Wankhede Stadium',
    city: 'Mumbai',
    status: 'live',
    tossText: 'IND won the toss and opted to field',
    seq: 8,
    cycle: 1,
    teamA: {
      code: 'AUS',
      name: 'Australia',
      primaryColor: '#CA8A04',
      accentColor: '#166534',
    },
    teamB: {
      code: 'IND',
      name: 'India',
      primaryColor: '#1D4ED8',
      accentColor: '#0B6E4F',
    },
    firstInnings,
    secondInnings,
    target: 209,
    winProbTeamB: 57,
    commentary,
    chat: [
      {
        id: 'chat-ind-1',
        seq: 1,
        clientId: 'seed-1',
        author: 'Rohan (Dadar)',
        teamCode: 'IND',
        text: 'That whip from Hardik sounded like a rifle off the bat. Wankhede is deafening right now!',
        timestamp: now - 14000,
        replyToBall: '17.2',
        moderated: true,
      },
      {
        id: 'chat-ind-2',
        seq: 2,
        clientId: 'seed-2',
        author: 'Meera_K',
        teamCode: 'IND',
        text: 'Need to take Starc for at least 12 in this over before Ellis returns at the death.',
        timestamp: now - 32000,
        replyToBall: '17.1',
        moderated: true,
      },
      {
        id: 'chat-ind-3',
        seq: 3,
        clientId: 'seed-3',
        author: 'Liam_B',
        teamCode: 'AUS',
        text: 'One yorker from Starc changes the whole chase. Still backing Australia by 6 runs.',
        timestamp: now - 48000,
        moderated: true,
      },
    ],
    polls: [
      {
        id: 'poll-winner',
        question: 'Who closes out the 5th T20I?',
        subtitle: 'Live fan sentiment · Updates instantly',
        status: 'open',
        options: [
          { id: 'opt-ind', label: 'India chase it down', votes: 14820 },
          { id: 'opt-aus', label: 'Australia defend 208', votes: 9140 },
          { id: 'opt-super', label: 'Tie / Super Over', votes: 1620 },
        ],
        voters: {},
      },
      {
        id: 'poll-potm',
        question: 'Early call: Player of the Match?',
        subtitle: 'Tied to live innings performance',
        status: 'open',
        options: [
          { id: 'opt-sky', label: 'Suryakumar Yadav (58 off 29)', votes: 6340 },
          { id: 'opt-inglis', label: 'Josh Inglis (64 off 37)', votes: 4120 },
          { id: 'opt-hardik', label: 'Hardik Pandya (finisher)', votes: 5890 },
          { id: 'opt-bumrah', label: 'Jasprit Bumrah (2/26)', votes: 7210 },
        ],
        voters: {},
      },
    ],
    activePredictions: [],
    leaderboard: [],
    watchers: 1842100,
    reactionCounts: { four: 1420, six: 1980, wicket: 430, nerve: 860 },
    autoFeedEnabled: true,
    feedIntervalMs: 2800,
    nextBallKey: `inn2:${secondInnings.balls + 1}`,
    updatedAt: now,
  };
}

function createCskMiMatch(): MatchSnapshot {
  const now = Date.now();
  const miOvers = [6, 9, 12, 8, 11, 10, 8, 7, 9, 12, 8, 9, 11, 10, 13, 9, 11, 10, 12, 7];
  const miWickets = [0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0];
  const cskBowlers = ['Deepak', 'Pathirana', 'Jadeja', 'Theekshana', 'Tushar'];

  const firstInnings: InningsState = {
    teamCode: 'MI',
    teamName: 'Mumbai Indians',
    runs: 192,
    wickets: 6,
    balls: 120,
    maxOvers: 20,
    extras: { wides: 4, noBalls: 1, byes: 0, legByes: 2 },
    batters: [
      makeBatter('mi-1', 'Rohit Sharma', 'R. Sharma', 'Opener', 48, 30, 5, 3, 'out', 'c Dhoni b Pathirana'),
      makeBatter('mi-2', 'Ishan Kishan', 'I. Kishan', 'WK-Batter', 22, 16, 3, 1, 'out', 'b Deepak'),
      makeBatter('mi-3', 'Suryakumar Yadav', 'S. Yadav', 'Batter', 52, 28, 6, 2, 'out', 'c Gaikwad b Jadeja'),
      makeBatter('mi-4', 'Tilak Varma', 'T. Varma', 'Batter', 34, 24, 3, 1, 'out', 'lbw b Theekshana'),
      makeBatter('mi-5', 'Hardik Pandya', 'H. Pandya', 'Captain', 19, 11, 1, 2, 'out', 'b Pathirana'),
      makeBatter('mi-6', 'Nehal Wadhera', 'N. Wadhera', 'Batter', 10, 7, 1, 0, 'not out'),
    ],
    bowlers: [
      makeBowler('csk-b1', 'Deepak Chahar', 'Deepak', 24, 0, 38, 1, 8, 1, 0),
      makeBowler('csk-b2', 'Matheesha Pathirana', 'Pathirana', 24, 0, 31, 2, 10, 2, 1),
      makeBowler('csk-b3', 'Ravindra Jadeja', 'Jadeja', 24, 0, 33, 1, 9, 0, 0),
      makeBowler('csk-b4', 'Maheesh Theekshana', 'Theekshana', 24, 0, 41, 1, 7, 1, 0),
      makeBowler('csk-b5', 'Tushar Deshpande', 'Tushar', 24, 0, 47, 1, 6, 0, 0),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 27, overs: '2.2', batterName: 'I. Kishan', dismissal: 'b Deepak' },
      { wicketNumber: 2, runs: 79, overs: '7.4', batterName: 'R. Sharma', dismissal: 'c Dhoni b Pathirana' },
      { wicketNumber: 3, runs: 132, overs: '13.1', batterName: 'S. Yadav', dismissal: 'c Gaikwad b Jadeja' },
    ],
    overHistory: buildOverHistory(miOvers, miWickets, cskBowlers),
    currentOverBalls: [],
    partnershipRuns: 10,
    partnershipBalls: 5,
    lastWicketText: 'H. Pandya b Pathirana 19 (11)',
  };

  const cskOvers = [9, 8, 10, 11, 7, 9, 8, 9, 10, 8, 11, 9, 10, 11, 8, 10];
  const cskWickets = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0];
  const miBowlers = ['Bumrah', 'Coetzee', 'Chawla', 'Madhushanka', 'Hardik'];

  const secondInnings: InningsState = {
    teamCode: 'CSK',
    teamName: 'Chennai Super Kings',
    runs: 152,
    wickets: 4,
    balls: 98, // 16.2 overs
    maxOvers: 20,
    extras: { wides: 3, noBalls: 0, byes: 0, legByes: 1 },
    batters: [
      makeBatter('csk-1', 'Ruturaj Gaikwad', 'R. Gaikwad', 'Captain', 44, 30, 5, 1, 'out', 'c Kishan b Bumrah'),
      makeBatter('csk-2', 'Rachin Ravindra', 'R. Ravindra', 'Opener', 21, 14, 3, 0, 'out', 'c Rohit b Coetzee'),
      makeBatter('csk-3', 'Shivam Dube', 'S. Dube', 'All-rounder', 39, 22, 2, 3, 'out', 'c Tilak b Chawla'),
      makeBatter('csk-4', 'Ravindra Jadeja', 'R. Jadeja', 'All-rounder', 18, 14, 1, 1, 'not out', undefined, true),
      makeBatter('csk-5', 'MS Dhoni', 'MS Dhoni', 'WK-Batter', 16, 8, 1, 1, 'not out', undefined, false),
      makeBatter('csk-6', 'Daryl Mitchell', 'D. Mitchell', 'Batter', 10, 10, 1, 0, 'out', 'b Bumrah'),
    ],
    bowlers: [
      makeBowler('mi-b1', 'Jasprit Bumrah', 'Bumrah', 20, 0, 21, 2, 11, 0, 0, true),
      makeBowler('mi-b2', 'Gerald Coetzee', 'Coetzee', 18, 0, 34, 1, 6, 2, 0),
      makeBowler('mi-b3', 'Piyush Chawla', 'Chawla', 24, 0, 36, 1, 8, 0, 0),
      makeBowler('mi-b4', 'Hardik Pandya', 'Hardik', 18, 0, 31, 0, 5, 1, 0),
      makeBowler('mi-b5', 'Dilshan Madhushanka', 'Madhushanka', 18, 0, 29, 0, 5, 0, 0),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 38, overs: '3.5', batterName: 'R. Ravindra', dismissal: 'c Rohit b Coetzee' },
      { wicketNumber: 2, runs: 71, overs: '7.4', batterName: 'R. Gaikwad', dismissal: 'c Kishan b Bumrah' },
      { wicketNumber: 3, runs: 112, overs: '11.5', batterName: 'S. Dube', dismissal: 'c Tilak b Chawla' },
      { wicketNumber: 4, runs: 136, overs: '14.5', batterName: 'D. Mitchell', dismissal: 'b Bumrah' },
    ],
    overHistory: buildOverHistory(cskOvers, cskWickets, miBowlers),
    currentOverBalls: [
      { label: '0', outcome: '0', runs: 0, isExtra: false, isWicket: false },
      { label: '4', outcome: '4', runs: 4, isExtra: false, isWicket: false },
    ],
    partnershipRuns: 16,
    partnershipBalls: 9,
    lastWicketText: 'D. Mitchell b Bumrah 10 (10)',
  };

  return {
    id: 'csk-mi-q1',
    series: 'IPL · Qualifier 1',
    title: 'Chennai Super Kings vs Mumbai Indians',
    format: 'T20',
    venue: 'MA Chidambaram Stadium',
    city: 'Chennai',
    status: 'live',
    tossText: 'MI won the toss and opted to bat',
    seq: 2,
    teamA: { code: 'MI', name: 'Mumbai Indians', primaryColor: '#1E40AF', accentColor: '#F59E0B' },
    teamB: { code: 'CSK', name: 'Chennai Super Kings', primaryColor: '#CA8A04', accentColor: '#0F172A' },
    firstInnings,
    secondInnings,
    target: 193,
    winProbTeamB: 49,
    commentary: [
      {
        id: 'csk-mi-seq-2',
        seq: 2,
        overLabel: '16.2',
        ballIndex: 98,
        outcome: '4',
        runs: 4,
        isBoundary: true,
        isWicket: false,
        isExtra: false,
        bowler: 'Bumrah',
        batter: 'R. Jadeja',
        headline: 'Four! Sliced past third man',
        text: 'Wide yorker almost hits the blockhole, Jadeja opens the blade at the last instant and squeezes it fine of short third.',
        speedKph: 141,
        timestamp: now - 12000,
      },
      {
        id: 'csk-mi-seq-1',
        seq: 1,
        overLabel: '16.1',
        ballIndex: 97,
        outcome: '0',
        runs: 0,
        isBoundary: false,
        isWicket: false,
        isExtra: false,
        bowler: 'Bumrah',
        batter: 'R. Jadeja',
        headline: 'Seering dot ball',
        text: 'Toe-crushing length on middle, dug straight back past the stumps. Classic death bowling from Bumrah at Chepauk.',
        speedKph: 143,
        timestamp: now - 26000,
      },
    ],
    chat: [
      {
        id: 'chat-csk-1',
        seq: 1,
        clientId: 'seed-csk-1',
        author: 'Senthil_CHE',
        teamCode: 'CSK',
        text: 'Dhoni at the crease with 41 needed off 22. Chepauk just turned into a cauldron!',
        timestamp: now - 18000,
      },
    ],
    polls: [
      {
        id: 'poll-csk-mi',
        question: 'Who books the Final spot tonight?',
        subtitle: 'Qualifier 1 live poll',
        status: 'open',
        options: [
          { id: 'csk', label: 'CSK chase with Dhoni & Jadeja', votes: 19400 },
          { id: 'mi', label: 'MI defend via Bumrah', votes: 16820 },
        ],
        voters: {},
      },
    ],
    activePredictions: [],
    leaderboard: [],
    watchers: 1493000,
    reactionCounts: { four: 980, six: 1210, wicket: 320, nerve: 1120 },
    autoFeedEnabled: false,
    feedIntervalMs: 5000,
    nextBallKey: `inn2:${secondInnings.balls + 1}`,
    updatedAt: now,
  };
}

function createIndWEngWMatch(): MatchSnapshot {
  const now = Date.now();
  const engOvers = [6, 5, 7, 4, 8, 6, 7, 5, 6, 8, 7, 6, 5, 9, 6, 7, 8, 6, 7, 5, 6, 8, 7, 6, 9];
  const engWickets = [0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

  const firstInnings: InningsState = {
    teamCode: 'ENG-W',
    teamName: 'England Women',
    runs: 164,
    wickets: 5,
    balls: 150,
    maxOvers: 25,
    extras: { wides: 3, noBalls: 0, byes: 1, legByes: 1 },
    batters: [
      makeBatter('ew-1', 'Tammy Beaumont', 'T. Beaumont', 'Opener', 41, 44, 5, 0, 'out', 'c Mandhana b Renuka'),
      makeBatter('ew-2', 'Sophia Dunkley', 'S. Dunkley', 'Opener', 24, 28, 3, 0, 'out', 'b Deepti'),
      makeBatter('ew-3', 'Nat Sciver-Brunt', 'N. Sciver-Brunt', 'All-rounder', 58, 49, 6, 1, 'not out'),
      makeBatter('ew-4', 'Heather Knight', 'H. Knight', 'Captain', 21, 18, 2, 0, 'out', 'c Harmanpreet b Pooja'),
      makeBatter('ew-5', 'Amy Jones', 'A. Jones', 'WK-Batter', 15, 11, 2, 0, 'out', 'lbw b Deepti'),
    ],
    bowlers: [
      makeBowler('iw-b1', 'Renuka Singh', 'Renuka', 30, 1, 31, 1, 15, 1, 0),
      makeBowler('iw-b2', 'Deepti Sharma', 'Deepti', 30, 0, 29, 2, 13, 0, 0),
      makeBowler('iw-b3', 'Pooja Vastrakar', 'Pooja', 30, 0, 38, 1, 12, 1, 0),
      makeBowler('iw-b4', 'Shreyanka Patil', 'Shreyanka', 30, 0, 34, 1, 11, 1, 0),
      makeBowler('iw-b5', 'Radha Yadav', 'Radha', 30, 0, 30, 0, 12, 0, 0),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 39, overs: '6.3', batterName: 'S. Dunkley', dismissal: 'b Deepti' },
      { wicketNumber: 2, runs: 76, overs: '12.4', batterName: 'T. Beaumont', dismissal: 'c Mandhana b Renuka' },
    ],
    overHistory: buildOverHistory(engOvers, engWickets, ['Renuka', 'Deepti', 'Pooja', 'Shreyanka', 'Radha']),
    currentOverBalls: [],
    partnershipRuns: 24,
    partnershipBalls: 18,
    lastWicketText: 'A. Jones lbw b Deepti 15 (11)',
  };

  const indwOvers = [7, 8, 6, 9, 5, 7, 8, 6, 7, 8, 5, 7, 6, 8, 7, 9, 6, 8, 7, 5];
  const indwWickets = [0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];

  const secondInnings: InningsState = {
    teamCode: 'IND-W',
    teamName: 'India Women',
    runs: 141,
    wickets: 3,
    balls: 121, // 20.1 overs
    maxOvers: 25,
    extras: { wides: 2, noBalls: 0, byes: 0, legByes: 1 },
    batters: [
      makeBatter('iw-1', 'Smriti Mandhana', 'S. Mandhana', 'Opener', 62, 54, 8, 1, 'not out', undefined, true),
      makeBatter('iw-2', 'Shafali Verma', 'S. Verma', 'Opener', 22, 16, 4, 0, 'out', 'c Jones b Bell'),
      makeBatter('iw-3', 'Jemimah Rodrigues', 'J. Rodrigues', 'Batter', 29, 27, 3, 0, 'out', 'b Ecclestone'),
      makeBatter('iw-4', 'Harmanpreet Kaur', 'H. Kaur', 'Captain', 19, 16, 2, 0, 'not out', undefined, false),
      makeBatter('iw-5', 'Richa Ghosh', 'R. Ghosh', 'WK-Batter', 6, 8, 1, 0, 'out', 'c Knight b Glenn'),
    ],
    bowlers: [
      makeBowler('ew-b1', 'Lauren Bell', 'Bell', 24, 0, 32, 1, 10, 1, 0),
      makeBowler('ew-b2', 'Sophie Ecclestone', 'Ecclestone', 30, 0, 29, 1, 13, 0, 0),
      makeBowler('ew-b3', 'Sarah Glenn', 'Glenn', 25, 0, 31, 1, 9, 1, 0, true),
      makeBowler('ew-b4', 'Charlie Dean', 'Dean', 24, 0, 26, 0, 9, 0, 0),
      makeBowler('ew-b5', 'Nat Sciver-Brunt', 'Sciver-Brunt', 18, 0, 22, 0, 7, 0, 0),
    ],
    fallOfWickets: [
      { wicketNumber: 1, runs: 31, overs: '3.4', batterName: 'S. Verma', dismissal: 'c Jones b Bell' },
      { wicketNumber: 2, runs: 86, overs: '12.1', batterName: 'J. Rodrigues', dismissal: 'b Ecclestone' },
      { wicketNumber: 3, runs: 108, overs: '15.2', batterName: 'R. Ghosh', dismissal: 'c Knight b Glenn' },
    ],
    overHistory: buildOverHistory(indwOvers, indwWickets, ['Bell', 'Ecclestone', 'Glenn', 'Dean', 'Sciver-Brunt']),
    currentOverBalls: [
      { label: '2', outcome: '2', runs: 2, isExtra: false, isWicket: false },
    ],
    partnershipRuns: 33,
    partnershipBalls: 29,
    lastWicketText: 'R. Ghosh c Knight b Glenn 6 (8)',
  };

  return {
    id: 'indw-engw-odi',
    series: 'IND-W vs ENG-W · 2nd ODI',
    title: 'India Women vs England Women',
    format: 'ODI',
    venue: 'M. Chinnaswamy Stadium',
    city: 'Bengaluru',
    status: 'live',
    tossText: 'ENG-W won the toss and opted to bat',
    seq: 1,
    teamA: { code: 'ENG-W', name: 'England Women', primaryColor: '#1E3A8A', accentColor: '#DC2626' },
    teamB: { code: 'IND-W', name: 'India Women', primaryColor: '#0284C7', accentColor: '#0B6E4F' },
    firstInnings,
    secondInnings,
    target: 165,
    winProbTeamB: 78,
    commentary: [
      {
        id: 'indw-seq-1',
        seq: 1,
        overLabel: '20.1',
        ballIndex: 121,
        outcome: '2',
        runs: 2,
        isBoundary: false,
        isWicket: false,
        isExtra: false,
        bowler: 'Glenn',
        batter: 'S. Mandhana',
        headline: 'Two through extra cover',
        text: 'Smriti waits on the turning leg-break and punches gracefully inside-out into the deep pocket. Easy pair taken.',
        speedKph: 84,
        timestamp: now - 15000,
      },
    ],
    chat: [
      {
        id: 'chat-indw-1',
        seq: 1,
        clientId: 'seed-iw-1',
        author: 'Neha_S',
        teamCode: 'IND-W',
        text: 'Smriti makes batting in Bengaluru look effortless. Smooth chase!',
        timestamp: now - 22000,
      },
    ],
    polls: [
      {
        id: 'poll-indw-finish',
        question: 'When does India Women seal the chase?',
        subtitle: '24 runs required off 29 balls',
        status: 'open',
        options: [
          { id: 'u23', label: 'Before over 23', votes: 3290 },
          { id: 'o23', label: 'Over 23–25', votes: 4920 },
          { id: 'eng', label: 'England pull off a twist', votes: 1120 },
        ],
        voters: {},
      },
    ],
    activePredictions: [],
    leaderboard: [],
    watchers: 642800,
    reactionCounts: { four: 540, six: 190, wicket: 140, nerve: 210 },
    autoFeedEnabled: false,
    feedIntervalMs: 6000,
    nextBallKey: `inn2:${secondInnings.balls + 1}`,
    updatedAt: now,
  };
}

export function createSeedMatches(): Record<string, MatchSnapshot> {
  const m1 = createIndAusMatch();
  const m2 = createCskMiMatch();
  const m3 = createIndWEngWMatch();
  return {
    [m1.id]: m1,
    [m2.id]: m2,
    [m3.id]: m3,
  };
}

export function formatOversUtil(balls: number): string {
  return formatOvers(balls);
}

export function pickWeightedOutcome(): BallOutcomeType {
  const r = Math.random();
  if (r < 0.23) return '0';
  if (r < 0.56) return '1';
  if (r < 0.70) return '2';
  if (r < 0.83) return '4';
  if (r < 0.91) return '6';
  if (r < 0.96) return 'W';
  if (r < 0.985) return 'Wd';
  return 'Nb';
}
