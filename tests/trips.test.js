import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRIPS, CURRENT_TRIP, ACTIVE_TRIP, TRIP_ID } from '../js/data.js';
import { holesOf } from '../js/scoring.js';

test('trips: unique ids, the newest is current and opens by default', () => {
  assert.equal(new Set(TRIPS.map((t) => t.ID)).size, TRIPS.length);
  // The soonest unfinished trip is current: Torrey Pines (Jan 4-6) before the Cup (Jan 15-18).
  assert.equal(CURRENT_TRIP.ID, 'torrey-2027');
  assert.equal(ACTIVE_TRIP, CURRENT_TRIP);
  assert.equal(TRIP_ID, 'torrey-2027');
  assert.ok(TRIPS.find((t) => t.ID === 'wa-id-2026').LOCKED);
});

test('trips: every round has pars and hole handicaps for each hole, on a real player list', () => {
  for (const t of TRIPS) {
    const ids = t.PLAYERS.map((p) => p.id);
    assert.ok(['cup', 'solo'].includes(t.MODE), t.ID);
    for (const r of t.DEFAULT_CONFIG.rounds) {
      const holes = holesOf(r);
      assert.equal(Object.keys(t.DEFAULT_CONFIG.pars[r.id]).length, holes.length, `${t.ID} ${r.id} pars`);
      if (holes.length === 18) assert.deepEqual([...t.HOLE_HANDICAPS[r.id]].sort((a, b) => a - b), holes, `${t.ID} ${r.id} handicaps`);
      for (const g of r.groups) for (const p of g.players || []) assert.ok(ids.includes(p), `${t.ID} ${r.id} ${p}`);
    }
  }
});

test('Pre Turkey Classic: every course is par 72', () => {
  const t = TRIPS.find((x) => x.ID === 'turkey-2026');
  for (const id of ['coral', 'sky', 'copper']) assert.equal(Object.values(t.DEFAULT_CONFIG.pars[id]).reduce((a, b) => a + b, 0), 72);
});

import { buildMatches, resolveConfig, computeStandings, computeMatch, soloTable } from '../js/scoring.js';
const turkey = TRIPS.find((x) => x.ID === 'turkey-2026');
const pairKey = (x, y) => [x, y].sort().join('|');

test('Pre Turkey Classic: first three nines, everyone partners everyone once and plays everyone once in singles', () => {
  const ms = buildMatches(resolveConfig(turkey.DEFAULT_CONFIG, {}));
  assert.equal(ms.length, 13); // Saturday's 3 Sixes matches, 3 a nine, plus the final stroke play nine
  const nines = ms.filter((m) => m.roundId !== 'coral');
  const partners = nines.filter((m) => m.type === 'bestball').flatMap((m) => m.sides.map((s) => pairKey(...s.players)));
  const singles = nines.filter((m) => m.type === 'singles').map((m) => pairKey(m.sides[0].players[0], m.sides[1].players[0]));
  assert.equal(new Set(partners).size, 6);
  assert.equal(new Set(singles).size, 6);
});

// Every player's scores for a round: par, with some holes changed.
function card(roundId, tweaks = {}) {
  const pars = turkey.DEFAULT_CONFIG.pars[roundId];
  return Object.fromEntries(Object.entries(pars).map(([h, p]) => [h, p + (tweaks[h] || 0)]));
}

