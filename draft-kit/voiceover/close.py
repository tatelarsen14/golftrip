"""Draft night's closing, over the teams banner: the booth's sign-off, then
"Welcome to the [beep] show." Cut from two OpenArt reads (both open with the
style notes read aloud, left out; the closing read also says the line
unbleeped right after "first tee", also left out), over the theme held low.

Run from the repo root: python3 -I draft-kit/voiceover/close.py
Writes media/draft/vo/close.m4a.
"""
import subprocess

THEME = 'media/draft/theme.m4a'
# (source, start, end) in seconds, from word alignment.
CLOSING = ('draft-kit/voiceover/openart-closing.mp3', 20.05, 43.32)   # "And there it is..." to "...first tee."
BEEP = ('draft-kit/voiceover/openart-beep-show.mp3', 26.15, 28.95)    # "Welcome to the [beep] show."
LEAD, GAP, TAIL = 0.6, 1.1, 1.2
BED = 0.16
OUT = 'media/draft/vo/close.m4a'


def cut(src, a, b, out, level):
    d = b - a
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{a:.3f}', '-t', f'{d:.3f}', '-i', src,
                    '-af', f'afade=t=in:d=0.04,afade=t=out:st={d - 0.12:.3f}:d=0.12,loudnorm=I={level}:TP=-1.5:LRA=9,aresample=44100',
                    '-ac', '1', '-c:a', 'pcm_s16le', out], check=True)
    return d


c = cut(*CLOSING, '/tmp/claude-0/s/082615538337/scratchpad/close/a.wav', -16)
b = cut(*BEEP, '/tmp/claude-0/s/082615538337/scratchpad/close/b.wav', -14)
total = LEAD + c + GAP + b + TAIL
d1, d2 = int(LEAD * 1000), int((LEAD + c + GAP) * 1000)
fc = (f"[0:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,aformat=sample_rates=44100:channel_layouts=stereo,volume={BED},"
      f"afade=t=in:d=0.5,afade=t=out:st={total - 0.8:.3f}:d=0.8[bed];"
      f"[1:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay={d1}|{d1}[v1];"
      f"[2:a]aformat=sample_rates=44100:channel_layouts=stereo,adelay={d2}|{d2}[v2];"
      f"[bed][v1][v2]amix=inputs=3:normalize=0:duration=first,alimiter=limit=0.95[a]")
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-stream_loop', '-1', '-i', THEME, '-i', '/tmp/claude-0/s/082615538337/scratchpad/close/a.wav', '-i', '/tmp/claude-0/s/082615538337/scratchpad/close/b.wav',
                '-filter_complex', fc, '-map', '[a]', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', OUT], check=True)
print(f'{OUT}  {total:.1f}s  (beep line at {d2 / 1000:.1f}s)')
