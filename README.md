# ⛳ Washington / Idaho Golf Trip — Oct 2–6, 2026

A mobile web app for the trip's tournament: 8 players, two teams of 4 picked in a draft.

## Format

| Day | Course | Format | Points |
|---|---|---|---|
| Fri | Indian Canyon | **Captain Round**: stroke play (6 players), then the draft | – |
| Sat | Circling Raven | Best ball front 9, singles back 9 | 6 |
| Sun | Scarecrow | Best ball front 9, singles back 9 | 6 |
| Mon AM | Quicksands (14 par 3s) | **Team stroke play** (net): all 4 scores count, +1 for most birdies | 3 |
| Mon PM | Gamble Sands | Best ball front 9, singles back 9 | 6 |
| Tue | Coeur d'Alene | **Singles**: 1 pt each nine, front 9 matchups drafted | 8 |

29 points in all; 15 wins the Cup (a tie goes to the tiebreakers, no shared Cup).
Win = 1, tie = ½, loss = 0 (Quicksands: 2 to the lower net team total, 1 each for a tie,
plus 1 to the team with the most gross birdies, eagles count, ½ each for a tie).
Triple bogey max.

### Handicaps

Everyone plays as a 3 or a 12 (Sam, Josh and JP are 12s; Tate can switch anyone in Setup).
In the Sat–Mon and Tuesday matches a 12 gets 4 strokes a nine against a 3, one on each of
the 4 hardest holes of that nine (by the card's hole handicaps). Best ball strokes go off the
lowest player in the group; 3 v 3 and 12 v 12 get none. At Quicksands each 12 takes 4 off
his total. Friday, skins, the birdie point and the Birdie Board are gross. Players enter
real scores: the score screen marks stroke holes (●) and the app scores the matches net.

### Friday: Captain Round and the draft

Straight stroke play. The two low scores are the captains (tie: lower back 9, then a
putt-off recorded in the app). When the last score goes in, every phone gets a captain
reveal. Then the captains draft on the Leaderboard: low score picks first, then they
alternate (A, B, A, B, A, B). Skyler and JP are in the pool. Every pick pops up on every
phone. After the last pick, each captain names their team and picks a color. Tate can
set captains by hand, undo a pick or reset the draft in Setup.

**Draft night.** Picking stays locked until Tate taps **Start the draft** (on the
Leaderboard or in Setup). Everyone taps **Enter the draft room** once so their phone can
play the draft theme. From then on every phone shows the same **draft room** screen,
driven by the draft itself so nobody has to tap to keep up: the **Captains Reveal** on a
shared clock (captain No. 2, then the medalist 14 seconds later, then "the draft is
open"), then always the latest pick, full screen, with the player's highlight clip (or
photo) and his scouting card (Friday stats plus the scouting report). It stays on that
pick until the next one lands. Only the captain on the clock gets a **Make your pick**
button (Tate can pick for either captain). A phone that's behind or reopens the app jumps
straight to the current pick. **Board** hides the room until the next pick; tap a drafted
name on the board to rewatch a reveal. The pool shows names only, so nobody sees a card
or clip before the player is picked. Scouting lines live in `js/draftkit.js`, clips and
the theme in `media/draft/` (edited originals in `draft-kit/`, which isn't published).

### Sat–Mon: match play

Two groups of 4, two players from each team in each group: best ball 2 v 2 on the front,
two singles on the back. The rotation (by draft order) has everyone partner each teammate
once and play three different singles opponents. Quicksands and Gamble Sands use the same
groups.

### Tuesday: singles

Once every match through Monday is final, Tate taps **Start the matchups** and every phone
opens the draft room for the **matchup draft**. The captains set the front 9 matchups (worth
1 each) in turn, Presidents Cup style: one puts a player out, the other picks who plays him.
The team in first puts out first (matches 1 and 3), so the trailing team answers twice;
match 4 is whoever's left. Matches 1-2 are the 9:20 group, 3-4 the 9:30 group, and the
back 9 (worth 1) is the other opponent in your group. Every move shows on every phone with
the player's clip and his Sat–Mon record; once a matchup is set, every phone flips to a VS screen: both clips
split down the middle, a tale of the tape for the week (points, record, singles, best round, birdies, best hole,
skins), each player's last 3 rounds (🔥 hot or 🥶 cold), any head to head, and who gets strokes. 8 points. Tate can reset it in Setup.

### Tiebreakers

Used to decide who picks Tuesday and who wins the Cup when the teams are level:

1. Most matches won
2. Holes-up margin (Won 3&2 = +3, lost 1 UP = −1, summed over every match play match)
3. Fewest total strokes (every player, all counted rounds)
4. Putt-off: settle it on the putting green and tap the winner in the app

### Skins

Every par 3 at Circling Raven, Scarecrow, Gamble Sands and Coeur d'Alene, plus every hole
at Quicksands (32 in all). All 8 players on the same hole. Once everyone's in, the
outright low score wins $5 from each of the other 7; any tie and nobody wins it; nothing
carries. The Leaderboard shows everyone's net and a settle-up list; wins post to the Feed.

## Trips

Every trip has its own file in `js/trips/` (players, courses, pars, hole
handicaps, itinerary, format) and its own Firestore slot, `trips/{ID}`, so a
new trip never touches an old one. `js/data.js` lists them, newest first; the
first is the current trip and is what the plain link opens. Older trips open
with `?trip=<id>` (the Trip tab lists them all under "All trips").

- **Torrey Pines** (`torrey-2027`, current): Jan 4-6, 2027 in San Diego, Tate,
  Garrett, Bracken and Bronson. Tue: the South (18, 8:40 AM) and 9 on the North
  (1:15 PM, assumed the front 9); Wed: the North (18, 8:55 AM). `MODE: 'solo'`:
  South singles every 6 holes (play all three); North 9 best ball seeded 1st &
  4th v 2nd & 3rd; Wed front championship singles 1v2, 3v4 (2 pts); Wed back
  stroke play 3-2-1-0; 1 pt for the low net round on each of the three rounds.
  12 points max. Bracken is a 12 at `strokeRate: 2 / 3` (2 strokes every 3 holes:
  4 a six, 6 a nine, 12 an 18). Seeded nines (`seed`) wait for the standings. No skins. Pars and handicaps
  from GolfPass (the North's handicaps differ between sources). Flight, hotel
  and car times are on the Trip tab; confirmation numbers are left out (public code).
- The current trip is the soonest one that isn't locked, so the Cup takes over
  by itself once Torrey Pines is locked.
- **Buckle Up Cup 2027** (`buckle-up-2027`, up next after Torrey Pines): Jan 15-18
  around St. George, two teams of 4: Tate, Jonah, Josh, Brody, Mike, Garrett,
  JP Pearce (`jppearce`, not Buckle Up's JP) and DM. Friday morning's 9-hole Captain Round at
  the Sand Hollow Links picks the captains, who draft the teams. Then `MODE:
  'cup'` with format `games`, a team game every nine: Fri Sand Hollow best ball
  / shamble, Sat Dixie Red Hills (9 holes twice) scramble / alt shot best ball,
  Sun Sky Mountain shamble / TBD, Mon Copper Rock singles with
  opponents swapping at the turn. A 2 v 2 nine is a point per group, singles a
  point per match: 18 in all until Sunday's back 9 is picked. A scramble pair enters one score (saved on both
  partners), and those holes stay out of skins, birdies and individual records.
  No skins this trip. Before it, the Leaderboard links to **🔮 Picks** (everyone
  picks the captains, a Cup winner, MVP and birdie leader; hidden until the first
  round, then scored: 1 per captain, 1 for the Cup, 2 each for MVP and birdies,
  saved in `meta/config.picks`) and the **🎲 Sportsbook** (odds for low Captain
  Round score, MVP and birdie leader from everyone's History; new players get
  the house line). Both live on one Picks & Odds page. The lines are open
  now; everyone's picks stay hidden until draft night: when Tate opens the
  draft room, right after the two captains it shows the final lines, each
  player's picks (captain picks marked right or wrong) and who called the
  captains, then the draft starts.
  Still to set: tee times and Sunday's back 9.
- **Pre Turkey Classic** (`turkey-2026`, locked; Jonah won with 9 points): Tate, Garrett, Brody and
  Jonah at Coral Canyon (Sat Nov 21), Sky Mountain (Sun Nov 22) and Copper
  Rock (Mon Nov 23). Saturday is Sixes: partners rotate every 6 holes, and
  each stretch is a different 2 v 2 game (best ball, low / high ball where
  each hole is a point for the better low ball and one for the better high
  ball, then aggregate), 1 point to each partner who wins it. `MODE:
  'solo'`: no teams, draft or Cup, everyone for themselves. Format `nines`:
  every nine is a 2 v 2 best ball plus two singles in the same foursome; a win
  is 1 point for the player (best ball: both partners), a halve ½, so 2 a nine
  and 8 in all. The first three nines rotate partners so everyone partners
  everyone once and plays everyone once in singles. The last nine (Copper Rock
  back) is all four in one stroke play nine: 3 points for 1st, 2 for 2nd, 1 for
  3rd, none for 4th, ties split (12 max in all, with Saturday's 3). Most points wins; ties go to
  fewest strokes (shown only at the end, only if it decides the winner), then a
  putt-off. Skins on every hole ($5) and the birdie board. Prize money (PRIZES):
  $60 to the overall winner, $30 to the birdie board winner, paid by the
  rest equally (ties split), added to the settle-up once the trip is final.
- **Buckle Up** (`wa-id-2026`): the WA / ID trip, `MODE: 'cup'`, locked.

Both finished trips keep a `SNAPSHOT` of every score (`trips/*.snapshot.js`)
for the History tab, so their records never depend on Firestore.

To add a trip: copy a trip file, give it a new `ID`, and put it first in
`TRIPS` in `js/data.js`. Set `LOCKED: true` on the old one when it's over.

## Locked after the trip

`LOCKED` in a trip's file makes the app read-only for that trip once it's
over: a Final banner up top, no score entry, posting, reactions, Setup tab or
draft controls, and the store refuses every write. Everything stays viewable,
including the draft and Tuesday pick replays. Set it to `false` to reopen.
This is the app's own lock; the Firestore rules are unchanged.

## Tabs

- **Leaderboard**: a "Your match" card at the top (your round today with an Enter scores button, otherwise a countdown to Circling Raven or your next tee time), then Friday's Captain Round board and the live draft, or Tuesday's matchup picker. Below: the Cup scoreboard with **Format** and **Tiebreakers** dropdowns (and a step-by-step tiebreaker card when the teams are level after Monday or at the end), every match in a TV-broadcast style, Skins (net $ and settle-up) and the Birdie Board (eagles count as birdies).
- **Scores**: pick the round, your group and the hole, then tap each player's score: one button per score from an ace (on par 3s and 4s) or eagle up to triple bogey (the max), labeled Birdie / Par / Bogey and so on. Tap the selected score again to clear it. Once everyone in the group is in, it moves to the next hole. Skin holes are tagged 💰. Flip the toggle at the top to **Scorecards**: a full 18-hole scorecard for each course, marked like a paper card (circle = birdie, double circle = eagle or better, square = bogey, double square = double bogey or worse), plus a card for each match with the best ball scores that counted highlighted.
- **Feed**: the Clubhouse. Post text, photos and videos (tagged to a hole if you like), react with 🔥 😂 💀 ⛳ 👏 and comment. Birdies, eagles, birdie streaks, 3+ holes won in a row and match results post themselves automatically.
- **Trip**: the itinerary, tee times, where we're staying and flights.
- **Nightly recap card**: once a day's last match is final, the top of the Leaderboard offers a summary card (the Cup, the day's results, stars of the day, tomorrow's tee times, matchups and stroke holes; after Tuesday, the champion and skins settle-up). Tate gets a Share button that turns it into an image for the group chat; everyone else can open it. It goes away when the next round's first score is in.
- **Setup** (only on the organizer's phone, see below): captains by hand, undo/reset the draft, team names and colors, swap players (tap one, then another), Friday groups, handicaps (3 or 12), singles swaps, reset Tuesday's matchups, and which rounds count. Every change saves for everyone instantly.

Streaks: 🔥 next to a side that has won 2+ holes in a row in its match (🥶 for the other side), and 🐦🔥 next to a player with 2+ birdies in a row.

**Hole in one**: enter a 1 on any par 3 or par 4 and every phone gets a gold "HOLE IN ONE!" banner, plus a highlight in the Feed. It counts on the Birdie Board too.

**Banners**: the captain reveal, every draft pick, and each clinched match ("TATE WINS 3&2") pop up full-screen on every phone with the app open, with confetti in the team color (tap to dismiss). When the last match decides the Cup, a champions banner follows. Things already done when you open the app don't replay.

**Trip recap**: once the last match is final, the champion banner and the Trip tab link to a recap page with final standings, awards (MVP, Birdie King, Low Round, Hottest Hand, Longest Run, Crowd Favorite, Paparazzi), day-by-day results, the best photos and every player's rounds. Share it with a `#recap` link.

**Names**: the first time someone opens the app it asks who they are (tap the name in the header to change it). People who aren't playing can join as a **spectator** with their own name: they can post, react and comment, but can't enter scores or record putt-offs.

**Setup is hidden** unless the name picked on that phone is Tate (the organizer). This hides the tab; it isn't a password.

## Photos and videos (Firebase Storage)

Uploads need Firebase Storage, which requires the pay-as-you-go (Blaze) plan:

1. Firebase console → **Upgrade** (bottom of the left menu) → **Blaze**, and add a billing account. Set a budget alert (e.g. $5) when it offers.
2. **Build → Storage → Get started** → production mode → a US location such as `us-west1` (the US regions include a free allowance).
3. **Storage → Rules**, paste and **Publish**:
   ```
   rules_version = '2';
   service firebase.storage {
     match /b/{bucket}/o {
       match /trips/{tripId}/{allPaths=**} {
         allow read: if true;
         allow create: if request.resource.size < 200 * 1024 * 1024
           && (request.resource.contentType.matches('image/.*')
               || request.resource.contentType.matches('video/.*'));
       }
     }
   }
   ```

Photos are resized to full-HD (1920px on the long side) before upload; videos go up as recorded (1080p recommended) and can be up to 200 MB.

## Run it locally

```bash
npm start          # serves on http://localhost:8080
npm test           # scoring tests
```

## Turn on live sync (so everyone shares one scoreboard)

Without this, scores only save on the phone they were entered on. Firebase's
free tier is plenty for this.

1. Go to <https://console.firebase.google.com>, click **Add project** (analytics can be off).
2. **Build → Firestore Database → Create database**. Pick a US location and start in **production mode**.
3. On the **Rules** tab, paste this and **Publish**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /trips/{tripId}/{document=**} {
         allow read, write: if true;
       }
     }
   }
   ```
   There's no login, so anyone with the link can edit scores. That's fine for a trip with friends; just don't post the link publicly.
4. **Project settings (gear) → General → Your apps → Web (`</>`)**, register an app and copy the `firebaseConfig` object.
5. Paste it into `js/firebase-config.js` as `FIREBASE_CONFIG`, then commit.

The header shows **● Live** when syncing. Scores entered with no signal are
saved on the phone and upload when it reconnects.

## Host it

Any static host works. There's no build step.

- **GitHub Pages**: repo **Settings → Pages → Deploy from a branch**, pick the branch and `/ (root)`. Private repos need a paid GitHub plan for Pages.
- **Firebase Hosting**: `npx firebase-tools init hosting` (public dir `.`), then `npx firebase-tools deploy`.
- **Netlify**: drag the folder onto <https://app.netlify.com/drop>.

Then have everyone open the link and use **Share → Add to Home Screen** so it works like an app.