test('Pre Turkey Classic: the last nine is all four stroke play, 3-2-1-0 with ties split', () => {
  const ids = turkey.PLAYERS.map((p) => p.id);
  // Front 9s and Sunday: everyone pars, so every match is halved.
  const scores = { sky: Object.fromEntries(ids.map((p) => [p, card('sky')])), copper: {} };
  // Copper Rock back 9: Tate -2, Garrett -1, Brody and Jonah even (tied for 3rd).
  const back = { tate: { 10: -1, 12: -1 }, garrett: { 13: -1 }, brody: {}, jonah: {} };
  for (const p of ids) scores.copper[p] = card('copper', back[p]);
  const r = resolveConfig(turkey.DEFAULT_CONFIG, scores);
  const fin = buildMatches(r).filter((m) => m.roundId === 'copper' && m.nine === 1);
  assert.equal(fin.length, 1);
  assert.equal(fin[0].type, 'ninestroke');
  const t = Object.fromEntries(soloTable(buildMatches(r), scores, ids).map((x) => [x.id, x]));
  // Two halved matches a nine (1 point) for three nines before the final one.
  assert.equal(t.tate.points, 3 + 3);
  assert.equal(t.garrett.points, 3 + 2);
  assert.equal(t.brody.points, 3 + 0.5);
  assert.equal(t.jonah.points, 3 + 0.5);
  // The stroke nine isn't a win or a loss.
  assert.equal(t.tate.w + t.tate.l, 0);
  assert.equal(computeStandings(r, scores).players.tate.points, 6);
  // Halfway through the nine it's live, not final.
  const part = structuredClone(scores);
  for (const p of ids) for (let h = 15; h <= 18; h++) delete part.copper[p][h];
  const live = buildMatches(resolveConfig(turkey.DEFAULT_CONFIG, part)).find((m) => m.type === 'ninestroke');
  const pt = soloTable([live], part, ids);
  assert.equal(pt.reduce((a, x) => a + x.points, 0), 0);
});

test('Pre Turkey Classic: Saturday is Sixes, a new partner and game every 6 holes', () => {
  const ids = turkey.PLAYERS.map((p) => p.id);
  const sat = (scores) => buildMatches(resolveConfig(turkey.DEFAULT_CONFIG, scores)).filter((m) => m.roundId === 'coral');
  const ms = sat({});
  assert.deepEqual(ms.map((m) => [m.game, m.holes[0], m.holes[m.holes.length - 1]]),
    [['bestball', 1, 6], ['lowhigh', 7, 12], ['aggregate', 13, 18]]);
  // Everyone partners everyone once.
  assert.equal(new Set(ms.flatMap((m) => m.sides.map((s) => pairKey(...s.players)))).size, 6);

  // Tate & Garrett v Brody & Jonah, best ball 1-6: Tate birdies 1, all else par -> 1 UP.
  // Tate & Brody v Garrett & Jonah, low / high 7-12: on 7 Tate birdies (low ball
  // point) but Brody doubles (high ball point to the other side): a halved hole.
  // On 8 Garrett and Jonah both bogey, Tate and Brody par: both points, hole won.
  // Tate & Jonah v Garrett & Brody, aggregate 13-18: Garrett birdies 13 and
  // Brody bogeys 14 -> they're +1 - 1 = even with Tate & Jonah's pars: halved.
  const tw = { tate: { 1: -1, 7: -1 }, garrett: { 8: 1, 13: -1 }, brody: { 7: 2, 14: 1 }, jonah: { 8: 1 } };
  const scores = { coral: Object.fromEntries(ids.map((p) => [p, card('coral', tw[p])])) };
  const res = sat(scores).map((m) => computeMatch(m, scores.coral));
  assert.equal(res[0].status, 'Won 1 UP');
  assert.equal(res[0].leader, 0);
  assert.equal(res[1].holes[0].winner, 'halve');
  assert.equal(res[1].holes[1].winner, 0);
  assert.equal(res[1].leader, 0);
  assert.equal(res[2].status, 'Halved');
  // Points: 1 to each partner who wins a stretch, ½ for a halve.
  const pts = Object.fromEntries(soloTable(sat(scores), scores, ids).map((x) => [x.id, x.points]));
  assert.deepEqual(pts, { tate: 2.5, garrett: 1.5, brody: 1.5, jonah: 0.5 });

  // A 12 gets 3 strokes on a 6-hole stretch.
  const withHcp = buildMatches(resolveConfig({ ...turkey.DEFAULT_CONFIG, hcp: { ...turkey.DEFAULT_HCP, jonah: 12 } }, {}));
  assert.deepEqual(withHcp.find((m) => m.roundId === 'coral' && m.game === 'bestball').strokes.jonah, [3, 4, 6]);
});

import { tripSummary } from '../js/history.js';

