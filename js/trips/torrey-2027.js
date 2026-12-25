// Torrey Pines, Jan 4-6, 2027: four of us in San Diego, 45 holes. Tue: the
// South (18) in the morning and 9 on the North in the afternoon; Wed: the
// North (18). Everyone for themselves; the format is still to be decided, so
// for now every round is straight stroke play. No skins set yet.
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

export const ROTATION = {};

// Hole handicap (stroke index), 1 = hardest, from GolfPass. The North's
// handicaps differ between sources; check against the card at the course.
export const HOLE_HANDICAPS = {
  south: [5, 15, 13, 3, 11, 9, 1, 17, 7, 16, 14, 2, 6, 8, 12, 18, 4, 10],
  north9: [5, 1, 13, 3, 11, 7, 17, 15, 9], // the North's front 9 (assumed)
  north: [5, 1, 13, 3, 11, 7, 17, 15, 9, 12, 18, 14, 4, 6, 16, 8, 10, 2],
};

export const DEFAULT_HCP = Object.fromEntries(PLAYERS.map((p) => [p.id, 3]));

const north = [4, 4, 3, 4, 5, 4, 4, 3, 5, 5, 4, 3, 4, 4, 3, 4, 5, 4];
const group = [{ players: PLAYERS.map((p) => p.id) }];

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
    { id: 'south', tees: ['8:40 AM'], date: '2027-01-05', day: 'Tue Jan 5', course: 'Torrey Pines South', enabled: true, format: 'stroke', birdies: true, groups: group },
    { id: 'north9', tees: ['1:15 PM'], date: '2027-01-05', day: 'Tue Jan 5', course: 'Torrey Pines North (9)', enabled: true, format: 'stroke', birdies: true, holes: 9, groups: group },
    { id: 'north', tees: ['8:55 AM'], date: '2027-01-06', day: 'Wed Jan 6', course: 'Torrey Pines North', enabled: true, format: 'stroke', birdies: true, groups: group },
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
      { icon: '⛳', time: '8:40 AM', text: 'South Course — 18 holes' },
      { icon: '📍', time: '~12:45 PM', text: 'Check in for the North 9' },
      { icon: '⛳', time: '1:15 PM', text: 'North Course — 9 holes' },
      { icon: '🍽️', time: 'Evening', text: 'Dinner & relax' },
    ],
    stay: { name: 'DoubleTree by Hilton San Diego/Del Mar' },
  },
  {
    day: 'Wednesday', date: 'Jan 6', title: 'Torrey Pines — North',
    items: [
      { icon: '📍', time: '8:25 AM', text: 'Arrive at Torrey Pines / check in' },
      { icon: '⛳', time: '8:55 AM', text: 'North Course — 18 holes' },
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
