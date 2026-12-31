import { createStore, withDefaults, MAX_VIDEO_MB } from './store.js';
import { tripSummary, allTime, headToHead as careerH2H, oddsBoard, scorePicks } from './history.js';
import {
  PLAYERS, TEAM_COLORS, TRIP, ITINERARY, FLIGHTS, HOLE_HANDICAPS, TRIPS, CURRENT_TRIP, ACTIVE_TRIP, IS_CURRENT_TRIP,
  TRIP_MODE, TRIP_FEED, TRIP_PRIZES, UI_KEY, SEEN_KEY, tripHref,
} from './data.js';
import {
  buildMatches, computeMatch, computeStandings, birdieCounts, parFor, scoreMark, rankTeams, resolveConfig,
  TIEBREAKERS, puttoffKey, holesOf, halvesOf, groupRoster, roundPoints, ESCALATING_BACK_POINTS, TEAMSTROKE_POINTS,
  BIRDIE_POINTS, ACE_POINTS, bonusPoints, STROKES_PER_NINE, TEAMSTROKE_STROKES, HCP_BUCKETS, isTeamMatch, netScore,
  matchStreak, birdieStreak, highlights, longestBirdieRun, longestMatchRun, roundTotals,
  captainRound, draftState, computeSkins, settleUp, tueDraftState, hardestHoles, isScore, soloTable, GAME_LABELS, pendingStrokes,
} from './scoring.js';
import { SCOUTING, HIGHLIGHTS, DRAFT_THEME } from './draftkit.js';

// Everyone for themselves (no teams, draft or Cup): the board ranks players instead.
const SOLO = TRIP_MODE === 'solo';
// Setup only shows on phones where the organizer picked his own name.
const ORGANIZER = 'tate';
const PLAYER_IDS = PLAYERS.map((p) => p.id);
const SKIN_STAKE = 5;
// Shown at the bottom of the Trip tab, to check a phone has the latest version.
const APP_VERSION = 'Dec 31 · Torrey best ball';
const app = document.getElementById('app');

let store;
let view; // store.config with each round's matchups filled in (or marked pending)
let draft; // Friday's captains and the draft, from draftState()
let pickedSlot = null; // Setup: first player tapped in a swap
const drafts = {}; // unsent text in the composer and comment boxes, by field
let pendingMedia = []; // photos/videos picked for the next post: { file, url, type }
let posting = null; // { done, total, frac } while a post uploads
let renderQueued = false;
let advanceTimer = null; // moves to the next hole once everyone in the group has a score
const ui = loadUI();

// ---------- helpers ----------

function loadUI() {
  try {
    return { tab: 'board', hole: 1, ...JSON.parse(localStorage.getItem(UI_KEY)) };
  } catch {
    return { tab: 'board', hole: 1 };
  }
}
function saveUI() {
  try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch {}
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Spectators are stored as "g:<name>"; they can post but not enter scores.
const GUEST = 'g:';
const playerName = (id) => (id?.startsWith(GUEST) ? id.slice(GUEST.length) : PLAYERS.find((p) => p.id === id)?.name ?? id);
// A locked (finished) trip is view-only for everyone: no scoring, posting or setup.
const locked = () => !!store?.locked;
const isPlayer = () => !locked() && PLAYERS.some((p) => p.id === ui.me);
const isAdmin = () => !locked() && ui.me === ORGANIZER;
const WRITE_ACTIONS = new Set(['set-score', 'post', 'react', 'comment', 'del-post', 'unpick', 'draft-pick', 'draft-start', 'draft-stop',
  'draft-undo', 'draft-reset', 'tue-start', 'tue-reset', 'captain-set', 'captain-auto', 'puttoff', 'puttoff-reset', 'cap-puttoff',
  'cap-puttoff-reset', 'team-color', 'cross', 'hcp-toggle', 'pick-player']);
const teamOf = (config, pid) => (config.teams || []).findIndex((t) => t.players.includes(pid));
// Each team's color is the captain's pick; grey for anyone before the draft.
const teamColor = (idx) => (idx >= 0 ? (view || store?.config)?.teams?.[idx]?.color || TEAM_COLORS[idx % TEAM_COLORS.length] : '#8a938a');
const teamName = (config, idx) => config.teams?.[idx]?.name || `Team ${idx + 1}`;
const captainOf = (config, idx) => config.teams?.[idx]?.players[0];
// Points with a ½ glyph, like a Cup scoreboard: 7.5 -> 7½.
const fmtHalf = (n) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ''}½`);
// Player points can be quarters (Quicksands points are split four ways).
const fmtQuarter = (n) => {
  const whole = Math.floor(n + 1e-9);
  const frac = { 25: '¼', 50: '½', 75: '¾' }[Math.round((n - whole) * 100)] || '';
  return `${whole || (frac ? '' : '0')}${frac}`;
};
const fmtPts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
const fmtToPar = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));
const dollars = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(2));
const fmtMoney = (n) => (n === 0 ? '$0' : n > 0 ? `+$${dollars(n)}` : `−$${dollars(-n)}`);
const sideLabel = (side) => (side.players.length > 2 ? teamName(view, side.team) : side.players.map(playerName).join(' & '));
const dayName = (r) => esc(r.day.split(' ')[0]);
const todayStr = () => new Date().toLocaleDateString('en-CA');

// A score with its scorecard mark: circle, double circle, square, double square.
function marked(score, par) {
  if (!score) return '';
  return `<span class="mk ${scoreMark(score, par)}">${score}</span>`;
}

// Highest score allowed on a hole: triple bogey.
const MAX_OVER_PAR = 3;
const SCORE_NAMES = { '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double', 3: 'Triple' };
// Buttons on the score screen: an ace on par 3s and par 4s (some are
// drivable), otherwise eagle, up to the max.
const scoreChoices = (par) => {
  const list = [];
  for (let n = par <= 4 ? 1 : par - 2; n <= par + MAX_OVER_PAR; n++) list.push(n);
  return list;
};
const scoreName = (n, par) => (n === 1 ? 'Ace' : SCORE_NAMES[n - par] || '');

// Who's a 3 and who's a 12, for the Format panel.
function hcpList(config) {
  return HCP_BUCKETS.map((b) => `${b}s: ${esc(PLAYERS.filter((p) => (config.hcp?.[p.id] ?? HCP_BUCKETS[0]) === b).map((p) => p.name).join(', ') || 'nobody')}`).join(' · ');
}

// Handicap stroke holes for a player in a match, marked with a dot.
const strokeDot = '<span class="stk" title="Handicap stroke">●</span>';

const LEGEND = `<div class="legend">
  <span><span class="mk eagle">3</span> Eagle+</span>
  <span><span class="mk birdie">3</span> Birdie</span>
  <span><span class="mk bogey">5</span> Bogey</span>
  <span><span class="mk double">6</span> Double+</span>
</div>`;

function enabledRounds(config) {
  return config.rounds.filter((r) => r.enabled);
}

// Everyone in a tee group, with their team (-1 before the draft).
function groupPlayers(config, group) {
  return groupRoster(group).map((p) => ({ id: p.id, team: p.team >= 0 ? p.team : teamOf(config, p.id) }));
}
const inGroup = (config, group, pid) => groupPlayers(config, group).some((p) => p.id === pid);

// Done when every match is final (or, for Friday, everyone has every hole in).
function roundComplete(config, r) {
  if (r.pending) return false;
  if (r.format === 'stroke') {
    const ids = r.groups.flatMap((g) => g.players);
    return ids.every((p) => holesOf(r).every((h) => store.scores[r.id]?.[p]?.[h]));
  }
  const matches = buildMatches({ ...config, rounds: [r] });
  return matches.length > 0 && matches.every((m) => computeMatch(m, store.scores[r.id]).done);
}

// Today's round during the trip (the first one still going on a two-round
// day), otherwise the first round still in play.
function defaultRoundId(config) {
  const rounds = enabledRounds(config);
  if (!rounds.length) return null;
  const todays = rounds.filter((r) => r.date === todayStr());
  if (todays.length) return (todays.find((r) => !roundComplete(config, r)) || todays[todays.length - 1]).id;
  const open = rounds.find((r) => !roundComplete(config, r));
  return (open || rounds[rounds.length - 1]).id;
}

function currentRound() {
  const rounds = enabledRounds(view);
  let round = rounds.find((r) => r.id === ui.roundId);
  if (!round) {
    ui.roundId = defaultRoundId(view);
    round = rounds.find((r) => r.id === ui.roundId);
  }
  return round;
}

function groupLabel(config, group) {
  return groupPlayers(config, group).map((p) => esc(playerName(p.id))).join(' · ');
}

function groupTitle(round, gi) {
  return `Group ${gi + 1}${round.tees?.[gi] ? ` · ${esc(round.tees[gi])}` : ''}`;
}

const FORMAT_LABELS = { stroke: SOLO ? 'Stroke play' : 'Captain Round', match: 'Match play', teamstroke: 'Team stroke play', escalating: 'Escalating singles', nines: 'Best ball + singles' };

// A round's format by name: Sixes and 18-hole stroke play are kinds of `nines`.
function formatLabel(round) {
  if (round.label) return round.label;
  const first = round.groups?.[0]?.nines?.[0];
  if (round.format === 'nines' && first?.from) return 'Sixes';
  if (round.format === 'nines' && first?.full) return 'Stroke play';
  if (round.format === 'games') return [...new Set(round.games)].map((g) => GAME_LABELS[g]).join(' / ');
  return FORMAT_LABELS[round.format] || '';
}

// Shown in place of a round's matches until its matchups are set.
function pendingNote(config, round) {
  if (round.waitingOn === 'draft') {
    return `<div class="card tbd">
      <div class="tbd-title">Teams TBD</div>
      <p>Set by Friday's draft. The two low scores at Indian Canyon are the captains and pick the teams.</p>
    </div>`;
  }
  if (round.needsPicks) return tuePicksCard(config, round);
  if (round.needsPuttoff) {
    return `<div class="card tbd">
      <div class="tbd-title">Putt-off needed</div>
      <p>The teams are dead even after every tiebreaker. The putt-off decides who picks ${dayName(round)}'s matchups (see the Leaderboard).</p>
    </div>`;
  }
  const now = round.leaderNow != null ? `<p class="muted">If it ended now: ${esc(teamName(config, round.leaderNow))} would pick.</p>` : '';
  return `<div class="card tbd">
    <div class="tbd-title">${dayName(round)} matchups TBD</div>
    <p>Once every match through Monday is final, the captains set the front 9 singles matchups Monday night, Presidents Cup style
      (the team in first puts a player out first). Front 9 matches are worth 1, then opponents swap for the back 9, also worth ${ESCALATING_BACK_POINTS}.</p>
    ${now}
  </div>`;
}

// ---------- shared components ----------

// Short day name, with AM/PM on a two-round day.
function roundDay(r) {
  const same = enabledRounds(view).filter((x) => x.date === r.date);
  return same.length > 1 ? `${dayName(r)} ${same.indexOf(r) === 0 ? 'AM' : 'PM'}` : dayName(r);
}

function roundChips(activeId) {
  return `<div class="chips" role="tablist">${enabledRounds(view).map((r) => `
    <button class="chip ${r.id === activeId ? 'on' : ''}" data-action="round" data-id="${r.id}">
      <span>${roundDay(r)}</span><small>${esc(r.course)}</small>
    </button>`).join('')}</div>`;
}

function teamDot(idx) {
  return `<span class="dot" style="background:${teamColor(idx)}"></span>`;
}

const matchKind = (match) => match.label || (match.type === 'bestball' ? 'Best Ball · Front 9' : 'Singles · Back 9');

function matchCard(match, res, { compact = false } = {}) {
  const label = matchKind(match);
  const thru = res.played === 0 ? '' : res.done ? 'Final' : `Thru ${res.played}`;
  // 🔥 for winning 2+ holes in a row, 🥶 for the side on the wrong end of it.
  const streak = !res.done ? matchStreak(res) : null;
  const row = (side, si) => {
    const lead = res.leader === si;
    const badge = streak?.n >= 2
      ? (streak.side === si ? `<span class="streak hot" title="Won ${streak.n} holes in a row">🔥${streak.n}</span>`
        : '<span class="streak cold" title="Lost the last holes">🥶</span>') : '';
    const pts = res.points ? `<span class="pts">${fmtPts(res.points[si])} pt</span>` : '';
    let tag = '';
    if (lead) tag = `<span class="tag ${res.done ? 'win' : 'up'}">${esc(res.status)}</span>`;
    return `<div class="side ${lead ? 'lead' : ''} ${res.done && res.leader !== null && !lead ? 'lost' : ''}">
      ${teamDot(side.team)}
      <span class="who">${esc(sideLabel(side))}${badge}</span>
      ${tag}${pts}
    </div>`;
  };
  const center = res.leader === null && res.played > 0
    ? `<div class="as ${res.done ? 'win' : ''}">${esc(res.status)}</div>` : '';
  return `<article class="match ${compact ? 'compact' : ''} ${res.done ? 'done' : res.played ? 'live' : ''}">
    <header><span>${label}</span><span class="thru">${thru}</span></header>
    ${row(match.sides[0], 0)}${center}${row(match.sides[1], 1)}
  </article>`;
}

// True once every match of every counting round is final.
function tripFinal(config, scores) {
  const rounds = enabledRounds(config);
  if (SOLO) return rounds.length > 0 && rounds.every((r) => roundComplete(config, r));
  const matches = buildMatches(config);
  return matches.length > 0 && !rounds.some((r) => r.pending)
    && matches.every((m) => computeMatch(m, scores[m.roundId]).done);
}

// ---------- Tiebreakers ----------

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

function fmtTieValue(key, v) {
  if (key === 'wins') return `${v} won`;
  if (key === 'margin') return v > 0 ? `+${v}` : String(v);
  if (key === 'strokes') return `${v} strokes`;
  if (key === 'puttoff') return v ? ORDINALS[v - 1] : '–';
  return String(v);
}

// Step-by-step breakdown of each tie, down the tiebreaker list until it's
// settled, with putt-off buttons if it comes to that.
// With two teams a putt-off always matters: it decides who picks Tuesday's
// matchups, or who wins the Cup.
function puttoffMatters(ranked, teams) {
  return teams.length > 1;
}

function tiePanel(config, title, sub, ties, stage, ranked) {
  const name = (idx) => esc(config.teams[idx].name);
  const names = (idxs) => idxs.map(name).join(' & ');
  const puttoffUndo = (key) => `<button class="link" data-action="puttoff-reset" data-stage="${stage}" data-key="${key}">Undo putt-off</button>`;

  const stepHtml = (step, tie) => {
    const order = step.outcome.flat();
    const result = step.outcome.length === 1 ? 'Still tied → next tiebreaker'
      : step.outcome.every((g) => g.length === 1)
        ? (order.length === 2 ? `✓ ${name(order[0])} wins` : `✓ Order: ${order.map(name).join(', ')}`)
        : `✓ ${step.outcome.map((g) => (g.length > 1 ? `${names(g)} still tied` : name(g[0]))).join(' › ')}`;
    const undo = step.key === 'puttoff' ? puttoffUndo(puttoffKey(order)) : '';
    // A putt-off still in progress is shown once, in its own card below.
    if (step.key === 'puttoff' && tie.pending?.some((p) => p.key === puttoffKey(order))) return '';
    return `<div class="tie-step">
      <div class="step-label">${step.n}. ${esc(step.label)}</div>
      <div class="step-vals">${order.map((idx) => `
        <span>${teamDot(idx)}${name(idx)} <b>${fmtTieValue(step.key, step.values[idx])}</b></span>`).join('')}</div>
      <div class="step-result ${step.outcome.length === 1 ? 'still' : ''}">${result} ${undo}</div>
    </div>`;
  };

  const pendingHtml = (p) => {
    const left = p.teams.filter((t) => !p.done.includes(t));
    const sofar = p.done.length
      ? `<p>So far: ${p.done.map((t, i) => `<b>${ORDINALS[i]}</b> ${name(t)}`).join(', ')}</p>` : '';
    if (!puttoffMatters(ranked, left)) {
      return `<div class="tie-step">
        <div class="step-label">${TIEBREAKERS.length}. Putt-off</div>
        ${sofar}
        <p class="muted">${names(left)} stay tied. No putt-off needed.</p>
        ${p.done.length ? puttoffUndo(p.key) : ''}
      </div>`;
    }
    return `<div class="tie-step puttoff">
      <div class="step-label">${TIEBREAKERS.length}. Putt-off ⛳</div>
      ${sofar}
      <p>${names(left)} are still dead even. Head to the putting green!</p>
      ${isPlayer() ? `<p class="muted">Tap the winner${left.length > 2 ? ', then the next finisher, and so on' : ''}:</p>
      <div class="puttoff-btns">${left.map((t) => `
        <button data-action="puttoff" data-stage="${stage}" data-key="${p.key}" data-team="${t}">${teamDot(t)}${name(t)}</button>`).join('')}</div>`
        : '<p class="muted">A player records the winner here.</p>'}
      ${p.done.length ? puttoffUndo(p.key) : ''}
    </div>`;
  };

  return `<div class="card tie-panel">
    <div class="tie-head">⚖️ Tiebreaker · ${title}</div>
    <p class="muted">${sub}</p>
    ${ties.map((tie) => `
      <div class="tie">
        <div class="tie-title">Tied on ${fmtPts(tie.points)} pts: ${names(tie.teams)}</div>
        ${tie.steps.map((st) => stepHtml(st, tie)).join('')}
        ${(tie.pending || []).map(pendingHtml).join('')}
      </div>`).join('')}
  </div>`;
}

// How the tournament works, for the Format dropdown on the Leaderboard.
// What each team game is, for the Format panel.
const GAME_HELP = {
  bestball: 'everyone plays their own ball; the lower score on each side counts.',
  shamble: 'pick the best drive, then everyone plays their own ball in; the lower score counts.',
  altbest: 'both partners tee off and alternate shots on both balls, so you play every shot of the hole; the lower of your two balls counts. Enter each ball under whoever teed it off.',
  scramble: '2 v 2, each pair plays one ball: both hit, pick the best, both hit from there. One score for the pair.',
  lowhigh: '2 points a hole: one for the better low score, one for the better high score. Win more of them to win the hole.',
  aggregate: 'both partners\' scores are added together.',
  singles: '1 v 1 match play.',
  tbd: 'still to be decided. No points until it is.',
};

const gameWord = (g) => (g === 'tbd' ? 'TBD' : GAME_LABELS[g].toLowerCase());

function gamesFormatInfo(config) {
  const rounds = enabledRounds(config);
  const total = rounds.reduce((a, r) => a + roundPoints(r), 0);
  const capt = rounds.find((r) => r.format === 'stroke');
  const games = [...new Set(rounds.filter((r) => r.format === 'games').flatMap((r) => r.games))];
  return `<div class="info-panel">
    ${capt ? `<p><b>${dayName(capt)} · Captain Round.</b> ${holesOf(capt).length} holes of stroke play at ${esc(capt.course)}, no points.
      The two low scores are the captains and draft the two teams of 4 right here: low score picks first, then they alternate.</p>` : ''}
    <p><b>Then every nine is a team game.</b> Two groups of 4, two players from each team in each group, and you partner each teammate once.</p>
    <ul>${rounds.filter((r) => r.format === 'games').map((r) => `<li><b>${dayName(r)} · ${esc(r.course)}:</b>
      front ${gameWord(r.games[0])}, back ${gameWord(r.games[1])}${r.swapBack ? ' (opponents swap at the turn)' : ''}.</li>`).join('')}</ul>
    <ul>${games.map((g) => `<li><b>${GAME_LABELS[g]}:</b> ${GAME_HELP[g] || ''}</li>`).join('')}</ul>
    <p><b>Points:</b> win = 1, halve = ½. A 2 v 2 nine is a point per group; a singles nine a point per match. ${total} points in all, so ${fmtHalf(total / 2 + 0.5)} wins the Cup.</p>
  </div>`;
}

function formatInfo(config) {
  if (enabledRounds(config).some((r) => r.format === 'games')) return gamesFormatInfo(config);
  const total = enabledRounds(config).reduce((a, r) => a + roundPoints(r), 0) + bonusPoints(config, store.scores);
  return `<div class="info-panel">
    <p><b>Friday · Captain Round.</b> Stroke play at Indian Canyon, no points or skins. The two low scores are the captains
      (tie: lower back 9, then a putt-off). They draft the two teams of 4 right here: low score picks first, then they alternate.</p>
    <p><b>Sat · Sun · Mon · Match play.</b> Two groups of 4, with two players from each team in each group.</p>
    <ul>
      <li><b>Front 9: Best ball.</b> 2 v 2. Everyone plays their own ball; the lower score on each side counts.</li>
      <li><b>Back 9: Singles.</b> 1 v 1 against a player from the other team.</li>
    </ul>
    <p>Partners rotate so you play with each teammate once and face three different opponents. 6 points a day.</p>
    <p><b>Mon AM · Quicksands.</b> Team stroke play over 14 par 3s. All four net scores on each team count; the lower team total wins
      ${TEAMSTROKE_POINTS} points (tie = 1 each). Plus ${BIRDIE_POINTS} point for the team with the most birdies (eagles count, gross; tie = ½ each),
      and a bonus ${ACE_POINTS} point for the team for every hole in one.</p>
    <p><b>Tuesday · Singles.</b> Monday night the captains set the front 9 matchups in turn: one puts a player out, the other picks who plays him.
      The team in first puts out first, so the trailing team answers twice; match 4 is whoever's left. On the back 9 you play the other guy
      in your group. 1 point a nine, ${roundPoints({ format: 'escalating' })} points.</p>
    <p><b>Points:</b> Win = 1 · Tie = ½ · Loss = 0. ${total} points in all, so ${fmtHalf(total / 2 + 0.5)} wins the Cup.
      Level at the end goes to the tiebreakers: there's no shared Cup.</p>
    <p><b>Handicaps:</b> everyone plays as a 3 or a 12 (${hcpList(config)}). In the Sat–Mon and Tuesday matches, a 12 gets
      ${STROKES_PER_NINE} strokes a nine against a 3, one on each of the ${STROKES_PER_NINE} hardest holes of that nine (● on the score screen).
      Best ball strokes go off the lowest player in the group. 3 v 3 or 12 v 12: no strokes. At Quicksands each 12 takes
      ${TEAMSTROKE_STROKES} off his total. Friday, skins and birdies are gross. Enter your real score; the app does the math.</p>
    <p><b>Max score:</b> triple bogey (par + 3) on every hole.</p>
    <p><b>Reading a match:</b> <i>2 UP thru 6</i> = leading by 2 holes after 6. <i>A/S</i> = all square. <i>Dormie</i> = up by
      exactly the holes left. <i>Won 3&2</i> = 3 up with 2 to play.</p>
    <p><b>Skins:</b> every par 3 at the four main courses plus every hole at Quicksands, all 8 players. The outright low score
      wins $${SKIN_STAKE} from each of the other 7; any tie and nobody wins it. Nothing carries over.</p>
  </div>`;
}

// Quicksands: team-vs-team cards, one for net score to par and one for
// the birdie point.
function strokeCard(config, match, res) {
  if (match.type === 'teamaces') return aceCard(config, match, res);
  const birdies = match.type === 'teambirdies';
  const side = (si) => {
    const s = res.sides[si];
    const t = match.sides[si].team;
    const lead = res.leader === si;
    const lost = res.done && res.leader !== null && !lead;
    const off = s.strokes - (s.net ?? s.strokes); // handicap strokes taken so far
    const shown = birdies ? `<div class="bc-names">${s.birdies} 🐦</div><div class="bc-sub">birdie${s.birdies === 1 ? '' : 's'}</div>`
      : `<div class="bc-names">${fmtToPar(s.toPar)} net</div><div class="bc-sub">${s.strokes} gross${off ? ` · −${off} hcp` : ''}</div>`;
    return `<div class="bc-side ${si ? 'b' : 'a'} ${lead ? 'lead' : 'trail'} ${lost ? 'lost' : ''}" style="--c:${teamColor(t)}">
      <div class="bc-team">${esc(teamName(config, t))}</div>
      ${s.entered ? shown
        : !birdies && off ? `<div class="bc-names">${fmtToPar(s.toPar)} net</div><div class="bc-sub">−${off} hcp · not started</div>`
          : `<div class="bc-names">${match.sides[si].players.map((p) => esc(playerName(p))).join(' / ')}</div>`}
    </div>`;
  };
  let status;
  if (!res.projected && !birdies && res.leader !== null) {
    // Quicksands before anyone tees off: the 12s' strokes are already in.
    status = `<div class="bc-status up ${res.leader === 0 ? 'left' : 'right'}" style="--c:${teamColor(match.sides[res.leader].team)}">
      <div class="big">${res.up}</div><div class="small">stroke head start</div></div>`;
  } else if (!res.projected) {
    status = '<div class="bc-status"><div class="big">–</div><div class="small">Not started</div></div>';
  } else if (res.done) {
    const big = res.leader === null ? 'Tied' : birdies ? esc(res.status) : `By ${res.up}`;
    status = `<div class="bc-status final"><div class="big ${res.leader === null ? 'sm' : ''}">${big}</div><div class="small">Final</div></div>`;
  } else if (res.leader === null) {
    status = `<div class="bc-status"><div class="big">${birdies ? 'Even' : 'A/S'}</div><div class="small">Thru ${res.played}</div></div>`;
  } else {
    status = `<div class="bc-status up ${res.leader === 0 ? 'left' : 'right'}" style="--c:${teamColor(match.sides[res.leader].team)}">
      <div class="big">${birdies ? esc(res.status) : res.up}</div><div class="small">${birdies ? 'birdies' : `stroke${res.up === 1 ? '' : 's'} up`}</div></div>`;
  }
  return `<article class="bc-match">
    <div class="bc-kind"><span>${esc(match.label)}</span><span>${res.done ? 'Final' : res.projected ? `All thru ${res.played}` : ''}</span></div>
    <div class="bc-bar">${side(0)}${status}${side(1)}</div>
  </article>`;
}

// Quicksands hole-in-one points: only shows once someone has made one.
function aceCard(config, match, res) {
  if (!res.played) return '';
  const side = (si) => {
    const t = match.sides[si].team;
    const n = res.sides[si].aces;
    return `<div class="bc-side ${si ? 'b' : 'a'} ${n ? 'lead' : 'trail'}" style="--c:${teamColor(t)}">
      <div class="bc-team">${esc(teamName(config, t))}</div>
      <div class="bc-names">${n} ⛳</div><div class="bc-sub">+${fmtHalf(res.points[si])} pt${res.points[si] === 1 ? '' : 's'}</div></div>`;
  };
  return `<article class="bc-match">
    <div class="bc-kind"><span>${esc(match.label)}</span><span>Bonus</span></div>
    <div class="bc-bar">${side(0)}<div class="bc-status final"><div class="big">${esc(res.status)}</div><div class="small">aces</div></div>${side(1)}</div>
  </article>`;
}

// TV-broadcast style match bar for the Leaderboard: the leading side lights
// up in its team color, the middle box shows the score, and a hole-by-hole
// strip above shows who won each hole.
function broadcastCard(config, match, res) {
  if (isTeamMatch(match)) return strokeCard(config, match, res);
  if (match.type === 'ninestroke') return nineStrokeCard(config, match, res);
  const color = (si) => teamColor(match.sides[si].team);
  const kind = matchKind(match);
  const streak = !res.done ? matchStreak(res) : null;
  const side = (si) => {
    const s = match.sides[si];
    const lead = res.leader === si;
    const lost = res.done && res.leader !== null && !lead;
    const badge = streak?.n >= 2 ? (streak.side === si ? ` <span class="bc-streak">🔥${streak.n}</span>` : ' <span class="bc-streak">🥶</span>') : '';
    return `<div class="bc-side ${si ? 'b' : 'a'} ${lead ? 'lead' : 'trail'} ${lost ? 'lost' : ''}" style="--c:${color(si)}">
      ${SOLO ? '' : `<div class="bc-team">${esc(teamName(config, s.team))}</div>`}
      <div class="bc-names">${s.players.map((p) => esc(playerName(p))).join(' / ')}${badge}</div>
    </div>`;
  };
  let status;
  if (res.played === 0) {
    status = '<div class="bc-status"><div class="big">–</div><div class="small">Not started</div></div>';
  } else if (res.done) {
    const big = res.leader === null ? 'Halved' : esc(res.status.replace('Won ', ''));
    status = `<div class="bc-status final"><div class="big ${res.leader === null ? 'sm' : ''}">${big}</div><div class="small">Final</div></div>`;
  } else if (res.leader === null) {
    status = `<div class="bc-status"><div class="big">A/S</div><div class="small">Thru ${res.played}</div></div>`;
  } else {
    const dormie = res.up === res.remaining ? 'Dormie<br>' : '';
    status = `<div class="bc-status up ${res.leader === 0 ? 'left' : 'right'}" style="--c:${color(res.leader)}">
      <div class="big">${res.up} UP</div><div class="small">${dormie}Thru ${res.played}</div></div>`;
  }
  const holes = res.holes.map((h) => {
    if (h.winner === 0 || h.winner === 1) return `<div class="w" style="--c:${color(h.winner)}">${h.hole}</div>`;
    return `<div class="${h.winner === 'halve' ? 'h' : ''}">${h.hole}</div>`;
  }).join('');
  return `<article class="bc-match">
    <div class="bc-kind"><span>${kind}</span><span>${res.done ? 'Final' : res.played ? `Thru ${res.played}` : ''}</span></div>
    ${res.played ? `<div class="bc-holes">${holes}</div>` : ''}
    <div class="bc-bar">${side(0)}${status}${side(1)}</div>
  </article>`;
}

// "Your match" card at the top of the Leaderboard: your round today, otherwise
// a countdown to your next tee time (Friday's Captain Round has no countdown).
function yourMatchCard(config, standings) {
  const rounds = enabledRounds(config);
  if (!rounds.length || tripFinal(config, store.scores)) return '';
  const today = todayStr();
  const daysUntil = (date) => Math.round((new Date(`${date}T00:00`) - new Date(`${today}T00:00`)) / 86400000);
  const me = isPlayer() ? ui.me : null;
  const todays = rounds.filter((r) => r.date === today);
  const todayRound = todays.find((r) => !roundComplete(config, r)) || todays[todays.length - 1];
  const todayCard = todayRound && me ? todayMatchCard(config, standings, todayRound, me) : '';
  if (todayCard) return todayCard;

  // Friday's players count down to the Captain Round; everyone else to Saturday.
  const next = rounds.find((r) => r.date > today
    && (r.format !== 'stroke' || (me && r.groups.some((g) => inGroup(config, g, me)))));
  if (!next) return '';
  const days = daysUntil(next.date);
  const beforeTrip = today < rounds[0].date;
  const when = days === 1 ? 'Tomorrow' : beforeTrip ? `${days} days to tee off` : `${dayName(next)} · in ${days} days`;
  let sub = '';
  const gi = me && !next.pending ? next.groups.findIndex((g) => inGroup(config, g, me)) : -1;
  if (gi >= 0 && next.format === 'stroke') {
    const others = next.groups[gi].players.filter((p) => p !== me).map((p) => esc(playerName(p)));
    sub = `${next.tees?.[gi] ? `${esc(next.tees[gi])} · ` : ''}${SOLO ? `Stroke play with ${others.join(', ').replace(/, ([^,]*)$/, ' & $1')}`
      : `Captain Round with ${others.join(', ').replace(/, ([^,]*)$/, ' & $1')} · low 2 are captains`}`;
  } else if (gi >= 0 && next.format === 'nines') {
    sub = `${esc(next.tees?.[gi] || '')} · ${nineLine(next.groups[gi].nines[0], me, 'Front 9')}`;
  } else if (gi >= 0) {
    const g = next.groups[gi];
    const mine = g.a.includes(me) ? g.a : g.b;
    const opp = mine === g.a ? g.b : g.a;
    const tee = esc(next.tees?.[gi] || '');
    if (next.format === 'match') {
      sub = `${tee} · Best ball with ${esc(playerName(mine.find((p) => p !== me)))} vs ${opp.map((p) => esc(playerName(p))).join(' & ')}`;
    } else if (next.format === 'games') {
      const game = next.games[0];
      const i = mine.indexOf(me);
      sub = game === 'singles' ? `${tee} · Front 9 singles vs ${esc(playerName(opp[g.cross ? 1 - i : i]))}`
        : `${tee} · Front 9 ${GAME_LABELS[game].toLowerCase()} with ${esc(playerName(mine.find((p) => p !== me)))} vs ${opp.map((p) => esc(playerName(p))).join(' & ')}`;
    } else if (next.format === 'escalating') {
      const i = mine.indexOf(me);
      sub = `${tee} · Front 9 vs ${esc(playerName(opp[i]))}, back 9 vs ${esc(playerName(opp[1 - i]))}`;
    } else {
      sub = `${tee} · ${FORMAT_LABELS[next.format]}`;
    }
  } else if (next.waitingOn === 'draft') {
    sub = "Teams set by Friday's draft";
  } else if (next.needsPicks) {
    sub = `${esc(teamName(config, next.leader))} is setting the matchups`;
  } else if (next.pending) {
    sub = 'Matchups TBD';
  } else if (next.tees?.length) {
    sub = `First tee ${esc(next.tees[0])}`;
  }
  const detail = `${dayName(next)} · ${esc(next.course)}${sub ? `<div class="yours-sub">${sub}</div>` : ''}`;
  return `<div class="yours card countdown">
    <div class="yours-kicker">${beforeTrip ? 'Countdown' : 'Next up'}</div>
    <div class="yours-title">⛳ ${when}</div>
    <div class="yours-detail">${detail}</div>
  </div>`;
}

// Your round today: Friday's Captain Round, Quicksands, or your live match.
function todayMatchCard(config, standings, round, me) {
  const kicker = `Today · ${roundDay(round)} · ${esc(round.course)}`;
  if (round.pending) {
    return `<div class="yours card"><div class="yours-kicker">${kicker}</div>
      <div class="yours-title">${round.waitingOn === 'draft' ? 'Teams TBD' : 'Matchups TBD'}</div>
      <p class="muted">${round.waitingOn === 'draft' ? "Set by Friday's draft." : 'Set once the earlier rounds are final.'}</p></div>`;
  }
  const gi = round.groups.findIndex((g) => inGroup(config, g, me));
  if (gi < 0) return '';
  const tee = round.tees?.[gi];
  const go = `<button class="btn yours-go" data-action="go-scores" data-round="${round.id}" data-group="${gi}">Enter scores →</button>`;
  if (round.format === 'stroke' && SOLO) {
    const r = soloStandings(config, [round]).rows.find((x) => x.id === me);
    return `<div class="yours card"><div class="yours-kicker">${kicker}</div>
      <div class="yours-title">Stroke play${tee ? ` · ${esc(tee)}` : ''}</div>
      <p class="muted">${r?.done ? `You shot <b>${r.gross}</b> (${fmtToPar(r.toPar)}).` : r?.thru ? `You're <b>${fmtToPar(r.toPar)}</b> thru ${r.thru}.` : 'Every stroke counts.'}</p>${go}</div>`;
  }
  if (round.format === 'stroke') {
    const r = draft.cr?.rows.find((x) => x.id === me);
    return `<div class="yours card"><div class="yours-kicker">${kicker}</div>
      <div class="yours-title">Captain Round</div>
      <p class="muted">Straight stroke play. The two low scores are the captains.${r?.done ? ` You shot <b>${r.gross}</b> (${fmtToPar(r.toPar)}).` : r?.thru ? ` You're <b>${fmtToPar(r.toPar)}</b> thru ${r.thru}.` : ''}</p>${go}</div>`;
  }
  if (round.format === 'teamstroke') {
    const ms = standings.matches.filter((x) => x.match.roundId === round.id);
    return `<div class="yours bc-wrap">
      <div class="bc-top"><span>Your round · ${roundDay(round)}</span><span class="yours-tee">${ms[0]?.result.projected ? esc(round.course) : `Tee time ${esc(tee || '')}`}</span></div>
      <div class="yours-body">${ms.map((m) => strokeCard(config, m.match, m.result)).join('')}</div>${go}</div>`;
  }
  const mine = standings.matches.filter((m) => m.match.roundId === round.id && m.match.group === gi
    && m.match.sides.some((sd) => sd.players.includes(me)));
  const current = mine.find((m) => !m.result.done);
  if (current) {
    return `<div class="yours bc-wrap">
      <div class="bc-top"><span>Your match · ${roundDay(round)}</span><span class="yours-tee">${current.result.played ? esc(round.course) : `Tee time ${esc(tee || '')}`}</span></div>
      <div class="yours-body">${(round.format === 'nines' || round.format === 'games' ? mine.filter((m) => m.match.nine === current.match.nine) : [current])
        .map((m) => broadcastCard(config, m.match, m.result)).join('')}</div>
      ${go}
    </div>`;
  }
  const lines = mine.map(({ match, result }) => {
    const si = match.sides.findIndex((sd) => sd.players.includes(me));
    const outcome = match.type === 'ninestroke' ? `${result.place[si] ? ordinal(result.place[si]) : ''} · ${fmtHalf(result.points?.[si] || 0)} pts`
      : result.leader === null ? 'Halved' : result.leader === si ? result.status : `Lost ${result.status.replace('Won ', '')}`;
    return `<div class="kv"><span>${esc(matchKind(match))}</span><b>${esc(outcome)}</b></div>`;
  }).join('');
  const pts = mine.reduce((a, { match, result }) => a + (result.points?.[match.sides.findIndex((sd) => sd.players.includes(me))] || 0), 0);
  return `<div class="yours card"><div class="yours-kicker">${kicker}</div>
    <div class="yours-title">You're done · ${fmtHalf(pts)} pt${pts > 0 && pts <= 1 ? '' : 's'}</div>${lines}</div>`;
}

