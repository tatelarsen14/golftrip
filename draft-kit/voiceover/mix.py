"""Mix the draft-night voice-over tracks: for each player, the draft theme up
front, then ducked low under his scouting report and name call. A second
version for whoever is revealed first among the captains starts with the
"Ladies and gentlemen... Two captains. One Cup." opener.

Run from the repo root: python3 -I draft-kit/voiceover/mix.py
Reads draft-kit/voiceover/cuts/<pid>-report.m4a, <pid>-name.m4a and captains.m4a (cut
from openart-one-take.mp3), writes media/draft/vo/<pid>.m4a and <pid>-cap.m4a,
and prints the DRAFT_VOICE timings for js/trips/buckle-up-2027.js.
"""
import json, subprocess

V = 'media/draft/vo'
C = 'draft-kit/voiceover/cuts'
THEME = 'media/draft/theme.m4a'
# Where the name itself is said in each name-call clip (seconds), so the
# name drops on screen as it's said.
NAME_AT = {'jonah': 3.47, 'josh': 2.67, 'mike': 4.29, 'brody': 2.42,
           'jppearce': 2.97, 'garrett': 2.70, 'dm': 3.35, 'tate': 2.27}
LEAD = 3.0      # theme alone before the report (the "With the 1st pick..." lines)
GAP = 0.6       # between the report and the name call
TAIL = 0.5      # after the name call
FULL, DUCK = 0.78, 0.16   # theme level alone, and under the voice


def dur(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f],
                                capture_output=True, text=True, check=True).stdout)


def mix(out, parts, duck_at, total):
    """parts: [(file, start)]; the theme ducks from duck_at."""
    inputs = ['-stream_loop', '-1', '-i', THEME]
    fc = [f"[0:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,"
          f"volume='if(lt(t,{duck_at - 0.5:.3f}),{FULL},if(lt(t,{duck_at:.3f}),{FULL}-({FULL}-{DUCK})*(t-{duck_at - 0.5:.3f})/0.5,{DUCK}))':eval=frame,"
          f"afade=t=out:st={total - 0.4:.3f}:d=0.4[bed]"]
    for i, (f, t0) in enumerate(parts, 1):
        inputs += ['-i', f]
        ms = int(t0 * 1000)
        fc.append(f'[{i}:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay={ms}|{ms}[v{i}]')
    fc.append('[bed]' + ''.join(f'[v{i}]' for i in range(1, len(parts) + 1)) +
              f'amix=inputs={len(parts) + 1}:normalize=0:duration=first,alimiter=limit=0.95[a]')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(fc), '-map', '[a]',
                    '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], check=True)


timings = {}
opener = f'{C}/captains.m4a'
op = dur(opener)
for pid, name_at in NAME_AT.items():
    rep, nm = f'{C}/{pid}-report.m4a', f'{C}/{pid}-name.m4a'
    r, n = dur(rep), dur(nm)
    for cap in (False, True):
        start = 0.8 + op + 1.0 if cap else LEAD
        name0 = start + r + GAP
        total = name0 + n + TAIL
        parts = ([(opener, 0.8)] if cap else []) + [(rep, start), (nm, name0)]
        src = f'{V}/{pid}{"-cap" if cap else ""}.m4a'
        mix(src, parts, 0.8 if cap else LEAD, total)
        timings.setdefault(pid, {})['cap' if cap else 'pick'] = {
            'src': src, 'ms': round(total * 1000),
            'l2': round((0.8 + op - 0.5 if cap else 1.5) * 1000),
            'rep': [round(start * 1000), round((start + r) * 1000)],
            'drop': round((name0 + name_at + 0.05) * 1000),
        }
        print(f'{src:32} {total:5.1f}s  report {start:4.1f}-{start + r:4.1f}  name at {name0 + name_at:4.1f}')
print(json.dumps(timings, indent=1))
