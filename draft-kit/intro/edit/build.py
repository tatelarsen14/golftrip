"""Stitch the Buckle Up Draft broadcast open: 8 booth shots, highlight bumpers, swing and course
cutaways with name tags, a soft piano bed that ducks under the talking, and
the title card. Run from the repo root: python3 -I build.py <scratch dir>"""
import subprocess, sys, os, json

S = sys.argv[1]
I = 'draft-kit/intro'
XF = 0.3          # blend between booth shots
FPS = 24

def run(args):
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode:
        print(r.stderr[-3000:]); sys.exit(1)
    return r

def dur(f):
    return float(run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).stdout)

# shot file, trim in, trim out, tail pad, cutaways (kind, key, start, end, source start)
# start/end are in the booth shot's own time (before trimming).
SHOTS = [
    ('shot-1-cold-open', 0.0, 15.04, 0, []),
    ('shot-2-ceo', 0.2, 15.04, 0, [('bridge', 'bridge-1', 0.2, 2.6, 0.0), ('swing', 'brody', 6.6, 9.5, 0.8)]),
    ('shot-3-setup', 0.7, 15.04, 1.3, [
        ('bridge', 'bridge-2', 0.7, 2.55, 0.3),
        ('course', 'sand-hollow', 8.0, 9.72, 0.0),
        ('course', 'dixie-red-hills', 9.72, 11.8, 0.6),
        ('course', 'sky-mountain', 11.8, 13.85, 0.6),
        ('course', 'copper-rock', 13.85, 99, 0.0)]),
    ('shot-4-garrett', 0.05, 15.04, 0, [('swing', 'garrett', 5.2, 8.0, 9.4)]),
    ('shot-5-mike', 0.0, 15.04, 0, [('swing', 'mike', 1.6, 4.6, 0.0)]),
    ('shot-6-storylines', 0.0, 14.3, 0, [
        ('swing', 'dm', 0.0, 2.6, 1.1),
        ('swing', 'jonah', 2.6, 5.25, 0.0),
        ('swing', 'josh', 5.25, 8.05, 4.6)]),
    ('shot-7-tate', 1.1, 15.04, 0, [('swing', 'tate', 6.9, 9.9, 0.5)]),
    ('shot-8-throw', 0.0, 14.54, 0, [('swing', 'jppearce', 1.35, 5.3, 0.0)]),
]

# alternate camera angles: these shots are punched in to a tighter two-shot
# (zoom, horizontal centre, vertical position), so back-to-back booth shots
# read as different cameras instead of the same one jumping.
ZOOM = {3: (1.16, 0.5, 0.25), 5: (1.16, 0.5, 0.25), 7: (1.18, 0.45, 0.25)}

