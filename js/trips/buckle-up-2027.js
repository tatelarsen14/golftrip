// Buckle Up Cup 2027, Jan 15-18 around St. George: two teams of 4 again.
// Friday morning's 9-hole Captain Round at the Sand Hollow Links picks the
// captains, who draft the teams. Then every nine is a team game, two groups
// of 4 with two players from each team in each group:
//   Fri  Sand Hollow     front: best ball           back: shamble
//   Sat  Dixie Red Hills front: scramble (2 v 2)    back: alt shot best ball
//   Sun  Sky Mountain    front: shamble             back: TBD
//   Mon  Copper Rock     front: singles             back: singles (opponents swap)
// A 2 v 2 nine is 1 point per group; a singles nine 1 per match.
// Draft: who plays where comes from draft slots (0 = captain, then picks).
// No skins this trip.
// Not set yet: tee times, Sunday's back 9
// ('tbd': no match, no points until it's picked).

export const ID = 'buckle-up-2027';
export const LOCKED = false;
export const MODE = 'cup';
export const UI_KEY = `golftrip:ui:${ID}`;
export const SEEN_KEY = `golftrip:seen:${ID}`;

export const TRIP = {
  name: 'Buckle Up Cup',
  title: 'Buckle Up Cup 2027',
  dates: 'January 15 – 18, 2027',
  tagline: 'Same Crew · Different Fairways',
  short: 'St. George, UT',
  shortDates: 'Jan 15–18',
  year: 2027,
};

// History matches players across trips by id, so a new player gets a new id:
// JP Pearce is 'jppearce', not the JP from Buckle Up ('jp').
export const PLAYERS = [
  { id: 'tate', name: 'Tate' },
  { id: 'jonah', name: 'Jonah' },
  { id: 'josh', name: 'Josh' },
  { id: 'brody', name: 'Brody' },
  { id: 'mike', name: 'Mike' },
  { id: 'garrett', name: 'Garrett' },
  { id: 'jppearce', name: 'JP Pearce' },
  { id: 'dm', name: 'DM' },
];

// Who plays with who, by draft slot, like Buckle Up's Sat-Mon: each group is
// two players from each team, and over Fri-Sun everyone partners each
// teammate once. Monday's singles: a[0] v b[0] and a[1] v b[1] on the front,
// then opponents swap for the back.
export const ROTATION = {
  fri: [{ a: [0, 1], b: [0, 1] }, { a: [2, 3], b: [2, 3] }],
  sat: [{ a: [0, 2], b: [1, 3] }, { a: [1, 3], b: [0, 2] }],
  sun: [{ a: [0, 3], b: [3, 0] }, { a: [1, 2], b: [2, 1] }],
  mon: [{ a: [0, 1], b: [0, 1] }, { a: [2, 3], b: [2, 3] }],
};

// Hole handicap (stroke index), 1 = hardest.
export const HOLE_HANDICAPS = {
  capt: [9, 7, 4, 6, 3, 8, 1, 5, 2], // Sand Hollow Links (9 holes)
  fri: [15, 7, 17, 5, 13, 1, 3, 11, 9, 10, 16, 2, 14, 4, 8, 18, 12, 6], // Sand Hollow Championship
  // Dixie Red Hills is 9 holes played twice: its card's handicaps (odd) for
  // the first loop, +1 (even) for the second.
  sat: [9, 13, 1, 15, 7, 17, 5, 3, 11, 10, 14, 2, 16, 8, 18, 6, 4, 12],
  sun: [11, 17, 15, 3, 7, 9, 1, 13, 5, 10, 14, 12, 16, 2, 18, 8, 4, 6], // Sky Mountain
  mon: [14, 2, 16, 12, 8, 18, 4, 6, 10, 7, 9, 13, 1, 3, 17, 11, 15, 5], // Copper Rock
};

