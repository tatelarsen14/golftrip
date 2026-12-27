// Torrey Pines, Jan 4-6, 2027: four of us in San Diego, 45 holes. Tue: the
// South (18) in the morning and 9 on the North in the afternoon; Wed: the
// North (18). Everyone for themselves, a point per match win (halve ½):
//   South 18   singles, a new opponent every 6 holes (play all three), + 1 pt low net round
//   North 9    best ball seeded 1st & 4th v 2nd & 3rd, + 1 pt low net 9
//   North 18   front: championship singles 1v2, 3v4 (2 pts each); back: stroke play
//              3-2-1-0; + 1 pt low net round. 12 points max.
// Bracken is a 12: 2 strokes every 3 holes (4 a six, 6 a nine, 12 a round). No skins.
// Confirmation numbers from the poster are left out on purpose (this code is public).

export const ID = 'torrey-2027';
export const LOCKED = false;
export const MODE = 'solo';
export const UI_KEY = `golftrip:ui:${ID}`;
export const SEEN_KEY = `golftrip:seen:${ID}`;

export const TRIP = {
  name: 'Torrey Pines',
  title: 'Torrey Pines Golf Trip',
  dates: 'January 4 – 6, 2027',
  tagline: '4 golfers · 45 holes',
  short: 'San Diego, CA',
  shortDates: 'Jan 4–6',
  year: 2027,
};

export const PLAYERS = [
  { id: 'tate', name: 'Tate' },
  { id: 'garrett', name: 'Garrett' },
  { id: 'bracken', name: 'Bracken' },
  { id: 'bronson', name: 'Bronson' },
];

// Each round's matches, in order (see the top of the file). `seed` waits for
// the standings; `bonus` is a low-net-round point.
const singles = (pairs) => pairs.map(([a, b]) => ({ a, b }));
const lowRound = (label) => ({ stroke: true, full: true, bonus: true, places: [1, 0, 0, 0], label });
export const ROTATION = {
  south: [
    { from: 1, to: 6, singles: singles([['tate', 'bracken'], ['garrett', 'bronson']]) },
    { from: 7, to: 12, singles: singles([['tate', 'bronson'], ['bracken', 'garrett']]) },
    { from: 13, to: 18, singles: singles([['tate', 'garrett'], ['bronson', 'bracken']]) },
    lowRound('Low net round · 1 pt'),
  ],
  north9: [
    { from: 1, to: 9, seed: 'bb14', note: 'Best ball, seeded by the standings: 1st & 4th v 2nd & 3rd' },
    lowRound('Low net 9 · 1 pt'),
  ],
  north: [
    { seed: 'singles12', weight: 2, note: 'Championship singles, seeded by the standings: 1st v 2nd and 3rd v 4th, 2 pts a match' },
    { stroke: true, places: [3, 2, 1, 0] },
    lowRound('Low net round · 1 pt'),
  ],
};

// The Format panel on the Leaderboard.
export const FORMAT_HTML = (total) => `
  <p><b>Everyone for themselves.</b> Win a match = 1 point, halve = ½. Most points wins (${total} max).</p>
  <ul>
    <li><b>Tue AM · South 18: singles every 6 holes.</b> A new 1 v 1 opponent on holes 1–6, 7–12 and 13–18, so you play all three guys. 1 point a match.</li>
    <li><b>Tue PM · North 9: best ball.</b> Seeded by the standings: 1st &amp; 4th v 2nd &amp; 3rd. 1 point to each winning partner.</li>
    <li><b>Wed · North front 9: championship singles.</b> 1st v 2nd and 3rd v 4th by the standings, 2 points a match.</li>
    <li><b>Wed · North back 9: the finale.</b> All four stroke play: 3 points for 1st, 2 for 2nd, 1 for 3rd, none for 4th.</li>
    <li><b>Low net round:</b> 1 point for the low net score on the South 18, the North 9 and the North 18.</li>
    <li><b>Bracken</b> plays as a 12: 2 strokes every 3 holes on the hardest holes (4 every 6, 6 on a 9, 12 off an 18 for the low round).</li>
    <li><b>Ties</b> split the points. Tied at the end: fewest strokes, then a putt-off.</li>
  </ul>`;

// Hole handicap (stroke index), 1 = hardest, from GolfPass. The North's
// handicaps differ between sources; check against the card at the course.
export const HOLE_HANDICAPS = {
  south: [5, 15, 13, 3, 11, 9, 1, 17, 7, 16, 14, 2, 6, 8, 12, 18, 4, 10],
  north9: [5, 1, 13, 3, 11, 7, 17, 15, 9], // the North's front 9 (assumed)
  north: [5, 1, 13, 3, 11, 7, 17, 15, 9, 12, 18, 14, 4, 6, 16, 8, 10, 2],
};

// Bracken is a 12; everyone else a 3.
export const DEFAULT_HCP = { tate: 3, garrett: 3, bracken: 12, bronson: 3 };

const north = [4, 4, 3, 4, 5, 4, 4, 3, 5, 5, 4, 3, 4, 4, 3, 4, 5, 4];
const players = PLAYERS.map((p) => p.id);