// ---------- Friday: Captain Round and the draft ----------

// Friday's stroke play board: live to par, then final with the captains.
function captainBoard(config, round) {
  if (SOLO) return round ? soloBoard(config, [round], round) : '';
  const cr = draft.cr;
  if (!cr) return '';
  const started = cr.rows.some((r) => r.thru);
  const final = cr.allDone;
  const caps = draft.captains || [];
  // Masters colors: red under par, green even or over.
  const num = (v) => `<span class="${v < 0 ? 'ms-red' : 'ms-grn'}">${v === 0 ? 'E' : v < 0 ? -v : `+${v}`}</span>`;
  const rows = cr.rows.map((r, i) => {
    const cap = final ? caps.includes(r.id) : started && i < 2 && r.thru > 0;
    const first = final && caps[0] === r.id;
    // Tiebreak notes only where they decide a captain spot or the first pick.
    const tb = final && r.tiebreak && i < 3 && !(r.unresolved && !cr.puttoff?.players.includes(r.id)) ? r.tiebreak : null;
    const note = [first ? 'picks first' : '', tb ? (r.unresolved ? 'still tied' : `on ${esc(tb.toLowerCase())}`) : ''].filter(Boolean).join(' · ');
    return `<div class="ms-row ${cap ? 'cap' : ''}">
      <span class="ms-pos">${r.thru ? `${cr.rows.filter((x) => x.rank === r.rank && x.thru).length > 1 ? 'T' : ''}${r.rank}` : ''}</span>
      <span class="ms-name">${esc(playerName(r.id).toUpperCase())}${cap ? '<i class="ms-c" title="Captain">C</i>' : ''}${note ? `<small>${note}</small>` : ''}</span>
      <span class="ms-par">${r.thru ? num(r.toPar) : '<span class="ms-grn">–</span>'}</span>
      <span class="ms-thru">${r.done ? 'F' : r.thru || ''}</span>
      <span class="ms-tot">${r.thru ? (r.done && tb ? `${r.gross}<small>${r.back} in</small>` : r.gross) : ''}</span>
    </div>`;
  }).join('');
  // Below the leaders: a normal scorecard (actual scores, birdies circled,
  // bogeys squared), with out, in and total.
  const holes = holesOf(cr.round);
  const [front, back] = halvesOf(cr.round);
  const pars = config.pars?.[cr.round.id] || {};
  const sum = (hs, get) => hs.reduce((a, h) => a + (get(h) || 0), 0);
  const cols = (get, sub) => `${front.map((h) => `<td>${get(h)}</td>`).join('')}<td class="ms-sum">${sub(front)}</td>
    ${back.map((h) => `<td>${get(h)}</td>`).join('')}<td class="ms-sum">${sub(back)}</td><td class="ms-sum">${sub(holes)}</td>`;
  const grid = cr.rows.map((r) => {
    const sc = store.scores[cr.round.id]?.[r.id] || {};
    return `<tr><th>${esc(playerName(r.id).toUpperCase())}</th>${cols((h) => marked(sc[h], pars[h]), (hs) => sum(hs, (h) => sc[h]) || '')}</tr>`;
  }).join('');
  const bigBoard = started ? `<div class="ms-big"><table>
      <tr class="ms-hole"><th>HOLE</th>${front.map((h) => `<td>${h}</td>`).join('')}<td>OUT</td>${back.map((h) => `<td>${h}</td>`).join('')}<td>IN</td><td>TOT</td></tr>
      <tr class="ms-parrow"><th>PAR</th>${cols((h) => pars[h] ?? '', (hs) => sum(hs, (h) => pars[h]))}</tr>
      ${grid}</table></div>` : '';
  let puttoff = '';
  if (cr.puttoff && !draft.manual) {
    const left = cr.puttoff.players.filter((p) => !cr.puttoff.done.includes(p));
    puttoff = `<div class="tie-step puttoff">
      <div class="step-label">Putt-off ⛳</div>
      <p>${left.map((p) => esc(playerName(p))).join(' & ')} are dead even on total and back 9. Head to the putting green!</p>
      ${isPlayer() ? `<p class="muted">Tap the winner${left.length > 2 ? ', then the next finisher' : ''}:</p>
        <div class="puttoff-btns">${left.map((p) => `<button data-action="cap-puttoff" data-key="${cr.puttoff.key}" data-player="${p}">${esc(playerName(p))}</button>`).join('')}</div>` : ''}
      ${cr.puttoff.done.length ? `<button class="link" data-action="cap-puttoff-reset" data-key="${cr.puttoff.key}">Undo putt-off</button>` : ''}
    </div>`;
  }
  const sub = draft.manual ? 'Captains were set by hand in Setup.'
    : final ? (caps.length ? 'The two low scores are the captains.' : 'Tied for a captain spot after the back 9.')
      : started ? 'Live. The top two when everyone finishes are the captains (tie: lower back 9, then a putt-off).'
        : 'Straight stroke play. The two low scores are the captains.';
  return `<div class="card cr-card masters">
    <div class="ms-top"><span class="ms-title">Leaders</span><span class="ms-course">${esc(cr.round.course)} · Captain Round</span></div>
    <div class="ms-board">
      <div class="ms-row ms-cols"><span class="ms-pos">Pos</span><span class="ms-name">Player</span><span class="ms-par">Score</span><span class="ms-thru">Thru</span><span class="ms-tot">Tot</span></div>
      ${rows}
    </div>
    ${bigBoard}
    <p class="ms-sub">${sub}</p>
    ${puttoff}
  </div>`;
}

