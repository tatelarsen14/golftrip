# Draft night broadcast open (Cup 2027)

The booth intro that plays after the hype reel: Jim Pantz and Nick Faldough,
made in OpenArt from the prompts in `Buckle-Up-Draft-Intro-Prompts.txt` (9 shots).
Shots land here as they're made; once they're all in they get stitched into one
video (matched volume, soft music bed, real course cutaways) for the draft room.

- [x] Shot 1 · Cold open (15 s)
- [x] Shot 2 · The CEO (Brody) · garbled AI caption covered with a clean "NICK FALDOUGH · CBS SPORTS" lower-third (original kept)
- [x] Shot 3 · The setup (four courses) · course names came out right
- [x] Shot 4+5 · Garrett (combined into one 15 s clip to save credits)
- [x] Shot 6 · Mike
- [x] Shot 7 · Storylines (DM, Jonah, Josh)
- [x] Shot 8 · Tate, the call-up
- [x] Shot 9 · Throw to the draft · "Pearce" cut so Nick just says "JP" (original kept)

Add "No on-screen text or captions." to each prompt; captions get added in the edit.
Name calls: not in this month's credits; built-in announcer voice or voice memos instead.

Course cutaways (broll/): all four from full-size course photos (Sand Hollow and Copper Rock push in; Dixie Red Hills and Sky Mountain pan across). Private use only.

## Final cut
`media/draft/cup-2027-booth.mp4` (2:00), played in the draft room right after
the hype reel (`DRAFT_INTRO` in the trip file). Built by `edit/build.py`:
trims each shot, bridges the first joins with course shots, alternates wide and tight angles, sweeps a Buckle Up logo stinger over two cuts, cuts to each player's swing (name tag + stat) and to the four
courses while the announcers talk, blends the shots, adds a soft piano bed
(`edit/piano.py`, composed here, ducks under the talking), and ends on the
"THE BUCKLE UP DRAFT" title card under the logo, with the logo as the corner badge throughout. Graphics: `edit/gfx.html` + `edit/gfx.mjs` and `edit/stinger.mjs`, logo from `edit/logo-1024.png`.

## Highlight bumpers

`bumpers/` holds 2-5 s moments, with their own sound, cut in after the booth
talks about each guy: Brody's putt and leg kick (after shot 2), Garrett's fist
pump and "I don't understand how this game is so easy" (after 4), Team Mike's putt, the
walk-off and the handshake snub, held 2 s on a freeze (after 5), DM's drive and Jonah's hole-out (after 6), Tate's eagle on Copper Rock 1 (after 7, with the `eagle-title.png` banner from `edit/eagle-title.html`). Set in `BUMPERS` in `edit/build.py`. The course photos in shot 3 dissolve into each other (`DISSOLVE`).
Swing cutaways read the reveal reels at fixed times: re-check them in
`SHOTS` whenever a reel in `media/draft/` is re-cut.
