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

// Draft-night evaluations (strengths and weaknesses), loaded only in the draft room.
export const DRAFT_KIT = './trips/buckle-up-2027.draft.js';
// The draft room opens with a welcome banner, the hype reel (59 s), a banner
// throwing to the booth, the broadcast open with Jim Pantz and Nick Faldough
// (2:23), then the captains. Banners: { banner: { kicker, title, sub, quiet }, ms }
// (quiet: no theme under it).
export const DRAFT_INTRO = [
  { banner: { kicker: 'Buckle Up Cup 2027', title: 'Welcome to the Buckle Up Draft', sub: 'St. George, Utah · January 15–18<br>🔊 Sound up' }, ms: 8000 },
  { video: 'media/draft/cup-2027-intro.mp4', ms: 59100 },
  { banner: { kicker: 'Live from St. George', title: 'The Buckle Up Cup Preview Show', sub: 'With Jim Pantz &amp; Nick Faldough', quiet: true }, ms: 6000 },
  { video: 'media/draft/cup-2027-booth.mp4', ms: 143500 },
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