// The live draft: captains alternate picks, low score first. Every pick
// shows up on everyone's phone. Once it's done, captains name their team and
// pick a color.
function draftCard(config) {
  const d = draft;
  if (d.stage === 'captains') return '';
  const total = PLAYER_IDS.length - 2;
  const color = (i) => (config.teams?.[i]?.color) || TEAM_COLORS[i];
  const canPick = isAdmin() || ui.me === d.captains[d.turn];
  const started = !!store.config.draft?.started;
  const replay = (p) => `<button class="dr-replay" data-action="replay-reveal" data-player="${p}">${esc(playerName(p))} ▶</button>`;
  const cols = [0, 1].map((i) => {
    const slots = Array.from({ length: total / 2 }, (_, k) => {
      const p = d.rosters[i][k + 1];
      return `<li class="${p ? '' : 'open'}">${p ? replay(p) : `Pick ${k * 2 + i + 1}`}</li>`;
    }).join('');
    const name = d.stage === 'done' ? esc(teamName(config, i)) : `Team ${esc(playerName(d.captains[i]))}`;
    return `<div class="dr-team ${d.turn === i ? 'turn' : ''}" style="--c:${color(i)}">
      <div class="dr-name">${name}</div>
      <div class="dr-cap">${started ? replay(d.captains[i]) : esc(playerName(d.captains[i]))} <small>Captain</small></div>
      <ol>${slots}</ol>
    </div>`;
  }).join('');
  let action = '';
  const room = audioUnlocked ? '<div class="dr-room on">🎧 You\'re in the draft room</div>'
    : '<button class="btn dr-room" data-action="enter-room">🎧 Enter the draft room <small>turns on the music</small></button>';
  if (d.stage === 'drafting' && !started) {
    action = `<div class="dr-clock">🎬 The draft starts later tonight. <b>${esc(playerName(d.captains[0]))}</b> picks first.</div>
      ${room}
      ${isAdmin() ? '<button class="btn dr-start" data-action="draft-start">Start the draft</button>' : '<p class="muted dr-wait">Tate starts it when everyone\'s together.</p>'}`;
  } else if (d.stage === 'drafting') {
    const on = esc(playerName(d.captains[d.turn]));

    action = `<div class="dr-clock">Pick ${d.picks.length + 1} of ${total} · <b>${on}</b> is on the clock</div>
      ${audioUnlocked ? '' : room}
      <button class="btn dr-start" data-action="draft-room-open">🎬 Open the draft room</button>
      ${canPick ? `<div class="dr-pool">${d.pool.map((p) => `<button data-action="draft-pick" data-player="${p}">${esc(playerName(p))}</button>`).join('')}</div>`
        : `<p class="muted dr-wait">Waiting on ${on}… Picks show up here live.</p>`}
      ${isAdmin() && d.picks.length ? '<button class="link" data-action="draft-undo">Undo last pick</button>' : ''}`;
  } else {
    const mine = [0, 1].filter((i) => isAdmin() || ui.me === d.captains[i]);
    action = mine.length ? mine.map((i) => `<div class="dr-edit" style="--c:${color(i)}">
        <label>${mine.length > 1 ? `${esc(playerName(d.captains[i]))}'s team` : 'Your team'}
          <input type="text" id="team-name-${i}" value="${esc(teamName(config, i))}" data-edit="team-name" data-team="${i}" maxlength="24" enterkeyhint="done"></label>
        <div class="swatches">${TEAM_COLORS.map((c) => {
          const taken = color(1 - i) === c;
          return `<button class="sw ${color(i) === c ? 'on' : ''}" style="--sw:${c}" data-action="team-color" data-team="${i}" data-color="${c}" ${taken ? 'disabled' : ''} aria-label="Color"></button>`;
        }).join('')}</div>
      </div>`).join('') : '<p class="muted">The captains can name their teams and pick colors here.</p>';
  }
  return `<div class="card dr-card">
    <div class="cr-head"><span>🎯 ${d.stage === 'done' ? 'The teams' : 'The Draft'}</span><span>${d.stage === 'done' ? 'Draft complete · tap a name to rewatch' : started ? 'Live' : 'Starts tonight'}</span></div>
    <div class="dr-cols">${cols}</div>
    ${action}
  </div>`;
}

// ---------- Tuesday: the matchup draft ----------

// Monday night on the Leaderboard: who's picking and the matchups so far.
// The picking itself happens in the draft room.
function tuePicksCard(config, round) {
  const L = round.leader;
  const td = store.config.tueDraft || {};
  const st = tueDraftState(store.config, L);
  const name = (p) => esc(playerName(p));
  const rows = [0, 1, 2, 3].map((m) => {
    const b = st.front[m];
    const label = `${esc(round.tees?.[m >> 1] || `Group ${(m >> 1) + 1}`)} · Match ${m + 1}`;
    return `<div class="tp-slot"><span class="tp-label">${label}</span>
      <span>${b ? `${teamDot(0)}${name(b[0])} <span class="vs">v</span> ${teamDot(1)}${name(b[1])}` : '<span class="muted">–</span>'}</span></div>`;
  }).join('');
  const room = audioUnlocked ? '<div class="dr-room on">🎧 You\'re in the draft room</div>'
    : '<button class="btn dr-room" data-action="enter-room">🎧 Enter the draft room <small>turns on the music</small></button>';
  const action = !td.started
    ? `${room}${isAdmin() ? '<button class="btn dr-start" data-action="tue-start">Start the matchups</button>'
      : '<p class="muted dr-wait">Tate starts it when everyone\'s together.</p>'}`
    : `${audioUnlocked ? '' : room}<button class="btn dr-start" data-action="draft-room-open">🎬 Open the draft room</button>`;
  return `<div class="card tp-card">
    <div class="cr-head"><span>👑 Tuesday matchups</span><span>${td.started ? 'Live' : 'Monday night'}</span></div>
    <p class="muted">${esc(teamName(config, L))} finished first. The captains set Tuesday's <b>front 9</b> matchups (1 pt each):
      ${name(captainOf(config, L))} puts a player out, ${name(captainOf(config, 1 - L))} picks who plays him, then they swap. The trailing team answers twice;
      match 4 is whoever's left. On the back 9 (1 pt each) you play the other guy in your group.</p>
    ${rows}
    ${action}
  </div>`;
}

// ---------- Skins ----------

const courseOf = (config, roundId) => config.rounds.find((r) => r.id === roundId)?.course || '';

// Which holes are skins this trip, in words: every hole, every par 3, or a mix.
function skinsScope(config) {
  const rs = enabledRounds(config).filter((r) => r.skins);
  if (rs.every((r) => r.skins === 'all')) return `every hole${rs.length > 1 ? ` of all ${rs.length} rounds` : ''}`;
  if (rs.every((r) => r.skins === 'par3')) return 'every par 3';
  return `every par 3, plus every hole at ${rs.filter((r) => r.skins === 'all').map((r) => esc(r.course)).join(' & ')}`;
}

// Prize money on top of skins (trips with PRIZES): the overall winner and
// the birdie board winner. Everyone who didn't win chips in equally; tied
// winners split it. It's paid (added to the settle-up) once the trip is final;
// before that it shows who'd get it if it ended now.
function prizeMoney(config) {
  if (!TRIP_PRIZES) return null;
  const { scores } = store;
  const final = tripFinal(config, scores);
  const table = soloTable(buildMatches(config), scores, PLAYER_IDS);
  const started = table.some((r) => r.played);
  // Overall: most points; at the end, total strokes break a tie (a tie on
  // both splits it, unless the putt-off is settled between you).
  let top = table.filter((r) => r.points === table[0].points);
  if (final && top.length > 1) {
    const best = Math.min(...top.map((r) => r.strokes));
    top = top.filter((r) => r.strokes === best);
  }
  const b = birdieCounts(config, scores, PLAYER_IDS);
  const most = Math.max(0, ...PLAYER_IDS.map((p) => b[p].birdies));
  const prizes = [
    { icon: '🏆', label: 'Overall winner', amount: TRIP_PRIZES.overall, winners: started ? top.map((r) => r.id) : [] },
    { icon: '🐦', label: 'Birdie board', amount: TRIP_PRIZES.birdies, winners: most ? PLAYER_IDS.filter((p) => b[p].birdies === most) : [],
      note: most ? `${most} birdie${most === 1 ? '' : 's'}` : '' },
  ].filter((pz) => pz.amount);
  const net = Object.fromEntries(PLAYER_IDS.map((p) => [p, 0]));
  for (const pz of prizes) {
    const payers = PLAYER_IDS.filter((p) => !pz.winners.includes(p));
    if (!pz.winners.length || !payers.length) { pz.winners = pz.winners.length === PLAYER_IDS.length ? [] : pz.winners; continue; }
    if (!final) continue;
    pz.winners.forEach((p) => { net[p] += pz.amount / pz.winners.length; });
    payers.forEach((p) => { net[p] -= pz.amount / payers.length; });
  }
  const html = `<div class="sk-prizes">${prizes.map((pz) => {
    const who = pz.winners.map((p) => esc(playerName(p))).join(' & ');
    const split = pz.winners.length > 1 ? ` · $${dollars(pz.amount / pz.winners.length)} each` : '';
    return `<div class="kv"><span>${pz.icon} ${pz.label} · <b>$${pz.amount}</b></span>
      <b>${who ? `${who}${split}${pz.note ? ` <small>(${pz.note})</small>` : ''}${final ? '' : ' <small>if it ended now</small>'}` : '<span class="muted">TBD</span>'}</b></div>`;
  }).join('')}</div>`;
  return { final, prizes, net, html };
}

const PRIZE_HOW = () => (TRIP_PRIZES ? ` Plus prize money at the end: $${TRIP_PRIZES.overall} to the overall winner and $${TRIP_PRIZES.birdies} to the birdie board winner. Everyone else chips in equally; ties split it.` : '');

function skinsCard(config) {
  const { holes, net: skinNet } = computeSkins(config, store.scores, PLAYER_IDS, SKIN_STAKE);
  const pm = prizeMoney(config);
  const net = Object.fromEntries(PLAYER_IDS.map((p) => [p, skinNet[p] + (pm?.net[p] || 0)]));
  const won = holes.filter((h) => h.winner);
  const decided = holes.filter((h) => !h.waiting.length);
  if (!decided.length) {
    const others = PLAYER_IDS.length - 1;
    return `<div class="card sk-empty">💰 <b>${holes.length} skins</b> up for grabs: ${skinsScope(config)}.
      Low score on a hole wins it outright and the other ${others} each pay you $${SKIN_STAKE} ($${SKIN_STAKE * others} a skin).
      Any tie, nobody wins it and nothing carries over. Gross scores.${PRIZE_HOW()}</div>${pm ? `<div class="card sk-card">${pm.html}</div>` : ''}`;
  }
  const count = {};
  won.forEach((h) => { count[h.winner] = (count[h.winner] || 0) + 1; });
  const pot = SKIN_STAKE * (PLAYER_IDS.length - 1);
  const rows = PLAYER_IDS.map((p) => ({ p, v: net[p], skins: skinNet[p], prize: pm?.net[p] || 0, n: count[p] || 0 }))
    .sort((a, b) => b.v - a.v || playerName(a.p).localeCompare(playerName(b.p)));
  const recent = [...won].reverse().map((h) => `<div class="sk-hole">
      <span>${esc(courseOf(config, h.roundId))} #${h.hole}</span>
      <b>${esc(playerName(h.winner))} ${marked(h.score, h.par)}</b>
    </div>`).join('');
  const open = ui.info === 'settle';
  const pays = settleUp(net);
  return `<div class="card sk-card">
    <div class="sk-sum">${won.length} won · ${decided.length - won.length} tied · ${holes.length - decided.length} to play</div>
    <p class="sk-how">Skins on ${skinsScope(config)}. Win a hole outright and everyone else pays you $${SKIN_STAKE} ($${pot} a skin);
      a tie means nobody wins it. You pay $${SKIN_STAKE} on every skin someone else wins. The number on the right is where you stand overall.${PRIZE_HOW()}</p>
    ${pm ? pm.html : ''}
    ${rows.map((r) => {
      const paid = r.n * pot - r.skins;
      return `<div class="sk-row">
      <span class="sk-name">${teamDot(teamOf(config, r.p))}${esc(playerName(r.p))}</span>
      <span class="sk-n">${[r.n ? `${r.n} skin${r.n === 1 ? '' : 's'} · won $${r.n * pot}` : '', paid ? `paid $${paid}` : '', r.prize ? `prizes ${fmtMoney(r.prize)}` : ''].filter(Boolean).join(' · ')}</span>
      <b class="sk-v ${r.v > 0 ? 'up' : r.v < 0 ? 'down' : ''}">${fmtMoney(r.v)}</b>
    </div>`;
    }).join('')}
    ${recent ? `<div class="sk-recent">${recent}</div>` : ''}
    <button class="info-btn ${open ? 'on' : ''}" data-action="info" data-id="settle">Settle up ${open ? '▴' : '▾'}</button>
    ${open ? `<div class="sk-settle"><p class="sk-how">Everything combined into the fewest payments, so nobody has to send eight $5 Venmos.${pm && !pm.final ? ' Prize money gets added once the trip is final.' : ''}</p>${pays.length ? pays.map((x) => `<div class="kv"><span>${esc(playerName(x.from))} → ${esc(playerName(x.to))}</span><b>$${dollars(x.amount)}</b></div>`).join('')
      : '<p class="muted">Everyone is even.</p>'}</div>` : ''}
  </div>`;
}

// Birdie Board: podium for the top 3, bars for everyone else with a birdie,
// and one line for whoever's still waiting on their first.
function birdieBoard(config, birdies) {
  const withBirdies = birdies.filter((b) => b.birdies > 0);
  if (!withBirdies.length) {
    return `<div class="card bb-empty">No birdies yet.${TRIP_FEED ? ' The first one gets a shoutout in the Feed 🐦' : ''}${TRIP_PRIZES ? ` Most birdies wins $${TRIP_PRIZES.birdies}.` : ''}</div>`;
  }
  const rankOf = (b) => 1 + birdies.filter((o) => o.birdies > b.birdies).length;
  const medal = (r) => ['🥇', '🥈', '🥉'][r - 1] || '';
  const max = withBirdies[0].birdies;
  const podium = withBirdies.slice(0, 3);
  const order = podium.length === 3 ? [podium[1], podium[0], podium[2]] : podium; // 2nd, 1st, 3rd
  const rest = withBirdies.slice(3);
  const zeros = birdies.filter((b) => b.birdies === 0);
  return `<div class="card bb-card">
    <div class="podium n${podium.length}">${order.map((b) => {
      const r = rankOf(b);
      return `<div class="pod r${Math.min(r, 3)}" style="--c:${teamColor(teamOf(config, b.id))}">
        <div class="pod-medal">${medal(r)}</div>
        <div class="pod-name">${esc(playerName(b.id))}</div>
        <div class="pod-block"><span>${b.birdies}</span></div>
      </div>`;
    }).join('')}</div>
    ${rest.map((b) => `<div class="bb-row">
      <span class="bb-rank">${rankOf(b)}</span>
      <span class="bb-name">${teamDot(teamOf(config, b.id))} ${esc(playerName(b.id))}</span>
      <span class="bb-bar"><span style="width:${(b.birdies / max) * 100}%;background:${teamColor(teamOf(config, b.id))}"></span></span>
      <b>${b.birdies}</b>
    </div>`).join('')}
    ${zeros.length ? `<div class="bb-zero">Still hunting: ${zeros.map((b) => esc(playerName(b.id))).join(', ')}</div>` : ''}
  </div>`;
}

// ---------- Solo trips: everyone for themselves ----------

// Stroke play standings over some rounds: total to par, then holes played.
function soloStandings(config, rounds) {
  const rows = PLAYER_IDS.map((id) => {
    const per = rounds.map((round) => {
      const sc = store.scores[round.id]?.[id] || {};
      const pars = config.pars?.[round.id] || {};
      const played = holesOf(round).filter((h) => isScore(sc[h]));
      return {
        id: round.id,
        thru: played.length,
        gross: played.reduce((a, h) => a + sc[h], 0),
        toPar: played.reduce((a, h) => a + sc[h] - (pars[h] || 0), 0),
        done: played.length === holesOf(round).length,
      };
    });
    const live = [...per].reverse().find((p) => p.thru && !p.done);
    return {
      id,
      per,
      thru: per.reduce((a, p) => a + p.thru, 0),
      gross: per.reduce((a, p) => a + p.gross, 0),
      toPar: per.reduce((a, p) => a + p.toPar, 0),
      done: per.every((p) => p.done),
      // Where they are now: holes into today's round, or F once it's in.
      now: live ? String(live.thru) : per.some((p) => p.thru) ? 'F' : '',
    };
  });
  rows.sort((a, b) => (b.thru > 0) - (a.thru > 0) || a.toPar - b.toPar || b.thru - a.thru);
  rows.forEach((r, i) => {
    const prev = rows[i - 1];
    r.rank = prev && prev.thru && r.thru && prev.toPar === r.toPar ? prev.rank : i + 1;
  });
  rows.forEach((r) => { r.tied = !!r.thru && rows.filter((x) => x.thru && x.rank === r.rank).length > 1; });
  return { rows, started: rows.some((r) => r.thru), final: rows.every((r) => r.done) };
}

// A normal scorecard for a round: actual scores, birdies circled, bogeys
// squared, with out, in and total.
function strokeGrid(config, round, ids) {
  const holes = holesOf(round);
  const [front, back] = halvesOf(round);
  const pars = config.pars?.[round.id] || {};
  const sum = (hs, get) => hs.reduce((a, h) => a + (get(h) || 0), 0);
  const cols = (get, sub) => `${front.map((h) => `<td>${get(h)}</td>`).join('')}<td class="ms-sum">${sub(front)}</td>
    ${back.map((h) => `<td>${get(h)}</td>`).join('')}<td class="ms-sum">${sub(back)}</td><td class="ms-sum">${sub(holes)}</td>`;
  const grid = ids.map((id) => {
    const sc = store.scores[round.id]?.[id] || {};
    return `<tr><th>${esc(playerName(id).toUpperCase())}</th>${cols((h) => marked(sc[h], pars[h]), (hs) => sum(hs, (h) => sc[h]) || '')}</tr>`;
  }).join('');
  return `<div class="ms-big"><table>
      <tr class="ms-hole"><th>HOLE</th>${front.map((h) => `<td>${h}</td>`).join('')}<td>OUT</td>${back.map((h) => `<td>${h}</td>`).join('')}<td>IN</td><td>TOT</td></tr>
      <tr class="ms-parrow"><th>PAR</th>${cols((h) => pars[h] ?? '', (hs) => sum(hs, (h) => pars[h]))}</tr>
      ${grid}</table></div>`;
}

// Masters-style leaders over the given rounds, plus the scorecard for one.
function soloBoard(config, rounds, gridRound) {
  if (!rounds.length) return '';
  const st = soloStandings(config, rounds);
  const num = (v) => `<span class="${v < 0 ? 'ms-red' : 'ms-grn'}">${v === 0 ? 'E' : v < 0 ? -v : `+${v}`}</span>`;
  const multi = rounds.length > 1;
  const rows = st.rows.map((r, i) => {
    const winner = st.final && r.rank === 1 && !r.tied;
    const rnds = multi ? r.per.map((p, ri) => (p.thru ? `R${ri + 1} ${p.gross}${p.done ? '' : '*'}` : '')).filter(Boolean).join(' · ') : '';
    return `<div class="ms-row ${winner || (!st.final && i === 0 && r.thru) ? 'cap' : ''}">
      <span class="ms-pos">${r.thru ? `${r.tied ? 'T' : ''}${r.rank}` : ''}</span>
      <span class="ms-name">${esc(playerName(r.id).toUpperCase())}${winner ? ' 🏆' : ''}${rnds ? `<small>${rnds}</small>` : ''}</span>
      <span class="ms-par">${r.thru ? num(r.toPar) : '<span class="ms-grn">–</span>'}</span>
      <span class="ms-thru">${r.now}</span>
      <span class="ms-tot">${r.thru ? r.gross : ''}</span>
    </div>`;
  }).join('');
  const gridStarted = gridRound && st.rows.some((r) => r.per[rounds.indexOf(gridRound)]?.thru);
  const label = multi ? `${rounds.length} rounds · ${rounds.reduce((a, r) => a + holesOf(r).length, 0)} holes` : `${esc(rounds[0].course)} · ${roundDay(rounds[0])}`;
  const sub = st.final ? 'Final. Low total wins.' : st.started ? 'Live. Every stroke counts; low total wins.'
    : multi ? 'Straight stroke play for now. Low total over every round wins.' : 'Straight stroke play.';
  return `<div class="card cr-card masters">
    <div class="ms-top"><span class="ms-title">Leaders</span><span class="ms-course">${label}</span></div>
    <div class="ms-board">
      <div class="ms-row ms-cols"><span class="ms-pos">Pos</span><span class="ms-name">Player</span><span class="ms-par">Score</span><span class="ms-thru">Thru</span><span class="ms-tot">Tot</span></div>
      ${rows}
    </div>
    ${gridStarted ? strokeGrid(config, gridRound, st.rows.map((r) => r.id)) : ''}
    <p class="ms-sub">${sub}</p>
  </div>`;
}

// The Leaderboard for a solo trip: the overall leaders, each day's board,
// skins and birdies.
// The all-four stroke play nine: each player's total (net, if anyone gets
// strokes) and the points their place is worth, live.
function nineStrokeCard(config, match, res) {
  const pars = config.pars?.[match.roundId] || {};
  const rows = match.sides.map((s, i) => ({ id: s.players[0], i })).sort((a, b) => (res.played ? res.place[a.i] - res.place[b.i] : 0));
  const net = Object.keys(match.strokes || {}).length > 0;
  const holesIn = (id) => match.holes.filter((h) => isScore(store.scores[match.roundId]?.[id]?.[h]));
  return `<article class="bc-match ns-card">
    <div class="bc-kind"><span>${esc(match.label)}${net ? ' · net' : ''}</span><span>${res.done ? 'Final' : res.played ? `Thru ${res.played}` : ''}</span></div>
    ${rows.map(({ id, i }) => {
      const mine = holesIn(id);
      const toPar = mine.reduce((a, h) => a + netScore(match, id, h, store.scores[match.roundId][id][h]) - (pars[h] || 0), 0);
      const pts = res.points?.[i] ?? res.projected?.[i];
      const tied = res.played && res.place.filter((p) => p === res.place[i]).length > 1;
      return `<div class="ns-row ${res.played && res.place[i] === 1 ? 'lead' : ''}">
        <span class="ns-pos">${res.played ? `${tied ? 'T' : ''}${res.place[i]}` : ''}</span>
        <span class="ns-name">${esc(playerName(id))}${match.strokes?.[id] ? ' <small>●</small>' : ''}</span>
        <span class="ns-par">${mine.length ? fmtToPar(toPar) : '–'}<small>${mine.length && mine.length < match.holes.length ? ` thru ${mine.length}` : ''}</small></span>
        <span class="ns-pts">${pts != null ? `${fmtHalf(pts)} pt${pts > 0 && pts <= 1 ? '' : 's'}` : ''}</span>
      </div>`;
    }).join('')}
    <div class="ns-foot">${match.places.map((p, k) => `${ordinal(k + 1)} ${p}`).join(' · ')}${res.done ? '' : ' · live points if it ended now'}</div>
  </article>`;
}

// How the trip's skins work, for the Format panels.
const skinsWhere = (rounds) => (rounds.some((r) => r.skins === 'all') ? 'every hole' : 'par 3s');

// Only at the end, and only when the top spot is tied on points: total
// strokes over the trip decide it (then a putt-off).
function tiebreakCard(tied, champ) {
  return `<div class="card tiebreak">
    <div class="tb-head">⚖️ Tiebreaker · total strokes</div>
    <p class="muted">Tied on ${fmtHalf(tied[0].points)} points, so the fewest total strokes over every round wins it.</p>
    ${tied.map((r) => `<div class="kv ${champ === r ? 'tb-win' : ''}"><span>${esc(playerName(r.id))}${champ === r ? ' 🏆' : ''}</span><b>${r.strokes}</b></div>`).join('')}
    ${champ ? '' : '<p class="tb-putt">Still tied: putt-off for the title.</p>'}
  </div>`;
}

// Points table for a solo trip: points, then fewest strokes.
function soloPoints(config, scores) {
  return soloTable(buildMatches(config), scores, PLAYER_IDS);
}

// One player's matches on a nine, for the countdown: who they're with and who they play.
function nineLine(nine, me, label) {
  if (nine?.from) label = `Holes ${nine.from}–${nine.to}`;
  if (nine?.seed) return `${label}: ${nine.note || 'set by the standings'}`;
  if (nine?.stroke) return `${nine.full ? '18 holes' : label}: all four stroke play, ${nine.places.join('-')} points`;
  if (nine?.game) {
    const mine = nine.a.includes(me) ? nine.a : nine.b;
    const opp = mine === nine.a ? nine.b : nine.a;
    return `Holes ${nine.from}–${nine.to}: ${GAME_LABELS[nine.game].toLowerCase()} with ${esc(playerName(mine.find((p) => p !== me)))} v ${opp.map((p) => esc(playerName(p))).join(' & ')}`;
  }
  if (!nine?.singles) return label;
  if (!nine.a) {
    const s = nine.singles.find((x) => x.a === me || x.b === me);
    return `${label}: ${nine.weight > 1 ? 'championship ' : ''}singles${s ? ` v ${esc(playerName(s.a === me ? s.b : s.a))}` : ''}${nine.weight > 1 ? ` · ${nine.weight} pts` : ''}`;
  }
  const mine = nine.a.includes(me) ? nine.a : nine.b;
  const opp = mine === nine.a ? nine.b : nine.a;
  const s = nine.singles.find((x) => x.a === me || x.b === me);
  const vs = s ? (s.a === me ? s.b : s.a) : null;
  return `${label}: best ball with ${esc(playerName(mine.find((p) => p !== me)))} v ${opp.map((p) => esc(playerName(p))).join(' & ')}${vs ? `, singles v ${esc(playerName(vs))}` : ''}`;
}

// The Leaderboard for a solo match play trip: points standings, each nine's
// matches, total strokes, skins and birdies.
function renderSoloBoard() {
  const config = view;
  const { scores } = store;
  const rounds = enabledRounds(config);
  const round = currentRound();
  const standings = computeStandings(config, scores);
  const table = soloTable(standings.matches.map((m) => m.match), scores, PLAYER_IDS);
  const final = tripFinal(config, scores);
  // Total strokes only break a tie on points for the win, once it's all over.
  const tiedOnPoints = table.filter((r) => r.points === table[0].points);
  const needsTiebreak = final && tiedOnPoints.length > 1;
  const tiedTop = needsTiebreak && tiedOnPoints[1].strokes === tiedOnPoints[0].strokes;
  const champ = final && !tiedTop ? table[0] : null;
  const birdies = Object.values(birdieCounts(config, scores, PLAYER_IDS)).sort((a, b) => (
    b.birdies - a.birdies || playerName(a.id).localeCompare(playerName(b.id))));
  const started = table.some((r) => r.played);
  // Most a player can win: 2 a nine (best ball + singles), or the championship nine's singles.
  const pts = (n) => {
    if (n.stroke) return n.places[0];
    if (n.game) return 1;
    if (n.seed) return n.seed === 'bb14' ? 1 : n.weight || 2;
    return (n.a ? 1 : 0) + (n.singles?.length ? n.weight || 1 : 0);
  };
  const total = rounds.reduce((a, r) => a + r.groups[0].nines.reduce((x, n) => x + pts(n), 0), 0);
  const rows = table.map((r, i) => {
    // Ranked on points alone; the strokes tiebreak only shows (below) if it decides the winner.
    const same = (x) => x.points === r.points;
    const decided = champ && needsTiebreak && same(champ);
    const rank = decided ? table.indexOf(r) + 1 : table.findIndex(same) + 1;
    const tied = !decided && table.filter(same).length > 1;
    const live = r.projected - r.points;
    const lead = started && (champ ? r === champ : r.points === table[0].points && r.points > 0);
    const note = live > 0 ? `+${fmtHalf(live)} live` : '';
    return `<div class="ms-row ${lead ? 'cap' : ''}">
      <span class="ms-pos">${started ? `${tied ? 'T' : ''}${rank}` : ''}</span>
      <span class="ms-name">${esc(playerName(r.id).toUpperCase())}${champ === r ? ' 🏆' : ''}${note ? `<small>${note}</small>` : ''}</span>
      <span class="ms-par">${fmtHalf(r.points)}</span>
      <span class="ms-thru">${r.w}-${r.l}-${r.h}</span>
    </div>`;
  }).join('');
  const champBanner = champ ? `<div class="champ">
      <div class="champ-cup">🏆</div>
      <div><div class="champ-name">${esc(playerName(champ.id))} wins the ${esc(TRIP.name)}</div>
      <div class="champ-sub">${fmtHalf(champ.points)} points · ${champ.w}-${champ.l}-${champ.h}</div></div>
    </div>` : '';

  // Each nine's matches for the picked round.
  let matchesHtml = '<p class="empty">No rounds enabled.</p>';
  if (round) {
    const ms = standings.matches.filter((m) => m.match.roundId === round.id);
    matchesHtml = `<div class="bc-wrap">
      <div class="bc-top"><span>${esc(TRIP.name)} · ${esc(formatLabel(round))}</span>
        ${ms.some((m) => m.result.played > 0 && !m.result.done) ? '<span class="bc-live">LIVE</span>' : ''}</div>
      ${round.groups.map((g, gi) => (g.nines || []).map((n, ni) => `
        <div class="bc-session"><span>${roundDay(round)} · ${esc(round.course)}</span><span>${n.full ? (n.label || '18 holes') : n.from ? `Holes ${n.from}–${n.to}` : `${ni ? 'Back' : 'Front'} 9`}</span></div>
        ${n.seed ? `<div class="card tbd"><div class="tbd-title">Set by the standings</div><p>${esc(n.note || '')}</p></div>`
          : ms.filter((m) => m.match.group === gi && m.match.nine === ni).map((m) => broadcastCard(config, m.match, m.result)).join('')}`).join('')).join('')}
    </div>`;
  }

  return `
    ${champBanner}
    ${yourMatchCard(config, standings)}
    <section>
      <h2>The ${esc(TRIP.name)}</h2>
      <div class="card cr-card masters">
        <div class="ms-top"><span class="ms-title">Standings</span><span class="ms-course">${total} pts max · ${rounds.length} rounds</span></div>
        <div class="ms-board solo-pts">
          <div class="ms-row ms-cols"><span class="ms-pos">Pos</span><span class="ms-name">Player</span><span class="ms-par">Pts</span><span class="ms-thru">W-L-H</span></div>
          ${rows}
        </div>
        <p class="ms-sub">${champ ? 'Final.' : tiedTop ? 'Tied on points and total strokes: settle it with a putt-off.' : started ? 'Live. Win = 1 point, halve = ½.' : 'Win a match = 1 point, halve = ½.'}</p>
      </div>
      ${needsTiebreak ? tiebreakCard(tiedOnPoints, champ) : ''}
      <div class="info-toggles">
        <button class="info-btn ${ui.info === 'format' ? 'on' : ''}" data-action="info" data-id="format">Format ${ui.info === 'format' ? '▴' : '▾'}</button>
      </div>
      ${ui.info === 'format' && ACTIVE_TRIP.FORMAT_HTML ? `<div class="info-panel">${ACTIVE_TRIP.FORMAT_HTML(total)}</div>`
        : ui.info === 'format' ? `<div class="info-panel">
        <p><b>Everyone for themselves.</b> ${rounds.some((r) => r.groups[0]?.nines?.[0]?.from) ? `<b>Saturday at ${esc(rounds.find((r) => r.groups[0]?.nines?.[0]?.from).course)}</b> is Sixes: a new partner every 6 holes and a new 2 v 2 game each time.</p>
        <ul>
          <li><b>Holes 1–6, best ball:</b> the lower score on each team counts.</li>
          <li><b>Holes 7–12, low / high ball:</b> 2 points a hole, one for the better low ball and one for the better high ball. Win more of them and you win the hole.</li>
          <li><b>Holes 13–18, aggregate:</b> both partners' scores are added together.</li>
          <li>Win the 6 holes = <b>1 point to each partner</b>, halve = ½. 3 max on Saturday, and you partner everyone once.</li>
        </ul>
        <p><b>Sunday and Monday:</b> every` : 'Every'} nine, the foursome plays a 2 v 2 <b>best ball</b> and two <b>singles</b> matches at the same time.</p>
        <ul>
          <li><b>Points:</b> win a match = 1 point, halve = ½. Best ball points go to both partners, so you can win up to 2 a nine.</li>
          <li><b>First three nines:</b> partners rotate so you play with everyone once and against everyone once in singles.</li>
          <li><b>Final nine (Copper Rock back):</b> all four play it as stroke play. 3 points for 1st, 2 for 2nd, 1 for 3rd, none for 4th. Tied: split the points for those places (tied for 1st = 2½ each). ${total} points max in all.</li>
          <li><b>Winner:</b> most points. Tied: fewest total strokes, then a putt-off.</li>
          <li><b>Skins:</b> ${skinsWhere(rounds)}, $${SKIN_STAKE} a player. Win a hole outright and everyone else pays you; a tie means no skin.</li>
          ${TRIP_PRIZES ? `<li><b>Prize money:</b> $${TRIP_PRIZES.overall} to the overall winner, $${TRIP_PRIZES.birdies} to the birdie board winner. Everyone else chips in equally; ties split it.</li>` : ''}
        </ul>
      </div>` : ''}
    </section>
    <section>
      <h2>Matches</h2>
      ${roundChips(round?.id)}
      ${matchesHtml}
    </section>
    ${prosBoard(config, scores)}
    ${rounds.some((r) => r.skins) || TRIP_PRIZES ? `<section>
      <h2>${TRIP_PRIZES ? 'Money' : 'Skins'} 💰</h2>
      ${skinsCard(config)}
    </section>` : ''}
    <section>
      <h2>Birdie Board 🐦</h2>
      ${birdieBoard(config, birdies)}
    </section>`;
}

function renderStrokeOnlyBoard() {
  const config = view;
  const { scores } = store;
  const rounds = enabledRounds(config);
  const round = currentRound();
  const st = soloStandings(config, rounds);
  const birdies = Object.values(birdieCounts(config, scores, PLAYER_IDS)).sort((a, b) => (
    b.birdies - a.birdies || playerName(a.id).localeCompare(playerName(b.id))));
  const champ = st.final && st.rows[0] && !st.rows[0].tied ? st.rows[0] : null;
  const champBanner = champ ? `<div class="champ">
      <div class="champ-cup">🏆</div>
      <div><div class="champ-name">${esc(playerName(champ.id))} wins the ${esc(TRIP.name)}</div>
      <div class="champ-sub">${champ.gross} (${fmtToPar(champ.toPar)}) over ${rounds.length} rounds</div></div>
    </div>` : '';
  return `
    ${champBanner}
    ${yourMatchCard(config, { matches: [] })}
    <section>
      <h2>The ${esc(TRIP.name)}</h2>
      ${soloBoard(config, rounds, null)}
      <div class="info-toggles">
        <button class="info-btn ${ui.info === 'format' ? 'on' : ''}" data-action="info" data-id="format">Format ${ui.info === 'format' ? '▴' : '▾'}</button>
      </div>
      ${ui.info === 'format' ? `<div class="info-panel">
        <p><b>Everyone for themselves.</b> The match format is still being decided. For now each round is straight stroke play
          and the board adds up every stroke: lowest total over ${rounds.map((r) => esc(r.course)).join(' and ')} wins.</p>
        <p><b>Skins:</b> ${skinsWhere(rounds)}, $${SKIN_STAKE} a player.</p>
      </div>` : ''}
    </section>
    <section>
      <h2>By round</h2>
      ${roundChips(round?.id)}
      ${round ? soloBoard(config, [round], round) : '<p class="empty">No rounds enabled.</p>'}
    </section>
    <section>
      <h2>Skins 💰</h2>
      ${skinsCard(config)}
    </section>
    <section>
      <h2>Birdie Board 🐦</h2>
      ${birdieBoard(config, birdies)}
    </section>`;
}

// One line on how a trip ended, for the Final strip and the trip list.
function tripResult(trip, config, scores) {
  // A finished trip's result is fixed; otherwise it's worked out from the live scores.
  if (trip !== ACTIVE_TRIP || (trip.LOCKED && trip.RESULT)) return trip.RESULT || '';
  if (SOLO && enabledRounds(config).some((r) => r.format === 'nines')) {
    const t = soloPoints(config, scores);
    if (!tripFinal(config, scores) || !t[0]) return 'This trip is over';
    return t[1] && t[1].points === t[0].points && t[1].strokes === t[0].strokes ? `Tied on ${fmtHalf(t[0].points)} pts`
      : `${playerName(t[0].id)} wins with ${fmtHalf(t[0].points)} pts`;
  }
  if (SOLO) {
    const st = soloStandings(config, enabledRounds(config));
    const top = st.rows[0];
    if (!st.final || !top) return 'This trip is over';
    return top.tied ? `Tied at ${top.gross}` : `${playerName(top.id)} wins at ${top.gross} (${fmtToPar(top.toPar)})`;
  }
  if (config.teams?.length !== 2) return 'This trip is over';
  const [a, b] = computeStandings(config, scores).teams;
  const [w, l] = a.points >= b.points ? [a, b] : [b, a];
  return a.points === b.points ? `Tied ${fmtHalf(a.points)}–${fmtHalf(b.points)}` : `${w.name} wins ${fmtHalf(w.points)}–${fmtHalf(l.points)}`;
}

// Every trip on the app, newest first, on the Trip tab.
function tripsCard() {
  return `<h2>All trips</h2>
    <div class="card trips">${TRIPS.map((t) => {
      const on = t === ACTIVE_TRIP;
      const sub = [t.TRIP.short, t.TRIP.shortDates, t.TRIP.year].filter(Boolean).join(' · ');
      const result = t.LOCKED ? tripResult(t, view, store.scores) : t === CURRENT_TRIP ? 'Up next' : 'Coming up';
      return `<a class="trip-row ${on ? 'on' : ''}" href="${tripHref(t)}">
        <div><b>${esc(t.TRIP.name)}</b><small>${esc(sub)}</small></div>
        <span>${on ? 'Viewing' : `${esc(result || 'Open')} →`}</span>
      </a>`;
    }).join('')}</div>`;
}

// ---------- Leaderboard ----------

function renderBoard() {
  if (SOLO) return enabledRounds(view).some((r) => r.format === 'nines') ? renderSoloBoard() : renderStrokeOnlyBoard();
  const config = view;
  const { scores } = store;
  const standings = computeStandings(config, scores);
  const round = currentRound();
  const rounds = enabledRounds(config);
  const scoring = rounds.filter((r) => r.format !== 'stroke');
  const allIds = scoring.map((r) => r.id);
  const hasTeams = config.teams.length === 2;
  const allFinal = hasTeams && tripFinal(config, scores);

  // Tiebreakers only show at the two checkpoints: once everything through
  // Monday is final (until Tuesday starts), and at the very end.
  const tue = rounds.find((r) => r.format === 'escalating');
  const tueStarted = tue && standings.matches.some((m) => m.match.roundId === tue.id && m.result.played > 0);
  const seedStage = hasTeams && !allFinal && tue?.priorFinal && !tueStarted;
  const stage = seedStage ? 'seed' : 'final';
  const { ranked } = rankTeams(config, scores, seedStage ? tue.priorIds : allIds, stage);
  let panel = '';
  if (allFinal) {
    const { ties } = rankTeams(config, scores, allIds, 'final');
    if (ties.length) panel = tiePanel(config, 'The Cup', 'The teams finished level on points, so the tiebreakers decide the Cup.', ties, 'final', ranked);
  } else if (seedStage) {
    const { ties } = rankTeams(config, scores, tue.priorIds, 'seed');
    if (ties.length) panel = tiePanel(config, `Who picks ${dayName(tue)}`, `The teams are level on points after Monday, so the tiebreakers decide who sets ${dayName(tue)}'s matchups.`, ties, 'seed', ranked);
  }
  const showTiebreaks = !!panel;

  // Cup scoreboard: big points, team colors, the leader lit up, and a bar
  // toward the points it takes to win.
  const total = scoring.reduce((a, r) => a + roundPoints(r), 0) + bonusPoints(config, scores);
  const toWin = total / 2 + 0.5;
  const leaderPts = Math.max(0, ...ranked.map((r) => r.points));
  const teamRows = ranked.map((r, i) => {
    const t = standings.teams[r.idx];
    const rank = i > 0 && ranked[i - 1].rank === r.rank ? '' : r.rank;
    const swing = t.projected - t.points;
    const live = swing > 0 ? `<div class="cup-live">+${fmtHalf(swing)} live</div>` : '';
    const tb = !showTiebreaks ? '' : r.unresolved ? '<div class="cup-tb">Tied on every tiebreaker</div>'
      : r.tiebreak ? `<div class="cup-tb">Ahead on tiebreaker: ${esc(r.tiebreak)}</div>` : '';
    const winner = allFinal && i === 0 && !r.unresolved;
    const lead = winner || (!allFinal && t.points > 0 && t.points === leaderPts);
    const pct = (n) => `${Math.min(100, (n / toWin) * 100)}%`;
    return `<div class="cup-row ${lead ? 'lead' : ''} ${winner ? 'winner' : ''}" style="--c:${teamColor(t.idx)}">
      <div class="cup-rank">${winner ? '🏆' : rank}</div>
      <div class="cup-team">
        <div class="cup-name">${esc(t.name)}</div>
        <div class="cup-players">${t.players.map(playerName).join(', ')} · ${t.w}-${t.l}-${t.h}</div>
        <div class="cup-bar"><span class="proj" style="width:${pct(t.projected)}"></span><span style="width:${pct(t.points)}"></span></div>
        ${tb}
      </div>
      <div class="cup-pts">${fmtHalf(t.points)}${live}</div>
    </div>`;
  }).join('');

  const roundMatches = standings.matches.filter((m) => m.match.roundId === round?.id);
  const birdies = Object.values(birdieCounts(config, scores, PLAYER_IDS)).sort((a, b) => (
    b.birdies - a.birdies || playerName(a.id).localeCompare(playerName(b.id))));

  const champ = allFinal ? ranked[0] : null;
  let champBanner = '';
  if (champ && !champ.unresolved) {
    champBanner = `<div class="champ" style="--team:${teamColor(champ.idx)}">
      <div class="champ-cup">🏆</div>
      <div><div class="champ-name">${esc(champ.name)} win the Cup</div>
      <div class="champ-sub">${champ.players.map(playerName).join(', ')} · ${fmtPts(champ.points)} pts${champ.tiebreak ? ` · on ${esc(champ.tiebreak.toLowerCase())}` : ''}</div>
      <button class="champ-link" data-action="tab" data-tab="recap">See the trip recap →</button></div>
    </div>`;
  } else if (champ) {
    champBanner = `<div class="champ">
      <div class="champ-cup">⛳</div>
      <div><div class="champ-name">Dead even for the Cup</div>
      <div class="champ-sub">Every tiebreaker is level. The putt-off decides it (see below).</div></div>
    </div>`;
  }

  // Top of the board: Friday's board and the draft until the teams are set
  // and Saturday starts, Tuesday's picks while the leader sets them, and
  // always your own match.
  const fri = rounds.find((r) => r.format === 'stroke');
  const firstMatch = scoring[0];
  const friLive = fri && (todayStr() >= fri.date || draft.cr?.rows.some((r) => r.thru));
  const satStarted = firstMatch && Object.keys(scores[firstMatch.id] || {}).length > 0;
  let feature = '';
  let featureKind = '';
  if (draft.stage === 'captains' && friLive) [feature, featureKind] = [captainBoard(config), 'captains'];
  else if (draft.stage !== 'captains' && !satStarted) [feature, featureKind] = [draftCard(config), 'draft'];
  else if (tue?.needsPicks) [feature, featureKind] = [tuePicksCard(config, tue), 'tue'];

  let matchesHtml;
  if (!round) matchesHtml = '<p class="empty">No rounds enabled.</p>';
  else if (round.format === 'stroke') {
    matchesHtml = `${featureKind === 'captains' ? '' : captainBoard(config)}${draft.stage !== 'captains' && featureKind !== 'draft' ? draftCard(config) : ''}`
      || '<p class="empty">The Captain Round is live at the top of the Leaderboard.</p>';
  } else if (round.pending) matchesHtml = round.needsPicks && featureKind === 'tue' ? '<div class="card tbd"><div class="tbd-title">Matchups being set</div><p>See the top of the Leaderboard.</p></div>' : pendingNote(config, round);
  else {
    matchesHtml = `${round.format === 'escalating' ? tueReplayCard(round) : ''}<div class="bc-wrap">
      <div class="bc-top"><span>${esc(TRIP.name)} · ${esc(FORMAT_LABELS[round.format])}</span>
        ${roundMatches.some((m) => (m.result.played > 0 || m.result.projected) && !m.result.done) ? '<span class="bc-live">LIVE</span>' : ''}</div>
      ${round.format === 'teamstroke'
        ? `<div class="bc-session"><span>${roundDay(round)} · ${esc(round.course)}</span><span>All four count · net</span></div>
          ${roundMatches.map((m) => strokeCard(config, m.match, m.result)).join('')}`
        : round.groups.map((g, gi) => `
          <div class="bc-session"><span>${roundDay(round)} · ${esc(round.course)}</span><span>${groupTitle(round, gi)}</span></div>
          ${roundMatches.filter((m) => m.match.group === gi).map((m) => broadcastCard(config, m.match, m.result)).join('')}`).join('')}
    </div>`;
  }

  return `
    ${recapBanner()}
    ${champBanner}
    ${yourMatchCard(config, standings)}
    ${funCards(config)}
    ${feature}
    <section>
      <div class="cup">
        <div class="cup-head"><span>The Cup</span><span>${hasTeams ? `${fmtHalf(toWin)} of ${total} to win` : `${total} points`}</span></div>
        ${hasTeams ? teamRows : `<div class="cup-empty">Two teams of 4, picked by the captains in Friday's draft.</div>`}
      </div>
      ${panel}
      <div class="info-toggles">
        <button class="info-btn ${ui.info === 'format' ? 'on' : ''}" data-action="info" data-id="format">Format ${ui.info === 'format' ? '▴' : '▾'}</button>
        <button class="info-btn ${ui.info === 'tiebreakers' ? 'on' : ''}" data-action="info" data-id="tiebreakers">Tiebreakers ${ui.info === 'tiebreakers' ? '▴' : '▾'}</button>
      </div>
      ${ui.info === 'format' ? formatInfo(config) : ''}
      ${ui.info === 'tiebreakers' ? `<div class="info-panel">
        <p>If the teams are level on points (after Monday, for who sets Tuesday's matchups, and at the end, for the Cup):</p>
        <ol>${TIEBREAKERS.map((tb) => `<li>${tb.label}</li>`).join('')}</ol>
        <p><b>Holes-up margin</b> adds up how much each match was won or lost by (Won 3&2 = +3, lost 1 UP = −1). <b>Total strokes</b> is every player's score added up over the rounds that count. <b>Putt-off</b>: if it's still dead even, settle it on the putting green and record the winner here.</p>
        <p><b>Captains</b> (Friday): tied on total, the lower back 9 wins; still tied, a putt-off.</p>
      </div>` : ''}
    </section>
    <section>
      <h2>Matches</h2>
      ${roundChips(round?.id)}
      ${matchesHtml}
    </section>
    ${rounds.some((r) => r.skins) ? `<section>
      <h2>Skins 💰</h2>
      ${skinsCard(config)}
    </section>` : ''}
    <section>
      <h2>Birdie Board 🐦</h2>
      ${birdieBoard(config, birdies)}
    </section>`;
}

// ---------- Nightly recap card ----------
//
// Once a day's last match is final, the Leaderboard offers a summary card for
// the group chat: the Cup, the day's results, stars of the day and tomorrow's
// tee times and matchups (or, after Tuesday, the champion and settle-up).
// Tate gets a Share button so it's sent once; everyone else can open it.
// It goes away once the next round's first score is in.

// The latest day whose rounds are all final, while the next day hasn't started.
function recapDay() {
  const rounds = enabledRounds(view);
  const dates = [...new Set(rounds.map((r) => r.date))].sort();
  let day = null;
  for (const date of dates) {
    if (rounds.filter((r) => r.date === date).every((r) => roundComplete(view, r))) day = date;
    else break;
  }
  if (!day) return null;
  const started = rounds.some((r) => r.date > day && Object.keys(store.scores[r.id] || {}).length);
  return started ? null : day;
}
const weekday = (date) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { weekday: 'long' });

function recapBanner() {
  if (SOLO) return '';
  const date = recapDay();
  if (!date) return '';
  const what = tripFinal(view, store.scores) ? 'The final recap' : `${weekday(date)}'s recap`;
  return isAdmin()
    ? `<button class="card rc-banner" data-action="recap-open"><span>📲 <b>${what} is ready</b></span><span class="rc-go">Share →</span></button>`
    : `<button class="rc-link" data-action="recap-open">📋 See ${what.replace('The final', 'the final')} →</button>`;
}

function recapCard(date) {
  const config = view;
  const { scores } = store;
  const rounds = enabledRounds(config);
  const todays = rounds.filter((r) => r.date === date);
  const nextDate = rounds.map((r) => r.date).filter((d) => d > date).sort()[0];
  const tomorrow = rounds.filter((r) => r.date === nextDate);
  const final = tripFinal(config, scores);
  const standings = computeStandings(config, scores);
  const hasTeams = config.teams.length === 2;
  const name = (p) => esc(playerName(p));
  const dot = (t) => `<span class="rc-dot" style="background:${teamColor(t)}"></span>`;
  const courses = todays.map((r) => esc(r.course)).join(' + ');
  const friday = todays.every((r) => r.format === 'stroke');

  // ---- Top: the Cup (or Friday's captains) ----
  let top;
  if (friday || !hasTeams) {
    const caps = draft.captains || [];
    top = `<div class="rc-title">${weekday(date)} final · ${courses}</div>
      <div class="rc-caps">${caps.length === 2 ? `🎖️ Captains: <b>${name(caps[0])}</b> (picks first) &amp; <b>${name(caps[1])}</b>` : 'Captains TBD'}</div>`;
  } else {
    const scoring = rounds.filter((r) => r.format !== 'stroke');
    const total = scoring.reduce((a, r) => a + roundPoints(r), 0) + bonusPoints(config, scores);
    const pts = standings.teams.map((t) => t.points);
    const today = [0, 0];
    standings.matches.filter(({ match, result }) => todays.some((r) => r.id === match.roundId) && result.points)
      .forEach(({ match, result }) => match.sides.forEach((sd, si) => { today[sd.team] += result.points[si]; }));
    const left = total - pts[0] - pts[1];
    const lead = pts[0] > pts[1] ? 0 : pts[1] > pts[0] ? 1 : -1;
    let title = `${weekday(date)} final · ${courses}`;
    let champ = '';
    if (final) {
      const { ranked } = rankTeams(config, scores, scoring.map((r) => r.id), 'final');
      title = `Final · ${courses}`;
      if (!ranked[0].unresolved) champ = `<div class="rc-champ">🏆 ${esc(teamName(config, ranked[0].idx))} win the Cup</div>`;
    }
    const side = (t, r) => `<div class="rc-team ${r ? 'r' : ''} ${lead === t ? 'lead' : ''}">
      <span class="rc-tn">${esc(teamName(config, t))}</span><span class="rc-tp">${fmtHalf(pts[t])}</span></div>`;
    top = `<div class="rc-title">${title}</div>${champ}
      <div class="rc-cup">${side(0, false)}<div class="rc-mid">The Cup</div>${side(1, true)}</div>
      <div class="rc-bar"><i style="left:0;width:${(pts[0] / total) * 100}%;background:${teamColor(0)}"></i><i style="right:0;width:${(pts[1] / total) * 100}%;background:${teamColor(1)}"></i></div>
      <div class="rc-sub"><span>Today ${fmtHalf(today[0])}</span><span>${final ? `${total} points` : `${fmtHalf(total / 2 + 0.5)} to win · ${fmtHalf(left)} left`}</span><span>Today ${fmtHalf(today[1])}</span></div>`;
  }

  // ---- Today's results ----
  let results = '';
  if (friday) {
    const cr = draft.cr;
    const rows = (cr?.rows || []).map((r) => `<div class="rc-row"><span class="rc-kind">${r.rank}</span>
      <span>${(draft.captains || []).includes(r.id) ? '🎖️ ' : ''}<b>${name(r.id)}</b></span>
      <span class="rc-pill plain">${r.gross} <small>${fmtToPar(r.toPar)}</small></span></div>`).join('');
    results = `<div class="rc-sec"><div class="rc-h">Captain Round <small>Stroke play</small></div><div class="rc-box">${rows}</div></div>`;
    if (hasTeams) {
      results += `<div class="rc-sec"><div class="rc-h">The teams</div><div class="rc-teams">${config.teams.map((t, i) => `
        <div class="rc-box rc-roster" style="--t:${teamColor(i)}"><b>${esc(t.name)}</b>${t.players.map((p, j) => `<span>${j ? '' : '🎖️ '}${name(p)}</span>`).join('')}</div>`).join('')}</div></div>`;
    }
  } else {
    const row = ({ match, result: res }) => {
      if (match.type === 'teamaces') {
        return `<div class="rc-row"><span class="rc-kind">Aces</span><span>${match.sides.map((sd, si) => `${dot(sd.team)}<b>${esc(teamName(config, sd.team))}</b> ${res.sides[si].aces}`).join(' · ')}</span>
          <span class="rc-pill" style="background:#b8860b">+${res.played}</span></div>`;
      }
      const kind = { bestball: 'Best ball', teamstroke: 'Net total', teambirdies: 'Birdies' }[match.type]
        || (match.label?.includes('Front') ? 'Front 9' : match.label?.includes('Back') ? 'Back 9' : 'Singles');
      const lab = (si) => esc(sideLabel(match.sides[si]));
      if (res.leader === null) {
        const word = match.type === 'teambirdies' ? 'split it' : match.type === 'teamstroke' ? 'tied' : 'halved';
        return `<div class="rc-row"><span class="rc-kind">${kind}</span><span><b>${lab(0)}</b> <i>and</i> <b>${lab(1)}</b> <i>${word}</i></span><span class="rc-pill h">${match.type === 'teambirdies' ? '½–½' : 'A/S'}</span></div>`;
      }
      const w = res.leader;
      const pill = match.type === 'teamstroke' ? `By ${res.up}` : match.type === 'teambirdies' ? esc(res.status) : esc(res.status.replace('Won ', ''));
      return `<div class="rc-row"><span class="rc-kind">${kind}</span><span>${dot(match.sides[w].team)}<b>${lab(w)}</b> <i>def. ${lab(1 - w)}</i></span>
        <span class="rc-pill" style="background:${teamColor(match.sides[w].team)}">${pill}</span></div>`;
    };
    const blocks = todays.map((r) => {
      const ms = standings.matches.filter((m) => m.match.roundId === r.id && (m.match.type !== 'teamaces' || m.result.played));
      const pre = todays.length > 1 ? `${esc(r.course)} · ` : '';
      if (r.format === 'teamstroke') return `<div class="rc-grp">${pre}All 8 · ${roundPoints(r)} pts</div>${ms.map(row).join('')}`;
      return r.groups.map((g, gi) => `<div class="rc-grp">${pre}Group ${gi + 1}${r.tees?.[gi] ? ` · ${esc(r.tees[gi].replace(' PM', '').replace(' AM', ''))}` : ''}</div>
        ${ms.filter((m) => m.match.group === gi).map(row).join('')}`).join('');
    }).join('');
    const pts = todays.reduce((a, r) => a + roundPoints(r), 0);
    results = `<div class="rc-sec"><div class="rc-h">${final ? "Tuesday's matches" : "Today's matches"} <small>${pts} points</small></div><div class="rc-box">${blocks}</div></div>`;

    // ---- Stars of the day ----
    const ids = PLAYER_IDS;
    const full = ids.flatMap((p) => todays.filter((r) => r.format !== 'teamstroke')
      .map((r) => ({ p, ...roundTotals(config, scores, p).find((x) => x.roundId === r.id) }))).filter((x) => x.holes === 18);
    const low = full.length ? Math.min(...full.map((x) => x.gross)) : null;
    const lowWho = [...new Set(full.filter((x) => x.gross === low).map((x) => x.p))];
    const birds = {};
    for (const r of todays) {
      for (const [p, holes] of Object.entries(scores[r.id] || {})) {
        for (const [h, v] of Object.entries(holes)) {
          const par = parFor(config, r.id, h);
          if (par && v < par) (birds[p] ||= []).push(`${v === 1 ? 'ace ' : par - v >= 2 ? 'eagle ' : ''}#${h}`);
        }
      }
    }
    const birdTotal = Object.values(birds).reduce((a, l) => a + l.length, 0);
    const birdList = Object.entries(birds).sort((a, b) => b[1].length - a[1].length).slice(0, 3)
      .map(([p, l]) => (l.length === 1 ? `${name(p)} ${l[0]}` : `${name(p)} ×${l.length}`)).join(' · ');
    const skinsWon = computeSkins(config, scores, ids, SKIN_STAKE).holes.filter((h) => h.winner && todays.some((r) => r.id === h.roundId));
    const done = standings.matches.filter((m) => todays.some((r) => r.id === m.match.roundId) && !isTeamMatch(m.match) && m.result.done);
    const close = done.filter((m) => m.result.leader === null || (m.result.up === 1 && m.result.remaining === 0));
    const big = done.filter((m) => m.result.leader !== null).sort((a, b) => b.result.up - a.result.up)[0];
    const star = (k, v, d, cls = '') => `<div class="rc-star"><div class="rc-k">${k}</div><div class="rc-v ${cls}">${v}</div><div class="rc-d">${d}</div></div>`;
    const fourth = close.length
      ? star('Closest finish', `${close.length} went to 18`, close.slice(0, 2).map((m) => `${esc(sideLabel(m.match.sides[0]))} v ${esc(sideLabel(m.match.sides[1]))}`).join(' · '))
      : big ? star('Biggest win', esc(big.result.status.replace('Won ', '')), esc(sideLabel(big.match.sides[big.result.leader]))) : '';
    results += `<div class="rc-sec"><div class="rc-h">Stars of the day</div><div class="rc-stars">
      ${low !== null ? star('Low round', low, lowWho.map(name).join(', ')) : ''}
      ${star('Birdies 🐦', birdTotal, birdTotal ? birdList : 'None. Ice cold 🥶', 'red')}
      ${!todays.some((r) => r.skins) ? '' : star('Skins 💰', `${skinsWon.length} won`, skinsWon.length ? `${skinsWon.slice(0, 4).map((h) => `${name(h.winner)} #${h.hole}`).join(' · ')} · $${SKIN_STAKE * (ids.length - 1)} each` : 'All pushed')}
      ${fourth}
    </div></div>`;
  }

  // ---- Tomorrow, or the wrap-up after Tuesday ----
  let next = '';
  const strokeLine = (ms) => {
    const by = {};
    ms.filter((m) => !isTeamMatch(m)).forEach((m) => Object.entries(m.strokes || {}).forEach(([p, hs]) => { (by[p] ||= new Set()); hs.forEach((h) => by[p].add(h)); }));
    const list = Object.entries(by).map(([p, hs]) => `${name(p)} ${[...hs].sort((a, b) => a - b).join(', ')}`);
    return `<div class="rc-stk">${list.length ? `● Strokes: ${list.join(' · ')}` : 'No strokes: straight up'}</div>`;
  };
  if (tomorrow.length) {
    const all = buildMatches(config);
    const blocks = tomorrow.map((r) => {
      const head = `<div class="rc-nt"><b>${esc(r.course)} · ${roundDay(r)}</b><span>${r.tees?.length ? `First tee ${esc(r.tees[0])}` : ''}</span></div>`;
      if (r.pending) {
        const why = r.waitingOn === 'draft' ? "Teams set by tonight's draft"
          : r.needsPicks ? `Matchups set tonight · ${esc(teamName(config, r.leader))} finished first` : 'Matchups TBD';
        return `${head}<div class="rc-ng"><div class="rc-m">${why}</div></div>`;
      }
      if (r.format === 'teamstroke') {
        return `${head}<div class="rc-ng"><div class="rc-m">Team stroke play, all 8 count (12s take ${TEAMSTROKE_STROKES} off) + the birdie point</div>
          ${r.groups.map((g, gi) => `<div class="rc-m"><span class="rc-kk">${esc(r.tees?.[gi] || `Group ${gi + 1}`)}</span><span>${groupPlayers(config, g).map((p) => name(p.id)).join(', ')}</span></div>`).join('')}</div>`;
      }
      return head + r.groups.map((g, gi) => {
        const ms = all.filter((m) => m.roundId === r.id && m.group === gi);
        const vs = (m) => `${m.sides[0].players.map(name).join(' &amp; ')} v ${m.sides[1].players.map(name).join(' &amp; ')}`;
        const lines = r.format === 'escalating'
          ? `<div class="rc-m"><span class="rc-kk">Front 9</span><span>${ms.filter((m) => m.holes[0] === 1).map(vs).join(' · ')}</span></div>
             <div class="rc-m"><span class="rc-kk">Back 9</span><span>${ms.filter((m) => m.holes[0] !== 1).map(vs).join(' · ')}</span></div>`
          : `<div class="rc-m"><span class="rc-kk">Best ball</span><span>${ms.filter((m) => m.type === 'bestball').map(vs).join('')}</span></div>
             <div class="rc-m"><span class="rc-kk">Singles</span><span>${ms.filter((m) => m.type === 'singles').map(vs).join(' · ')}</span></div>`;
        return `<div class="rc-ng"><div class="rc-tee">${esc(r.tees?.[gi] || '')} · Group ${gi + 1}</div>${lines}${strokeLine(ms)}</div>`;
      }).join('');
    }).join('');
    next = `<div class="rc-sec"><div class="rc-h">Tomorrow</div><div class="rc-next">${blocks}</div></div>`;
  } else if (final) {
    const birdies = birdieCounts(config, scores, PLAYER_IDS);
    const top = (val) => {
      const best = Math.max(...PLAYER_IDS.map(val));
      return { best, who: PLAYER_IDS.filter((p) => val(p) === best).map(name).join(', ') };
    };
    const mvp = top((p) => standings.players[p]?.points || 0);
    const bk = top((p) => birdies[p]?.birdies || 0);
    const { net } = computeSkins(config, scores, PLAYER_IDS, SKIN_STAKE);
    const sk = top((p) => net[p]);
    const pay = settleUp(net);
    next = `<div class="rc-sec"><div class="rc-h">The week</div><div class="rc-stars">
        <div class="rc-star"><div class="rc-k">MVP</div><div class="rc-v">${fmtQuarter(mvp.best)} pts</div><div class="rc-d">${mvp.who}</div></div>
        <div class="rc-star"><div class="rc-k">Birdie king 🐦</div><div class="rc-v red">${bk.best}</div><div class="rc-d">${bk.who}</div></div>
      </div></div>
      <div class="rc-sec"><div class="rc-h">Skins settle-up 💰 <small>${sk.best > 0 ? `Top: ${sk.who} +$${sk.best}` : ''}</small></div>
        <div class="rc-next"><div class="rc-ng">${pay.length ? pay.map((x) => `<div class="rc-m">${name(x.from)} → ${name(x.to)} <b class="rc-amt">$${x.amount}</b></div>`).join('') : '<div class="rc-m">Nobody owes anybody</div>'}</div></div></div>`;
  }

  return `<div class="rc-top"><div class="rc-brand"><b>BUCKLE UP</b><span>${esc(TRIP.short)} · ${esc(TRIP.shortDates)}</span></div>${top}</div>
    ${results}${next}
    <div class="rc-foot"><span>${esc(location.host)}</span><span>Full scores in the app</span></div>`;
}

let html2canvasLoad;
function loadHtml2canvas() {
  html2canvasLoad ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
    s.onload = () => resolve(window.html2canvas);
    s.onerror = () => { html2canvasLoad = null; reject(new Error("Couldn't load the image maker. Check your signal and try again.")); };
    document.head.appendChild(s);
  });
  return html2canvasLoad;
}

