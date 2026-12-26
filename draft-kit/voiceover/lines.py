"""Find when each scouting-report line finishes being said in each report cut
(pocketsphinx forced alignment against the one-take script, which is kept out
of the repo), for the `lines` times in DRAFT_VOICE. Garrett's "DoorDash" was set
by hand to 16.6 s after the aligner merged it with "The concerns".
Usage: python3 -I draft-kit/voiceover/lines.py <outdir> <one-take script.txt>
"""
import sys, re, json, subprocess
from pocketsphinx import Decoder
S, txt = sys.argv[1], open(sys.argv[2]).read()
script = txt.split('paste everything between the lines below, as is)')[1].split('-' * 64, 1)[1].rsplit('-' * 64, 1)[0]
secs = [s.strip() for s in script.split('\n...\n') if s.strip()]
order = ['jonah', 'josh', 'mike', 'brody', 'jppearce', 'garrett', 'dm', 'tate']
reports = dict(zip(order, secs[1::2]))
# The end of each line as read: strengths x3, the weaknesses lead-in, weaknesses x3.
ANCHORS = {
 'jonah': ['golf in 2026', 'around the greens', 'D-H-S history', 'The concerns', 'Green reading', 'Bunker play', 'dietary discipline'],
 'josh': ['high-ceiling player', 'lights are brightest', 'to the moon', 'scouts warn', 'is a problem', 'at all costs', 'cart partner'],
 'mike': ['in Buckle Up', 'is tuff', 'every single year', 'The red flags', 'Facebook Marketplace', 'Buckle Up Cup', 'Bear Lake Classic'],
 'brody': ['Buckle Up Golf', 'with the driver', 'phone number', 'On the other hand', 'long irons', 'playing partner', 'rest of Buckle'],
 'jppearce': ['with the boys', 'Pilgrim Open', 'soon-to-be father', 'The weaknesses', 'face of the planet', "Grin's bag", 'thirty dollars'],
 'garrett': ['big rounds', 'best drives', 'nine months ago', 'The concerns', 'DoorDash', 'slices', 'Obama administration'],
 'dm': ['Buckle Up Cup', 'vibes guy', 'the past year', 'The weaknesses', 'Zero Sugar', 'Josh Wade', 'golf'],
 'tate': ['for half price', 'slot doctor', 'right now', 'The weaknesses', 'with the driver', 'his irons', 'related to Gary'],
}
d = Decoder(samprate=16000, bestpath=False)
def words(s):
    s = s.replace('2026', 'twenty twenty six').replace('2025', 'twenty twenty five')
    out = []
    for w in re.sub(r"[^a-z' ]", ' ', s.lower().replace('-', ' ')).split():
        try:
            if d.lookup_word(w): out.append(w)
        except Exception: pass
    return out
res = {}
for pid in order:
    text = reports[pid]
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f'draft-kit/voiceover/cuts/{pid}-report.m4a', '-ar', '16000', '-ac', '1', '-f', 's16le', '-'], capture_output=True, check=True).stdout
    ws = words(text)
    d.set_align_text(' '.join(ws))
    d.start_utt(); d.process_raw(raw, full_utt=True); d.end_utt()
    al = [(s.word.split('(')[0], s.start_frame / 100, s.end_frame / 100) for s in d.seg()]
    al = [x for x in al if not x[0].startswith('<') and not x[0].startswith('[')]
    assert len(al) == len(ws), (pid, len(al), len(ws))
    ends, pos = [], 0
    for a in ANCHORS[pid]:
        i = text.index(a, pos); pos = i + len(a)
        k = len(words(text[:pos])) - 1
        ends.append(round(al[k][2], 2))
    res[pid] = ends
    print(pid.ljust(9), ends, '| clip', round(len(raw) / 32000, 2))
json.dump(res, open(f'{S}/vo/line-ends.json', 'w'))