test('Pre Turkey Classic: the saved scores reproduce the final, Jonah with 9 points', () => {
  assert.ok(turkey.LOCKED);
  const s = tripSummary(turkey, turkey.DEFAULT_CONFIG, turkey.SNAPSHOT.scores);
  assert.ok(s.final);
  assert.deepEqual(s.champion.players, ['jonah']);
  assert.equal(s.champion.points, 9);
  assert.equal(s.players.brody.points, 7.5);
  assert.equal(s.players.brody.birdies, 5);
});

import { roundPoints, computeSkins, birdieCounts } from '../js/scoring.js';
const cup27 = TRIPS.find((x) => x.ID === 'buckle-up-2027');
// After the draft: Team 0 = tate (captain), jonah, mike, josh; Team 1 = brody, garrett, dm, jppearce.
const drafted = () => ({
  ...structuredClone(cup27.DEFAULT_CONFIG),
  teams: [{ name: 'A', players: ['tate', 'jonah', 'mike', 'josh'] }, { name: 'B', players: ['brody', 'garrett', 'dm', 'jppearce'] }],
});

test('Buckle Up Cup 2027: the roster, with JP Pearce kept apart from Buckle Up\'s JP', () => {
  assert.deepEqual(cup27.PLAYERS.map((p) => p.name), ['Tate', 'Jonah', 'Josh', 'Brody', 'Mike', 'Garrett', 'JP Pearce', 'DM']);
  assert.ok(!cup27.PLAYERS.some((p) => p.id === 'jp'));
});

test('Buckle Up Cup 2027: a team game every nine, 18 points so far, everyone partners each teammate once', () => {
  const r = resolveConfig(drafted(), {});
  const ms = buildMatches(r);
  assert.equal(ms.length, 18); // Sunday's back 9 is still TBD
  assert.equal(r.rounds.reduce((a, x) => a + (x.enabled ? roundPoints(x) : 0), 0), 18);
  assert.deepEqual(['fri', 'sat', 'sun'].map((d) => ms.filter((m) => m.roundId === d).map((m) => m.game)),
    [['bestball', 'shamble', 'bestball', 'shamble'], ['scramble', 'altbest', 'scramble', 'altbest'], ['shamble', 'shamble']]);
  const pairs = ms.filter((m) => m.roundId !== 'mon' && m.nine === 0).flatMap((m) => m.sides.map((s) => pairKey(...s.players)));
  assert.equal(new Set(pairs).size, 12); // 6 pairs per team, all different
  // Monday singles: opponents swap at the turn.
  const mon = ms.filter((m) => m.roundId === 'mon' && m.group === 0).map((m) => `${m.sides[0].players[0]} v ${m.sides[1].players[0]}`);
  assert.deepEqual(mon, ['tate v brody', 'jonah v garrett', 'tate v garrett', 'jonah v brody']);
});

test('Buckle Up Cup 2027: a scramble pair scores once, and those holes stay out of skins and birdies', () => {
  const cfg = drafted();
  const r = resolveConfig(cfg, {});
  const sat = buildMatches(r).find((m) => m.roundId === 'sat' && m.game === 'scramble' && m.group === 0);
  const [a, b] = sat.sides.map((s) => s.players);
  const pars = cup27.DEFAULT_CONFIG.pars.sat;
  const sc = { sat: {} };
  // Pair a birdies hole 1 (same score on both partners, as the app enters it); otherwise par.
  for (const p of [...a, ...b]) sc.sat[p] = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => [h, pars[h] - (a.includes(p) && h === 1 ? 1 : 0)]));
  const res = computeMatch(sat, sc.sat);
  assert.equal(res.status, 'Won 1 UP');
  assert.equal(res.leader, 0);
  assert.deepEqual(sat.strokes, {});
  const ids = cup27.PLAYERS.map((p) => p.id);
  assert.ok(computeSkins(r, sc, ids).holes.every((h) => h.roundId !== 'sat' || h.hole > 9));
  assert.equal(birdieCounts(r, sc, ids)[a[0]].birdies, 0);
});

import { scorePicks, americanOdds, oddsBoard, allTime } from '../js/history.js';