function openRecap() {
  const date = recapDay();
  if (!date || document.querySelector('.rc-overlay')) return;
  const el = document.createElement('div');
  el.className = 'rc-overlay';
  el.innerHTML = `<div class="rc-scroll"><div class="rc-card">${recapCard(date)}</div><p class="rc-hint" hidden></p></div>
    <div class="rc-actions">${isAdmin() ? '<button class="btn rc-share">📲 Share</button>' : ''}<button class="btn ghost rc-close">Close</button></div>`;
  document.body.appendChild(el);
  el.querySelector('.rc-close').addEventListener('click', () => el.remove());
  el.querySelector('.rc-share')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.textContent = 'Making the image…';
    try {
      const h2c = await loadHtml2canvas();
      const card = el.querySelector('.rc-card');
      const canvas = await h2c(card, { scale: 3, backgroundColor: '#f4efe3', useCORS: true, logging: false });
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
      const file = new File([blob], `buckle-up-${date}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] }).catch((err) => { if (err.name !== 'AbortError') throw err; });
      } else {
        // No share sheet: show the image so it can be saved with a long press.
        const img = new Image();
        img.src = canvas.toDataURL('image/png');
        img.className = 'rc-img';
        card.replaceWith(img);
        const hint = el.querySelector('.rc-hint');
        hint.hidden = false;
        hint.textContent = 'Press and hold the image to save or share it.';
      }
    } catch (err) {
      showError(err);
    } finally {
      btn.disabled = false;
      btn.textContent = '📲 Share';
    }
  });
}

// ---------- Score entry ----------

// Scores tab: enter scores hole by hole, or flip to the scorecards.
function renderScores() {
  const card = ui.scoresView === 'card';
  const toggle = `<div class="view-toggle">
    <button class="${card ? '' : 'on'}" data-action="scores-view" data-id="enter">✏️ Enter scores</button>
    <button class="${card ? 'on' : ''}" data-action="scores-view" data-id="card">📋 Scorecards</button>
  </div>`;
  return toggle + (card ? renderCards() : renderEntry());
}

// What's being played on a hole, for the badge and the match bar.
function segmentLabel(round, hole) {
  const [front] = halvesOf(round);
  const isFront = front.includes(hole);
  if (round.format === 'stroke') return ['Stroke play', SOLO ? 'Stroke play' : 'Captain Round'];
  if (round.format === 'teamstroke') return ['Team stroke', 'Team stroke play'];
  if (round.format === 'games') {
    const game = round.games[isFront ? 0 : 1];
    return [GAME_LABELS[game], `${GAME_LABELS[game]} · ${isFront ? 'Front' : 'Back'} 9`];
  }
  if (round.format === 'nines' && round.groups[0]?.nines?.[0]?.full) return ['Stroke play', `${holesOf(round).length}-hole stroke play`];
  const six = round.format === 'nines' && round.groups[0]?.nines?.find((n) => n.from && hole >= n.from && hole <= n.to);
  if (six) {
    const what = six.game ? GAME_LABELS[six.game] : six.seed ? 'TBD' : six.a ? 'Best Ball' : 'Singles';
    return [what, `Holes ${six.from}–${six.to} · ${what}`];
  }
  if (round.format === 'nines' && round.label) {
    const n = round.groups[0].nines.filter((x) => !x.full)[isFront ? 0 : 1];
    const what = !n ? round.label : n.stroke ? 'Stroke play' : n.seed ? 'TBD' : n.a ? 'Best Ball' : n.weight > 1 ? 'Championship Singles' : 'Singles';
    return [what, `${isFront ? 'Front' : 'Back'} 9 · ${what}`];
  }
  if (round.format === 'nines') return ['Best ball + singles', `${isFront ? 'Front' : 'Back'} 9 matches`];
  if (round.format === 'escalating') return isFront ? ['Singles · 1 pt', 'Front 9 singles'] : [`Singles · ${ESCALATING_BACK_POINTS} pt${ESCALATING_BACK_POINTS === 1 ? '' : 's'}`, 'Back 9 singles'];
  return isFront ? ['Best Ball', 'Best ball match'] : ['Singles', 'Singles matches'];
}

function renderEntry() {
  const config = view;
  const { scores } = store;
  const round = currentRound();
  if (!round) return '<p class="empty">No rounds enabled. Turn one on in Setup.</p>';
  if (round.pending) return `${roundChips(round.id)}${pendingNote(config, round)}`;

  if (ui.group == null || !round.groups[ui.group]) {
    const mine = ui.me ? round.groups.findIndex((g) => inGroup(config, g, ui.me)) : -1;
    ui.group = Math.max(0, mine);
  }
  const all = holesOf(round);
  const [front] = halvesOf(round);
  if (!all.includes(ui.hole)) ui.hole = all[all.length - 1];
  const group = round.groups[ui.group];
  const hole = ui.hole;
  const last = all.length;
  const roundScores = scores[round.id] || {};
  const players = groupPlayers(config, group);
  const isFront = front.includes(hole);
  const par = parFor(config, round.id, hole);
  const [badge, segment] = segmentLabel(round, hole);

  // Holes where someone in this group gets a handicap stroke.
  // A seeded nine that's still waiting on the standings shows its strokes too.
  const waiting = pendingStrokes(config, round);
  const strokeHoles = new Set([...buildMatches(config)
    .filter((m) => m.roundId === round.id && m.group === ui.group && !m.bonus)
    .flatMap((m) => Object.values(m.strokes || {}).flat()), ...Object.values(waiting).flat()]);
  const holeBtns = all.map((h) => {
    const complete = players.every((p) => roundScores[p.id]?.[h]);
    const some = players.some((p) => roundScores[p.id]?.[h]);
    return `<button class="hole ${h === hole ? 'on' : ''} ${complete ? 'full' : some ? 'part' : ''} ${strokeHoles.has(h) ? 'sh' : ''}"
      data-action="hole" data-hole="${h}">${h}</button>${h === front[front.length - 1] ? '<span class="turn"></span>' : ''}`;
  }).join('');

  const bStreak = (pid) => {
    const n = birdieStreak(config, round.id, roundScores[pid]);
    return n >= 2 ? `<span class="streak hot" title="${n} birdies in a row">🐦🔥${n}</span>` : '';
  };
  const canScore = isPlayer();
  // Handicap strokes on this hole: in the group's matches (Quicksands has
  // none per hole: 12s just take strokes off the total).
  const segmentMatches = buildMatches(config)
    .filter((m) => m.roundId === round.id && (m.group === ui.group || m.group === -1) && m.holes.includes(hole));
  const getsStroke = new Set([...segmentMatches.filter((m) => !isTeamMatch(m) && !m.bonus)
    .flatMap((m) => Object.entries(m.strokes || {}).filter(([, hs]) => hs.includes(hole)).map(([pid]) => pid)),
    ...Object.entries(waiting).filter(([, hs]) => hs.includes(hole)).map(([pid]) => pid)]);
  // Quicksands: 12s have their strokes off the total from the start, so no stroke holes.
  const off = segmentMatches.filter((m) => m.allowance).flatMap((m) => Object.keys(m.allowance))
    .filter((pid) => players.some((p) => p.id === pid));
  const strokeNote = getsStroke.size
    ? `<div class="stroke-note">${strokeDot} Stroke hole: <b>${[...getsStroke].map((pid) => esc(playerName(pid))).join(' & ')}</b> ${getsStroke.size > 1 ? 'get' : 'gets'} a stroke</div>`
    : off.length ? `<div class="stroke-note">${strokeDot} <b>${off.map((pid) => esc(playerName(pid))).join(' & ')}</b>: ${TEAMSTROKE_STROKES} strokes already off ${off.length > 1 ? 'their totals' : 'his total'}. No stroke holes here.</div>` : '';
  // A scramble nine: one row per pair, and a tap scores both partners.
  const scramblePairs = segmentMatches.filter((m) => m.game === 'scramble').flatMap((m) => m.sides.map((sd) => ({ team: sd.team, ids: sd.players })));
  const entryRows = scramblePairs.length ? scramblePairs.map((sp) => ({ id: sp.ids[0], team: sp.team, mate: sp.ids[1], label: sp.ids.map(playerName).join(' & ') }))
    : players.map((p) => ({ ...p, label: playerName(p.id) }));
  const rows = entryRows.map((p) => {
    const v = roundScores[p.id]?.[hole];
    const done = all.filter((h) => roundScores[p.id]?.[h]);
    const total = done.reduce((a, h) => a + roundScores[p.id][h], 0);
    const toPar = done.reduce((a, h) => a + roundScores[p.id][h] - (parFor(config, round.id, h) || 0), 0);
    // One tap per score: eagle through triple bogey (the max). Tap the
    // selected number again to clear it.
    const quick = canScore && par ? `<div class="quick" style="--n:${scoreChoices(par).length}">${scoreChoices(par).map((n) => `
      <button class="q ${v === n ? 'on' : ''}" data-action="set-score" data-player="${p.id}"${p.mate ? ` data-pair="${p.mate}"` : ''} data-value="${n}">
        <span class="qn ${scoreMark(n, par)}">${n}</span><small>${scoreName(n, par)}</small></button>`).join('')}</div>` : '';
    return `<div class="entry-row">
      <div class="entry-top">
        ${teamDot(p.team)}
        <div class="entry-name">${esc(p.label)}${getsStroke.has(p.id) ? ` <span class="stk-tag">${strokeDot} Stroke${v ? ` · net ${v - 1}` : ''}</span>` : ''}${bStreak(p.id)}<small>${total ? `${total} · ${fmtToPar(toPar)}` : ''}</small></div>
        <div class="stepper"><output class="${v ? '' : 'blank'}">${v ? marked(v, par) : '–'}</output></div>
      </div>
      ${quick}
    </div>`;
  }).join('');

  const skinHole = round.skins === 'all' || (round.skins === 'par3' && par === 3);
  let below = '';
  if (round.format === 'stroke') {
    below = captainBoard(config, round);
  } else {
    below = `<div class="bc-wrap bc-mini">
      <div class="bc-session"><span>${segment}</span><span>${round.format === 'teamstroke' ? 'Both groups' : groupTitle(round, ui.group)}</span></div>
      ${segmentMatches.map((m) => broadcastCard(config, m, computeMatch(m, roundScores))).join('')}
    </div>`;
  }

  return `
    ${roundChips(round.id)}
    <div class="seg">${round.groups.map((g, gi) => `
      <button class="${gi === ui.group ? 'on' : ''}" data-action="group" data-group="${gi}">
        ${groupTitle(round, gi)}<small>${groupLabel(config, g)}</small>
      </button>`).join('')}</div>
    <div class="holes" style="--holes:${last}">${holeBtns}</div>
    <div class="card entry">
      <div class="entry-head">
        <div><div class="hole-num">Hole ${hole}${skinHole ? ' <span class="skin-tag">💰 Skin</span>' : ''}</div>
        <div class="hole-par">Par ${par ?? '–'}${HOLE_HANDICAPS[round.id] ? ` · Hcp ${HOLE_HANDICAPS[round.id][hole - 1]}` : ''}${par ? ` <span class="hole-max">Max ${par + MAX_OVER_PAR}</span>` : ''}</div></div>
        <span class="badge ${isFront ? 'bb' : 'sg'}">${badge}</span>
      </div>
      ${strokeNote}
      ${rows}
      ${canScore ? '' : locked() ? '<p class="spectator-note">🔒 The trip is final. Scores are locked.</p>' : `<p class="spectator-note">👀 Spectator view: only players enter scores.${ui.me ? '' : ' <button class="link" data-action="change-me">Are you a player?</button>'}</p>`}
      <div class="nav-row">
        <button class="btn ghost" data-action="hole" data-hole="${Math.max(1, hole - 1)}" ${hole === 1 ? 'disabled' : ''}>← Hole ${hole - 1 || ''}</button>
        <button class="btn" data-action="hole" data-hole="${Math.min(last, hole + 1)}" ${hole === last ? 'disabled' : ''}>Hole ${hole < last ? hole + 1 : ''} →</button>
      </div>
    </div>
    ${below}`;
}

// ---------- Scorecards ----------

function scorecard(match, res, roundScores, pars) {
  const holes = match.holes;
  const playerRows = match.sides.flatMap((side) => side.players.map((p) => {
    const vals = holes.map((h) => roundScores?.[p]?.[h]);
    const tot = vals.filter(Boolean).reduce((a, b) => a + b, 0);
    return `<tr><th>${teamDot(side.team)}${esc(playerName(p))}</th>
      ${vals.map((v, i) => {
        const h = res.holes[i];
        const hole = match.holes[i];
        const counted = match.type === 'bestball' && !match.game && v && netScore(match, p, hole, v) === (side === match.sides[0] ? h.a : h.b);
        const stroke = match.strokes?.[p]?.includes(hole);
        return `<td class="${counted ? 'counted' : ''} ${stroke ? 'has-stk' : ''}">${marked(v, pars?.[hole])}${stroke ? strokeDot : ''}</td>`;
      }).join('')}<td class="tot">${tot || ''}</td></tr>`;
  }));
  const status = res.holes.map((h) => {
    if (h.diff === null) return '<td></td>';
    if (h.diff === 0) return '<td class="st">AS</td>';
    const leader = h.diff > 0 ? 0 : 1;
    return `<td class="st" style="color:${teamColor(match.sides[leader].team)}">${Math.abs(h.diff)}</td>`;
  }).join('');
  return `<div class="sc-wrap"><table class="sc">
    <thead><tr><th>Hole</th>${holes.map((h) => `<th>${h}</th>`).join('')}<th>Tot</th></tr></thead>
    <tbody>${playerRows.join('')}
      <tr class="status-row"><th>Match</th>${status}<td></td></tr>
    </tbody></table></div>`;
}

// Traditional 18-hole card for the whole field, marked up like a paper card.
function courseCard(config, round, roundScores) {
  const pars = config.pars?.[round.id] || {};
  const [FRONT, BACK] = halvesOf(round);
  const sum = (holes, fn) => holes.reduce((a, h) => a + (fn(h) || 0), 0);
  const nine = (holes, fn, cls = '') => holes.map((h) => `<td class="${cls}">${fn(h)}</td>`).join('');
  const parOut = sum(FRONT, (h) => pars[h]);
  const parIn = sum(BACK, (h) => pars[h]);

  const pro = ACTIVE_TRIP.PROS?.rounds?.[round.id];
  const proAvg = (h) => pro.avg[h - 1].toFixed(1);
  const proRow = pro ? `<tr class="par-row pro-row"><th>${esc(ACTIVE_TRIP.PROS.short)}</th>${nine(FRONT, proAvg)}<td class="sub">${sum(FRONT, (h) => pro.avg[h - 1]).toFixed(1)}</td>
        ${nine(BACK, proAvg)}<td class="sub">${sum(BACK, (h) => pro.avg[h - 1]).toFixed(1)}</td><td class="tot">${pro.avg.reduce((a, b) => a + b, 0).toFixed(1)}</td><td></td></tr>` : '';
  const rows = round.groups.map((g, gi) => groupPlayers(config, g).map(({ id: p, team: t }, pi) => {
    const sc = roundScores[p] || {};
    const played = holesOf(round).filter((h) => sc[h]);
    const out = sum(FRONT, (h) => sc[h]);
    const inn = sum(BACK, (h) => sc[h]);
    const toPar = played.reduce((a, h) => a + sc[h] - (pars[h] || 0), 0);
    const toParTxt = !played.length ? '' : toPar === 0 ? 'E' : toPar > 0 ? `+${toPar}` : String(toPar);
    return `<tr class="${gi > 0 && pi === 0 ? 'group-start' : ''}">
      <th>${teamDot(t)}${esc(playerName(p))}</th>
      ${nine(FRONT, (h) => marked(sc[h], pars[h]))}<td class="sub">${out || ''}</td>
      ${nine(BACK, (h) => marked(sc[h], pars[h]))}<td class="sub">${inn || ''}</td>
      <td class="tot">${out + inn || ''}</td><td class="topar ${toPar < 0 ? 'under' : ''}">${toParTxt}</td>
    </tr>`;
  }).join('')).join('');

  return `<div class="card sc-card"><div class="sc-wrap"><table class="sc full">
    <thead><tr><th>Hole</th>${FRONT.map((h) => `<th>${h}</th>`).join('')}<th>Out</th>
      ${BACK.map((h) => `<th>${h}</th>`).join('')}<th>In</th><th>Tot</th><th>±</th></tr></thead>
    <tbody>
      <tr class="par-row"><th>Par</th>${nine(FRONT, (h) => pars[h] ?? '')}<td class="sub">${parOut}</td>
        ${nine(BACK, (h) => pars[h] ?? '')}<td class="sub">${parIn}</td><td class="tot">${parOut + parIn}</td><td></td></tr>
      ${proRow}
      ${rows}
    </tbody></table></div></div>`;
}

// ---------- Against the pros (trips with PROS) ----------

const fmtPar = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : String(n));
const courseShort = (round) => esc(round.course.replace('Torrey Pines ', ''));

// His score on a hole for the pros' board: gross, less a stroke on the
// hardest holes for a player with a handicap here (PROS.hcp).
function proScore(round, p, h, v) {
  const hcp = ACTIVE_TRIP.PROS?.hcp?.[p] || 0;
  const si = HOLE_HANDICAPS?.[round.id]?.[h - 1];
  return v - (hcp && si && si <= Math.round(hcp * holesOf(round).length / 18) ? 1 : 0);
}
const netTag = (p) => (ACTIVE_TRIP.PROS?.hcp?.[p] ? ` <small class="pro-net">net · ${ACTIVE_TRIP.PROS.hcp[p]}</small>` : '');

// Where a score would land among the pros' (lower is better).
function proRank(list, score) {
  return { pos: list.filter((s) => s < score).length + 1, tied: list.includes(score), of: list.length + 1 };
}

// The four of us as one team: the best score on each hole (Bracken's net),
// counted once all four have it.
function bestBall(round, roundScores) {
  const holes = holesOf(round).filter((h) => PLAYER_IDS.every((p) => isScore(roundScores[p]?.[h])));
  const tot = holes.reduce((a, h) => a + Math.min(...PLAYER_IDS.map((p) => proScore(round, p, h, roundScores[p][h]))), 0);
  return { holes, tot, done: holes.length === holesOf(round).length };
}

// Each of us on this course against every pro's round on it.
function prosRoundCard(config, round, roundScores) {
  const P = ACTIVE_TRIP.PROS;
  const pro = P?.rounds?.[round.id];
  if (!pro) return '';
  const pars = config.pars?.[round.id] || {};
  const list = P.field.map((r) => r[pro.col]);
  const avg = list.reduce((a, b) => a + b, 0) / list.length;
  const best = P.field.reduce((a, r) => (r[pro.col] < a[pro.col] ? r : a));
  const worst = P.field.reduce((a, r) => (r[pro.col] > a[pro.col] ? r : a));
  const rows = PLAYER_IDS.map((p) => {
    const sc = roundScores[p] || {};
    const played = holesOf(round).filter((h) => isScore(sc[h]));
    const name = `<b>${esc(playerName(p))}${netTag(p)}</b>`;
    if (!played.length) return `<div class="pro-line">${name}<span class="muted">Not started</span></div>`;
    const gross = played.reduce((a, h) => a + proScore(round, p, h, sc[h]), 0);
    const vsPros = gross - played.reduce((a, h) => a + pro.avg[h - 1], 0);
    const vs = `${vsPros >= 0 ? '+' : ''}${vsPros.toFixed(1)} on the pros`;
    if (played.length < 18) {
      return `<div class="pro-line">${name}<span>${fmtPar(gross - played.reduce((a, h) => a + (pars[h] || 0), 0))} thru ${played.length} · ${vs}</span></div>`;
    }
    const r = proRank(list, gross);
    const beat = list.filter((s) => s > gross).length;
    const where = beat ? `✅ beat ${beat} pro${beat > 1 ? 's' : ''} · ${r.tied ? 'T' : ''}${ordinal(r.pos)} of ${r.of}`
      : gross > worst[pro.col] ? `❌ last of ${r.of}, ${gross - worst[pro.col]} behind ${esc(worst[0])}` : `❌ tied for last with ${esc(worst[0])}`;
    return `<div class="pro-line">${name}<span><b>${gross}</b> · ${where} · ${vs}</span></div>`;
  }).join('');
  const bb = bestBall(round, roundScores);
  let team = '';
  if (bb.holes.length) {
    const toPar = bb.tot - bb.holes.reduce((a, h) => a + (pars[h] || 0), 0);
    const vs = bb.tot - bb.holes.reduce((a, h) => a + pro.avg[h - 1], 0);
    let where = `${fmtPar(toPar)} thru ${bb.holes.length}`;
    if (bb.done) {
      const r = proRank(list, bb.tot);
      where = `<b>${bb.tot}</b> (${fmtPar(toPar)}) · ${r.tied ? 'T' : ''}${ordinal(r.pos)} of ${r.of}`;
    }
    team = `<div class="pro-line pro-team"><b>🤝 Best ball</b><span>${where} · ${vs >= 0 ? '+' : ''}${vs.toFixed(1)} on the pros</span></div>`;
  }
  return `<div class="card pro-card">
    <div class="pro-title">🏌️ vs the ${esc(P.event)}</div>
    <p class="pro-sub"><b>Beat a pro: ${worst[pro.col] - 1} or better.</b> ${list.length} pro rounds on the ${courseShort(round)}: average ${avg.toFixed(1)}, best ${best[pro.col]} (${esc(best[0])}), worst ${worst[pro.col]} (${esc(worst[0])}). The ${esc(P.short)} row is their average on each hole.</p>
    ${rows}
    ${team}
  </div>`;
}

// Our South + North, gross, on the pros' 36-hole board.
function prosBoard(config, scores) {
  const P = ACTIVE_TRIP.PROS;
  if (!P) return '';
  const ids = Object.keys(P.rounds);
  const rounds = ids.map((id) => config.rounds.find((r) => r.id === id)).filter(Boolean);
  if (rounds.length !== ids.length) return '';
  const pro36 = P.field.map((r) => ({ name: r[0], s: ids.map((id) => r[P.rounds[id].col]) }))
    .map((r) => ({ ...r, tot: r.s.reduce((a, b) => a + b, 0) })).sort((a, b) => a.tot - b.tot);
  const par = rounds.reduce((a, r) => a + holesOf(r).reduce((x, h) => x + (config.pars?.[r.id]?.[h] || 0), 0), 0);
  const ours = PLAYER_IDS.map((p) => {
    const s = rounds.map((r) => {
      const sc = scores[r.id]?.[p] || {};
      return holesOf(r).every((h) => isScore(sc[h])) ? holesOf(r).reduce((a, h) => a + proScore(r, p, h, sc[h]), 0) : null;
    });
    return { p, s, tot: s.every((x) => x != null) ? s.reduce((a, b) => a + b, 0) : null };
  });
  const list = pro36.map((r) => r.tot);
  const last = pro36[pro36.length - 1];
  const lines = ours.map((o) => {
    const name = `<b>${esc(playerName(o.p))}${netTag(o.p)}</b>`;
    if (o.tot == null) {
      // What it takes on the other 18 to get past last place.
      const one = o.s.findIndex((x) => x != null);
      if (one < 0) return `<div class="pro-line">${name}<span class="muted">Needs ${last.tot - 1} or better over the 36</span></div>`;
      const need = last.tot - 1 - o.s[one];
      const other = courseShort(rounds[1 - one]);
      return `<div class="pro-line">${name}<span>${o.s[one]} on the ${courseShort(rounds[one])} · <b>needs ${need} or better on the ${other}</b></span></div>`;
    }
    const r = proRank(list, o.tot);
    const beat = list.filter((s) => s > o.tot).length;
    const where = beat ? `✅ not last! ${r.tied ? 'T' : ''}${ordinal(r.pos)} of ${r.of}, beat ${beat} pro${beat > 1 ? 's' : ''}`
      : o.tot > last.tot ? `❌ dead last, ${o.tot - last.tot} back of ${esc(last.name)}` : `❌ tied for last with ${esc(last.name)}`;
    return `<div class="pro-line">${name}<span><b>${o.tot}</b> (${fmtPar(o.tot - par)}) · ${where}</span></div>`;
  }).join('');
  // The four of us as one best-ball team: can we make the cut?
  const bbs = rounds.map((r) => bestBall(r, scores[r.id] || {}));
  const bbTot = bbs.every((b) => b.done) ? bbs[0].tot + bbs[1].tot : null;
  const bbHoles = bbs.reduce((a, b) => a + b.holes.length, 0);
  let teamLine;
  if (bbTot != null) {
    const r = proRank(list, bbTot);
    teamLine = bbTot <= P.cut
      ? `<b>${bbTot}</b> (${fmtPar(bbTot - par)}) · ✅ made the cut! ${r.tied ? 'T' : ''}${ordinal(r.pos)} of ${r.of}`
      : `<b>${bbTot}</b> (${fmtPar(bbTot - par)}) · ❌ missed the cut by ${bbTot - P.cut} · ${r.tied ? 'T' : ''}${ordinal(r.pos)} of ${r.of}`;
  } else if (!bbHoles) {
    teamLine = `<span class="muted">Needs ${P.cut} or better over the 36</span>`;
  } else {
    const parThru = rounds.reduce((a, r, i) => a + bbs[i].holes.reduce((x, h) => x + (config.pars?.[r.id]?.[h] || 0), 0), 0);
    const thru = bbs[0].tot + bbs[1].tot;
    const done = bbs.findIndex((b) => b.done);
    teamLine = done >= 0 && !bbs[1 - done].holes.length
      ? `${bbs[done].tot} on the ${courseShort(rounds[done])} · <b>needs ${P.cut - bbs[done].tot} or better on the ${courseShort(rounds[1 - done])}</b>`
      : `${fmtPar(thru - parThru)} thru ${bbHoles} · the cut is ${fmtPar(P.cut - par)}`;
  }
  const team = `<div class="pro-team-box">
      <div class="pro-title">🤝 Can we make the cut?</div>
      <p class="pro-sub">All four of us as one team, best ball: the low score on each hole${Object.keys(P.hcp || {}).length ? ` (${Object.keys(P.hcp).map((p) => esc(playerName(p))).join(', ')} net)` : ''}, South + North. The ${esc(P.short)} cut was <b>${P.cut} (${fmtPar(P.cut - par)})</b>.</p>
      <div class="pro-line pro-team"><b>Best ball</b><span>${teamLine}</span></div>
    </div>`;
  // The full board, with us slotted in.
  const open = ui.info === 'pros';
  let full = '';
  if (open) {
    const all = [...pro36, ...ours.filter((o) => o.tot != null).map((o) => ({ name: `${playerName(o.p)}${ACTIVE_TRIP.PROS.hcp?.[o.p] ? ' (net)' : ''}`, s: o.s, tot: o.tot, us: true })),
      ...(bbTot != null ? [{ name: 'Us (best ball)', s: bbs.map((b) => b.tot), tot: bbTot, us: true }] : [])]
      .sort((a, b) => a.tot - b.tot || !!a.us - !!b.us);
    let cutDrawn = false;
    full = `<div class="pro-full">${all.map((r) => {
      const pos = all.findIndex((x) => x.tot === r.tot) + 1;
      const tied = all.filter((x) => x.tot === r.tot).length > 1;
      let cut = '';
      if (!cutDrawn && r.tot > P.cut) { cutDrawn = true; cut = `<div class="pro-cut">✂️ Cut line · ${P.cut} (${fmtPar(P.cut - par)})</div>`; }
      return `${cut}<div class="pro-row ${r.us ? 'us' : ''}"><span>${tied ? 'T' : ''}${pos}</span><span>${esc(r.name)}</span><span>${r.s.join('-')}</span><span>${r.tot}</span></div>`;
    }).join('')}</div>`;
  }
  return `<section>
    <h2>vs the Pros 🏌️</h2>
    <div class="card pro-card">
      <div class="pro-title">Don't finish last at Torrey</div>
      <p class="pro-sub">The pros at the ${esc(P.event)} played the South and the North for their first two rounds. Last of the ${pro36.length} was ${esc(last.name)} at ${last.tot} (${last.s.join('-')}). Beat him with your gross South + North: <b>${last.tot - 1} or better</b>.${Object.keys(P.hcp || {}).length ? ` ${Object.entries(P.hcp).map(([p, h]) => `${esc(playerName(p))} plays off his ${h}`).join(', ')} (net).` : ''}</p>
      ${lines}
      ${team}
      <button class="info-btn ${open ? 'on' : ''}" data-action="info" data-id="pros">${open ? 'Hide' : 'Show'} the full board ${open ? '▴' : '▾'}</button>
      ${full}
    </div>
  </section>`;
}

function renderCards() {
  const config = view;
  const { scores } = store;
  const round = currentRound();
  if (!round) return '<p class="empty">No rounds enabled.</p>';
  const title = `<h2>${esc(round.course)} · ${esc(round.day)}</h2>`;
  if (round.pending) {
    return `${roundChips(round.id)}${title}${courseCard(config, { ...round, groups: [] }, {})}${pendingNote(config, round)}`;
  }
  const roundScores = scores[round.id] || {};
  const pars = config.pars?.[round.id];
  const matches = buildMatches(config).filter((m) => m.roundId === round.id);
  let extra = '';
  if (round.format === 'stroke') {
    extra = captainBoard(config, round);
  } else if (round.format === 'teamstroke') {
    extra = `<h2>Team totals</h2><div class="bc-wrap">${matches.map((m) => strokeCard(config, m, computeMatch(m, roundScores))).join('')}</div>`;
  } else {
    extra = `<h2>Match cards</h2>
    ${round.groups.map((g, gi) => `
      <h3>${groupTitle(round, gi)} · ${groupLabel(config, g)}</h3>
      ${matches.filter((m) => m.group === gi).map((m) => {
        const res = computeMatch(m, roundScores);
        if (m.type === 'ninestroke') return `<div class="bc-wrap">${nineStrokeCard(config, m, res)}</div>`;
        return `<div class="card sc-card">${matchCard(m, res, { compact: true })}${scorecard(m, res, roundScores, pars)}</div>`;
      }).join('')}`).join('')}
    <div class="legend"><span><span class="mk counted-swatch">4</span> Counted for best ball</span><span>${strokeDot} Handicap stroke</span><span>Max score: triple bogey</span></div>`;
  }
  return `
    ${roundChips(round.id)}
    ${title}
    ${courseCard(config, round, roundScores)}
    ${prosRoundCard(config, round, roundScores)}
    ${LEGEND}
    ${extra}`;
}

// ---------- Trip ----------

function renderTrip() {
  const recap = !SOLO && tripFinal(view, store.scores)
    ? '<button class="card recap-link" data-action="tab" data-tab="recap">🏆 <b>Trip recap is ready</b> · standings, awards, best photos →</button>' : '';
  return `
    ${recap}
    <div class="hero">
      <div class="hero-dates">${esc(TRIP.dates)}</div>
      <div class="hero-tag">${esc(TRIP.tagline)}</div>
    </div>
    ${ITINERARY.map((d) => `
      <article class="card day">
        <header><div><b>${d.day}</b> <span class="muted">${d.date}</span></div><div class="day-title">${esc(d.title)}</div></header>
        <ul>${d.items.map((it) => `
          <li><span class="ico">${it.icon}</span><div>
            ${it.time ? `<b>${esc(it.time)}</b> · ` : ''}${esc(it.text)}
            ${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</div></li>`).join('')}
          ${d.stay ? `<li><span class="ico">🛏️</span><div>Stay: <b>${esc(d.stay.name)}</b></div></li>` : ''}
        </ul>
      </article>`).join('')}
    ${FLIGHTS.length ? `<h2>Flights</h2>
    <div class="card">${FLIGHTS.map((f) => `<div class="kv"><b>✈️ ${f.route}</b><span>${f.when}</span></div>`).join('')}</div>` : ''}
    ${tripsCard()}
    <p class="app-version">App version ${APP_VERSION}</p>`;
}

// ---------- History: the record book across every trip ----------

// Finished trips never change, so their summaries are worked out once.
let pastSummaries = null;
function historyBook() {
  pastSummaries ||= Object.fromEntries(TRIPS.filter((t) => t !== ACTIVE_TRIP && t.SNAPSHOT)
    .map((t) => [t.ID, tripSummary(t, withDefaults(t.SNAPSHOT.config, t.DEFAULT_CONFIG), t.SNAPSHOT.scores)]));
  const trips = TRIPS.map((t) => (t === ACTIVE_TRIP ? tripSummary(t, store.config, store.scores) : pastSummaries[t.ID])).filter(Boolean);
  return { trips, book: allTime(trips) };
}

function renderHistory() {
  const { trips, book } = historyBook();
  const name = (id) => esc(book.players[id]?.name || playerName(id));
  const rec = (r) => `${r.w}-${r.l}-${r.h}`;
  const where = (x) => `${esc(x.course)} · ${esc(x.trip)} ${x.year}`;

  // Trophy case: every trip, newest first.
  const trophies = trips.map((t) => {
    const c = t.champion;
    let main;
    let sub;
    if (t.final && c && !c.tied) {
      main = `🏆 ${esc(c.label)}`;
      sub = c.team ? `${c.players.map(name).join(', ')} · ${fmtHalf(c.points)}–${fmtHalf(c.against)}` : `${fmtHalf(c.points)} points`;
    } else if (t.final) {
      main = 'Tied';
      sub = 'Decided by putt-off';
    } else if (c && (c.points || Object.values(t.players).some((p) => p.rounds.length))) {
      main = `Live · ${esc(c.label)} leads`;
      sub = `${fmtHalf(c.points)} points so far`;
    } else {
      main = 'Up next';
      sub = 'The trophy is up for grabs';
    }
    return `<div class="ht-trip ${t.final ? 'done' : ''}">
      <div class="ht-year">${t.year}</div>
      <div class="ht-body"><div class="ht-name">${esc(t.name)} <small>${esc(t.place)} · ${esc(t.dates)}</small></div>
        <div class="ht-champ">${main}</div><div class="ht-sub">${sub}</div></div>
    </div>`;
  }).join('');

  // All-time table: titles, then points.
  const rows = Object.values(book.players).sort((a, b) => b.titles.length - a.titles.length || b.points - a.points || a.name.localeCompare(b.name));
  const pick = ui.histPlayer && book.players[ui.histPlayer] ? ui.histPlayer : (book.players[ui.me] ? ui.me : rows[0]?.id);
  const table = `<div class="card hist-table">
    <div class="hist-row head"><span>Player</span><span>🏆</span><span>W-L-H</span><span>Pts</span><span>Avg</span></div>
    ${rows.map((r) => `<button class="hist-row ${r.id === pick ? 'on' : ''}" data-action="hist-player" data-player="${r.id}">
      <span><b>${esc(r.name)}</b><small>${r.trips} trip${r.trips === 1 ? '' : 's'}</small></span>
      <span>${r.titles.length || '–'}</span><span>${rec(r)}</span><span>${fmtHalf(r.points)}</span>
      <span>${r.avg ? r.avg.toFixed(1) : '–'}</span></button>`).join('')}
  </div>`;

  // The picked player's page.
  let player = '';
  const p = book.players[pick];
  if (p) {
    const opps = rows.filter((o) => o.id !== p.id).map((o) => ({ o, hh: careerH2H(book, p.id, o.id) })).filter((x) => x.hh.games.length);
    const pals = rows.filter((o) => o.id !== p.id).map((o) => ({ o, r: book.partners[[p.id, o.id].sort().join('|')] })).filter((x) => x.r);
    const stat = (k, v) => `<div class="hp-stat"><b>${v}</b><span>${k}</span></div>`;
    player = `<div class="card hist-player">
      <div class="hp-head"><div class="hp-name">${esc(p.name)}</div>
        <div class="hp-titles">${p.titles.length ? p.titles.map((t) => `🏆 ${esc(t.trip)} ${t.year}${t.team ? ` <small>(${esc(t.team)})</small>` : ''}`).join('<br>') : 'Still chasing a title'}</div></div>
      <div class="hp-stats">
        ${stat('Record', rec(p))}${stat('Points', fmtHalf(p.points))}${stat('Rounds', p.played)}
        ${stat('Avg', p.avg ? p.avg.toFixed(1) : '–')}${stat('Birdies', p.birdies)}${stat('Skins', `${p.skinsWon}${p.skinsNet ? ` · ${p.skinsNet > 0 ? '+' : '−'}$${Math.abs(p.skinsNet)}` : ''}`)}
      </div>
      ${p.best ? `<div class="kv"><span>Best round</span><b>${p.best.gross} <small>${where(p.best)}</small></b></div>` : ''}
      ${p.aces.length ? `<div class="kv"><span>Hole in one</span><b>${p.aces.map((a) => `⛳ ${esc(a.course)} #${a.hole}`).join(', ')}</b></div>` : ''}
      ${p.eagles ? `<div class="kv"><span>Eagles</span><b>${p.eagles}</b></div>` : ''}
      ${opps.length ? `<div class="hp-sub">Head to head · singles</div>${opps.map(({ o, hh }) => `
        <div class="kv"><span>vs ${esc(o.name)}</span><b class="${hh.w > hh.l ? 'hh-up' : hh.w < hh.l ? 'hh-down' : ''}">${hh.w}-${hh.l}-${hh.h}</b></div>`).join('')}` : ''}
      ${pals.length ? `<div class="hp-sub">With a partner · best ball</div>${pals.map(({ o, r }) => `
        <div class="kv"><span>with ${esc(o.name)}</span><b>${rec(r)}</b></div>`).join('')}` : ''}
    </div>`;
  }

  // Records.
  const R = book.records;
  const lines = [];
  if (R.low) lines.push(['Low round', `${R.low.gross} <small>(${fmtToPar(R.low.toPar)})</small>`, `${name(R.low.player)} · ${where(R.low)}`]);
  if (R.birdies) lines.push(['Most birdies, one round', `${R.birdies.birdies}`, `${name(R.birdies.player)} · ${where(R.birdies)}`]);
  if (R.win) lines.push(['Biggest win', esc(R.win.status.replace('Won ', '')), `${R.win.winners.map(name).join(' & ')} over ${R.win.losers.map(name).join(' & ')} · ${esc(R.win.course)} ${R.win.year}`]);
  if (R.trip) lines.push(['Most points, one trip', fmtHalf(R.trip.points), `${name(R.trip.player)} · ${rec(R.trip)} · ${esc(R.trip.trip)} ${R.trip.year}`]);
  const birdieKing = rows.slice().sort((a, b) => b.birdies - a.birdies)[0];
  if (birdieKing?.birdies) lines.push(['Most birdies, all time', `${birdieKing.birdies}`, name(birdieKing.id)]);
  const skinsKing = rows.slice().sort((a, b) => b.skinsNet - a.skinsNet)[0];
  if (skinsKing?.skinsNet > 0) lines.push(['Skins money, all time', `+$${skinsKing.skinsNet}`, `${name(skinsKing.id)} · ${skinsKing.skinsWon} skins`]);
  const aces = rows.flatMap((r) => r.aces.map((a) => ({ ...a, id: r.id })));
  for (const a of aces) lines.push(['Hole in one', '⛳', `${name(a.id)} · ${esc(a.course)} #${a.hole} (par ${a.par}) · ${a.year}`]);
  const records = `<div class="card hist-records">${lines.map(([k, v, d]) => `
    <div class="hr-row"><div><div class="hr-k">${k}</div><div class="hr-d">${d}</div></div><div class="hr-v">${v}</div></div>`).join('')}</div>`;

  const courses = Object.entries(book.courses).sort((a, b) => a[1].gross - b[1].gross);
  return `
    <section><h2>Trophy case</h2><div class="card hist-trophies">${trophies}</div></section>
    <section><h2>All-time</h2><p class="note">Tap a player for their career, head to head and partners.</p>${table}${player}</section>
    <section><h2>Records</h2>${records}</section>
    ${courses.length ? `<section><h2>Course records</h2><div class="card">${courses.map(([c, r]) => `
      <div class="kv"><span>${esc(c)}</span><b>${r.gross} <small>${name(r.player)} · ${r.year}</small></b></div>`).join('')}</div></section>` : ''}`;
}

// ---------- Before the trip: the picks contest and the sportsbook ----------

const PICK_CATS = [
  ['captains', '🎖️ The two captains', 'Low two in the Captain Round. 1 pt each.'],
  ['champ', '🏆 A Cup winner', 'Pick a player: right if his team wins the Cup. 1 pt.'],
  ['mvp', '⭐ MVP', 'Most points over the trip. 2 pts.'],
  ['birdies', '🐦 Birdie leader', 'Most birdies (scramble holes don\'t count). 2 pts.'],
];

// Trips with a picks contest and sportsbook (cup trips, once there's History).
const hasPicksContest = () => !SOLO && TRIPS.some((t) => t !== ACTIVE_TRIP && t.SNAPSHOT);

// Picks and the sportsbook stay hidden until draft night: when the draft room
// gets to them, right after the captains are revealed (or the draft is done).
function picksRevealed() {
  const dc = store.config.draft || {};
  if (locked() || draft.stage === 'done' || draft.picks?.length) return true;
  return !!(dc.started && Date.now() >= (dc.startedAt || 0) + introMs() + captainsMs());
}

// Picks lock when the first round's day comes or the first score is in.
function picksLocked(config) {
  const first = enabledRounds(config)[0];
  return locked() || (first && todayStr() >= first.date) || Object.keys(store.scores || {}).length > 0;
}

// What actually happened, as far as it's known (ties all count).
function pickResults(config) {
  const { scores } = store;
  const out = { captains: null, champ: null, mvp: null, birdies: null };
  if (draft.captains && draft.cr?.allDone) out.captains = [...draft.captains];
  if (!tripFinal(config, scores)) return out;
  const scoring = enabledRounds(config).filter((r) => r.format !== 'stroke').map((r) => r.id);
  const top = rankTeams(config, scores, scoring, 'final').ranked[0];
  if (top && !top.unresolved) out.champ = [...config.teams[top.idx].players];
  const st = computeStandings(config, scores);
  const best = Math.max(...Object.values(st.players).map((p) => p.points));
  out.mvp = Object.values(st.players).filter((p) => p.points === best).map((p) => p.id);
  const b = birdieCounts(config, scores, PLAYER_IDS);
  const most = Math.max(...PLAYER_IDS.map((p) => b[p].birdies));
  out.birdies = PLAYER_IDS.filter((p) => b[p].birdies === most);
  return out;
}

// On the Leaderboard before and during the trip: links to both.
function funCards(config) {
  if (!hasPicksContest()) return '';
  const picks = store.config.picks || {};
  const shown = picksRevealed();
  const inCount = PLAYER_IDS.filter((p) => picks[p]?.at).length;
  const lockedNow = picksLocked(config);
  const first = enabledRounds(config)[0];
  const mine = ui.me && picks[ui.me]?.at;
  const pickLine = shown ? 'See everyone\'s picks'
    : lockedNow ? `Locked · ${inCount} of ${PLAYER_IDS.length} in · revealed on draft night`
      : `${inCount} of ${PLAYER_IDS.length} in${isPlayer() ? (mine ? ' · yours is in ✓' : ' · make yours') : ''} · locks ${first ? esc(first.day.split(' ').slice(1).join(' ')) : ''}`;
  return `<button class="card fun-card wide" data-action="tab" data-tab="picks"><b>🔮 Picks &amp; 🎲 Odds</b>
    <span>${pickLine}${shown ? '' : ' · the lines are up'}</span></button>`;
}

const backToBoard = '<button class="link fun-back" data-action="tab" data-tab="board">← Leaderboard</button>';

function renderPicks() {
  const config = view;
  const picks = store.config.picks || {};
  const lockedNow = picksLocked(config);
  const me = isPlayer() ? ui.me : null;
  const mine = (me && picks[me]) || {};
  const chip = (cat, pid) => {
    const on = cat === 'captains' ? (mine.captains || []).includes(pid) : mine[cat] === pid;
    return `<button class="player-chip ${on ? 'picked' : ''}" data-action="pick-set" data-cat="${cat}" data-player="${pid}" ${lockedNow ? 'disabled' : ''}>${esc(playerName(pid))}</button>`;
  };
  let body;
  if (lockedNow && !picksRevealed()) {
    const done = PLAYER_IDS.filter((p) => picks[p]?.at);
    body = `<div class="card"><p>🔒 <b>Picks are locked.</b> ${done.length} of ${PLAYER_IDS.length} are in. Everyone's picks get revealed in the draft room on draft night, right after the captains (with the final lines).</p></div>
      ${me && mine.at ? `<div class="card pick-sheet"><div class="pick-title">Your picks</div>
        <div class="kv"><span>Captains</span><b>${(mine.captains || []).map((c) => esc(playerName(c))).join(', ') || '–'}</b></div>
        <div class="kv"><span>Cup winner</span><b>${mine.champ ? esc(playerName(mine.champ)) : '–'}</b></div>
        <div class="kv"><span>MVP</span><b>${mine.mvp ? esc(playerName(mine.mvp)) : '–'}</b></div>
        <div class="kv"><span>Birdie leader</span><b>${mine.birdies ? esc(playerName(mine.birdies)) : '–'}</b></div></div>` : ''}`;
  } else if (!lockedNow) {
    const done = PLAYER_IDS.filter((p) => picks[p]?.at);
    const form = me ? PICK_CATS.map(([cat, title, help]) => `<div class="card pick-cat">
        <div class="pick-title">${title}</div><p class="muted">${help}</p>
        <div class="cap-grid">${PLAYER_IDS.map((p) => chip(cat, p)).join('')}</div>
      </div>`).join('')
      : '<div class="card"><p class="muted">Pick your name (top right) to make your picks.</p></div>';
    body = `<p class="note">Tap to pick; you can change them until ${esc(enabledRounds(config)[0]?.day || 'the first round')}. Everyone's picks stay hidden
      until draft night, when the draft room reveals them right after the captains. Best predictor takes the Nostradamus title.</p>
      ${form}
      <div class="card"><div class="pick-title">Who's in</div>
        ${PLAYER_IDS.map((p) => `<div class="kv"><span>${esc(playerName(p))}</span><b>${done.includes(p) ? '✓ In' : '<span class="muted">Waiting</span>'}</b></div>`).join('')}</div>`;
  } else {
    const actual = pickResults(config);
    const scored = scorePicks(picks, actual);
    const anyDecided = Object.values(actual).some(Boolean);
    const name = (p) => esc(playerName(p));
    const mark = (cat, p) => (actual[cat] ? (actual[cat].includes(p) ? '<b class="pk-hit">✓</b>' : '<span class="pk-miss">✗</span>') : '');
    const rows = PLAYER_IDS.filter((p) => picks[p]?.at).map((p) => {
      const pk = picks[p];
      const s = scored.find((x) => x.id === p);
      return `<div class="card pick-sheet">
        <div class="pick-title">${name(p)}${anyDecided ? ` <span class="pk-pts">${s.pts} pt${s.pts === 1 ? '' : 's'}</span>` : ''}</div>
        <div class="kv"><span>Captains</span><b>${(pk.captains || []).map((c) => `${name(c)}${selfTag(p, c)} ${mark('captains', c)}`).join(', ') || '–'}</b></div>
        <div class="kv"><span>Cup winner</span><b>${pk.champ ? `${name(pk.champ)}${selfTag(p, pk.champ)} ${mark('champ', pk.champ)}` : '–'}</b></div>
        <div class="kv"><span>MVP</span><b>${pk.mvp ? `${name(pk.mvp)}${selfTag(p, pk.mvp)} ${mark('mvp', pk.mvp)}` : '–'}</b></div>
        <div class="kv"><span>Birdie leader</span><b>${pk.birdies ? `${name(pk.birdies)}${selfTag(p, pk.birdies)} ${mark('birdies', pk.birdies)}` : '–'}</b></div>
      </div>`;
    }).join('');
    const final = tripFinal(config, store.scores);
    const top = scored[0];
    const leaders = top ? scored.filter((x) => x.pts === top.pts) : [];
    body = `${anyDecided && top ? `<div class="champ"><div class="champ-cup">🔮</div><div>
        <div class="champ-name">${final ? 'Nostradamus' : 'Leading'}: ${leaders.map((x) => name(x.id)).join(' & ')}</div>
        <div class="champ-sub">${top.pts} of ${top.decided} pts decided so far</div></div></div>` : ''}
      ${rows || '<div class="card"><p class="muted">Nobody made picks.</p></div>'}`;
  }
  return `${backToBoard}${oddsHtml()}<h2>🔮 ${lockedNow && picksRevealed() ? 'Everyone\'s picks' : 'Your picks'}</h2>${body}`;
}

// The sportsbook, open all the time (only the picks wait for draft night).
function oddsHtml() {
  const { trips, book } = historyBook();
  const o = oddsBoard(book, PLAYER_IDS, undefined, ACTIVE_TRIP.ODDS_SEEDS, ACTIVE_TRIP.ODDS_TOP);
  const fmt = (x) => (x > 0 ? `+${x}` : String(x));
  const note = (id) => {
    const p = book.players[id];
    if (!p) return 'No data yet.';
    const bits = [];
    if (p.titles.length) bits.push(`🏆 ${p.titles.map((t) => esc(t.trip)).join(', ')}`);
    bits.push(`${p.w}-${p.l}-${p.h} in matches`);
    if (p.avg) bits.push(`${p.avg.toFixed(1)} avg`);
    return bits.join(' · ');
  };
  const market = (key, title, sub) => `<div class="card odds-card">
    <div class="pick-title">${title}</div><p class="muted">${sub}</p>
    ${o[key].map((r) => `<div class="odds-row"><div><b>${esc(playerName(r.id))}</b><small>${note(r.id)}</small></div>
      <span class="odds ${r.odds < 0 ? 'fav' : ''}">${fmt(r.odds)}</span></div>`).join('')}
  </div>`;
  return `<h2>🎲 The Sportsbook</h2>
    <p class="note">For fun, not for real money. Lines come from every round in History (${trips.filter((t) => t.final).length} trips), and the house sets the lines for anyone with no data yet.
      +400 means a $10 bet wins $40. Minus is the favorite.</p>
    ${market('medalist', '⛳ Low score, Captain Round', 'Scoring average over every 18-hole round.')}
    ${market('mvp', '⭐ MVP (most points)', 'Match record, with scoring mixed in.')}
    ${market('birdies', '🐦 Birdie leader', 'Birdies per hole played.')}`;
}

// ---------- Setup ----------

function renderSetup() {
  const { config } = store;
  const d = draft;
  const name = (p) => esc(playerName(p));
  const chip = (kind, a, b, pid) => `<button class="player-chip ${pickedSlot?.kind === kind && pickedSlot.a === a && pickedSlot.b === b ? 'picked' : ''}"
    data-action="pick-player" data-kind="${kind}" data-a="${a}" data-b="${b}">${name(pid)}</button>`;
  const manual = config.draft?.captains || [];
  const fri = config.rounds.find((r) => r.format === 'stroke');

  const draftStatus = SOLO ? '' : d.stage === 'captains'
    ? (d.cr?.allDone ? 'Tied for a captain spot: waiting on the putt-off.' : "Waiting on Friday's scores.")
    : `Captains: <b>${name(d.captains[0])}</b> (picks first) and <b>${name(d.captains[1])}</b>${d.manual ? ' · set by hand' : ' · from Friday'}.
      ${d.stage === 'done' ? 'Draft complete.' : config.draft?.started ? `Draft is live: ${d.picks.length} of ${PLAYER_IDS.length - 2} picks made.` : 'Draft not started yet.'}`;

  const tuePairs = config.tuePicks?.pairs || [];

  return `
    <div class="card admin-note">
      <p>🔒 <b>Only Tate sees this tab.</b> It shows when Tate is picked as the name; everyone else just sees the other tabs.</p>
      <button class="btn ghost" data-action="tab" data-tab="recap">Preview trip recap</button>
    </div>

    ${SOLO ? '' : `<h2>Captains &amp; draft</h2>
    <div class="card">
      <p class="setup-p">${draftStatus}</p>
      <p class="note">Set the captains by hand (say, if Friday gets rained out): tap the one who picks first, then the other.</p>
      <div class="cap-grid">${PLAYERS.map((p) => {
        const i = manual.indexOf(p.id);
        return `<button class="player-chip ${i >= 0 ? 'picked' : ''}" data-action="captain-set" data-player="${p.id}">${esc(p.name)}${i >= 0 ? ` <small>${i === 0 ? '1st' : '2nd'}</small>` : ''}</button>`;
      }).join('')}</div>
      <div class="setup-actions">
        ${manual.length ? '<button class="link" data-action="captain-auto">Use Friday\'s scores instead</button>' : ''}
        ${d.stage === 'drafting' && !config.draft?.started ? '<button class="link" data-action="draft-start">Start the draft</button>' : ''}
        ${d.stage === 'drafting' && config.draft?.started ? '<button class="link" data-action="draft-stop">Back to "starts later"</button>' : ''}
        ${d.picks?.length ? '<button class="link" data-action="draft-undo">Undo last pick</button>' : ''}
        ${d.picks?.length || config.teams.length ? '<button class="link danger" data-action="draft-reset">Reset the draft</button>' : ''}
      </div>
    </div>

    <h2>Teams</h2>
    ${config.teams.length === 2 ? `<p class="note">Tap a player, then another to swap them (across teams, or within a team to change the order: the first player is the captain, and the order sets the Sat–Mon rotation). Changes save for everyone right away.</p>
    ${config.teams.map((t, ti) => `
      <div class="card setup-team" style="--team:${teamColor(ti)}">
        <input type="text" id="setup-team-${ti}" value="${esc(t.name)}" data-edit="team-name" data-team="${ti}" aria-label="Team name" enterkeyhint="done">
        <div class="swatches">${TEAM_COLORS.map((c) => `<button class="sw ${t.color === c ? 'on' : ''}" style="--sw:${c}" data-action="team-color" data-team="${ti}" data-color="${c}"
          ${config.teams[1 - ti].color === c ? 'disabled' : ''} aria-label="Color"></button>`).join('')}</div>
        <div class="four">${t.players.map((pid, si) => chip('team', ti, si, pid)).join('')}</div>
      </div>`).join('')}` : '<div class="card"><p class="muted">Set by the draft.</p></div>'}

    <h2>Friday groups</h2>
    <p class="note">${esc(fri?.course || '')}: tap a player, then another to swap groups.</p>
    <div class="card"><div class="two">${(fri?.groups || []).map((g, gi) => `<div>
      <div class="setup-sub">Group ${gi + 1}</div>
      <div class="stack">${g.players.map((pid, si) => chip('fri', gi, si, pid)).join('')}</div>
    </div>`).join('')}</div></div>`}

    <h2>Handicaps</h2>
    <p class="note">Tap a player to switch him between a 3 and a 12. 12s get ${STROKES_PER_NINE} strokes a nine against 3s in matches${SOLO ? '' : `, and take ${TEAMSTROKE_STROKES} off at Quicksands`}. Changes save for everyone right away.</p>
    <div class="card"><div class="two">${HCP_BUCKETS.map((b) => `<div>
      <div class="setup-sub">${b}s</div>
      <div class="stack">${PLAYERS.filter((p) => (config.hcp?.[p.id] ?? HCP_BUCKETS[0]) === b).map((p) => `
        <button class="player-chip" data-action="hcp-toggle" data-player="${p.id}">${esc(p.name)}</button>`).join('')}</div>
    </div>`).join('')}</div></div>

    <h2>Rounds</h2>
    ${config.rounds.map((r, ri) => {
      const resolved = view.rounds[ri];
      let detail = '';
      if (r.format === 'match' && !resolved.pending) {
        detail = resolved.groups.map((g, gi) => {
          const pairs = g.cross ? [[0, 1], [1, 0]] : [[0, 0], [1, 1]];
          return `<div class="singles-line">Group ${gi + 1}: best ball <b>${g.a.map(name).join(' & ')}</b> v <b>${g.b.map(name).join(' & ')}</b>
            · singles <b>${pairs.map(([pa, pb]) => `${name(g.a[pa])} v ${name(g.b[pb])}`).join(', ')}</b>
            <button class="link" data-action="cross" data-round="${ri}" data-group="${gi}">Swap</button></div>`;
        }).join('');
      } else if (r.format === 'escalating') {
        detail = `<div class="singles-line">${tuePairs.length === 4 ? `Matchups set: <b>${tuePairs.map(([x, y]) => `${name(x)} v ${name(y)}`).join(', ')}</b>
          <button class="link" data-action="tue-reset">Reset</button>` : resolved.needsPicks ? (config.tueDraft?.started ? 'Matchup draft is live.' : 'Ready: start the matchups from the Leaderboard.') : 'Set by the captains Monday night.'}</div>`;
      } else if (r.format === 'games' && !resolved.pending) {
        detail = resolved.groups.map((g, gi) => `<div class="singles-line">Group ${gi + 1}: <b>${g.a.map(name).join(' & ')}</b> v <b>${g.b.map(name).join(' & ')}</b>
          · ${r.games.map((x) => GAME_LABELS[x].toLowerCase()).join(', then ')}</div>`).join('');
      } else if (r.format === 'teamstroke') {
        detail = `<div class="singles-line">Team stroke play (net), ${TEAMSTROKE_POINTS} pts, plus ${BIRDIE_POINTS} for most birdies. Groups are Gamble Sands' groups.</div>`;
      } else if (r.format === 'nines') {
        detail = resolved.groups.map((g) => g.nines.map((n, ni) => `<div class="singles-line">${n.full ? '18 holes' : n.from ? `Holes ${n.from}–${n.to}` : `${ni ? 'Back' : 'Front'} 9`}: ${n.game
          ? `${GAME_LABELS[n.game].toLowerCase()} <b>${n.a.map(name).join(' & ')}</b> v <b>${n.b.map(name).join(' & ')}</b>`
          : !n.singles
          ? (n.stroke ? `all four stroke play, <b>${n.places.join('-')}</b> points for 1st to 4th (ties split)` : '')
          : `${n.a ? `best ball <b>${n.a.map(name).join(' & ')}</b> v <b>${n.b.map(name).join(' & ')}</b> · ` : ''}${n.weight > 1 ? `championship singles (${n.weight} pts)` : 'singles'} <b>${n.singles.map((s) => `${name(s.a)} v ${name(s.b)}`).join(', ')}</b>`}</div>`).join('')).join('');
      } else if (r.format === 'stroke') {
        detail = SOLO ? `<div class="singles-line">Stroke play for now: every stroke counts${r.skins ? `, skins on ${r.skins === 'all' ? 'every hole' : 'par 3s'}` : ''}.</div>`
          : '<div class="singles-line">Captain Round: no points, no skins.</div>';
      }
      return `<div class="card setup-round ${r.enabled ? '' : 'off'}">
        <label class="toggle"><input type="checkbox" data-edit="round-enabled" data-round="${ri}" ${r.enabled ? 'checked' : ''}>
          <b>${esc(r.day)}</b><span class="muted">${esc(formatLabel(r))}${r.skins ? ' · skins' : ''}</span></label>
        <input type="text" id="setup-course-${ri}" value="${esc(r.course)}" data-edit="round-course" data-round="${ri}" aria-label="Course" enterkeyhint="done">
        ${detail}
      </div>`;
    }).join('')}

    <h2>Sync</h2>
    <div class="card">
      ${store.mode === 'firebase'
        ? `<p>✅ <b>Live sync is on.</b> Scores appear on everyone's phone instantly and are saved offline if you lose signal.</p>`
        : `<p>⚠️ <b>Local mode.</b> Scores are only saved on this device.</p>`}
    </div>`;
}

// True when every player in the current group has a score on the hole.
function groupHoleComplete(round, hole) {
  const group = view.rounds.find((r) => r.id === round.id)?.groups[ui.group];
  if (!group) return false;
  return groupPlayers(view, group).every((p) => store.scores[round.id]?.[p.id]?.[hole]);
}

// When the last score on a hole goes in, move to the next hole after a
// moment. Fixing a score during that moment restarts the wait; going back to
// fix an older hole never jumps you forward.
let advancePending = null; // hole waiting to auto-advance
function scheduleAdvance(round, wasComplete) {
  clearTimeout(advanceTimer);
  const hole = ui.hole;
  const justFinished = !wasComplete && groupHoleComplete(round, hole);
  if (!justFinished && advancePending !== hole) return;
  if (hole >= holesOf(round).length || !groupHoleComplete(round, hole)) { advancePending = null; return; }
  advancePending = hole;
  advanceTimer = setTimeout(() => {
    advancePending = null;
    if (ui.tab !== 'scores' || ui.hole !== hole || ui.roundId !== round.id) return;
    ui.hole = hole + 1;
    toast(`Hole ${hole} done → Hole ${hole + 1}`);
    render();
  }, 1500);
}

// Apply a Setup change and save it for everyone immediately.
function saveSetup(fn) {
  const config = structuredClone(store.config);
  fn(config);
  store.saveConfig(config).catch(showError);
  toast('Saved for everyone ✓');
}

let toastTimer;
function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1800);
}

// ---------- Clubhouse feed ----------

const REACTIONS = ['🔥', '😂', '💀', '⛳', '👏'];

function fmtAgo(ms) {
  if (!ms) return '';
  const mins = Math.floor((Date.now() - ms) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m`;
  if (mins < 24 * 60) return `${Math.floor(mins / 60)}h`;
  return new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

function avatar(pid, config) {
  const t = teamOf(config, pid);
  return `<span class="avatar" style="background:${t >= 0 ? teamColor(t) : 'var(--muted)'}">${esc(playerName(pid).slice(0, 1))}</span>`;
}

function roundName(config, roundId) {
  return config.rounds.find((r) => r.id === roundId)?.course || '';
}

// Headline and detail for an automatic highlight.
function highlightText(config, h) {
  const who = esc(playerName(h.player));
  const where = `#${h.hole} · ${esc(roundName(config, h.roundId))}`;
  const side = (m, si) => esc(sideLabel(m.sides[si]));
  switch (h.type) {
    case 'ace': return [`⛳ HOLE IN ONE! ${who} aced the par ${h.par}`, where];
    case 'eagle': return [`🦅 EAGLE! ${who} made ${h.score} on the par ${h.par}`, where];
    case 'birdie': return [`🐦 ${who} birdied`, `${where} · ${h.score} on a par ${h.par}`];
    case 'birdieRun': return [`🔥 ${who}: ${h.n} birdies in a row!`, `#${h.hole - h.n + 1}–${h.hole} · ${esc(roundName(config, h.roundId))}`];
    case 'holeRun': return [`🔥 ${side(h.match, h.side)} won ${h.n} straight holes`, `vs ${side(h.match, 1 - h.side)} · thru #${h.hole}`];
    case 'skin': return [`💰 ${who} wins the skin: ${h.score} on the par ${h.par}`, `${where} · $${SKIN_STAKE * (PLAYER_IDS.length - 1)}`];
    case 'captains': return [`🎖️ Your captains: ${esc(playerName(h.captains[0]))} & ${esc(playerName(h.captains[1]))}`,
      `${esc(playerName(h.captains[0]))} picks first · ${esc(roundName(config, h.roundId))}`];
    case 'matchFinal': {
      if (h.match.type === 'teambirdies') {
        const tn = (si) => esc(teamName(config, h.match.sides[si].team));
        if (h.res.leader === null) return [`🐦 ${tn(0)} and ${tn(1)} split the birdie point`, `${esc(roundName(config, h.roundId))} · ${h.res.sides[0].birdies} birdies each`];
        return [`🐦 ${tn(h.res.leader)} win the birdie point, ${esc(h.res.status)}`, `${esc(roundName(config, h.roundId))} · ${BIRDIE_POINTS} pt`];
      }
      if (h.match.type === 'teamstroke') {
        const tn = (si) => esc(teamName(config, h.match.sides[si].team));
        if (h.res.leader === null) return [`🤝 ${tn(0)} and ${tn(1)} tie at ${esc(roundName(config, h.roundId))}`, `${TEAMSTROKE_POINTS / 2} pt each`];
        return [`🏁 ${tn(h.res.leader)} win ${esc(roundName(config, h.roundId))} by ${h.res.up}`, `Team stroke play · ${TEAMSTROKE_POINTS} pts`];
      }
      const kind = h.match.type === 'bestball' ? 'best ball' : 'singles';
      if (h.res.leader === null) return [`🤝 ${side(h.match, 0)} and ${side(h.match, 1)} halve their ${kind} match`, esc(roundName(config, h.roundId))];
      const w = h.res.leader;
      return [`🏁 ${side(h.match, w)} beat ${side(h.match, 1 - w)} ${esc(h.res.status.replace('Won ', ''))}`, `${kind} · ${esc(roundName(config, h.roundId))}`];
    }
    default: return ['', ''];
  }
}

function reactBar(itemId) {
  const soc = store.social[itemId] || {};
  const comments = soc.c || [];
  const open = ui.openComments === itemId;
  return `<div class="react-bar">
    ${REACTIONS.map((e) => {
      const who = soc.r?.[e] || [];
      return `<button class="react ${ui.me && who.includes(ui.me) ? 'mine' : ''}" data-action="react" data-item="${itemId}" data-emoji="${e}" ${locked() ? 'disabled' : ''}
        title="${esc(who.map(playerName).join(', '))}">${e}${who.length ? `<span>${who.length}</span>` : ''}</button>`;
    }).join('')}
    <button class="react talk ${open ? 'mine' : ''}" data-action="toggle-comments" data-item="${itemId}">💬${comments.length ? `<span>${comments.length}</span>` : ''}</button>
  </div>
  ${comments.length ? `<div class="comments">${comments.map((c) => `
    <div class="comment"><b>${esc(playerName(c.by))}</b> ${esc(c.text)} <span class="muted">${fmtAgo(c.at)}</span></div>`).join('')}</div>` : ''}
  ${open && !locked() ? `<div class="comment-box">
    <input type="text" id="c-${itemId}" data-draft="c:${itemId}" value="${esc(drafts[`c:${itemId}`] || '')}" placeholder="Add a comment…" enterkeyhint="send">
    <button class="btn small" data-action="comment" data-item="${itemId}">Send</button>
  </div>` : ''}`;
}

function postCard(config, post) {
  const itemId = `p-${post.id}`;
  const tag = post.roundId ? `<span class="post-tag">${post.hole ? `#${post.hole} · ` : ''}${esc(roundName(config, post.roundId))}</span>` : '';
  const media = (post.media || []).map((m) => (m.type === 'video'
    ? `<video src="${esc(m.url)}" controls playsinline preload="metadata"></video>`
    : `<img src="${esc(m.url)}" alt="" loading="lazy" data-action="zoom" data-src="${esc(m.url)}">`)).join('');
  return `<article class="card post">
    <header>${avatar(post.by, config)}<div><b>${esc(playerName(post.by))}</b> ${tag}<div class="muted">${fmtAgo(post.at)}</div></div>
      ${post.by === ui.me ? `<button class="link del" data-action="del-post" data-id="${post.id}">Delete</button>` : ''}</header>
    ${post.text ? `<p class="post-text">${esc(post.text)}</p>` : ''}
    ${media ? `<div class="media n${Math.min(post.media.length, 3)}">${media}</div>` : ''}
    ${reactBar(itemId)}
  </article>`;
}

function highlightCard(config, h) {
  const [title, sub] = highlightText(config, h);
  return `<article class="card highlight ${h.type}">
    <div class="hl-title">${title}</div>
    <div class="muted">${sub}${h.at ? ` · ${fmtAgo(h.at)}` : ''}</div>
    ${reactBar(h.id)}
  </article>`;
}

function renderFeed() {
  const config = view;
  const round = currentRound();
  const hl = [...highlights(config, store.scores, store.scoreTimes, PLAYER_IDS), ...extraHighlights(config)];
  const filter = ui.feedFilter || 'all';
  let items = [
    ...store.posts.map((p) => ({ kind: 'post', at: p.at, p })),
    ...hl.map((h) => ({ kind: 'hl', at: h.at, h })),
  ];
  if (filter === 'posts') items = items.filter((i) => i.kind === 'post');
  if (filter === 'photos') items = items.filter((i) => i.kind === 'post' && i.p.media?.length);
  if (filter === 'highlights') items = items.filter((i) => i.kind === 'hl');
  items.sort((a, b) => b.at - a.at);
  const limit = ui.feedLimit || 40;

  const composer = locked() ? ''
    : !ui.me
    ? `<div class="card composer"><button class="btn" data-action="change-me">Pick your name to post</button></div>`
    : `<div class="card composer">
      <textarea id="post-text" data-draft="post" rows="2" placeholder="What's happening, ${esc(playerName(ui.me))}?">${esc(drafts.post || '')}</textarea>
      ${pendingMedia.length ? `<div class="previews">${pendingMedia.map((m, i) => `
        <div class="pv">${m.type === 'video' ? `<video src="${m.url}" muted playsinline></video><span class="pv-kind">▶</span>` : `<img src="${m.url}" alt="">`}
          <button data-action="unpick" data-i="${i}" aria-label="Remove">✕</button></div>`).join('')}</div>` : ''}
      <div class="composer-row">
        <label class="btn ghost small ${posting ? 'disabled' : ''}">📷 Photo/Video
          <input type="file" id="media-input" accept="image/*,video/*" multiple hidden ${posting ? 'disabled' : ''}></label>
        <select id="post-hole" data-draft="hole" aria-label="Tag a hole">
          <option value="">${round ? `Tag a hole (${esc(round.course)})` : 'No tag'}</option>
          ${round ? holesOf(round).map((h) => `<option value="${h}" ${String(drafts.hole) === String(h) ? 'selected' : ''}>Hole ${h}</option>`).join('') : ''}
        </select>
        <button class="btn small" data-action="post" ${posting || (!drafts.post?.trim() && !pendingMedia.length) ? 'disabled' : ''}>Post</button>
      </div>
      ${posting ? `<div class="progress"><div style="width:${Math.round(((posting.done + posting.frac) / posting.total) * 100)}%"></div>
        <span>Uploading ${posting.done + 1} of ${posting.total}…</span></div>` : ''}
    </div>`;

  return `
    ${composer}
    <div class="chips feed-filter">${[['all', 'All'], ['posts', 'Posts'], ['photos', 'Photos'], ['highlights', 'Highlights']].map(([id, label]) => `
      <button class="chip ${filter === id ? 'on' : ''}" data-action="feed-filter" data-id="${id}"><span>${label}</span></button>`).join('')}</div>
    ${items.length ? items.slice(0, limit).map((i) => (i.kind === 'post' ? postCard(config, i.p) : highlightCard(config, i.h))).join('')
      : `<p class="empty">${filter === 'highlights' ? 'Birdies, streaks and match results show up here automatically.' : 'Nothing yet. Post the first photo!'}</p>`}
    ${items.length > limit ? '<button class="btn ghost more" data-action="feed-more">Show more</button>' : ''}`;
}

// Feed items the scoring module doesn't know about: skins won and the
// captains, timed to when the deciding score went in.
function extraHighlights(config) {
  const times = store.scoreTimes;
  const at = (roundId, players, hole) => Math.max(0, ...players.map((p) => times?.[roundId]?.[p]?.[hole] || 0));
  const items = computeSkins(config, store.scores, PLAYER_IDS, SKIN_STAKE).holes.filter((h) => h.winner).map((h) => ({
    id: `hl-skin-${h.roundId}-${h.hole}`, type: 'skin', player: h.winner, score: h.score, par: h.par,
    roundId: h.roundId, hole: h.hole, at: at(h.roundId, PLAYER_IDS, h.hole),
  }));
  const cr = draft.cr;
  if (draft.captains && cr?.allDone && !draft.manual) {
    const ids = cr.rows.map((r) => r.id);
    const last = Math.max(0, ...ids.map((p) => Math.max(0, ...Object.values(times?.[cr.round.id]?.[p] || {}))));
    items.push({ id: `hl-captains-${draft.captains.join('-')}`, type: 'captains', captains: draft.captains, roundId: cr.round.id, at: last });
  }
  return items;
}

async function submitPost() {
  const text = (drafts.post || '').trim();
  if (!ui.me || (!text && !pendingMedia.length) || posting) return;
  const files = pendingMedia;
  posting = { done: 0, total: Math.max(files.length, 1), frac: 0 };
  render();
  try {
    const media = [];
    for (const m of files) {
      media.push(await store.uploadMedia(m.file, (frac) => { posting.frac = frac; render(); }));
      posting.done++;
      posting.frac = 0;
    }
    const round = currentRound();
    const hole = Number(drafts.hole) || null;
    await store.addPost({ by: ui.me, text, media, roundId: round?.id || null, hole });
    files.forEach((m) => URL.revokeObjectURL(m.url));
    pendingMedia = [];
    drafts.post = '';
    drafts.hole = '';
    toast('Posted ✓');
  } catch (err) {
    console.error(err);
    const code = err.code || '';
    alert(code.startsWith('storage/') || /storage/i.test(err.message)
      ? "Couldn't upload. Photo and video uploads may not be turned on yet (Firebase Storage). Your post is still here to try again."
      : `Couldn't post: ${err.message || err}`);
  } finally {
    posting = null;
    render();
  }
}

function openLightbox(src) {
  const el = document.createElement('div');
  el.className = 'lightbox';
  el.innerHTML = `<img src="${esc(src)}" alt="">`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
}

// ---------- Trip recap ----------

function renderRecap() {
  const config = view;
  const { scores } = store;
  const final = tripFinal(config, scores);
  const rounds = enabledRounds(config);
  const allIds = rounds.filter((r) => r.format !== 'stroke').map((r) => r.id);
  const { ranked } = rankTeams(config, scores, allIds, 'final');
  const standings = computeStandings(config, scores);
  const birdies = birdieCounts(config, scores, PLAYER_IDS);
  const pids = PLAYER_IDS;
  const skins = computeSkins(config, scores, PLAYER_IDS, SKIN_STAKE);
  const reactCount = (id) => Object.values(store.social[id]?.r || {}).reduce((a, l) => a + l.length, 0);

  // Awards, worked out from the scores and the feed.
  const top = (list, val) => {
    const best = Math.max(...list.map(val));
    return best > 0 ? { best, who: list.filter((x) => val(x) === best) } : null;
  };
  const mvp = top(pids, (p) => standings.players[p]?.points || 0);
  const birdieKing = top(pids, (p) => birdies[p]?.birdies || 0);
  const rounds18 = pids.flatMap((p) => roundTotals(config, scores, p).filter((r) => r.holes === 18).map((r) => ({ ...r, p })));
  const lowRound = rounds18.sort((a, b) => a.gross - b.gross)[0];
  const hottest = top(pids, (p) => longestBirdieRun(config, scores, p));
  let runBest = null;
  for (const m of buildMatches(config)) {
    const run = longestMatchRun(computeMatch(m, scores[m.roundId]));
    if (run && (!runBest || run.n > runBest.n)) runBest = { ...run, m };
  }
  const posts = store.posts;
  const crowd = [...posts].sort((a, b) => reactCount(`p-${b.id}`) - reactCount(`p-${a.id}`))[0];
  const skinsKing = top(pids, (p) => skins.net[p]);
  const paparazzi = top(pids, (p) => posts.filter((x) => x.by === p).reduce((a, x) => a + (x.media?.length || 0), 0));
  const names = (list) => list.map((p) => esc(playerName(p))).join(' & ');

  const awards = [
    mvp && ['🎖️', 'MVP', names(mvp.who), `${fmtPts(mvp.best)} match points`],
    birdieKing && ['🐦', 'Birdie King', names(birdieKing.who), `${birdieKing.best} birdies`],
    skinsKing && ['💰', 'Skins King', names(skinsKing.who), `${fmtMoney(skinsKing.best)} in skins`],
    lowRound && ['⛳', 'Low Round', esc(playerName(lowRound.p)), `${lowRound.gross} (${lowRound.gross - lowRound.par >= 0 ? '+' : ''}${lowRound.gross - lowRound.par}) at ${esc(lowRound.course)}`],
    hottest?.best >= 2 && ['🔥', 'Hottest Hand', names(hottest.who), `${hottest.best} birdies in a row`],
    runBest?.n >= 3 && ['💪', 'Longest Run', esc(sideLabel(runBest.m.sides[runBest.side])), `won ${runBest.n} straight holes`],
    crowd && reactCount(`p-${crowd.id}`) > 0 && ['💬', 'Crowd Favorite', esc(playerName(crowd.by)), `${reactCount(`p-${crowd.id}`)} reactions`],
    paparazzi && ['📸', 'Paparazzi', names(paparazzi.who), `${paparazzi.best} photos & videos`],
  ].filter(Boolean);

  const photos = posts.flatMap((p) => (p.media || []).filter((m) => m.type === 'image').map((m) => ({ ...m, score: reactCount(`p-${p.id}`), by: p.by })))
    .sort((a, b) => b.score - a.score).slice(0, 9);
  const champ = ranked[0];

  const playerCards = pids.map((p) => ({ p, s: standings.players[p] || { points: 0, w: 0, l: 0, h: 0, team: -1 } }))
    .sort((a, b) => b.s.points - a.s.points)
    .map(({ p, s }) => {
      const totals = roundTotals(config, scores, p).filter((r) => r.holes);
      const best = totals.filter((r) => r.holes === 18).sort((a, b) => a.gross - b.gross)[0];
      return `<div class="card recap-player" style="--team:${teamColor(s.team)}">
        <div class="rp-head">${avatar(p, config)}<b>${esc(playerName(p))}</b><span class="muted">${s.team >= 0 ? esc(teamName(config, s.team)) : ''}</span>
          <span class="rp-pts">${fmtPts(s.points)} pts</span></div>
        <div class="rp-stats"><span>${s.w}-${s.l}-${s.h}</span><span>🐦 ${birdies[p]?.birdies || 0}</span>
          ${best ? `<span>Best ${best.gross} (${esc(best.day.split(' ')[0])})</span>` : ''}</div>
        <div class="rp-rounds">${totals.map((r) => `<span>${esc(r.day.split(' ')[0])} <b>${r.gross}</b>${r.holes < 18 ? `<small> thru ${r.holes}</small>` : ''}</span>`).join('')}</div>
      </div>`;
    }).join('');

  const days = rounds.filter((r) => !r.pending && r.format !== 'stroke').map((r) => {
    const day = rankTeams(config, scores, [r.id]).ranked;
    return `<div class="kv"><span><b>${roundDay(r)}</b> ${esc(r.course)}</span>
      <span class="day-pts">${day.map((t) => `${teamDot(t.idx)}${fmtPts(t.points)}`).join(' ')}</span></div>`;
  }).join('');

  return `
    ${final ? '' : '<div class="card tbd"><div class="tbd-title">Preview</div><p>The recap fills in as the trip goes and is final after the last match.</p></div>'}
    <div class="recap-hero">
      <div class="rh-kicker">${esc(TRIP.name)} · ${esc(TRIP.dates)}</div>
      <div class="rh-title">Trip Recap</div>
      ${champ && final && !champ.unresolved ? `<div class="rh-champ">🏆 ${esc(champ.name)} · ${champ.players.map(playerName).join(', ')}</div>` : ''}
      <button class="btn ghost small" data-action="share-recap">Share</button>
    </div>
    <h2>Final standings</h2>
    <div class="card teams">${ranked.map((t, i) => `
      <div class="team-row ${final && i === 0 && !t.unresolved ? 'winner' : ''}" style="--team:${teamColor(t.idx)}">
        <div class="rank">${final && i === 0 && !t.unresolved ? '🏆' : t.rank}</div>
        <div class="team-info"><div class="team-name">${esc(t.name)}</div>
          <div class="team-players">${t.players.map(playerName).join(', ')}</div></div>
        <div class="big-pts">${fmtPts(t.points)}</div></div>`).join('')}</div>
    <h2>Awards</h2>
    <div class="awards">${awards.length ? awards.map(([icon, title, who, why]) => `
      <div class="card award"><div class="aw-icon">${icon}</div><div class="aw-title">${title}</div>
        <div class="aw-who">${who}</div><div class="muted">${why}</div></div>`).join('') : '<p class="empty">Awards show up once scores are in.</p>'}</div>
    <h2>Day by day</h2>
    <div class="card">${days || '<p class="empty">No rounds played yet.</p>'}</div>
    ${photos.length ? `<h2>Best photos</h2><div class="photo-grid">${photos.map((m) => `
      <img src="${esc(m.url)}" alt="" loading="lazy" data-action="zoom" data-src="${esc(m.url)}">`).join('')}</div>` : ''}
    <h2>Players</h2>
    ${playerCards}`;
}

// ---------- Name picker ----------

function namePicker() {
  return `<div class="modal"><div class="modal-card">
    <div class="tbd-title">Who are you?</div>
    <p class="muted">Tap your name. Your group opens first on the Scores tab, and it's how your posts are signed. Saved on this phone.</p>
    <div class="name-grid">${PLAYERS.map((p) => `
      <button class="${ui.me === p.id ? 'on' : ''}" data-action="set-me" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>
    <div class="guest-box">
      <div class="guest-title">Not playing? Follow along as a spectator</div>
      <p class="muted">You can post photos, react and comment, but not enter scores.</p>
      <div class="comment-box">
        <input type="text" id="guest-name" data-draft="guest" maxlength="24" placeholder="Your name"
          value="${esc(drafts.guest ?? (ui.me?.startsWith(GUEST) ? playerName(ui.me) : ''))}" enterkeyhint="done">
        <button class="btn small" data-action="set-guest">Join</button>
      </div>
    </div>
    <button class="link" data-action="close-picker">${ui.me ? 'Cancel' : 'Just look around'}</button>
  </div></div>`;
}

// ---------- Draft night reveals ----------
//
// Full-screen reveals for the captains (when Tate starts the draft) and for
// every pick: a drumroll line, the name drop, the player's highlight and his
// scouting card, shown in the draft room (below). Music needs one tap per
// phone ("Enter the draft room") because phones block sound until the page
// has been touched.

let audioUnlocked = false;
// One audio element for everything (the theme and walk-up songs), so the
// one tap that unlocks it on iPhones covers every song.
let audioEl = null;
let audioSrc = null;
let pendingAfter = null; // the booth's line to play when the current song ends

// Clips and photos over the booth's line, each on its word, full screen
// until the next one (or the line ends).
function showAfterCuts(line) {
  const scene = stageEl?.querySelector('.rv-scene');
  if (!scene || !line.cuts?.length) return;
  const key = stageKey;
  const later = (ms, fn) => stageTimers.push(setTimeout(() => { if (stageKey === key) fn(); }, ms));
  line.cuts.forEach((c) => later(c.at, () => {
    scene.querySelectorAll('.rv-cut').forEach((x) => x.remove());
    scene.insertAdjacentHTML('beforeend', c.video
      ? `<div class="rv-cut"><video src="${c.video}" muted playsinline autoplay preload="auto"></video></div>`
      : `<div class="rv-cut"><img src="${c.photo}" alt=""></div>`);
    scene.querySelector('.rv-cut video')?.play().catch(() => {});
  }));
  line.cuts.forEach((c) => c.end && later(c.end, () => scene.querySelectorAll('.rv-cut').forEach((x) => x.remove())));
  later(line.ms - 600, () => scene.querySelectorAll('.rv-cut').forEach((x) => x.classList.add('out')));
  later(line.ms, () => scene.querySelectorAll('.rv-cut').forEach((x) => x.remove()));
}

function track(src = DRAFT_THEME) {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = 'auto';
    // No dead air in the draft room: when a song (or the theme) runs out, the
    // theme comes back in on a loop until the next reveal. Not over the videos.
    audioEl.addEventListener('ended', () => {
      if (!stageEl || !stageBed || !audioUnlocked) return;
      // A pick's walk-up song is done: the booth's line about him, then the theme.
      if (pendingAfter && audioSrc !== pendingAfter.src) {
        const line = pendingAfter;
        const b = track(line.src);
        pendingAfter = null;
        b.loop = false;
        b.currentTime = 0;
        b.play().then(() => showAfterCuts(line)).catch(() => {});
        return;
      }
      const a = track(DRAFT_THEME);
      a.loop = true;
      a.currentTime = 0;
      a.play().catch(() => {});
    });
  }
  if (audioSrc !== src) {
    audioEl.src = src;
    audioSrc = src;
  }
  return audioEl;
}
const theme = () => track(DRAFT_THEME);
// Download every clip and song once the room opens, so each reveal plays
// right away instead of buffering on the drop.
let clipsFetched = false;
function prefetchClips() {
  if (clipsFetched) return;
  clipsFetched = true;
  const voice = Object.values(ACTIVE_TRIP.DRAFT_VOICE || {}).flatMap((v) => [v.pick?.src, v.cap?.src, v.after?.src, ...(v.after?.cuts || []).map((c) => c.video || c.photo)]).concat(ACTIVE_TRIP.DRAFT_CLOSE?.src || []);
  const urls = [...new Set([...Object.values(HIGHLIGHTS).flatMap((h) => [h.video, h.song]), ...voice].filter(Boolean))];
  urls.reduce((p, u) => p.then(() => fetch(u).then((r) => r.blob()).catch(() => {})), Promise.resolve());
}
// A player's walk-up song, if he has one.
const songFor = (pid) => HIGHLIGHTS[pid]?.song || null;
// His voice-over track (trips with DRAFT_VOICE): `cap` for the first captain
// revealed (it starts with the opener), else his pick.
const voiceFor = (pid, cap = false) => ACTIVE_TRIP.DRAFT_VOICE?.[pid]?.[cap ? 'cap' : 'pick'] || null;
// The booth's line about him, after his walk-up song.
const afterFor = (pid) => ACTIVE_TRIP.DRAFT_VOICE?.[pid]?.after || null;
// One video element for the opening videos, unlocked by the same tap:
// iPhones only let a video play with sound once it has been started from a
// tap, so a fresh <video> for each clip came up black.
let reelEl = null;
function reelVideo() {
  if (!reelEl) {
    reelEl = document.createElement('video');
    reelEl.playsInline = true;
    reelEl.setAttribute('playsinline', '');
    reelEl.preload = 'auto';
  }
  return reelEl;
}
function unlockAudio() {
  const first = introClips().find((c) => c.video);
  if (first) {
    const v = reelVideo();
    if (!v.isConnected) {
      if (!v.src) v.src = first.video;
      v.muted = false;
      // Starting it from the tap is what unlocks it; it doesn't need to keep going.
      v.play().catch(() => {});
      v.pause();
    }
  }
  const a = theme();
  // Warm the cache so walk-up songs start right on the drop.
  Object.values(HIGHLIGHTS).forEach((h) => { if (h.song) fetch(h.song).catch(() => {}); });
  return a.play().then(() => { a.pause(); a.currentTime = 0; audioUnlocked = true; }).catch(() => {});
}
function playSong(src, fromMs = 0) {
  if (!audioUnlocked) return;
  const a = track(src);
  a.loop = false;
  const seek = () => { a.currentTime = fromMs / 1000; };
  seek();
  // Some phones ignore a seek before the file has loaded: seek again once it has.
  if (fromMs && a.readyState < 1) a.addEventListener('loadedmetadata', seek, { once: true });
  a.play().catch((e) => {
    // The phone wouldn't play it (no tap yet that counts): show the sound
    // buttons again so one tap picks it back up.
    if (e?.name !== 'NotAllowedError') return;
    audioUnlocked = false;
    document.querySelectorAll('.rv-voice-sound').forEach((b) => { b.hidden = false; });
  });
}
function playTheme(fromMs = 0) {
  playSong(DRAFT_THEME, fromMs);
}
// Under the Tuesday VS screen whatever's playing keeps looping until the next move.
function loopTheme() {
  if (!audioUnlocked || !audioEl) return;
  audioEl.loop = true;
  if (audioEl.paused) audioEl.play().catch(() => {});
}
function stopThemeLoop() {
  if (audioEl?.loop) { audioEl.loop = false; audioEl.pause(); }
}

const ordinal = (n) => `${n}${[, 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] || 'th'}`;

// What a player did on Friday, for his scouting card (null if he didn't play).
function fridayStats(pid) {
  const cr = draft.cr;
  const r = cr?.rows.find((x) => x.id === pid);
  if (!r?.thru) return null;
  const round = cr.round;
  const sc = store.scores[round.id]?.[pid] || {};
  const pars = view.pars?.[round.id] || {};
  const [front, back] = halvesOf(round);
  const played = holesOf(round).filter((h) => sc[h]);
  const diff = (h) => sc[h] - (pars[h] || 0);
  const pick = (better) => played.reduce((b, h) => (b == null || better(diff(h), diff(b)) ? h : b), null);
  return {
    ...r, of: cr.rows.length, sc, pars,
    out: front.reduce((a, h) => a + (sc[h] || 0), 0),
    inn: back.reduce((a, h) => a + (sc[h] || 0), 0),
    birdies: played.filter((h) => diff(h) <= -1).length,
    doubles: played.filter((h) => diff(h) >= 2).length,
    best: pick((x, y) => x < y),
    worst: pick((x, y) => x > y),
  };
}

function scoutCard(pid) {
  const f = fridayStats(pid);
  const stats = f ? `
    <div class="rv-stats">
      <div><b>${f.done ? f.gross : fmtToPar(f.toPar)}</b><small>${f.done ? `${fmtToPar(f.toPar)} · ${ordinal(f.rank)} of ${f.of}` : `thru ${f.thru}`}</small></div>
      <div><b>${f.done ? `${f.out}/${f.inn}` : '–'}</b><small>Out / In</small></div>
      <div><b class="red">${f.birdies}</b><small>Birdies</small></div>
      <div><b>${f.doubles}</b><small>Double+</small></div>
    </div>
    <div class="rv-holes">
      <div>Best: ${marked(f.sc[f.best], f.pars[f.best])} on <b>#${f.best}</b></div>
      <div>Worst: ${marked(f.sc[f.worst], f.pars[f.worst])} on <b>#${f.worst}</b></div>
    </div>` : '<div class="rv-nofilm">Didn\'t play Friday 👀 No film from the Captain Round.</div>';
  return `<div class="rv-card">
    <div class="rv-card-head"><span>Scouting report</span><span>${f ? `Friday · ${esc(draft.cr.round.course)}` : 'Mystery man'}</span></div>
    ${stats}
    ${careerLine(pid)}
    ${!ACTIVE_TRIP.DRAFT_KIT && SCOUTING[pid] ? `<div class="rv-report"><span>The book on ${esc(playerName(pid))}</span>${esc(SCOUTING[pid])}</div>` : ''}
  </div>`;
}

// His record across every trip, for the draft card (trips with History).
function careerLine(pid) {
  if (!ACTIVE_TRIP.DRAFT_KIT) return '';
  const p = historyBook().book.players[pid];
  const bits = p && (p.w + p.l + p.h || p.avg) ? [`${p.w}-${p.l}-${p.h} in matches`, p.avg ? `${p.avg.toFixed(1)} avg` : '', p.titles.length ? `🏆 ${p.titles.map((x) => esc(x.trip)).join(', ')}` : ''].filter(Boolean)
    : ['No data yet'];
  const w = draftWrapped[pid];
  const wrapped = w ? `<div class="rv-report"><span>2026 Wrapped</span>Handicap ${w.hcp[0].toFixed(1)} → ${w.hcp[1].toFixed(1)}
    (${(w.hcp[1] - w.hcp[0] > 0 ? '+' : '−') + Math.abs(w.hcp[1] - w.hcp[0]).toFixed(1)})${(w.awards || []).map((a) => `<br>${esc(a)}`).join('')}</div>` : '';
  return `<div class="rv-report"><span>Career</span>${bits.join(' · ')}</div>${wrapped}`;
}

// Fills `el` with one reveal and plays it: the drumroll lines, then the name
// drop, clip, confetti and scouting card. With `skipIntro` it lands straight
// on the finished reveal (a phone that joins late, or a rewatch).
// item: { pid, color, kicker, line1, line2, pill, selects, sub, roster, skipIntro }
//    or a title card: { title, sub, color }. Returns the timers to cancel.
// The trip's logo, where it has one (LOGO in the trip file).
const logoImg = (cls) => (ACTIVE_TRIP.LOGO ? `<img class="${cls}" src="${ACTIVE_TRIP.LOGO}" alt="">` : '');

function mountReveal(el, item) {
  const soundBtn = () => (audioUnlocked ? '🎵 Draft theme' : '🔊 Tap for music');
  el.style.setProperty('--c', item.color || '#16402b');
  // The opening videos' player is moved out of the scene, not stopped, when
  // the room moves on: stop it.
  if (!item.reel) reelEl?.pause();
  if (item.reel) {
    el.innerHTML = `<div class="rv-reel">
      ${audioUnlocked ? '' : '<button class="rv-sound rv-reel-sound">🔊 Tap for sound</button>'}</div>`;
    const box = el.querySelector('.rv-reel');
    const v = reelVideo();
    v.pause();
    const poster = item.reel.replace(/\.mp4$/, '.jpg');
    if (!v.src.endsWith(item.reel)) { v.poster = poster; v.src = item.reel; } else v.poster = poster;
    v.muted = !audioUnlocked;
    box.prepend(v);
    // If the phone still won't play it with sound, play it muted with a
    // button to turn the sound on (never a black screen).
    const soundButton = () => {
      if (box.querySelector('.rv-reel-sound')) return;
      box.insertAdjacentHTML('beforeend', '<button class="rv-sound rv-reel-sound">🔊 Tap for sound</button>');
      wireSound();
    };
    const play = () => v.play().catch(() => { v.muted = true; v.play().catch(() => {}); soundButton(); });
    const start = () => { v.currentTime = Math.min((item.behind || 0) / 1000, Math.max(0, (v.duration || 61) - 0.5)); play(); };
    if (v.readyState >= 1) start(); else v.addEventListener('loadedmetadata', start, { once: true });
    const wireSound = () => box.querySelector('.rv-reel-sound')?.addEventListener('click', (e) => {
      e.stopPropagation();
      v.muted = false;
      v.play().catch(() => {});
      unlockAudio();
      e.target.remove();
    });
    wireSound();
    return [];
  }
  if (item.teams) {
    // Both teams, captain first, then his picks in the order they went.
    const col = (team) => {
      const [cap, ...picks] = draft.rosters[team];
      return `<div class="rv-squad" style="--tc:${draftColor(team)}">
        <div class="rv-team-name">${esc(draftTeamName(team))}</div>
        <div class="rv-team-p rv-team-cap" style="--d:${team * 0.25 + 0.9}s"><b>${esc(playerName(cap))}</b><span>Captain</span></div>
        ${picks.map((p, i) => `<div class="rv-team-p" style="--d:${1.6 + i * 0.7 + team * 0.35}s"><b>${esc(playerName(p))}</b><span>Pick ${draft.picks.indexOf(p) + 1}</span></div>`).join('')}
      </div>`;
    };
    el.innerHTML = `<div class="rv-teams${item.behind > 8000 ? ' rv-settled' : ''}">
      ${logoImg('rv-logo rv-logo-teams')}
      <div class="rv-kicker">${esc(ACTIVE_TRIP.DRAFT_TITLE || 'The Buckle Up Draft')}</div>
      <div class="rv-teams-title">Your teams are set</div>
      <div class="rv-teams-cols">${col(0)}<div class="rv-teams-vs">vs</div>${col(1)}</div>
      ${audioUnlocked ? '' : '<button class="rv-sound rv-teams-sound">🔊 Tap for sound</button>'}
    </div>`;
    // No sound yet on this phone: a tap picks the booth's sign-off up where
    // the room is (or the theme once it's over).
    const t0 = Date.now() - (item.behind || 0);
    el.querySelector('.rv-teams-sound')?.addEventListener('click', (e) => {
      e.stopPropagation();
      e.target.remove();
      unlockAudio().then(() => {
        const into = Date.now() - t0;
        const close = ACTIVE_TRIP.DRAFT_CLOSE;
        if (close && into < close.ms - 500) playSong(close.src, into);
        else playTheme();
      });
    });
    return [];
  }
  if (item.title) {
    el.innerHTML = `<div class="rv-intro show-all ${item.banner ? 'rv-banner' : ''}">
      ${item.banner && !audioUnlocked ? '<button class="rv-sound rv-reel-sound">🔊 Tap for sound</button>' : ''}
      ${logoImg('rv-logo')}
      <div class="rv-kicker">${item.kicker || 'The Buckle Up Draft'}</div>
      <div class="rv-l1 show">${item.title}</div>
      <div class="rv-l2 show">${item.sub || ''}</div>
      ${item.body || ''}
    </div>`;
    el.querySelector('.rv-reel-sound')?.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockAudio().then(() => { if (!item.quiet) playTheme(); e.target.remove(); });
    });
    return [];
  }
  const h = HIGHLIGHTS[item.pid] || {};
  const media = h.video
    ? `<video class="rv-media" src="${h.video}" muted playsinline loop autoplay preload="auto" style="object-position:${h.focus || '50% 50%'}"></video>`
    : h.photo ? `<img class="rv-media rv-photo" src="${h.photo}" alt="">` : '';
  const rep = item.report;
  const scout = rep ? `<div class="rv-scout">
      <div class="rv-scout-col"><div class="rv-sl rv-scout-h">💪 Strengths</div>
        ${rep.strengths.map((s) => `<div class="rv-sl rv-scout-li">${esc(s)}</div>`).join('')}</div>
      <div class="rv-scout-col"><div class="rv-sl rv-scout-h">⚠️ Weaknesses</div>
        ${rep.weaknesses.map((s) => `<div class="rv-sl rv-scout-li">${esc(s)}</div>`).join('')}</div>
      <div class="rv-sl rv-scout-who">Who is it? 🤔</div>
    </div>` : '';
  // Read aloud: a sound button over the report too (the one up top only shows
  // once the name drops), for a phone that hasn't been tapped or blocks it.
  const voiceBtn = item.voice && !item.skipIntro ? `<button class="rv-sound rv-reel-sound rv-voice-sound" ${audioUnlocked ? 'hidden' : ''}>🔊 Tap for sound</button>` : '';
  el.innerHTML = `
    <div class="rv-intro ${item.skipIntro ? 'gone' : ''} ${rep ? 'with-report' : ''}">
      ${logoImg('rv-logo rv-logo-sm')}
      <div class="rv-kicker">${item.kicker || 'The Buckle Up Draft'}</div>
      <div class="rv-l1">${item.line1 || ''}</div>
      <div class="rv-l2">${item.line2 || ''}<span class="rv-dots"><span>.</span><span>.</span><span>.</span></span></div>
      ${scout}
    </div>
    <div class="rv-reveal ${media ? '' : 'plain'}">
      ${media}
      <div class="rv-shade"></div>
      <div class="rv-top"><span class="rv-pill">${item.pill || ''}</span><button class="rv-sound">${soundBtn()}</button></div>
      <div class="rv-confetti"></div>
      <div class="rv-bottom">
        <div class="rv-selects">${item.selects || ''}</div>
        <div class="rv-name">${esc(playerName(item.pid))}</div>
        <div class="rv-team"><i></i>${item.sub || ''}</div>
        ${item.card ?? scoutCard(item.pid)}
        ${item.roster ? `<div class="rv-roster">${item.roster}</div>` : ''}
      </div>
    </div>
    <div class="rv-flash"></div>
    ${voiceBtn}
    ${item.vs ? `<div class="vs-screen">${item.vs}<button class="vs-sound">${audioUnlocked ? '🎵' : '🔊 Music'}</button></div>` : ''}`;
  const timers = [];
  const at = (ms, fn) => timers.push(setTimeout(fn, ms));
  const video = el.querySelector('video');
  const drop = () => {
    // From here the sound button up top takes over.
    el.querySelector('.rv-voice-sound')?.remove();
    el.querySelector('.rv-intro').classList.add('gone');
    el.querySelector('.rv-reveal').classList.add('show');
    video?.play().catch(() => {});
    // Walk-up song on the drop (the theme covers the drumroll). After a
    // voice-over it comes in as the name call finishes; with no song, the
    // theme comes back once the voice track ends.
    const song = () => {
      if (songFor(item.pid)) playSong(songFor(item.pid));
      // Captains get a long moment on screen, so their song keeps going
      // (unless the booth's line about him follows it).
      if (item.loopSong && !item.after && (songFor(item.pid) || !item.voice)) loopTheme();
    };
    if (!item.skipIntro && item.after) pendingAfter = item.after;
    if (!item.skipIntro && item.voice) at(Math.max(0, item.voice.ms - 450 - Math.max(item.voice.drop, item.behind || 0)), song);
    else if (!item.skipIntro) song();
    if (!item.skipIntro) {
      el.querySelector('.rv-flash').classList.add('go');
      const colors = [item.color || '#16402b', '#d9ad4a', '#f4efe3'];
      el.querySelector('.rv-confetti').innerHTML = Array.from({ length: 40 }, (_, i) => `<i style="left:${Math.random() * 100}%;background:${colors[i % 3]};animation-delay:${(Math.random() * 0.5).toFixed(2)}s;animation-duration:${(1.8 + Math.random()).toFixed(2)}s"></i>`).join('');
    }
    requestAnimationFrame(() => el.querySelector('.rv-name').classList.add('in'));
    at(item.skipIntro ? 50 : 2600, () => el.querySelector('.rv-card')?.classList.add('in'));
    at(item.skipIntro ? 100 : 3200, () => el.querySelector('.rv-roster')?.classList.add('in'));
    // Tuesday matchups: after the answer's reveal, flip to the VS screen.
    if (item.vs) {
      at(item.skipIntro ? 0 : 3400, () => {
        el.querySelector('.vs-screen').classList.add('in');
        video?.pause();
        loopTheme();
        el.querySelectorAll('.vs-screen video').forEach((v) => v.play().catch(() => {}));
      });
    }
  };
  if (item.skipIntro) drop();
  else if (item.voice) {
    // Read aloud: each line comes up just after the voice says it, and the
    // name drops as it's said.
    const v = item.voice;
    const late = item.behind || 0;
    at(Math.max(0, 400 - late), () => el.querySelector('.rv-l1').classList.add('show'));
    at(Math.max(0, v.l2 - late), () => el.querySelector('.rv-l2').classList.add('show'));
    const lines = [...el.querySelectorAll('.rv-sl')];
    const [r0, r1] = v.rep;
    lines.forEach((li, i) => at(Math.max(0, (v.lines?.[i] ?? r0 + ((r1 - r0) * i) / Math.max(1, lines.length - 1)) - late), () => li.classList.add('show')));
    at(Math.max(0, v.drop - late), drop);
  } else {
    // The draft (captains and picks) gets a drumroll twice as long.
    const slow = item.slowIntro ? 2 : 1;
    const late = item.behind || 0; // started this many ms late: skip ahead
    at(Math.max(0, 400 * slow - late), () => el.querySelector('.rv-l1').classList.add('show'));
    at(Math.max(0, 1500 * slow - late), () => el.querySelector('.rv-l2').classList.add('show'));
    // The scouting report comes up a line at a time (time to read it and
    // guess), then the name drops.
    let dropAt = 3200 * slow;
    el.querySelectorAll('.rv-sl').forEach((li) => {
      const t = dropAt;
      at(Math.max(0, t - late), () => li.classList.add('show'));
      dropAt += li.classList.contains('rv-scout-li') ? 1500 : 700;
    });
    if (item.report) dropAt += 2200;
    at(Math.max(0, dropAt - late), drop);
  }
  el.querySelector('.vs-sound')?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!audioUnlocked) unlockAudio().then(() => { playSong(songFor(item.pid) || DRAFT_THEME); loopTheme(); e.target.textContent = '🎵'; });
  });
  const t0 = Date.now() - (item.behind || 0);
  el.querySelector('.rv-voice-sound')?.addEventListener('click', (e) => {
    e.stopPropagation();
    e.target.hidden = true;
    unlockAudio().then(() => {
      const into = Date.now() - t0;
      if (into < item.voice.ms - 450) playSong(item.voice.src, into);
      else playSong(songFor(item.pid) || DRAFT_THEME);
      const top = el.querySelector('.rv-top .rv-sound');
      if (top) top.textContent = soundBtn();
    });
  });
  el.querySelector('.rv-top .rv-sound').addEventListener('click', (e) => {
    e.stopPropagation();
    // Mid voice-over, pick it up where the room is; after it, the song.
    const into = Date.now() - t0;
    const voiceLeft = item.voice && !item.skipIntro && into < item.voice.ms - 450;
    if (!audioUnlocked) unlockAudio().then(() => { playSong(voiceLeft ? item.voice.src : songFor(item.pid) || DRAFT_THEME, voiceLeft ? into : 0); e.target.textContent = soundBtn(); });
  });
  return timers;
}

// Rewatching one pick from the draft board: its own overlay, tap to close.
function queueReveal(item) {
  if (document.querySelector('.rv-replay')) return;
  const el = document.createElement('div');
  el.className = 'rv rv-replay';
  el.style.setProperty('--c', item.color || '#16402b');
  document.body.appendChild(el);
  const scene = document.createElement('div');
  scene.className = 'rv-scene';
  el.appendChild(scene);
  const timers = mountReveal(scene, { skipIntro: true, ...item });
  if (item.skipIntro === false) playTheme();
  else if (songFor(item.pid)) playSong(songFor(item.pid));
  el.insertAdjacentHTML('beforeend', '<div class="rv-bar"><span>Replay</span><button class="rv-btn">Close</button></div>');
  el.addEventListener('click', (e) => {
    if (e.target.closest('.rv-sound, .vs-sound')) return;
    timers.forEach(clearTimeout);
    stopThemeLoop();
    audioEl?.pause();
    el.remove();
  });
}

// ---------- The draft room ----------
//
// Once Tate starts the draft, every phone shows one shared screen that
// follows the draft itself: the Captains Reveal on a fixed clock from the
// moment it started, then always the latest pick. Nobody has to tap to keep
// up; a phone that's behind (or reopens the app) jumps to where everyone is.
// Only the captain on the clock (or Tate) gets a "Make your pick" button.

const CAPTAIN_STEP_MS = 28000; // each captain's moment (and the "picks first" card)
// With a scouting report to read first, a captain's moment runs longer.
const captainMs = () => (ACTIVE_TRIP.DRAFT_KIT ? 40000 : CAPTAIN_STEP_MS);
// A captain read aloud gets as long as his voice-over, plus time with his card.
// With a line from the booth after his song: the voice-over, the song, the
// line, and a few seconds on his card.
const capStepMs = (item) => {
  if (!item?.voice) return captainMs();
  const v = ACTIVE_TRIP.DRAFT_VOICE?.[item.pid] || {};
  return item.after ? item.voice.ms + (v.songMs || 0) + item.after.ms + 6000 : item.voice.drop + 16000;
};
// Both captains' moments (the board waits for them before showing teams).
const captainsMs = () => (draft.captains ? captainReveals().slice(0, 2).reduce((t, c) => t + capStepMs(c), 0) : 2 * captainMs());
// The opening videos (trips with DRAFT_INTRO: the hype reel, then the
// broadcast booth), played in order before the captains.
const introClips = () => [].concat(ACTIVE_TRIP.DRAFT_INTRO || []);
const introMs = () => introClips().reduce((t, c) => t + c.ms, 0);
let stageEl = null;
let stageKey = null;
let stageBed = false; // the theme may fill silence (false over the videos)
let stageTimers = [];
let stageTick = null;
let barTimer = null;
let pickSheetOpen = false;

// Before the first pick, the room runs on a fixed clock from when Tate opened
// it: the two captains, then (on trips with a picks contest) the sportsbook
// and everyone's picks, then "... picks first", which stays up.
const ODDS_STEP_MS = 18000;
const PICK_STEP_MS = 9000;
function preDraftSteps() {
  const caps = captainReveals();
  const steps = [{ item: caps[0], ms: capStepMs(caps[0]) }, { item: caps[1], ms: capStepMs(caps[1]) }];
  steps.unshift(...introClips().map((c) => ({
    item: c.video ? { reel: c.video, color: '#07120c' } : { ...c.banner, banner: true, color: '#0b2416' },
    ms: c.ms,
  })));
  if (hasPicksContest()) {
    const picks = store.config.picks || {};
    const who = PLAYER_IDS.filter((p) => picks[p]?.at);
    steps.push({ item: oddsReveal(), ms: ODDS_STEP_MS });
    who.forEach((p, i) => steps.push({ item: picksReveal(p, i, who.length), ms: PICK_STEP_MS }));
    if (who.length) steps.push({ item: calledItReveal(who), ms: PICK_STEP_MS });
  }
  steps.push({ item: caps[2], ms: Infinity });
  return steps;
}

// What the room should show right now, or null when there's no live draft.
// When the last pick's reveal has played out: voice-over, walk-up song and
// the booth's line about him.
function lastRevealEndAt() {
  const n = draft.picks.length;
  const last = draft.picks[n - 1];
  const at = store.config.draft?.times?.[n - 1] || store.config.draft?.at || 0;
  const v = ACTIVE_TRIP.DRAFT_VOICE?.[last];
  return at + (v?.pick ? v.pick.ms + (v.songMs || 0) + (v.after?.ms || 0) + 3000 : 35000);
}

function draftScene() {
  const dc = store.config.draft || {};
  if (!draft.captains || !dc.started) return null;
  const now = Date.now();
  if (!draft.picks?.length) {
    const steps = preDraftSteps();
    let t = Math.max(0, now - (dc.startedAt || now));
    let step = 0;
    let startAt = dc.startedAt || now;
    while (step < steps.length - 1 && t >= steps[step].ms) { t -= steps[step].ms; startAt += steps[step].ms; step++; }
    return { key: `cap:${dc.startedAt}:${step}`, kind: 'captains', step, last: steps.length - 1, item: steps[step].item, startAt };
  }
  // All the picks are in and the last reveal is done: both teams up.
  if (draft.stage === 'done' && now >= lastRevealEndAt()) {
    return { key: `teams:${draft.captains.join('-')}:${draft.picks.join('-')}`, kind: 'teams', startAt: lastRevealEndAt() };
  }
  const n = draft.picks.length - 1;
  return { key: `pick:${draft.captains.join('-')}:${n}:${draft.picks[n]}`, kind: 'pick', n, startAt: dc.times?.[n] || dc.at || now };
}

function closeStage() {
  stageTimers.forEach(clearTimeout);
  clearTimeout(barTimer);
  pendingAfter = null;
  stopThemeLoop();
  reelEl?.pause();
  stageBed = false;
  stageEl?.remove();
  stageEl = null;
  stageKey = null;
  pickSheetOpen = false;
}

// ---------- Tuesday matchups in the draft room ----------

const tueRound = () => view.rounds.find((r) => r.format === 'escalating');
const teeFor = (m) => esc(tueRound()?.tees?.[m >> 1] || `Group ${(m >> 1) + 1}`);

// A player's Sat-Mon record, for the matchup cards.
function recordOf(pid) {
  const standings = computeStandings(view, store.scores);
  const r = standings.players[pid] || { points: 0, w: 0, l: 0, h: 0 };
  return { pts: fmtQuarter(r.points), wlh: `${r.w}-${r.l}-${r.h}` };
}

function recordCard(pid) {
  const r = recordOf(pid);
  const birdies = birdieCounts(view, store.scores, PLAYER_IDS)[pid]?.birdies || 0;
  return `<div class="rv-card">
    <div class="rv-card-head"><span>Sat – Mon</span><span>${esc(teamName(view, teamOf(view, pid)))}</span></div>
    <div class="rv-stats three">
      <div><b>${r.pts}</b><small>Points</small></div>
      <div><b>${r.wlh}</b><small>W-L-H</small></div>
      <div><b class="red">${birdies}</b><small>Birdies</small></div>
    </div>
    ${SCOUTING[pid] ? `<div class="rv-report"><span>The book on ${esc(playerName(pid))}</span>${esc(SCOUTING[pid])}</div>` : ''}
  </div>`;
}

// ---------- Tuesday VS screen ----------
//
// After a matchup is set, the room flips to a fight card: both clips split
// down the middle, a tale of the tape from the week so far, each player's
// last three rounds (hot or cold), any head to head, and Tuesday's strokes.

// A player's week so far (everything before Tuesday).
function weekStats(pid) {
  const standings = computeStandings(view, store.scores);
  const row = standings.players[pid] || { points: 0, w: 0, l: 0, h: 0 };
  const tue = tueRound();
  const earlier = enabledRounds(view).filter((r) => r !== tue);
  const singles = { w: 0, l: 0, h: 0 };
  for (const { match, result } of standings.matches) {
    if (match.type !== 'singles' || match.roundId === tue?.id || !result.done) continue;
    const si = match.sides.findIndex((sd) => sd.players.includes(pid));
    if (si < 0) continue;
    singles[result.leader === null ? 'h' : result.leader === si ? 'w' : 'l']++;
  }
  // Full 18-hole rounds (Friday counts for best round; Quicksands is 14 holes).
  const full = roundTotals(view, store.scores, pid)
    .filter((r) => r.holes === 18 && earlier.some((e) => e.id === r.roundId));
  const best = full.reduce((a, r) => (!a || r.gross < a.gross ? r : a), null);
  const recent = full.filter((r) => view.rounds.find((x) => x.id === r.roundId)?.format === 'match').slice(-3);
  const trend = recent.length >= 2 ? recent[0].gross - recent[recent.length - 1].gross : 0; // > 0: getting better
  // Best hole: best score to par anywhere (an ace beats everything).
  let bestHole = null;
  for (const r of earlier) {
    for (const [h, v] of Object.entries(store.scores[r.id]?.[pid] || {})) {
      const par = parFor(view, r.id, h);
      if (!par || !v) continue;
      const d = v === 1 ? -9 : v - par;
      if (!bestHole || d < bestHole.d) bestHole = { d, hole: h, course: r.course, v, par };
    }
  }
  const birdies = birdieCounts(view, store.scores, PLAYER_IDS)[pid]?.birdies || 0;
  const skins = computeSkins(view, store.scores, PLAYER_IDS, SKIN_STAKE).holes.filter((h) => h.winner === pid).length;
  return {
    pid, points: row.points, wlh: `${row.w}-${row.l}-${row.h}`, wins: row.w,
    singles, best, recent, trend, bestHole, birdies, skins, hcp: view.hcp?.[pid] ?? HCP_BUCKETS[0],
    heat: recent.length >= 2 ? (trend >= 3 ? 'hot' : trend <= -3 ? 'cold' : 'steady') : null,
  };
}

// Earlier matches where these two were on opposite sides.
function headToHead(x, y) {
  const standings = computeStandings(view, store.scores);
  const tue = tueRound();
  return standings.matches.filter(({ match, result }) => match.roundId !== tue?.id && result.done && !isTeamMatch(match)
    && match.sides.some((sd) => sd.players.includes(x)) && match.sides.some((sd) => sd.players.includes(y))
    && match.sides.findIndex((sd) => sd.players.includes(x)) !== match.sides.findIndex((sd) => sd.players.includes(y)))
    .map(({ match, result }) => {
      const r = view.rounds.find((rr) => rr.id === match.roundId);
      const kind = match.type === 'bestball' ? 'best ball' : 'singles';
      const out = result.leader === null ? 'halved'
        : `<b>${esc(sideLabel(match.sides[result.leader]))} won ${esc(result.status.replace('Won ', ''))}</b>`;
      return `Met <b>${dayName(r)}</b> in ${kind}: ${out}`;
    });
}

function vsScreen(m, st) {
  const [x, y] = st.front[m];
  const tue = tueRound();
  const a = weekStats(x);
  const b = weekStats(y);
  const half = (pid, side, t) => {
    const h = HIGHLIGHTS[pid] || {};
    const media = h.video ? `<video src="${h.video}" muted playsinline loop preload="auto" style="object-position:${h.focus || '50% 50%'}"></video>`
      : h.photo ? `<img src="${h.photo}" alt="">` : '';
    return `<div class="vs-half ${side}" style="--t:${teamColor(t)}">${media}<div class="vs-tint"></div></div>`;
  };
  const badge = (s) => (s.heat === 'hot' ? '<span class="vs-badge hot">🔥 On a heater</span>'
    : s.heat === 'cold' ? '<span class="vs-badge cold">🥶 Cooling off</span>'
      : s.heat === 'steady' ? '<span class="vs-badge">➖ Steady</span>' : '');
  const who = (s, side, t) => `<div class="vs-who ${side}">
    <div class="vs-team">${esc(teamName(view, t))} · ${s.hcp}</div>
    <div class="vs-name" style="font-size:${[42, 42, 42, 42, 42, 38, 34][playerName(s.pid).length] || 30}px">${esc(playerName(s.pid))}</div>${badge(s)}</div>`;
  // One stat row; `cmp` > 0 means the left player is better.
  const row = (label, l, r, cmp) => `<div class="vs-row">
    <div class="vs-v l ${cmp > 0 ? 'win' : ''}">${l}</div><div class="vs-k">${label}</div><div class="vs-v r ${cmp < 0 ? 'win' : ''}">${r}</div></div>`;
  const rec = (o) => `${o.w}-${o.l}${o.h ? `-${o.h}` : ''}`;
  const bestRound = (s) => (s.best ? `${s.best.gross}<small>${esc(s.best.course)}</small>` : '–');
  const HOLE_NAMES = { '-9': 'Ace', '-3': 'Albatross', '-2': 'Eagle', '-1': 'Birdie', 0: 'Par' };
  const bestHole = (s) => {
    if (!s.bestHole) return '–';
    const name = HOLE_NAMES[s.bestHole.d] || (s.bestHole.d < -3 ? 'Albatross' : `+${s.bestHole.d}`);
    if (s.bestHole.d === -1) return `Birdie<small>${s.birdies} of them</small>`;
    return `${name}<small>#${s.bestHole.hole} ${esc(s.bestHole.course)}</small>`;
  };
  const skins = (s) => `${s.skins} · $${s.skins * SKIN_STAKE * (PLAYER_IDS.length - 1)}`;
  const sign = (v) => Math.sign(v);
  const rows = [
    row('Points', fmtQuarter(a.points), fmtQuarter(b.points), sign(a.points - b.points)),
    row('Record', a.wlh, b.wlh, sign(a.wins - b.wins)),
    row('Singles', rec(a.singles), rec(b.singles), sign(a.singles.w - a.singles.l - (b.singles.w - b.singles.l))),
    row('Best round', bestRound(a), bestRound(b), a.best && b.best ? sign(b.best.gross - a.best.gross) : 0),
    row('Birdies 🐦', a.birdies, b.birdies, sign(a.birdies - b.birdies)),
    row('Best hole', bestHole(a), bestHole(b), a.bestHole && b.bestHole ? sign(b.bestHole.d - a.bestHole.d) : 0),
    ...(view.rounds.some((r) => r.skins) ? [row('Skins 💰', skins(a), skins(b), sign(a.skins - b.skins))] : []),
  ].join('');
  const form = (s, t) => {
    if (!s.recent.length) return `<div class="vs-form"><div class="vs-flab"><span>${esc(playerName(s.pid))}</span></div><p>No full rounds yet</p></div>`;
    const lo = Math.min(...s.recent.map((r) => r.gross));
    const hi = Math.max(...s.recent.map((r) => r.gross));
    const bars = s.recent.map((r, i) => {
      const pct = 45 + (hi === lo ? 55 : ((hi - r.gross) / (hi - lo)) * 55);
      const last = i === s.recent.length - 1;
      const bg = last && s.heat === 'hot' ? '#e2562b' : last && s.heat === 'cold' ? '#6fb7e6' : teamColor(t);
      return `<div style="height:${pct}%;background:${bg}"><span>${r.gross}</span></div>`;
    }).join('');
    const tr = s.trend > 0 ? `<span class="up">▲ ${s.trend}</span>` : s.trend < 0 ? `<span class="down">▼ ${-s.trend}</span>` : '';
    return `<div class="vs-form"><div class="vs-flab"><span>${esc(playerName(s.pid))} · last ${s.recent.length}</span>${tr}</div>
      <div class="vs-bars">${bars}</div>
      <div class="vs-days">${s.recent.map((r) => `<span>${esc(r.day.split(' ')[0])}</span>`).join('')}</div></div>`;
  };
  const meetings = headToHead(x, y);
  const [front] = halvesOf(tue || { holes: 18 });
  const hi = a.hcp > b.hcp ? a : b.hcp > a.hcp ? b : null;
  const holes = hi ? hardestHoles(view, tue?.id, front, STROKES_PER_NINE) : [];
  const notes = [
    `<div class="vs-note"><span>🤝</span><span>${meetings.length ? meetings.join('<br>') : 'First meeting this week'}</span></div>`,
    hi ? `<div class="vs-note stk"><span>●</span><span><b>${esc(playerName(hi.pid))} gets ${STROKES_PER_NINE} strokes</b> on the front: holes ${holes.join(', ').replace(/, (\d+)$/, ' and $1')}</span></div>`
      : '<div class="vs-note"><span>⚖️</span><span>Straight up, no strokes</span></div>',
  ].join('');
  return `<div class="vs-in" style="--t0:${teamColor(0)};--t1:${teamColor(1)}"><div class="vs-split">
      ${half(x, 'l', 0)}${half(y, 'r', 1)}<div class="vs-slash"></div>
      <div class="vs-pill">Match ${m + 1} · Front 9 · 1 pt · ${teeFor(m)}</div>
      <div class="vs-vs">VS</div>
      ${who(a, 'l', 0)}${who(b, 'r', 1)}
      <div class="vs-stripe l" style="background:${teamColor(0)}"></div><div class="vs-stripe r" style="background:${teamColor(1)}"></div>
    </div>
    <div class="vs-tape"><h3>Tale of the tape · the week so far</h3>${rows}</div>
    <div class="vs-forms">${form(a, 0)}${form(b, 1)}</div>
    <div class="vs-notes">${notes}</div></div>`;
}

