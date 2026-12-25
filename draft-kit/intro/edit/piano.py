import sys, wave, numpy as np
sr = 44100; total = float(sys.argv[2])
bpm = 63; beat = 60 / bpm; eighth = beat / 2
def note(m): return 440 * 2 ** ((m - 69) / 12)
# D major, gentle: Dmaj9 – Bm7 – Gmaj7 – Asus4/A, two bars each, arpeggiated eighths
prog = [([50], [62, 66, 69, 73, 76]), ([47], [62, 66, 69, 71, 74]), ([43], [62, 66, 67, 71, 74]), ([45], [61, 64, 69, 71, 76])]
pattern = [0, 2, 1, 3, 2, 4, 3, 1]
out = np.zeros(int(sr * (total + 4)))
def strike(t, f, vel, dur=3.2):
    n = int(sr * dur); x = np.arange(n) / sr
    env = np.exp(-x * 1.6) * np.minimum(1, x / 0.004)
    tone = sum(a * np.sin(2 * np.pi * f * h * x + h) * np.exp(-x * (h - 1) * 1.2) for h, a in [(1, 1), (2, .42), (3, .18), (4, .08), (5, .04)])
    i = int(t * sr); seg = out[i:i + n]; seg += (vel * env * tone)[:len(seg)]
t = 0.0; bar = 0
while t < total:
    bass, ch = prog[(bar // 2) % len(prog)]
    strike(t, note(bass[0]), .55, 4.5); strike(t, note(bass[0] + 12), .25, 4.0)
    for i, p in enumerate(pattern):
        strike(t + i * eighth + np.random.uniform(0, .012), note(ch[p]), .30 + .06 * (i % 2 == 0))
    t += 8 * eighth; bar += 1
out = out[:int(sr * total)]
fade = int(sr * 3); out[-fade:] *= np.linspace(1, 0, fade); out[:int(sr*1.5)] *= np.linspace(0, 1, int(sr*1.5))
out /= np.max(np.abs(out)) * 1.1
with wave.open(sys.argv[1], 'wb') as w:
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((out * 32767).astype('<i2').tobytes())