parts = []
for n, (name, tin, tout, pad, cuts) in enumerate(SHOTS, 1):
    out = f'{S}/part{n}.mp4'
    length = tout - tin + pad
    N = round(length * FPS)   # exact frames; the sound is cut to the same length
    inputs = ['-i', f'{I}/{name}.mp4']
    z = ''
    if n in ZOOM:
        k, cx, cy = ZOOM[n]
        z = f',crop=iw/{k}:ih/{k}:(iw-iw/{k})*{cx}:(ih-ih/{k})*{cy},scale=1280:720:flags=lanczos,setsar=1'
    fin_v = ',fade=t=in:st=0:d=0.8' if n == 1 else ''
    fin_a = ',afade=t=in:st=0:d=0.5' if n == 1 else ''
    fc = [f'[0:v]trim={tin}:{tout},setpts=PTS-STARTPTS,fps={FPS}{z},tpad=stop_mode=clone:stop_duration={pad}{fin_v}[v0]',
          f'[0:a]atrim={tin}:{tout},asetpts=PTS-STARTPTS,apad=pad_dur={pad},loudnorm=I=-16:TP=-2:LRA=7,aresample=48000{fin_a}[a]']
    cur = 'v0'; nin = 1
    # Back-to-back course photos dissolve into each other: each one holds
    # DISSOLVE past its end under the next one fading in, so the booth never
    # flashes through for a frame between them.
    DISSOLVE = 0.35
    for j, (kind, key, a, b, src) in enumerate(cuts):
        a, b = max(0.0, a - tin), min(length, b - tin)
        nxt = cuts[j + 1] if j + 1 < len(cuts) else None
        into_next = kind == 'course' and nxt and nxt[0] == 'course' and abs(nxt[2] - tin - b) < 0.01
        from_prev = kind == 'course' and j > 0 and cuts[j - 1][0] == 'course' and abs(cuts[j - 1][3] - tin - a) < 0.01
        if into_next: b = min(length, b + DISSOLVE)
        d = b - a
        if kind == 'swing':
            inputs += ['-i', f'media/draft/{key}.mp4', '-loop', '1', '-i', f'{S}/lt-{key}.png']
            vi, li = nin, nin + 1; nin += 2
            fc.append(f'[{vi}:v]trim={src}:{src + d},setpts=PTS-STARTPTS,fps={FPS},split[s{j}a][s{j}b]')
            fc.append(f'[s{j}a]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=28,eq=brightness=-0.12:saturation=0.8[bg{j}]')
            fc.append(f'[s{j}b]scale=-2:720[fg{j}]')
            fc.append(f'[bg{j}][fg{j}]overlay=(W-w)/2:0[c{j}]')
        elif kind == 'bridge':
            inputs += ['-i', f'{I}/broll/{key}.mp4', '-loop', '1', '-i', f'{S}/bug.png']
            vi, li = nin, nin + 1; nin += 2
            fc.append(f'[{vi}:v]trim={src}:{src + d},setpts=PTS-STARTPTS,fps={FPS},tpad=stop_mode=clone:stop_duration=3[c{j}]')
        else:
            inputs += ['-i', f'{I}/broll/{key}.mp4', '-loop', '1', '-i', f'{S}/lt-c-{key}.png']
            vi, li = nin, nin + 1; nin += 2
            fade = f',format=rgba,fade=t=in:st=0:d={DISSOLVE}:alpha=1' if from_prev else ''
            fc.append(f'[{vi}:v]trim={src}:{src + d},setpts=PTS-STARTPTS,fps={FPS},tpad=stop_mode=clone:stop_duration=3{fade}[c{j}]')
        fc.append(f'[{li}:v]format=rgba,trim=0:{d},setpts=PTS-STARTPTS,fade=t=in:st=0.25:d=0.25:alpha=1[l{j}]')
        fc.append(f'[c{j}][l{j}]overlay=0:0:shortest=1,trim=0:{d},setpts=PTS-STARTPTS+{a}/TB[x{j}]')
        fc.append(f"[{cur}][x{j}]overlay=0:0:eof_action=pass:enable='between(t,{a},{b - 0.001})'[v{j + 1}]")
        cur = f'v{j + 1}'
    fc.append(f'[{cur}]tpad=stop_mode=clone:stop_duration=1,trim=end_frame={N},setpts=PTS-STARTPTS,format=yuv420p[v]')
    fc[1] = fc[1].replace('[a]', f',apad,atrim=end_sample={N * 2000},asetpts=PTS-STARTPTS[a]')
    if not os.path.exists(out.replace('.mp4', '.mkv')) or os.environ.get('REBUILD'): run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(fc), '-map', '[v]', '-map', '[a]',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-c:a', 'pcm_s16le', out.replace('.mp4', '.mkv')])
    parts.append(out.replace('.mp4', '.mkv'))
    print(f'part {n}: {dur(parts[-1]):.2f}s')