// Once Tuesday is set: rewatch each matchup's pick (the answer's reveal,
// then the VS screen), from the Leaderboard's Tuesday matches.
function tueReplayCard(round) {
  if (round.leader == null) return '';
  const st = tueDraftState(store.config, round.leader);
  if (!st.done || !store.config.tueDraft?.started) return '';
  return `<div class="card tp-replay">
    <div class="cr-head"><span>🎬 Monday night's picks</span><span>Tap to rewatch</span></div>
    ${st.front.map(([x, y], m) => `<button class="tp-replay-row" data-action="tue-replay" data-m="${m}">
      <span class="tp-label">${teeFor(m)} · Match ${m + 1}</span>
      <span>${teamDot(0)}${esc(playerName(x))} <span class="vs">v</span> ${teamDot(1)}${esc(playerName(y))} <b>▶</b></span></button>`).join('')}
  </div>`;
}

function tueReplay(m) {
  const tue = tueRound();
  if (tue?.leader == null) return;
  const st = tueDraftState(store.config, tue.leader);
  if (!st.done) return;
  const sc = m === 3 ? { kind: 'last2', st } : { kind: 'answer', st, n: m * 2 + 2 };
  queueReveal({ ...tueItem(sc), skipIntro: false });
}

// What the room shows during the matchup draft, or null when it isn't on.
function tueScene() {
  const td = store.config.tueDraft || {};
  const tue = tueRound();
  if (!td.started || tue?.leader == null) return null;
  const st = tueDraftState(store.config, tue.leader);
  const n = st.moves.length;
  const at = (i) => td.times?.[i] || td.startedAt;
  if (n === 0) return { mode: 'tue', key: `tm:${td.startedAt}:0`, kind: 'start', st, startAt: td.startedAt };
  // After match 3 the room holds until Tate taps Next, then match 4 (the
  // last two) gets its reveal and VS screen, and holds again for the wrap-up.
  if (st.done) {
    const next = td.next || [];
    if (next.length >= 2) return { mode: 'tue', key: `tm:${td.startedAt}:done`, kind: 'done', st, startAt: next[1] };
    if (next.length === 1) {
      const second = Date.now() - next[0] >= LAST_STEP_MS;
      return { mode: 'tue', key: `tm:${td.startedAt}:m4${second ? 'b' : 'a'}`, kind: second ? 'last2' : 'last1', st,
        startAt: second ? next[0] + LAST_STEP_MS : next[0], tick: !second, waitNext: second };
    }
    return { mode: 'tue', key: `tm:${td.startedAt}:${n}`, kind: 'answer', st, n, startAt: at(n - 1), waitNext: true };
  }
  return { mode: 'tue', key: `tm:${td.startedAt}:${n}`, kind: n % 2 ? 'out' : 'answer', st, n, startAt: at(n - 1) };
}
const LAST_STEP_MS = 9000;