// The pros at the 2026 Farmers Insurance Open on the same two courses: each
// round's card has their hole averages, and the South + North total goes on
// their 36-hole board (gross, but Bracken net).
import { EVENT, FIELD, HOLE_AVG } from './torrey-2027.farmers.js';
export const PROS = {
  event: EVENT, short: "Farmers '26", field: FIELD, cut: 141,
  // Bracken plays off his 12: a stroke on each of the 12 hardest holes a round.
  hcp: { bracken: 12 },
  rounds: { south: { col: 1, avg: HOLE_AVG.south }, north: { col: 2, avg: HOLE_AVG.north } },
};

export const DEFAULT_CONFIG = {
  v: 2,
  teams: [],
  draft: { captains: [], picks: [], times: [], at: 0, started: false, startedAt: 0 },
  tuePicks: { pairs: [] },
  tueDraft: { started: false, startedAt: 0, moves: [], times: [], next: [] },
  puttoffs: {},
  hcp: DEFAULT_HCP,
  holeHcp: HOLE_HANDICAPS,
  strokeRate: 2 / 3, // Bracken: 2 strokes every 3 holes
  rounds: [
    { id: 'south', tees: ['8:40 AM'], date: '2027-01-05', day: 'Tue Jan 5', course: 'Torrey Pines South', enabled: true, format: 'nines', label: 'Singles every 6', groups: [{ players, nines: ROTATION.south }] },
    { id: 'north9', tees: ['1:15 PM'], date: '2027-01-05', day: 'Tue Jan 5', course: 'Torrey Pines North (9)', enabled: true, format: 'nines', label: 'Best ball', holes: 9, groups: [{ players, nines: ROTATION.north9 }] },
    { id: 'north', tees: ['8:55 AM'], date: '2027-01-06', day: 'Wed Jan 6', course: 'Torrey Pines North', enabled: true, format: 'nines', label: 'Singles + finale', groups: [{ players, nines: ROTATION.north }] },
  ],
  pars: {
    south: parsFrom([4, 4, 3, 4, 4, 5, 4, 3, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5]), // South, 72
    north9: parsFrom(north.slice(0, 9)), // North front 9, 36
    north: parsFrom(north), // North, 72
  },
};

function parsFrom(list) {
  return Object.fromEntries(list.map((par, i) => [i + 1, par]));
}

export const ITINERARY = [
  {
    day: 'Monday', date: 'Jan 4', title: 'Travel to San Diego',
    items: [
      { icon: '✈️', time: '10:55 PM', text: 'Depart SLC (Delta DL1202)', sub: 'Arrive SAN 11:58 PM, Terminal 2' },
      { icon: '🚙', time: '12:15 AM', text: 'Pick up rental car (Alamo)', sub: 'Full-size SUV · SAN airport → hotel ~25–30 min' },
      { icon: '🏨', time: '~1:00 AM', text: 'Check in at the hotel', sub: 'Let the DoubleTree know about the late arrival' },
    ],
    stay: { name: 'DoubleTree by Hilton San Diego/Del Mar' },
  },
  {
    day: 'Tuesday', date: 'Jan 5', title: 'Torrey Pines — South & North',
    items: [
      { icon: '📍', time: '8:10 AM', text: 'Arrive at Torrey Pines / check in', sub: '11480 N Torrey Pines Rd, La Jolla · hotel → course ~10–15 min' },
      { icon: '⛳', time: '8:40 AM', text: 'South Course — 18 holes', sub: 'Singles, a new opponent every 6 holes' },
      { icon: '📍', time: '~12:45 PM', text: 'Check in for the North 9' },
      { icon: '⛳', time: '1:15 PM', text: 'North Course — 9 holes', sub: 'Best ball: 1st & 4th v 2nd & 3rd' },
      { icon: '🍽️', time: 'Evening', text: 'Dinner & relax' },
    ],
    stay: { name: 'DoubleTree by Hilton San Diego/Del Mar' },
  },
  {
    day: 'Wednesday', date: 'Jan 6', title: 'Torrey Pines — North',
    items: [
      { icon: '📍', time: '8:25 AM', text: 'Arrive at Torrey Pines / check in' },
      { icon: '⛳', time: '8:55 AM', text: 'North Course — 18 holes', sub: 'Front: championship singles · Back: the 3-2-1-0 finale' },
      { icon: '🍔', time: '~1:00 PM', text: 'Finish golf / lunch' },
      { icon: '🚙', time: '2:15–2:30 PM', text: 'Return the rental car (Alamo)', sub: 'Torrey Pines → SAN ~20–25 min' },
      { icon: '✈️', time: '5:00 PM', text: 'Depart SAN (Delta DL1210)', sub: 'Arrive SLC 8:04 PM' },
    ],
  },
];

export const FLIGHTS = [
  { route: 'SLC → SAN', when: 'Mon, Jan 4 · 10:55 PM (DL1202)' },
  { route: 'SAN → SLC', when: 'Wed, Jan 6 · 5:00 PM (DL1210)' },
];