// Everyone a 3 to start (Tate can change it in Setup).
export const DEFAULT_HCP = Object.fromEntries(PLAYERS.map((p) => [p.id, 3]));
// Draft-night voice-over (OpenArt, one take): for each player, the theme then
// his scouting report and name call, mixed by draft-kit/voiceover/mix.py.
// 'pick' plays on his pick; 'cap' (with the "Ladies and gentlemen" opener)
// if he is the first captain revealed. Times in ms from the start of the track:
// l2 = second drumroll line, rep = report read [start, end], drop = name said,
// lines = when each report line comes up, just after he's said it (Strengths,
// three strengths, Weaknesses, three weaknesses, "Who is it?").
// after = the booth's line about him once his walk-up song has played, from
// draft-kit/voiceover/after.py, with cuts: clips or photos that come up full
// screen at a word (ms into the line) until the next one, its end, or the line's end; songMs = his walk-up song's length (0: none
// yet), so a captain's moment runs long enough for the song and the line.
export const DRAFT_VOICE = {
  jonah: {
    pick: { src: 'media/draft/vo/jonah.m4a', ms: 34700, l2: 1500, rep: [3000, 29200], drop: 33320, lines: [3000, 8640, 13400, 18850, 20540, 22080, 23550, 29060, 29500] },
    cap: { src: 'media/draft/vo/jonah-cap.m4a', ms: 41900, l2: 8700, rep: [10200, 36400], drop: 40520, lines: [10200, 15840, 20600, 26050, 27740, 29280, 30750, 36260, 36700] },
    after: { src: 'media/draft/vo/jonah-after.m4a', ms: 19800, cuts: [
      { at: 10050, video: 'media/draft/after/jonah-utah.mp4' }, // "...is Utah football"
      { at: 17300, photo: 'media/draft/after/jonah-dees.jpg' }, // "...some chud behavior"
    ] },
    songMs: 14973,
  },
  josh: {
    pick: { src: 'media/draft/vo/josh.m4a', ms: 33800, l2: 1500, rep: [3000, 28900], drop: 32220, lines: [3000, 4980, 7860, 12180, 14380, 18130, 23460, 28790, 29200] },
    cap: { src: 'media/draft/vo/josh-cap.m4a', ms: 41000, l2: 8700, rep: [10200, 36100], drop: 39420, lines: [10200, 12180, 15060, 19380, 21580, 25330, 30660, 35990, 36400] },
    after: { src: 'media/draft/vo/josh-after.m4a', ms: 16100 },
    songMs: 14973,
  },
  mike: {
    pick: { src: 'media/draft/vo/mike.m4a', ms: 38100, l2: 1500, rep: [3000, 31700], drop: 36640, lines: [3000, 5660, 8670, 14360, 15540, 18940, 22620, 28770, 32000] },
    cap: { src: 'media/draft/vo/mike-cap.m4a', ms: 45300, l2: 8700, rep: [10200, 38900], drop: 43840, lines: [10200, 12860, 15870, 21560, 22740, 26140, 29820, 35970, 39200] },
    after: { src: 'media/draft/vo/mike-after.m4a', ms: 22700, cuts: [
      { at: 7000, video: 'media/draft/after/mike-rory.mp4' }, // "...a prime Rory"
      { at: 19000, video: 'media/draft/after/mike-jacket.mp4' }, // "...his green jacket"
    ] },
    songMs: 15500,
  },
  brody: {
    pick: { src: 'media/draft/vo/brody.m4a', ms: 32900, l2: 1500, rep: [3000, 28500], drop: 31570, lines: [3000, 7090, 8680, 12500, 14290, 16000, 23860, 28460, 28800] },
    cap: { src: 'media/draft/vo/brody-cap.m4a', ms: 40100, l2: 8700, rep: [10200, 35700], drop: 38770, lines: [10200, 14290, 15880, 19700, 21490, 23200, 31060, 35660, 36000] },
    after: { src: 'media/draft/vo/brody-after.m4a', ms: 20800 },
    songMs: 13861,
  },
  jppearce: {
    pick: { src: 'media/draft/vo/jppearce.m4a', ms: 38600, l2: 1500, rep: [3000, 33400], drop: 37020, lines: [3000, 7440, 14150, 17060, 20900, 24160, 27560, 33310, 33700] },
    cap: { src: 'media/draft/vo/jppearce-cap.m4a', ms: 45800, l2: 8700, rep: [10200, 40600], drop: 44220, lines: [10200, 14640, 21350, 24260, 28100, 31360, 34760, 40510, 40900] },
    after: { src: 'media/draft/vo/jppearce-after.m4a', ms: 24400 },
    songMs: 16099,
  },
  garrett: {
    pick: { src: 'media/draft/vo/garrett.m4a', ms: 33100, l2: 1500, rep: [3000, 28400], drop: 31750, lines: [3000, 7110, 11690, 16760, 18510, 19850, 23270, 28280, 28700] },
    cap: { src: 'media/draft/vo/garrett-cap.m4a', ms: 40300, l2: 8700, rep: [10200, 35600], drop: 38950, lines: [10200, 14310, 18890, 23960, 25710, 27050, 30470, 35480, 35900] },
    after: { src: 'media/draft/vo/garrett-after.m4a', ms: 19100, cuts: [
      { at: 11450, photo: 'media/draft/after/garrett-food.jpg' }, // "...orders DoorDash"
      { at: 12700, photo: 'media/draft/after/garrett-chilis.jpg', end: 14000 }, // flash, gone after "naked"
    ] },
    songMs: 14390,
  },
  dm: {
    pick: { src: 'media/draft/vo/dm.m4a', ms: 29500, l2: 1500, rep: [3000, 23900], drop: 27900, lines: [3000, 6010, 8540, 13330, 15290, 18170, 21220, 23780, 24200] },
    cap: { src: 'media/draft/vo/dm-cap.m4a', ms: 36700, l2: 8700, rep: [10200, 31100], drop: 35100, lines: [10200, 13210, 15740, 20530, 22490, 25370, 28420, 30980, 31400] },
    after: { src: 'media/draft/vo/dm-after.m4a', ms: 23400 },
    songMs: 16000,
  },
  tate: {
    pick: { src: 'media/draft/vo/tate.m4a', ms: 31570, l2: 1500, rep: [3000, 27600], drop: 30520, lines: [3000, 9450, 12170, 16230, 17850, 22320, 24970, 27480, 27900] },
    cap: { src: 'media/draft/vo/tate-cap.m4a', ms: 38770, l2: 8700, rep: [10200, 34800], drop: 37720, lines: [10200, 16650, 19370, 23430, 25050, 29520, 32170, 34680, 35100] },
    after: { src: 'media/draft/vo/tate-after.m4a', ms: 21500 },
    songMs: 14642,
  },
};