// Tate's Next button after match 3 and match 4.
function tueNext() {
  if (!isAdmin()) return;
  const want = (store.config.tueDraft?.next || []).length;
  store.updateConfig((c) => {
    const next = c.tueDraft.next || [];
    if (!c.tueDraft.started || next.length !== want) throw new Error('taken');
    c.tueDraft.next = [...next, Date.now()];
  }).catch((err) => { if (err.message !== 'taken') showError(err); });
}

function tueItem(sc) {
  const { st } = sc;
  const tn = (t) => esc(teamName(view, t));
  if (sc.kind === 'start') {
    return { title: 'Tuesday matchups', color: teamColor(st.trail),
      sub: `${tn(st.leader)} finished first · ${esc(playerName(captainOf(view, st.leader)))} puts out first` };
  }
  if (sc.kind === 'done') {
    const list = st.front.map((b, m) => `<div class="rv-set-row"><span>${teeFor(m)} · Match ${m + 1}</span>
      <b>${esc(playerName(b[0]))} v ${esc(playerName(b[1]))}</b></div>`).join('');
    return { title: 'Tuesday is set', sub: 'Front 9 matchups · 1 pt each', color: teamColor(st.leader),
      body: `<div class="rv-set">${list}<p>Back 9 (${ESCALATING_BACK_POINTS} pt${ESCALATING_BACK_POINTS === 1 ? '' : 's'}): you play the other guy in your group.</p></div>` };
  }
  if (sc.kind === 'last1' || sc.kind === 'last2') {
    // Match 4 is whoever's left, but it still gets the full treatment.
    // Match 4 keeps the alternation: the trailing team sends out, the leader answers.
    const [p1, p2] = [st.front[3][st.trail], st.front[3][st.leader]];
    const pill = `Match 4 · ${teeFor(3)}`;
    if (sc.kind === 'last1') {
      return { pid: p1, color: teamColor(st.trail), kicker: 'Tuesday matchups · Match 4',
        line1: 'Match 4<br>Last two standing', line2: `<b>${tn(st.trail)}</b> sends out`,
        pill, selects: `${tn(st.trail)} · last man up`, sub: 'Match 4 · Front 9 · 1 pt', card: recordCard(p1) };
    }
    return { pid: p2, color: teamColor(st.leader), kicker: 'Tuesday matchups · Match 4',
      line1: `Who's got<br>${esc(playerName(p1))}?`, line2: `<b>${tn(st.leader)}</b> answers with`,
      pill, selects: `vs ${esc(playerName(p1))}`, sub: `${tn(st.leader)} · Match 4`, card: '', vs: vsScreen(3, st) };
  }
  const m = Math.floor((sc.n - 1) / 2);
  const pid = st.moves[sc.n - 1];
  if (sc.kind === 'out') {
    const t = st.order[m][0];
    return { pid, color: teamColor(t), kicker: `Tuesday matchups · Match ${m + 1}`,
      line1: `Match ${m + 1}<br>Front 9 · 1 pt`, line2: `<b>${tn(t)}</b> puts out`,
      pill: `Match ${m + 1} · ${teeFor(m)}`, selects: `${tn(t)} puts out`, sub: `Match ${m + 1} · Front 9 · 1 pt`,
      card: recordCard(pid) };
  }
  const t = st.order[m][1];
  const out = st.moves[sc.n - 2];
  return { pid, color: teamColor(t), kicker: `Tuesday matchups · Match ${m + 1}`,
    line1: `Who's got<br>${esc(playerName(out))}?`, line2: `<b>${tn(t)}</b> answers with`,
    pill: `Match ${m + 1} · ${teeFor(m)}`, selects: `vs ${esc(playerName(out))}`, sub: `${tn(t)} · Match ${m + 1}`,
    card: '', vs: vsScreen(m, st) };
}