# highlight bumpers between booth shots: the guys' own clips with their real
# sound, after the booth has talked about them. After shot n: [clip files].
BUMPERS = {
    2: ['brody-putt'],
    4: ['garrett-putt', 'garrett-easy'],
    5: ['mike-putt', 'mike-putt2', 'mike-snub'],
    6: ['dm-drive', 'jonah-holeout'],
    7: ['tate-eagle'],
}
# a title over a bumper (image, from, to) and a short hold at its end so the
# last words land before the next cut
BUMP_TITLE = {7: ('eagle-title.png', 0.2, 5.2)}
BUMP_HOLD = {7: 1.0}
bumps = {}
for n, clips in BUMPERS.items():
    out = f'{S}/bump{n}.mkv'
    inputs, fc = [], []
    for i, c in enumerate(clips):
        inputs += ['-i', f'{I}/bumpers/{c}.mp4']
        fc.append(f'[{i}:v]fps={FPS},setsar=1,split[f{i}][g{i}]')
        fc.append(f'[g{i}]scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,gblur=sigma=28,eq=brightness=-0.12:saturation=0.8[bg{i}]')
        fc.append(f'[bg{i}][f{i}]overlay=(W-w)/2:0,setsar=1[p{i}]')
        fc.append(f'[{i}:a]aresample=48000,aformat=channel_layouts=stereo[q{i}]')
    k = len(clips)
    fc.append(''.join(f'[p{i}][q{i}]' for i in range(k)) + f'concat=n={k}:v=1:a=1[cv][ca]')
    L = sum(dur(f'{I}/bumpers/{c}.mp4') for c in clips)
    N = round((L + BUMP_HOLD.get(n, 0)) * FPS)
    inputs += ['-loop', '1', '-i', f'{S}/bug.png']
    fc.append(f'[{k}:v]format=rgba,trim=0:{L:.3f},setpts=PTS-STARTPTS,fade=t=in:st=0.2:d=0.3:alpha=1[bug]')
    tv = 'cv'
    if n in BUMP_TITLE:
        img, t0, t1 = BUMP_TITLE[n]
        inputs += ['-loop', '1', '-i', f'{I}/bumpers/{img}']
        fc.append(f'[{k + 1}:v]format=rgba,trim=0:{L:.3f},setpts=PTS-STARTPTS,fade=t=in:st={t0}:d=0.3:alpha=1,fade=t=out:st={t1 - 0.3}:d=0.3:alpha=1[ttl]')
        fc.append(f'[cv][ttl]overlay=0:0:shortest=1[cvt]')
        tv = 'cvt'
    fc.append(f'[{tv}][bug]overlay=0:0:shortest=1,tpad=stop_mode=clone:stop_duration={BUMP_HOLD.get(n, 0) + 1},trim=end_frame={N},setpts=PTS-STARTPTS,format=yuv420p[v]')
    fc.append(f'[ca]loudnorm=I=-17:TP=-2:LRA=9,aresample=48000,afade=t=in:d=0.12,apad,atrim=end_sample={N * 2000},asetpts=PTS-STARTPTS,afade=t=out:st={N / FPS - 0.25:.3f}:d=0.25[a]')
    run(['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(fc), '-map', '[v]', '-map', '[a]',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-c:a', 'pcm_s16le', out])
    bumps[n] = out
    print(f'bumper after shot {n}: {dur(out):.2f}s')
booth = parts
parts = []
for n, p in enumerate(booth, 1):
    parts.append(p)
    if n in bumps: parts.append(bumps[n])

# title card: 4.6 s, slow push-in, fades to black at the end
title = f'{S}/title.mkv'
run(['ffmpeg', '-v', 'error', '-y', '-loop', '1', '-framerate', str(FPS), '-i', f'{S}/title.png',
     '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
     '-filter_complex', f"[0:v]scale=2560:1440,zoompan=z='1+0.0009*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={int(4.6 * FPS)}:s=1280x720:fps={FPS},fade=t=out:st=3.6:d=1.0,trim=end_frame=110,format=yuv420p[v];[1:a]atrim=end_sample=220000[a]",
     '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '16', '-c:a', 'pcm_s16le', title])
parts.append(title)

# join: short blends between booth shots, a longer one into the title
def frames(f):
    return int(run(['ffprobe', '-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', f]).stdout)
def samples(f):
    return len(run(['ffmpeg', '-v', 'error', '-i', f, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], ).stdout.encode('latin1') if False else subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-map', '0:a', '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], capture_output=True).stdout) // 2
durs = []
for p in parts:
    fr, sm = frames(p), samples(p)
    durs.append(fr / FPS)
    print(f'{os.path.basename(p)}: video {fr / FPS:.3f}s, sound {sm / 48000:.3f}s')
inputs = sum((['-i', p] for p in parts), [])
fc, off, v, a = [], 0.0, '0:v', '0:a'
STING = {parts.index(booth[3]), parts.index(booth[7])}   # a Buckle Up stinger into shots 4 and 8
BUMPS = {parts.index(b) for b in bumps.values()} | {parts.index(b) + 1 for b in bumps.values()}   # a quick whoosh in and out of each bumper
whooshes = []
stings = []
for k in range(1, len(parts)):
    x = 0.6 if k == len(parts) - 1 else XF
    off += durs[k - 1] - x
    if k in STING: stings.append(off + x / 2 - 0.45)
    elif k in BUMPS: whooshes.append(off + x / 2 - 0.3)
    fc.append(f'[{v}][{k}:v]xfade=transition=fade:duration={x}:offset={off:.3f}[vx{k}]')
    fc.append(f'[{a}][{k}:a]acrossfade=d={x}:c1=tri:c2=tri[ax{k}]')
    v, a = f'vx{k}', f'ax{k}'