test('Picks contest: 1 per captain, 1 for a Cup winner, 2 for MVP and birdie leader; ties all count', () => {
  const picks = {
    tate: { captains: ['tate', 'jonah'], champ: 'josh', mvp: 'tate', birdies: 'mike', at: 1 },
    dm: { captains: ['brody', 'dm'], champ: 'brody', mvp: 'brody', birdies: 'garrett', at: 1 },
  };
  // Only the captains known yet.
  let s = Object.fromEntries(scorePicks(picks, { captains: ['tate', 'brody'], champ: null, mvp: null, birdies: null }).map((x) => [x.id, x]));
  assert.equal(s.tate.pts, 1);
  assert.equal(s.dm.pts, 1);
  assert.equal(s.tate.decided, 2);
  // Final: Team Tate wins, Tate MVP, Mike and Garrett tied on birdies.
  s = Object.fromEntries(scorePicks(picks, {
    captains: ['tate', 'brody'], champ: ['tate', 'jonah', 'josh', 'mike'], mvp: ['tate'], birdies: ['mike', 'garrett'],
  }).map((x) => [x.id, x]));
  assert.equal(s.tate.pts, 1 + 1 + 2 + 2);
  assert.equal(s.dm.pts, 1 + 0 + 0 + 2);
  assert.equal(s.tate.decided, 7); // 2 captains + 1 + 2 + 2
});

test('Sportsbook: American odds, favorites minus; players with no rounds get the house line', () => {
  assert.equal(americanOdds(0.5), -100);
  assert.equal(americanOdds(0.2), 400);
  assert.equal(americanOdds(0.75), -300);
  const book = allTime([]);
  book.players.a = { avg: 75, w: 5, l: 1, h: 0, birdies: 10, rounds: [{ played: 90 }], titles: [] };
  book.players.b = { avg: 85, w: 1, l: 5, h: 0, birdies: 2, rounds: [{ played: 90 }], titles: [] };
  const o = oddsBoard(book, ['a', 'b', 'new']);
  for (const m of ['medalist', 'mvp', 'birdies']) {
    assert.equal(o[m][0].id, 'a');
    assert.equal(o[m].find((r) => r.id === 'new').known, false);
  }
});

test('Sportsbook: the house sets lines for new players (top, middle, bottom)', () => {
  const book = allTime([]);
  book.players.a = { avg: 76, w: 5, l: 1, h: 0, birdies: 10, rounds: [{ played: 90 }], titles: [] };
  book.players.b = { avg: 80, w: 3, l: 3, h: 0, birdies: 6, rounds: [{ played: 90 }], titles: [] };
  book.players.c = { avg: 84, w: 1, l: 5, h: 0, birdies: 2, rounds: [{ played: 90 }], titles: [] };
  const o = oddsBoard(book, ['a', 'b', 'c', 'mike', 'jp', 'dm'], undefined, { mike: 'top', jp: 'middle', dm: 'bottom' });
  for (const m of ['medalist', 'mvp', 'birdies']) {
    const order = o[m].map((r) => r.id);
    assert.equal(order[0], 'mike');
    assert.equal(order[order.length - 1], 'dm');
    assert.ok(Math.abs(order.indexOf('jp') - order.indexOf('b')) <= 1);
  }
  assert.ok(cup27.ODDS_SEEDS.mike === 'top' && cup27.ODDS_SEEDS.dm === 'bottom');
});

test('Sportsbook: a market\'s first spots can be set by hand (MVP: Jonah, then Mike)', () => {
  const D = TRIPS.find((x) => x.ID === 'buckle-up-2027');
  const book = allTime([]);
  book.players.tate = { avg: 76, w: 9, l: 1, h: 0, birdies: 10, rounds: [{ played: 90 }], titles: [] };
  book.players.jonah = { avg: 80, w: 3, l: 3, h: 0, birdies: 6, rounds: [{ played: 90 }], titles: [] };
  const o = oddsBoard(book, ['tate', 'jonah', 'mike', 'dm'], undefined, D.ODDS_SEEDS, D.ODDS_TOP);
  assert.deepEqual(o.mvp.slice(0, 3).map((r) => r.id), ['jonah', 'mike', 'tate']);
  assert.equal(o.medalist[0].id, 'mike');
});