// A captain's move in the matchup draft, checked against the latest saved
// state so two phones can't both move.
function makeTueMove(pid) {
  const tue = tueRound();
  if (tue?.leader == null) return;
  const st = tueDraftState(store.config, tue.leader);
  const turn = st.turn;
  if (!turn || !st.pool[turn.team].includes(pid)) return;
  if (!isAdmin() && ui.me !== captainOf(view, turn.team)) return;
  const msg = turn.role === 'out' ? `Put out ${playerName(pid)} for match ${turn.match + 1}?` : `${playerName(pid)} plays ${playerName(turn.out)}?`;
  if (!confirm(msg)) return;
  pickSheetOpen = false;
  store.updateConfig((c) => {
    const now = tueDraftState(c, tue.leader);
    if (!c.tueDraft.started || now.moves.length !== st.moves.length || !now.pool[turn.team].includes(pid)) throw new Error('taken');
    c.tueDraft.moves = [...now.moves, pid];
    c.tueDraft.times = [...(c.tueDraft.times || []).slice(0, now.moves.length), Date.now()];
    const after = tueDraftState(c, tue.leader);
    if (after.done) c.tuePicks = { pairs: after.pairs };
  }).catch((err) => {
    if (err.message === 'taken') alert('That just changed on another phone. Take another look.');
    else showError(err);
  });
}

// Keeps the room in step with the draft (or Monday's matchups): called on
// every render and once a second while a timed sequence is running.
// A trip's draft-night evaluations, loaded the first time the room opens so
// they aren't in the app before then.
let draftReports;
let draftWrapped = {};
const reportFor = (pid) => draftReports?.[pid] || null;
function loadingReports() {
  if (!ACTIVE_TRIP.DRAFT_KIT || draftReports !== undefined) return false;
  draftReports = null;
  import(ACTIVE_TRIP.DRAFT_KIT).then((m) => { draftReports = m.REPORTS || {}; draftWrapped = m.WRAPPED || {}; })
    .catch(() => { draftReports = {}; })
    .finally(() => { stageKey = null; syncStage(); });
  return true;
}

// TV mode (?tv=1): the room fills the screen with no buttons, for a laptop or
// TV browser showing the draft; picks are still made on the captains' phones.
const TV = new URLSearchParams(globalThis.location?.search || '').has('tv');
if (TV) document.documentElement.classList.add('tv');

function syncStage() {
  const sc = tueScene() || draftScene();
  if (sc && loadingReports()) return;
  const done = sc?.mode === 'tue' ? sc.kind === 'done' : draft.stage === 'done';
  const stale = sc && done && Date.now() - sc.startAt > 30 * 60 * 1000;
  if (!sc || stale || ui.draftHidden === sc.key) {
    closeStage();
    clearInterval(stageTick);
    stageTick = null;
    return;
  }
  const ticking = sc.tick || (sc.kind === 'captains' && sc.step < sc.last);
  if (ticking && !stageTick) stageTick = setInterval(syncStage, 1000);
  if (!ticking && stageTick) { clearInterval(stageTick); stageTick = null; }

  if (!stageEl) {
    stageEl = document.createElement('div');
    stageEl.className = 'rv rv-stage';
    stageEl.innerHTML = '<div class="rv-scene"></div><div class="rv-bar"></div><div class="rv-sheet" hidden></div>';
    stageEl.addEventListener('click', onStageClick);
    document.body.appendChild(stageEl);
  }
  if (sc.key !== stageKey) {
    stageKey = sc.key;
    stageTimers.forEach(clearTimeout);
    pendingAfter = null;
    // Only phones that are there as it happens get the drumroll and music;
    // anyone joining late lands on the finished reveal.
    // Every phone runs the reveal on the same clock, from when the pick was
    // made, so a phone that hears about it a few seconds late catches up
    // instead of running behind.
    const behind = Math.max(0, Date.now() - sc.startAt);
    let item;
    if (sc.mode === 'tue') item = tueItem(sc);
    else if (sc.kind === 'captains') item = sc.item;
    else if (sc.kind === 'teams') item = { teams: true, color: draftColor(0) };
    else item = pickReveal(sc.n);
    // A reveal with a scouting report to read takes longer to play out.
    const fresh = behind < (item.voice ? item.voice.drop : item.report ? 24000 : 12000);
    if (item.reel) item = { ...item, behind };
    else if (!item.title) item = { ...item, skipIntro: !fresh, behind };
    // A looping song ends at the next reveal; a title card lets it play out.
    // The videos, and a banner marked quiet, play without the theme.
    const hush = item.reel || item.quiet;
    stageBed = !hush;
    if (item.title || item.reel) { if (audioEl) audioEl.loop = false; if (hush) audioEl?.pause(); } else if (!item.vs) stopThemeLoop();
    stageTimers = mountReveal(stageEl.querySelector('.rv-scene'), item);
    stageEl.style.setProperty('--c', item.color || '#16402b');
    const opener = sc.mode === 'tue' ? sc.kind !== 'done' : sc.kind === 'pick' || sc.step === introClips().length || (!!item.banner && !item.quiet);
    if (fresh && item.voice) playSong(item.voice.src, behind);
    else if (fresh && item.teams && ACTIVE_TRIP.DRAFT_CLOSE) playSong(ACTIVE_TRIP.DRAFT_CLOSE.src, behind);
    else if (fresh && (opener || item.teams)) playTheme(behind);
    pickSheetOpen = false;
    prefetchClips();
  }
  renderStageBar(sc);
}

// The bar along the bottom of the room: whose turn it is, and a button for
// the captain who's up (Tate can act for either).
function renderStageBar(sc) {
  const bar = stageEl.querySelector('.rv-bar');
  const sheet = stageEl.querySelector('.rv-sheet');
  const hide = '<button class="rv-link" data-stage="hide">Board</button>';
  const act = (team, mine, label) => (ui.me === captainOf(store.config, team)
    ? `<button class="rv-btn" data-stage="pick">${mine}</button>`
    : isAdmin() ? `<button class="rv-link" data-stage="pick">${label}</button>` : hide);
  let html;
  let sheetTitle = '';
  let pool = [];
  if (sc.mode === 'tue') {
    const turn = sc.st.turn;
    const nextDone = (store.config.tueDraft?.next || []).length;
    if (sc.waitNext) {
      const label = nextDone ? 'Wrap it up →' : 'Next: match 4 →';
      html = `<span>${nextDone ? 'Tuesday is set' : 'Up next: match 4'}</span>
        ${isAdmin() ? `<button class="rv-btn" data-stage="next">${label}</button>` : `<span class="muted">Waiting on Tate</span>${hide}`}`;
    } else if (sc.kind === 'last1') {
      html = `<span>Match 4 · <b>last two standing</b></span>${hide}`;
    } else if (!turn) {
      html = `<span>✅ Tuesday is set</span><button class="rv-btn" data-stage="hide">See the board</button>`;
    } else {
      const cap = captainOf(store.config, turn.team);
      const who = ui.me === cap ? 'You' : esc(playerName(cap));
      const doing = turn.role === 'out' ? 'put out a player' : `pick who plays ${esc(playerName(turn.out))}`;
      html = `<span>Match ${turn.match + 1} · <b>${who}</b> ${ui.me === cap ? '' : 'to '}${doing}</span>
        ${act(turn.team, turn.role === 'out' ? 'Put out a player →' : 'Pick his opponent →', `Pick for ${esc(playerName(cap))}`)}`;
      sheetTitle = turn.role === 'out' ? `Match ${turn.match + 1}: who does ${esc(teamName(store.config, turn.team))} put out?`
        : `Who plays ${esc(playerName(turn.out))}?`;
      pool = sc.st.pool[turn.team];
    }
  } else if (draft.stage === 'done') {
    // Not while the last pick's reveal plays: the button lands right where the
    // pick was just tapped, and a second tap would close the room on it.
    const left = lastRevealEndAt() - Date.now();
    clearTimeout(barTimer);
    if (left > 0) {
      html = '<span>🎉 The last pick is in…</span>';
      // Then the teams banner.
      barTimer = setTimeout(() => { if (stageEl) syncStage(); }, left + 50);
    } else html = `<span>🎉 Draft complete</span><button class="rv-btn" data-stage="hide">See the teams</button>`;
  } else if (sc.kind === 'captains' && sc.step < sc.last) {
    const first = introClips().length;
    html = `<span>${sc.step < first ? '🎬 Buckle Up Cup' : sc.step < first + 2 ? '🎬 Captains Reveal' : '🔮 Picks &amp; Odds'}</span>${hide}`;
  } else if (pickWaitMs() > 0) {
    // The booth is still on the last pick: no picking over the commentary.
    const last = draft.picks[draft.picks.length - 1];
    html = `<span>🎙️ The booth on <b>${esc(playerName(last))}</b>… next pick in a moment</span>${hide}`;
    clearTimeout(barTimer);
    barTimer = setTimeout(() => { if (stageEl) renderStageBar(sc); }, pickWaitMs() + 50);
  } else {
    const on = draft.captains[draft.turn];
    const n = draft.picks.length + 1;
    html = `<span>Pick ${n} of ${PLAYER_IDS.length - 2} · <b>${esc(ui.me === on ? 'You\'re' : `${playerName(on)} is`)}</b> on the clock</span>
      ${ui.me === on ? '<button class="rv-btn" data-stage="pick">Make your pick →</button>'
        : isAdmin() ? `<button class="rv-link" data-stage="pick">Pick for ${esc(playerName(on))}</button>` : hide}`;
    sheetTitle = `Pick ${n} for ${esc(draftTeamName(draft.turn))}`;
    pool = draft.pool || [];
  }
  bar.innerHTML = html;
  if (pickSheetOpen && pool.length) {
    sheet.hidden = false;
    sheet.innerHTML = `<div class="rv-sheet-card">
      <div class="rv-sheet-title">${sheetTitle}</div>
      <div class="rv-pool">${pool.map((p) => `<button data-stage="choose" data-player="${p}">${esc(playerName(p))}</button>`).join('')}</div>
      <button class="rv-link" data-stage="cancel">Cancel</button>
    </div>`;
  } else {
    sheet.hidden = true;
  }
}