// Draft-night evaluations (strengths and weaknesses), loaded only in the draft room.
export const DRAFT_KIT = './trips/buckle-up-2027.draft.js';
// The draft room opens with a welcome banner, the hype reel (59 s), a banner
// throwing to the booth, the broadcast open with Jim Pantz and Nick Faldough
// (2:51), then the captains. Banners: { banner: { kicker, title, sub, quiet }, ms }
// (quiet: no theme under it).
// The Buckle Up logo: the header, the draft room's title cards, each pick's
// intro and the teams banner.
export const LOGO = 'media/brand/buckle-up-logo-512.png';

// The booth's sign-off over the teams banner, ending on "Welcome to the
// [beep] show" (draft-kit/voiceover/close.py).
export const DRAFT_CLOSE = { src: 'media/draft/vo/close.m4a', ms: 29000 };

export const DRAFT_INTRO = [
  { banner: { kicker: 'Buckle Up Cup 2027', title: 'Welcome to the Buckle Up Draft', sub: 'St. George, Utah · January 15–18<br>🔊 Sound up' }, ms: 8000 },
  { video: 'media/draft/cup-2027-intro.mp4', ms: 59100 },
  { banner: { kicker: 'Live from St. George', title: 'The Buckle Up Cup Preview Show', sub: 'With Jim Pantz &amp; Nick Faldough', quiet: true }, ms: 6000 },
  { video: 'media/draft/cup-2027-booth.mp4', ms: 172200 },
];

// Sportsbook house lines for players with no History yet.
export const ODDS_SEEDS = { mike: 'top', jppearce: 'middle', dm: 'bottom' };
// Hand-set first spots in a market.
export const ODDS_TOP = { mvp: ['jonah', 'mike'] };

