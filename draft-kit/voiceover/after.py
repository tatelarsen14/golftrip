"""Draft night: the booth's line about each player after he's picked, played
once his walk-up song (and highlight reel) has run. Cut from the one-take
OpenArt read (openart-after-pick.mp3; its first 19 s are the style notes read
aloud, left out), each mixed over the draft theme held low.

Run from the repo root: python3 -I draft-kit/voiceover/after.py
Writes draft-kit/voiceover/cuts/<pid>-after.m4a and media/draft/vo/<pid>-after.m4a.
"""
import subprocess

SRC = 'draft-kit/voiceover/openart-after-pick.mp3'
THEME = 'media/draft/theme.m4a'
# Where each player's line starts and ends in the take (s), from word alignment.
CUTS = {
    'jonah': (19.15, 37.10), 'garrett': (38.05, 55.24), 'josh': (56.20, 70.44),
    'mike': (71.45, 92.29), 'brody': (92.88, 111.76), 'jppearce': (112.30, 134.80),
    'tate': (135.52, 155.09), 'dm': (155.58, 177.23),
}
LEAD, TAIL = 0.6, 1.0   # theme alone before and after the line
BED = 0.16              # theme level under the voice


def dur(f):
    return float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f],
                                capture_output=True, text=True, check=True).stdout)


for pid, (a, b) in CUTS.items():
    cut = f'draft-kit/voiceover/cuts/{pid}-after.m4a'
    d = b - a + 0.25
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a - 0.05:.3f}', '-t', f'{d:.3f}', '-i', SRC,
                    '-af', f'afade=t=in:d=0.04,afade=t=out:st={d - 0.15:.3f}:d=0.15,loudnorm=I=-16:TP=-1.5:LRA=9,aresample=44100',
                    '-ac', '1', '-c:a', 'aac', '-b:a', '96k', cut], check=True)
    v = dur(cut)
    total = LEAD + v + TAIL
    ms = int(LEAD * 1000)
    out = f'media/draft/vo/{pid}-after.m4a'
    fc = (f"[0:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,volume={BED},"
          f"afade=t=in:d=0.5,afade=t=out:st={total - 0.6:.3f}:d=0.6[bed];"
          f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay={ms}|{ms}[v];"
          f"[bed][v]amix=inputs=2:normalize=0:duration=first,alimiter=limit=0.95[a]")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-i', THEME, '-i', cut, '-filter_complex', fc,
                    '-map', '[a]', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], check=True)
    print(f'{out:34} {total:5.1f}s')