function onStageClick(e) {
  const t = e.target.closest('[data-stage]');
  if (!t) return;
  const what = t.dataset.stage;
  const sc = tueScene() || draftScene();
  if (what === 'hide') {
    ui.draftHidden = stageKey;
    saveUI();
    closeStage();
    render();
  } else if (what === 'pick') {
    pickSheetOpen = true;
    renderStageBar(sc);
  } else if (what === 'cancel') {
    pickSheetOpen = false;
    renderStageBar(sc);
  } else if (what === 'next') {
    tueNext();
  } else if (what === 'choose') {
    if (sc?.mode === 'tue') makeTueMove(t.dataset.player);
    else makePick(t.dataset.player);
  }
}

// A captain's pick, checked against the latest saved draft so two phones
// can't pick at once.
// How long until the next pick opens: the last pick's reveal plays out
// first (voice-over, walk-up song and the booth's line about him).
function pickWaitMs() {
  const n = draft.picks?.length || 0;
  if (!n) return 0;
  const pid = draft.picks[n - 1];
  const v = ACTIVE_TRIP.DRAFT_VOICE?.[pid];
  if (!v?.pick) return 0;
  const at = store.config.draft?.times?.[n - 1] || store.config.draft?.at || 0;
  return Math.max(0, at + v.pick.ms + (v.songMs || 0) + (v.after?.ms || 0) + 500 - Date.now());
}

function makePick(pid) {
  const d = draft;
  if (d.stage !== 'drafting' || !d.pool.includes(pid) || !store.config.draft?.started) return;
  if (pickWaitMs() > 0) { toast('🎙️ Hang on, the booth is still talking'); return; }
  if (!isAdmin() && ui.me !== d.captains[d.turn]) return;
  if (!confirm(`Draft ${playerName(pid)} to ${draftTeamName(d.turn)}?`)) return;
  const turn = d.turn;
  pickSheetOpen = false;
  store.updateConfig((c) => {
    const now = draftState(c, store.scores, PLAYER_IDS);
    if (now.stage !== 'drafting' || now.turn !== turn || !now.pool.includes(pid) || !c.draft.started) throw new Error('taken');
    c.draft.picks = [...now.picks, pid];
    c.draft.times = [...(c.draft.times || []).slice(0, now.picks.length), Date.now()];
    c.draft.at = Date.now();
    const after = draftState(c, store.scores, PLAYER_IDS);
    // Last pick: the teams are set, named after the captains until they rename them.
    if (after.stage === 'done') {
      c.teams = after.rosters.map((players, i) => ({ name: `Team ${playerName(players[0])}`, color: TEAM_COLORS[i], players }));
    }
  }).catch((err) => {
    if (err.message === 'taken') alert('That pick just changed on another phone. Take another look.');
    else showError(err);
  });
}

// The team a pick went to, as named on draft night.
function draftTeamName(team) {
  const cap = draft.captains?.[team];
  const t = store.config.teams?.[team];
  return t?.name && t.players?.[0] === cap ? t.name : `Team ${playerName(cap)}`;
}
const draftColor = (team) => store.config.teams?.[team]?.color || TEAM_COLORS[team];

function captainReveals() {
  const [c1, c2] = draft.captains;
  const sub = (pid) => {
    const f = fridayStats(pid);
    return f?.done ? `Shot ${f.gross} (${fmtToPar(f.toPar)}) on Friday` : 'Captain';
  };
  return [
    { pid: c2, report: reportFor(c2), voice: voiceFor(c2, true), after: afterFor(c2), color: draftColor(1), kicker: 'The Buckle Up Draft', line1: 'Your Buckle Up<br>captains are…', line2: 'Captain No. 2',
      pill: 'Captain', selects: 'Captain', sub: sub(c2), music: true, seq: true, slowIntro: true, loopSong: true },
    { pid: c1, report: reportFor(c1), voice: voiceFor(c1), after: afterFor(c1), color: draftColor(0), kicker: 'The Buckle Up Draft', line1: 'And the medalist…', line2: 'Captain No. 1',
      pill: draft.manual ? 'Captain' : 'Medalist 🏅', selects: draft.manual ? 'Captain' : 'Medalist 🏅', sub: sub(c1), seq: true, slowIntro: true, loopSong: true },
    { title: `${esc(playerName(c1))} picks first`, sub: 'The draft is open.', color: draftColor(0), seq: true },
  ];
}

// Picking yourself is allowed, and gets called out.
const selfTag = (picker, p) => (picker === p ? ' <span class="self-tag">Little Bro Picked Himself</span>' : '');

// Draft night: the sportsbook, each player's picks, then who called the captains.
function oddsReveal() {
  const { book } = historyBook();
  const o = oddsBoard(book, PLAYER_IDS, undefined, ACTIVE_TRIP.ODDS_SEEDS, ACTIVE_TRIP.ODDS_TOP);
  const fmt = (x) => (x > 0 ? `+${x}` : String(x));
  const col = (key, title) => `<div class="rv-odds-col"><div class="rv-odds-h">${title}</div>
    ${o[key].slice(0, 5).map((r) => `<div class="rv-odds-row"><span>${esc(playerName(r.id))}</span><b>${fmt(r.odds)}</b></div>`).join('')}</div>`;
  return {
    title: '🎲 The Buckle Up Sportsbook', sub: 'The final lines going into the draft', color: '#16402b',
    body: `<div class="rv-odds">${col('mvp', '⭐ MVP')}${col('birdies', '🐦 Birdie leader')}</div>
`,
  };
}

function picksReveal(pid, i, n) {
  const pk = (store.config.picks || {})[pid] || {};
  const caps = draft.captains || [];
  const mark = (p) => (caps.includes(p) ? ' <b class="rv-hit">✓</b>' : ' <span class="rv-miss">✗</span>');
  const line = (k, v) => `<div class="rv-pk-row"><span>${k}</span><b>${v || '–'}</b></div>`;
  const who = (p) => (p ? `${esc(playerName(p))}${selfTag(pid, p)}` : '');
  return {
    title: `${esc(playerName(pid))}'s picks`, sub: `🔮 ${i + 1} of ${n}`, color: draftColor(i % 2),
    body: `<div class="rv-pk">
      ${line('Captains', (pk.captains || []).map((c) => `${who(c)}${mark(c)}`).join(', '))}
      ${line('Cup winner', who(pk.champ))}
      ${line('MVP', who(pk.mvp))}
      ${line('Birdie leader', who(pk.birdies))}
    </div>`,
  };
}

function calledItReveal(who) {
  const picks = store.config.picks || {};
  const caps = draft.captains || [];
  const right = (p) => (picks[p].captains || []).filter((c) => caps.includes(c)).length;
  const both = who.filter((p) => right(p) === 2);
  const one = who.filter((p) => right(p) === 1);
  const names = (list) => list.map((p) => esc(playerName(p))).join(', ');
  return {
    title: both.length ? `🎯 Called it: ${names(both)}` : '🎯 Nobody called both captains',
    sub: one.length ? `One of two: ${names(one)}` : 'Picks keep scoring all weekend: Cup winner, MVP, birdie leader.',
    color: '#b8860b',
  };
}

function pickReveal(n, { replay = false } = {}) {
  const pid = draft.picks[n];
  const team = n % 2;
  const total = PLAYER_IDS.length - 2;
  const roster = [draft.captains[team], ...draft.picks.slice(0, n + 1).filter((_, i) => i % 2 === team)];
  return {
    pid, report: replay ? null : reportFor(pid), voice: replay ? null : voiceFor(pid),
    after: replay ? null : afterFor(pid), color: draftColor(team), music: !replay, skipIntro: replay, slowIntro: true,
    kicker: `The Buckle Up Draft · Round ${Math.floor(n / 2) + 1}`,
    line1: `With the ${ordinal(n + 1)} pick<br>in the Buckle Up Draft…`,
    line2: `<b>${esc(draftTeamName(team))}</b> selects`,
    pill: replay ? `Pick ${n + 1} · Replay` : `Pick ${n + 1} of ${total}`,
    selects: `${esc(draftTeamName(team))} selects`,
    sub: `${esc(draftTeamName(team))} · pick ${n + 1} of ${total}`,
    roster: `${esc(draftTeamName(team))}: ${roster.map((p, i) => `<em class="${p === pid ? 'new' : ''}">${esc(playerName(p))}${i === 0 ? ' (C)' : ''}</em>`).join('')}`,
  };
}

// ---------- Match-winning banner ----------

// Banners only show for things that just happened: never seen on this phone
// (remembered across app restarts) and from the last 15 minutes. The first
// time a phone opens the app, everything so far is marked seen silently.
const RECENT_MS = 15 * 60 * 1000;
let seen = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY));
    return Array.isArray(v) ? new Set(v) : null;
  } catch {
    return null;
  }
})();
const celebrations = [];

// When the last of these holes was scored.
function scoredAt(roundId, players, holes) {
  const t = store.scoreTimes?.[roundId] || {};
  return Math.max(0, ...players.flatMap((p) => holes.map((h) => t[p]?.[h] || 0)));
}

function checkForFinishes() {
  const events = []; // { key, at, banner, first }
  let lastFinal = 0;
  for (const m of buildMatches(view)) {
    if (m.type === 'teamaces') continue; // aces get their own banner below
    const res = computeMatch(m, store.scores[m.roundId]);
    if (!res.done) continue;
    const last = [...res.holes].reverse().find((h) => h.winner !== null)?.hole || m.holes[m.holes.length - 1];
    const at = scoredAt(m.roundId, m.sides.flatMap((sd) => sd.players), [last]);
    lastFinal = Math.max(lastFinal, at);
    events.push({ key: `final:${m.id}:${res.status}:${m.sides.map((sd) => sd.players.join('+')).join('v')}`, at, banner: () => matchBanner(m, res) });
  }
  if (SOLO && tripFinal(view, store.scores) && enabledRounds(view).some((r) => r.format === 'nines')) {
    const [w, second] = soloPoints(view, store.scores);
    if (w && !(second && second.points === w.points && second.strokes === w.strokes)) {
      events.push({
        key: `champ:${w.id}`, at: lastFinal,
        banner: () => ({ color: '#b8860b', kicker: `${TRIP.name} · Final`, title: `${esc(playerName(w.id))} wins`, score: '🏆', sub: `${fmtHalf(w.points)} points`, big: true }),
      });
    }
  } else if (!SOLO && tripFinal(view, store.scores)) {
    const scoringIds = enabledRounds(view).filter((r) => r.format !== 'stroke').map((r) => r.id);
    const champ = rankTeams(view, store.scores, scoringIds, 'final').ranked[0];
    if (champ && !champ.unresolved) events.push({ key: `champ:${champ.idx}`, at: lastFinal, banner: () => championBanner(champ) });
  }
  // Aces get their own banner, the biggest one in the app.
  for (const r of enabledRounds(view)) {
    for (const [pid, holes] of Object.entries(store.scores[r.id] || {})) {
      for (const [hole, v] of Object.entries(holes)) {
        if (v !== 1) continue;
        events.push({
          key: `ace:${r.id}-${pid}-${hole}`, at: scoredAt(r.id, [pid], [hole]), first: true,
          banner: () => ({
            color: '#b8860b', kicker: `${roundDay(r)} · ${esc(r.course)} · Hole ${hole}`,
            title: 'Hole in one!', score: '⛳ 1', sub: `${esc(playerName(pid))} aced the par ${parFor(view, r.id, hole)}`, big: true,
          }),
        });
      }
    }
  }
  const now = Date.now();
  let changed = !seen;
  for (const e of events) {
    if (seen?.has(e.key)) continue;
    changed = true;
    if (!seen || !(e.always || (e.at && now - e.at < RECENT_MS))) continue;
    if (e.reveal) e.reveal().forEach(queueReveal);
    else if (e.first) celebrations.unshift(e.banner());
    else celebrations.push(e.banner());
  }
  if (changed) {
    seen = new Set([...(seen || []), ...events.map((e) => e.key)]);
    try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-500))); } catch {}
  }
  if (celebrations.length && !document.querySelector('.win-banner, .rv')) showNextCelebration();
}

function matchBanner(m, res) {
  const round = view.rounds.find((r) => r.id === m.roundId);
  const kind = `${round ? roundDay(round) : ''} · ${isTeamMatch(m) ? esc(round?.course || '') : esc(matchKind(m).split(' · ')[0])}`;
  const names = (si) => esc(sideLabel(m.sides[si]));
  if (m.type === 'ninestroke') {
    const first = m.sides.map((s, i) => i).filter((i) => res.place[i] === 1).map((i) => esc(playerName(m.sides[i].players[0])));
    return {
      color: '#b8860b', kicker: `${kind} · Stroke play`, title: first.length > 1 ? `${first.join(' & ')} tie` : `${first[0]} wins the nine`,
      score: `${Math.min(...res.totals)}`, sub: m.sides.map((s, i) => ({ s, i })).sort((x, y) => res.place[x.i] - res.place[y.i])
        .map(({ s, i }) => `${esc(playerName(s.players[0]))} ${res.totals[i]} (${fmtHalf(res.points[i])})`).join(' · '),
    };
  }
  if (m.type === 'teambirdies') {
    if (res.leader === null) return { color: '#6b7568', kicker: `${kind} · Birdie point`, title: 'Split', score: '½ – ½', sub: `${res.sides[0].birdies} birdies each` };
    return {
      color: teamColor(m.sides[res.leader].team), kicker: `${kind} · Birdie point`, title: `${names(res.leader)} win`,
      score: `🐦 ${esc(res.status)}`, sub: `Most birdies · ${BIRDIE_POINTS} point`,
    };
  }
  if (m.type === 'teamstroke') {
    if (res.leader === null) return { color: '#6b7568', kicker: kind, title: 'Tied', score: '1 – 1', sub: `${names(0)} and ${names(1)}` };
    return {
      color: teamColor(m.sides[res.leader].team), kicker: kind, title: `${names(res.leader)} win`,
      score: `By ${res.up}`, sub: `Net team total · ${TEAMSTROKE_POINTS} points`,
    };
  }
  if (res.leader === null) {
    return { color: '#6b7568', kicker: kind, title: 'Halved', score: '½ – ½', sub: `${names(0)} and ${names(1)}` };
  }
  const w = res.leader;
  return {
    color: teamColor(m.sides[w].team), kicker: kind, title: `${names(w)} win${m.sides[w].players.length > 1 ? '' : 's'}`,
    score: esc(res.status.replace('Won ', '')), sub: `over ${names(1 - w)}`,
  };
}

function championBanner(team) {
  return {
    color: teamColor(team.idx), kicker: `${TRIP.name} · Final`, title: `${esc(team.name)} win the Cup`,
    score: '🏆', sub: esc(team.players.map(playerName).join(', ')), big: true,
  };
}

function showNextCelebration() {
  if (document.querySelector('.rv, .win-banner')) return;
  const c = celebrations.shift();
  if (!c) return;
  const el = document.createElement('div');
  el.className = `win-banner ${c.big ? 'big' : ''}`;
  el.style.setProperty('--c', c.color);
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const confetti = calm ? '' : Array.from({ length: 36 }, (_, i) => {
    const colors = [c.color, '#d9ad4a', '#f4efe3'];
    return `<i style="left:${Math.random() * 100}%;background:${colors[i % 3]};animation-delay:${(Math.random() * 0.6).toFixed(2)}s;animation-duration:${(1.6 + Math.random() * 1.2).toFixed(2)}s"></i>`;
  }).join('');
  el.innerHTML = `<div class="confetti">${confetti}</div>
    <div class="wb-card">
      <div class="wb-kicker">${c.kicker}</div>
      <div class="wb-title">${c.title}</div>
      <div class="wb-score">${c.score}</div>
      <div class="wb-sub">${c.sub}</div>
    </div>`;
  const close = () => {
    if (!el.isConnected) return;
    el.classList.add('out');
    setTimeout(() => { el.remove(); showNextCelebration(); }, 250);
  };
  el.addEventListener('click', close);
  setTimeout(close, c.big ? 7000 : 4500);
  document.body.appendChild(el);
}

// ---------- shell ----------

const TABS = [
  ['board', '🏆', 'Leaderboard', renderBoard],
  ['scores', '✏️', 'Scores', renderScores],
  ...(TRIP_FEED ? [['feed', '💬', 'Feed', renderFeed]] : []),
  ['trip', '🗺️', 'Trip', renderTrip],
  // History adds the current trip's live scores to the saved ones, so it lives on the current trip.
  ...(IS_CURRENT_TRIP ? [['history', '📜', 'History', renderHistory]] : []),
  ['setup', '⚙️', 'Setup', renderSetup],
];
// Reached from the champion banner, the Trip tab or a #recap link.
const HIDDEN_TABS = [['recap', '', 'Recap', renderRecap], ['picks', '', 'Picks & Odds', renderPicks], ['odds', '', 'Picks & Odds', renderPicks]];

// The finished trip's result, pinned under the header.
function finalStrip() {
  const config = view;
  const back = IS_CURRENT_TRIP ? '' : `<a class="final-back" href="${tripHref(CURRENT_TRIP)}">← ${esc(CURRENT_TRIP.TRIP.name)}</a>`;
  return `<div class="final-strip"><b>Final</b><span>${esc(tripResult(ACTIVE_TRIP, config, store.scores))}</span>${back}</div>`;
}

function render() {
  // Don't yank a video someone is watching; re-render when it stops.
  if ([...app.querySelectorAll('video')].some((v) => !v.paused && !v.ended)) {
    renderQueued = true;
    return;
  }
  renderQueued = false;
  view = resolveConfig(store.config, store.scores);
  draft = SOLO ? { stage: 'off', cr: null, captains: null, picks: [], manual: false } : draftState(store.config, store.scores, PLAYER_IDS);
  checkForFinishes();
  if (ui.tab === 'cards') { // Cards moved into Scores
    ui.tab = 'scores';
    ui.scoresView = 'card';
  }
  const tabs = TABS.filter(([id]) => id !== 'setup' || isAdmin());
  const tab = [...tabs, ...HIDDEN_TABS].find((t) => t[0] === ui.tab) || tabs[0];
  // Keep the cursor in whatever box the person is typing in.
  const active = document.activeElement;
  const focusId = app.contains(active) ? active.id : '';
  const sel = focusId && typeof active.selectionStart === 'number' ? [active.selectionStart, active.selectionEnd] : null;
  // Sync state as a dot on the name chip; words only when something's off.
  const sync = store.mode === 'firebase'
    ? (store.online ? '<span class="sync on" title="Live: syncing with everyone"></span>'
      : '<span class="sync off" title="Offline: scores save and sync later"></span><span class="sync-label">Offline</span>')
    : '<span class="sync local" title="Scores only on this device"></span><span class="sync-label">Local</span>';
  const who = ui.me ? `${esc(playerName(ui.me))}${isPlayer() || locked() ? '' : ' 👀'}` : 'Pick name';
  const scrollY = window.scrollY;
  const keepScroll = app.dataset.tab === tab[0];
  app.dataset.tab = tab[0];
  app.innerHTML = `
    <header class="top">
      <div class="brand">${logoImg('brand-logo')}<div class="wordmark ${TRIP.name.length > 12 ? 'long' : ''}">${esc(TRIP.name)}</div><div class="tagline">${esc(TRIP.short)} · ${esc(TRIP.shortDates)}</div></div>
      <button class="me-chip" data-action="change-me" aria-label="Change name">${sync}<span>${who}</span><span class="caret">▾</span></button>
    </header>
    ${locked() ? finalStrip() : ''}
    <main>${tab[3]()}</main>
    <nav class="tabs" style="--n:${tabs.length}">${tabs.map(([id, icon, label]) => `
      <button class="${id === tab[0] ? 'on' : ''}" data-action="tab" data-tab="${id}">
        <span>${icon}</span>${label}</button>`).join('')}</nav>
    ${ui.pickingMe || (!ui.me && !ui.watching) ? namePicker() : ''}`;
  if (keepScroll) window.scrollTo(0, scrollY);
  syncStage();
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus({ preventScroll: true });
      if (sel && el.setSelectionRange) try { el.setSelectionRange(...sel); } catch {}
    }
  }
  saveUI();
}

app.addEventListener('pause', () => { if (renderQueued) render(); }, true);
app.addEventListener('ended', () => { if (renderQueued) render(); }, true);

app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const { action } = el.dataset;
  if (locked() && WRITE_ACTIONS.has(action)) return;
  const round = currentRound();

  switch (action) {
    case 'tab':
      ui.tab = el.dataset.tab;
      pickedSlot = null;
      window.scrollTo(0, 0);
      app.dataset.tab = '';
      break;
    case 'round':
      ui.roundId = el.dataset.id;
      ui.group = null;
      break;
    case 'group':
      ui.group = Number(el.dataset.group);
      break;
    case 'hole':
      clearTimeout(advanceTimer);
      advancePending = null;
      ui.hole = Number(el.dataset.hole);
      break;
    case 'set-score': {
      if (!isPlayer()) return;
      const pid = el.dataset.player;
      const mate = el.dataset.pair; // scramble: the same score goes on both partners
      const value = Number(el.dataset.value);
      const cur = store.scores[round.id]?.[pid]?.[ui.hole];
      const before = groupHoleComplete(round, ui.hole);
      if (cur === value) {
        clearTimeout(advanceTimer);
        advancePending = null;
        store.setScore(round.id, pid, ui.hole, null).catch(showError);
        if (mate) store.setScore(round.id, mate, ui.hole, null).catch(showError);
        return;
      }
      store.setScore(round.id, pid, ui.hole, value).catch(showError);
      if (mate) store.setScore(round.id, mate, ui.hole, value).catch(showError);
      scheduleAdvance(round, before);
      return;
    }
    case 'set-me':
      ui.me = el.dataset.id;
      ui.pickingMe = false;
      ui.group = null;
      break;
    case 'set-guest': {
      const name = (drafts.guest || '').trim().slice(0, 24);
      if (!name) { document.getElementById('guest-name')?.focus(); return; }
      if (PLAYERS.some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        alert(`${name} is a player. Tap the name above instead.`);
        return;
      }
      ui.me = GUEST + name;
      ui.pickingMe = false;
      drafts.guest = undefined;
      if (ui.tab === 'setup') ui.tab = 'board';
      break;
    }
    case 'change-me':
      ui.pickingMe = true;
      break;
    case 'close-picker':
      ui.pickingMe = false;
      if (!ui.me) ui.watching = true;
      break;
    case 'go-scores': {
      // Jump to the first hole this player hasn't scored yet in that round.
      const sc = store.scores[el.dataset.round]?.[ui.me] || {};
      const goRound = view.rounds.find((r) => r.id === el.dataset.round);
      ui.tab = 'scores';
      ui.scoresView = 'enter';
      ui.roundId = el.dataset.round;
      ui.group = Number(el.dataset.group);
      ui.hole = holesOf(goRound).find((h) => !sc[h]) || holesOf(goRound).length;
      window.scrollTo(0, 0);
      break;
    }
    case 'scores-view':
      ui.scoresView = el.dataset.id;
      break;
    case 'info':
      ui.info = ui.info === el.dataset.id ? null : el.dataset.id;
      break;
    case 'pick-set': {
      if (!isPlayer() || picksLocked(view)) return;
      const { cat, player } = el.dataset;
      store.updateConfig((c) => {
        c.picks ||= {};
        const pk = { captains: [], ...(c.picks[ui.me] || {}) };
        if (cat === 'captains') {
          pk.captains = pk.captains.includes(player) ? pk.captains.filter((p) => p !== player) : [...pk.captains, player].slice(-2);
        } else pk[cat] = pk[cat] === player ? null : player;
        pk.at = Date.now();
        c.picks[ui.me] = pk;
      }).catch(showError);
      return;
    }
    case 'hist-player':
      ui.histPlayer = el.dataset.player;
      break;
    case 'feed-filter':
      ui.feedFilter = el.dataset.id;
      ui.feedLimit = 40;
      break;
    case 'feed-more':
      ui.feedLimit = (ui.feedLimit || 40) + 40;
      break;
    case 'react':
      if (!ui.me) { ui.pickingMe = true; break; }
      store.toggleReaction(el.dataset.item, el.dataset.emoji, ui.me).catch(showError);
      return;
    case 'toggle-comments':
      ui.openComments = ui.openComments === el.dataset.item ? null : el.dataset.item;
      break;
    case 'comment': {
      if (!ui.me) { ui.pickingMe = true; break; }
      const key = `c:${el.dataset.item}`;
      const text = (drafts[key] || '').trim();
      if (!text) return;
      drafts[key] = '';
      store.addComment(el.dataset.item, { by: ui.me, text }).catch(showError);
      break;
    }
    case 'post':
      submitPost();
      return;
    case 'unpick': {
      const [m] = pendingMedia.splice(Number(el.dataset.i), 1);
      if (m) URL.revokeObjectURL(m.url);
      break;
    }
    case 'del-post':
      if (!confirm('Delete this post?')) return;
      store.deletePost(el.dataset.id).catch(showError);
      return;
    case 'zoom':
      openLightbox(el.dataset.src);
      return;
    case 'share-recap': {
      const url = `${location.origin}${location.pathname}#recap`;
      if (navigator.share) navigator.share({ title: `${TRIP.name} · Trip Recap`, url }).catch(() => {});
      else navigator.clipboard?.writeText(url).then(() => toast('Link copied ✓'));
      return;
    }
    case 'pick-player': {
      // Setup swaps: players between teams (or reordered within one), and Friday groups.
      const slot = { kind: el.dataset.kind, a: Number(el.dataset.a), b: Number(el.dataset.b) };
      const same = pickedSlot && pickedSlot.kind === slot.kind && pickedSlot.a === slot.a && pickedSlot.b === slot.b;
      if (!pickedSlot || same || pickedSlot.kind !== slot.kind) {
        pickedSlot = same ? null : slot;
        break;
      }
      const first = pickedSlot;
      pickedSlot = null;
      saveSetup((c) => {
        const list = (x) => (x.kind === 'team' ? c.teams[x.a].players : c.rounds.find((r) => r.format === 'stroke').groups[x.a].players);
        const p1 = list(first)[first.b];
        list(first)[first.b] = list(slot)[slot.b];
        list(slot)[slot.b] = p1;
      });
      return;
    }
    case 'captain-set': {
      const pid = el.dataset.player;
      if ((draft.picks?.length || store.config.teams.length) && !confirm('Changing the captains resets the draft. Keep going?')) return;
      saveSetup((c) => {
        const caps = c.draft.captains.includes(pid) ? c.draft.captains.filter((p) => p !== pid)
          : c.draft.captains.length >= 2 ? [pid] : [...c.draft.captains, pid];
        c.draft.captains = caps;
        c.draft.picks = [];
        c.draft.times = [];
        c.draft.started = false;
        c.draft.at = Date.now();
        c.teams = [];
        c.tuePicks = { pairs: [] };
      });
      return;
    }
    case 'captain-auto':
      saveSetup((c) => { c.draft.captains = []; });
      return;
    case 'enter-room':
      unlockAudio().then(() => { toast("🎧 You're in the draft room"); render(); });
      return;
    case 'draft-start':
      if (!isAdmin() || draft.stage !== 'drafting') return;
      if (!confirm("Start the draft? Every phone plays the Captains Reveal and the first pick goes on the clock.")) return;
      if (!audioUnlocked) unlockAudio();
      store.updateConfig((c) => {
        c.draft.started = true;
        c.draft.startedAt = Date.now();
      }).catch(showError);
      return;
    case 'draft-stop':
      if (!isAdmin() || !confirm('Put the draft back to "starts later"? Picks made so far stay.')) return;
      saveSetup((c) => { c.draft.started = false; });
      return;
    case 'recap-open':
      openRecap();
      return;
    case 'tue-replay':
      tueReplay(Number(el.dataset.m));
      return;
    case 'replay-reveal': {
      const pid = el.dataset.player;
      const n = draft.picks.indexOf(pid);
      if (n >= 0) queueReveal(pickReveal(n, { replay: true }));
      else if (draft.captains?.includes(pid)) {
        const i = draft.captains.indexOf(pid);
        queueReveal({ ...captainReveals()[1 - i], music: false, skipIntro: true });
      }
      return;
    }
    case 'draft-pick':
      makePick(el.dataset.player);
      return;
    case 'draft-room-open':
      ui.draftHidden = null;
      break;
    case 'draft-undo':
      if (!isAdmin() || !confirm('Undo the last draft pick?')) return;
      saveSetup((c) => {
        c.draft.picks = draft.picks.slice(0, -1);
        c.draft.times = (c.draft.times || []).slice(0, draft.picks.length - 1);
        c.teams = [];
        c.tuePicks = { pairs: [] };
      });
      return;
    case 'draft-reset':
      if (!confirm('Reset the draft? This clears every pick and the teams, and it goes back to "starts later".')) return;
      saveSetup((c) => {
        c.draft.picks = [];
        c.draft.times = [];
        c.draft.started = false;
        c.teams = [];
        c.tuePicks = { pairs: [] };
      });
      return;
    case 'hcp-toggle': {
      if (!isAdmin()) return;
      const pid = el.dataset.player;
      saveSetup((c) => {
        const cur = c.hcp?.[pid] ?? HCP_BUCKETS[0];
        c.hcp = { ...c.hcp, [pid]: cur === HCP_BUCKETS[0] ? HCP_BUCKETS[1] : HCP_BUCKETS[0] };
      });
      return;
    }
    case 'team-color': {
      const t = Number(el.dataset.team);
      if (!isAdmin() && ui.me !== captainOf(store.config, t)) return;
      saveSetup((c) => { if (c.teams[t]) c.teams[t].color = el.dataset.color; });
      return;
    }
    case 'cap-puttoff': {
      if (!isPlayer()) return;
      const { key, player } = el.dataset;
      saveSetup((c) => {
        const list = ((c.puttoffs ||= {}).captain ||= {})[key] ||= [];
        if (!list.includes(player)) list.push(player);
      });
      return;
    }
    case 'cap-puttoff-reset':
      saveSetup((c) => { ((c.puttoffs ||= {}).captain ||= {})[el.dataset.key] = []; });
      return;
    case 'tue-start': {
      const r = enabledRounds(view).find((x) => x.needsPicks);
      if (!isAdmin() || !r) return;
      if (!confirm("Start Tuesday's matchups? Every phone opens the draft room.")) return;
      if (!audioUnlocked) unlockAudio();
      store.updateConfig((c) => {
        c.tueDraft = { started: true, startedAt: Date.now(), moves: [], times: [], next: [] };
        c.tuePicks = { pairs: [] };
      }).catch(showError);
      return;
    }
    case 'tue-reset':
      if (!confirm("Clear Tuesday's matchups so the captains can set them again?")) return;
      saveSetup((c) => {
        c.tuePicks = { pairs: [] };
        c.tueDraft = { started: false, startedAt: 0, moves: [], times: [], next: [] };
      });
      return;
    case 'puttoff': {
      if (!isPlayer()) return;
      const { stage, key } = el.dataset;
      const team = Number(el.dataset.team);
      saveSetup((c) => {
        const list = ((c.puttoffs ||= {})[stage] ||= {})[key] ||= [];
        if (!list.includes(team)) list.push(team);
      });
      return;
    }
    case 'puttoff-reset': {
      const { stage, key } = el.dataset;
      saveSetup((c) => { ((c.puttoffs ||= {})[stage] ||= {})[key] = []; });
      return;
    }
    case 'cross': {
      const { round: ri, group: gi } = el.dataset;
      saveSetup((c) => { c.rounds[ri].groups[gi].cross = !c.rounds[ri].groups[gi].cross; });
      return;
    }
  }
  render();
});

// Remember what's typed so live updates (which redraw the page) don't wipe it.
app.addEventListener('input', (e) => {
  const key = e.target.dataset.draft;
  if (!key) return;
  const hadText = !!drafts[key]?.trim();
  drafts[key] = e.target.value;
  // The Post button enables once there's something to post.
  if (key === 'post' && hadText !== !!drafts[key].trim()) render();
});

app.addEventListener('keydown', (e) => {
  const key = e.target.dataset.draft;
  if (e.key === 'Enter' && key?.startsWith('c:')) {
    e.preventDefault();
    app.querySelector(`[data-action="comment"][data-item="${key.slice(2)}"]`)?.click();
  }
});

app.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'media-input') {
    for (const file of el.files) {
      if (!/^(image|video)\//.test(file.type)) continue;
      if (file.type.startsWith('video/') && file.size > MAX_VIDEO_MB * 1024 * 1024) {
        alert(`${file.name} is over ${MAX_VIDEO_MB} MB. Try a shorter clip.`);
        continue;
      }
      pendingMedia.push({ file, url: URL.createObjectURL(file), type: file.type.startsWith('video/') ? 'video' : 'image' });
    }
    render();
    return;
  }
  if (el.dataset.draft) {
    drafts[el.dataset.draft] = el.value;
    return;
  }
  const { edit, team, round } = el.dataset;
  if (!edit || locked()) return;
  if (edit === 'team-name' && !isAdmin() && ui.me !== captainOf(store.config, Number(team))) return;
  saveSetup((c) => {
    if (edit === 'team-name' && c.teams[team]) c.teams[team].name = el.value.trim() || `Team ${playerName(c.teams[team].players[0])}`;
    if (edit === 'round-enabled') c.rounds[round].enabled = el.checked;
    if (edit === 'round-course') c.rounds[round].course = el.value.trim() || c.rounds[round].course;
  });
});

function showError(err) {
  console.error(err);
  alert(`Couldn't save: ${err.message || err}`);
}

// #recap opens the recap.
function readHash() {
  if (location.hash === '#recap') ui.tab = 'recap';
}

(async () => {
  readHash();
  window.addEventListener('hashchange', () => { readHash(); render(); });
  store = await createStore(() => render());
  render();
})();