const dixie = [4, 3, 5, 3, 4, 3, 4, 4, 4];

export const DEFAULT_CONFIG = {
  v: 2,
  teams: [],
  draft: { captains: [], picks: [], times: [], at: 0, started: false, startedAt: 0 },
  tuePicks: { pairs: [] },
  tueDraft: { started: false, startedAt: 0, moves: [], times: [], next: [] },
  puttoffs: {},
  hcp: DEFAULT_HCP,
  holeHcp: HOLE_HANDICAPS,
  rounds: [
    {
      id: 'capt', tees: ['AM', 'AM'], date: '2027-01-15', day: 'Fri Jan 15', course: 'Sand Hollow Links', enabled: true, format: 'stroke', holes: 9,
      groups: [{ players: ['tate', 'jonah', 'josh', 'brody'] }, { players: ['mike', 'garrett', 'jppearce', 'dm'] }],
    },
    { id: 'fri', tees: ['TBD', 'TBD'], date: '2027-01-15', day: 'Fri Jan 15', course: 'Sand Hollow', enabled: true, format: 'games', games: ['bestball', 'shamble'], groups: ROTATION.fri },
    { id: 'sat', tees: ['TBD', 'TBD'], date: '2027-01-16', day: 'Sat Jan 16', course: 'Dixie Red Hills', enabled: true, format: 'games', games: ['scramble', 'altbest'], groups: ROTATION.sat },
    { id: 'sun', tees: ['TBD', 'TBD'], date: '2027-01-17', day: 'Sun Jan 17', course: 'Sky Mountain', enabled: true, format: 'games', games: ['shamble', 'tbd'], groups: ROTATION.sun },
    { id: 'mon', tees: ['TBD', 'TBD'], date: '2027-01-18', day: 'Mon Jan 18', course: 'Copper Rock', enabled: true, format: 'games', games: ['singles', 'singles'], swapBack: true, groups: ROTATION.mon },
  ],
  pars: {
    capt: parsFrom([4, 4, 5, 3, 4, 3, 4, 4, 5]), // Sand Hollow Links, 36
    fri: parsFrom([4, 5, 3, 4, 4, 4, 5, 3, 4, 5, 3, 4, 4, 4, 3, 4, 5, 4]), // Sand Hollow Championship, 72
    sat: parsFrom([...dixie, ...dixie]), // Dixie Red Hills twice, 68
    sun: parsFrom([4, 3, 4, 4, 4, 5, 4, 3, 5, 5, 4, 3, 4, 4, 4, 3, 4, 5]), // Sky Mountain, 72
    mon: parsFrom([5, 4, 4, 3, 5, 4, 3, 4, 4, 4, 4, 5, 4, 4, 3, 5, 3, 4]), // Copper Rock (black), 72
  },
};

function parsFrom(list) {
  return Object.fromEntries(list.map((par, i) => [i + 1, par]));
}

export const ITINERARY = [
  {
    day: 'Friday', date: 'Jan 15', title: 'Sand Hollow Resort',
    items: [
      { icon: '⛳', time: 'AM', text: 'Captain Round — Sand Hollow Links (9 holes)', sub: 'Stroke play: the two low scores are the captains' },
      { icon: '🎯', text: 'The Draft', sub: 'Captains pick the two teams of 4 in the app' },
      { icon: '⛳', text: 'Sand Hollow — 18', sub: 'Front: best ball · Back: shamble' },
    ],
  },
  {
    day: 'Saturday', date: 'Jan 16', title: 'Dixie Red Hills',
    items: [{ icon: '⛳', text: '9 holes, twice', sub: 'Front: scramble (2 v 2) · Back: alt shot best ball' }],
  },
  {
    day: 'Sunday', date: 'Jan 17', title: 'Sky Mountain',
    items: [{ icon: '⛳', text: '18 holes', sub: 'Front: shamble · Back: TBD' }],
  },
  {
    day: 'Monday', date: 'Jan 18', title: 'Copper Rock',
    items: [{ icon: '⛳', text: '18 holes', sub: 'Singles: front 9 and back 9, opponents swap at the turn' }],
  },
];

export const FLIGHTS = [];