test('Torrey Pines: South 72, North 9 (36), North 72; the Cup is still set up for after', () => {
  const t = TRIPS.find((x) => x.ID === 'torrey-2027');
  const sum = (id) => Object.values(t.DEFAULT_CONFIG.pars[id]).reduce((a, b) => a + b, 0);
  assert.deepEqual([sum('south'), sum('north9'), sum('north')], [72, 36, 72]);
  assert.deepEqual(t.PLAYERS.map((p) => p.name), ['Tate', 'Garrett', 'Bracken', 'Bronson']);
  assert.ok(!TRIPS.find((x) => x.ID === 'buckle-up-2027').LOCKED);
});

test('Torrey Pines: singles every 6, seeded best ball and singles, 3-2-1-0 finale, low net round points; Bracken as a 12', () => {
  const t = TRIPS.find((x) => x.ID === 'torrey-2027');
  const ids = t.PLAYERS.map((p) => p.id);
  const pars = t.DEFAULT_CONFIG.pars;
  const card = (rid, tw = {}) => Object.fromEntries(Object.entries(pars[rid]).map(([h, p]) => [h, p + (tw[h] || 0)]));
  let ms = buildMatches(resolveConfig(t.DEFAULT_CONFIG, {}));
  // Before any scores: 6 South singles + 3 low-round points + the finale; the seeded nines wait.
  assert.equal(ms.length, 10);
  const south = ms.filter((m) => m.roundId === 'south' && m.type === 'singles');
  assert.equal(new Set(south.map((m) => [m.sides[0].players[0], m.sides[1].players[0]].sort().join('|'))).size, 6);
  assert.deepEqual(south[0].strokes.bracken, [1, 4, 6]); // 3 on the hardest of holes 1-6
  assert.equal(ms.find((m) => m.roundId === 'south' && m.bonus).strokes.bracken.length, 9);

  // Tate birdies everything; Garrett pars; Bronson bogeys a hole a six; Bracken bogeys everything (net par-ish).
  const tw = { tate: Object.fromEntries([...Array(18)].map((_, i) => [i + 1, -1])), garrett: {}, bronson: { 2: 1, 8: 1, 14: 1 },
    bracken: Object.fromEntries([...Array(18)].map((_, i) => [i + 1, 1])) };
  const scores = { south: Object.fromEntries(ids.map((p) => [p, card('south', tw[p])])) };
  let r = resolveConfig(t.DEFAULT_CONFIG, scores);
  const n9 = r.rounds.find((x) => x.id === 'north9').groups[0].nines[0];
  const order = soloTable(buildMatches(r).filter((m) => m.roundId === 'south'), scores, ids).map((x) => x.id);
  assert.equal(order[0], 'tate');
  assert.deepEqual(n9.a, [order[0], order[3]]);
  assert.deepEqual(n9.b, [order[1], order[2]]);
  assert.equal(buildMatches(r).find((m) => m.roundId === 'north9' && m.type === 'bestball').strokes.bracken.length, 5); // 5 on a nine
  // Wednesday's front waits for the North 9, then it's 1v2 and 3v4 for 2 points.
  assert.ok(r.rounds.find((x) => x.id === 'north').groups[0].nines[0].pending);
  scores.north9 = Object.fromEntries(ids.map((p) => [p, card('north9', tw[p])]));
  r = resolveConfig(t.DEFAULT_CONFIG, scores);
  const wed = r.rounds.find((x) => x.id === 'north').groups[0].nines[0];
  assert.equal(wed.weight, 2);
  assert.equal(wed.singles.length, 2);
  // 12 points max: 3 + 1, 1 + 1, 2 + 3 + 1.
  const max = r.rounds.reduce((a, x) => a + x.groups[0].nines.reduce((s, n) => s + (n.stroke ? n.places[0] : n.a ? 1 : (n.weight || 1)), 0), 0);
  assert.equal(max, 12);
});