total = off + durs[-1]
title_at = off
print(f'total {total:.2f}s, title at {title_at:.2f}s')

# the stingers: a gold-edged panel sweeps across and covers the cut
SI = len(parts) + 1
for i, t0 in enumerate(stings):
    fc.append(f"[{v}][{SI}:v]overlay=x='1280-(t-{t0:.3f})/0.9*3940':y=0:shortest=1:enable='between(t,{t0:.3f},{t0 + 0.9:.3f})'[vs{i}]")
    v = f'vs{i}'
print('stingers at', [round(s, 2) for s in stings])

# music bed (ducks under the talking) and a low boom on the title
fc.append(f'[{a}]asplit[dlg][key]')
fc.append(f'[{len(parts)}:a]atrim=0:{total:.3f},volume=0.7,afade=t=out:st=14.0:d=2.2[mus]')
fc.append('[mus][key]sidechaincompress=threshold=0.03:ratio=5:attack=80:release=900[duck]')
fc.append(f"sine=f=52:d=2.4,volume=0.9,afade=t=out:st=0:d=2.4,adelay={int(title_at * 1000)}|{int(title_at * 1000)},aformat=channel_layouts=stereo[boom]")
fc.append(f"anoisesrc=d=1.0:c=pink:a=0.25,highpass=f=400,lowpass=f=4000,afade=t=in:d=0.8,afade=t=out:st=0.8:d=0.2,adelay={int((title_at - 0.9) * 1000)}|{int((title_at - 0.9) * 1000)},aformat=channel_layouts=stereo[whoosh]")
for i, t0 in enumerate(stings):
    fc.append(f"anoisesrc=d=0.9:c=pink:a=0.3,highpass=f=500,lowpass=f=5000,afade=t=in:d=0.4,afade=t=out:st=0.45:d=0.45,adelay={int(t0 * 1000)}|{int(t0 * 1000)},aformat=channel_layouts=stereo[sw{i}]")
for i, t0 in enumerate(whooshes):
    fc.append(f"anoisesrc=d=0.6:c=pink:a=0.18,highpass=f=700,lowpass=f=6000,afade=t=in:d=0.3,afade=t=out:st=0.3:d=0.3,adelay={int(t0 * 1000)}|{int(t0 * 1000)},aformat=channel_layouts=stereo[bw{i}]")
sw = ''.join(f'[sw{i}]' for i in range(len(stings))) + ''.join(f'[bw{i}]' for i in range(len(whooshes)))
fc.append(f'[dlg][duck][boom][whoosh]{sw}amix=inputs={4 + len(stings) + len(whooshes)}:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[aout]')
out = 'media/draft/cup-2027-booth.mp4'
run(['ffmpeg', '-v', 'error', '-y', *inputs, '-i', f'{S}/piano.wav', '-loop', '1', '-i', f'{S}/stinger.png', '-filter_complex', ';'.join(fc),
     '-map', f'[{v}]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-pix_fmt', 'yuv420p',
     '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out])
# Cloudflare won't publish a file over 25 MiB (the whole deploy fails), so
# squeeze it to ~21 MB with a two-pass encode when it comes out too big.
if os.path.getsize(out) > 23e6:
    kbps = int(21e6 * 8 / dur(out) / 1000) - 128
    big = out.replace('.mp4', '-big.mp4')
    os.replace(out, big)
    run(['ffmpeg', '-v', 'error', '-y', '-i', big, '-c:v', 'libx264', '-preset', 'slow', '-b:v', f'{kbps}k', '-pass', '1', '-passlogfile', f'{S}/x264', '-an', '-f', 'null', '/dev/null'])
    run(['ffmpeg', '-v', 'error', '-y', '-i', big, '-c:v', 'libx264', '-preset', 'slow', '-b:v', f'{kbps}k', '-pass', '2', '-passlogfile', f'{S}/x264', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out])
    os.remove(big)
assert os.path.getsize(out) < 25 * 1024 * 1024, 'over the 25 MiB Cloudflare limit'
print('done', out, f'{dur(out):.2f}s', f'{os.path.getsize(out) / 1e6:.1f} MB')
print('bumper whooshes at', [round(w, 2) for w in whooshes])
json.dump({'total': total, 'title_at': title_at, 'durs': durs}, open(f'{S}/timeline.json', 'w'))
