#!/usr/bin/env python3
"""Proof of Flight · trailer/edit.py · cuts the recorded clips and the text cards into trailer.mp4 and poster.jpg

    python3 trailer/edit.py <frames dir (record.js output)> <cards dir (cards.js output)> <out dir> [work dir]

Picture: frames are blended in numpy (hard cuts, crossfades, fades from and to black) and piped as raw RGB to
ffmpeg (libx264, yuv420p, +faststart). The recorder's frames are already a constant 30 fps of game time, so no
re-timing is needed.

Sound: mixed in numpy at 48 kHz from the game's own CC0 sounds (sounds/), then loudness-normalised with ffmpeg's
loudnorm (two passes, -16 LUFS, -1.5 dBTP) and encoded as AAC:
  - the ambience loop as the bed, and a synthesised wind like js/audio.js makeWind (pink noise, band-passed
    600 to 1,600 Hz), slowly gusting, dipped under the cards;
  - hits from the game's own event log, mapped to sounds the way js/audio.js wire() does (rings, stars, motes,
    bug pops, year and era gates, set-piece starts, sorries), plus a few hand-placed cues (Start, the sling,
    the landing, the console's typing, the cards).
Writes trailer.mp4, poster.jpg and cutlist.txt to the out dir.
"""
import json, os, subprocess, sys
import numpy as np
from PIL import Image

FPS = 30
W, H = 1280, 720
SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SOUNDS = os.path.join(REPO, 'sounds')

FR, CARDS, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
WORK = sys.argv[4] if len(sys.argv) > 4 else os.path.join(OUT, 'work')
os.makedirs(OUT, exist_ok=True)
os.makedirs(WORK, exist_ok=True)

# ---- the cut ------------------------------------------------------------------------------------------------------
# ('clip', tag, first frame, end frame (exclusive), crossfade-in frames, label)
# ('card', name, duration in frames, crossfade-in frames, label)
CUT = json.load(open(os.path.join(HERE, 'cut.json')))
FADE_IN, FADE_OUT = 18, 30           # from black at the head, to black at the tail

def clip_meta(tag):
    return json.load(open(os.path.join(FR, tag + '.json')))

meta = {}
for seg in CUT:
    if seg[0] == 'clip' and seg[1] not in meta:
        meta[seg[1]] = clip_meta(seg[1])

# timeline: each segment starts where the previous ends minus its own crossfade-in
segs, t = [], 0
for seg in CUT:
    if seg[0] == 'clip':
        _, tag, a, b, xf, label = seg[:6]
        n = b - a
    else:
        _, name, n, xf, label = seg
    start = max(0, t - xf)
    segs.append(dict(seg=seg, start=start, n=n, xf=xf if start > 0 else 0, label=label))
    t = start + n
TOTAL = t

def seg_frame(sd, k):
    """frame k (0-based within the segment) as a float32 HxWx3 array"""
    s = sd['seg']
    if s[0] == 'clip':
        tag, a = s[1], s[2]
        f = meta[tag]['frames'][a + k]['file']
        path = os.path.join(FR, tag, f)
    else:
        path = os.path.join(CARDS, s[1] + '.png')
    if path not in cache:
        cache.clear() if len(cache) > 8 else None
        cache[path] = np.asarray(Image.open(path).convert('RGB').resize((W, H)) if Image.open(path).size != (W, H)
                                 else Image.open(path).convert('RGB'), dtype=np.float32)
    img = cache[path]
    if s[0] == 'card':                       # a slow push-in on the cards (1.00 to 1.025)
        z = 1.0 + 0.025 * k / max(1, sd['n'] - 1)
        if z > 1.0005:
            cw, ch = W / z, H / z
            x0, y0 = (W - cw) / 2, (H - ch) / 2
            im = Image.fromarray(img.astype(np.uint8)).resize((W, H), Image.LANCZOS, box=(x0, y0, x0 + cw, y0 + ch))
            img = np.asarray(im, dtype=np.float32)
    return img
cache = {}

def frame_at(i):
    out = None
    for j, sd in enumerate(segs):
        k = i - sd['start']
        if k < 0 or k >= sd['n']:
            continue
        img = seg_frame(sd, k)
        if sd['xf'] and k < sd['xf'] and out is not None:
            a = (k + 1) / (sd['xf'] + 1)
            a = a * a * (3 - 2 * a)                        # smoothstep
            out = out * (1 - a) + img * a
        else:
            out = img
    if i < FADE_IN:
        out = out * ((i + 1) / FADE_IN)
    if i >= TOTAL - FADE_OUT:
        out = out * max(0.0, (TOTAL - 1 - i) / FADE_OUT)
    return out

# ---- picture --------------------------------------------------------------------------------------------------------
def render_video(path):
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
           '-c:v', 'libx264', '-preset', 'slow', '-crf', '19', '-maxrate', '2700k', '-bufsize', '5400k',
           '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-g', '60', '-movflags', '+faststart', path]
    p = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(TOTAL):
        p.stdin.write(np.clip(frame_at(i) + 0.5, 0, 255).astype(np.uint8).tobytes())
    p.stdin.close()
    if p.wait():
        raise SystemExit('ffmpeg video failed')

# ---- sound ----------------------------------------------------------------------------------------------------------
_snd = {}
def snd(name):
    if name not in _snd:
        raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', os.path.join(SOUNDS, name + '.mp3'), '-f', 'f32le', '-ac', '2',
                              '-ar', str(SR), '-'], capture_output=True, check=True).stdout
        _snd[name] = np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).copy()
    return _snd[name]

def db(x):
    return 10 ** (x / 20)

def place(mix, name, t, gain=0.0, rate=1.0, pan=0.0):
    s = snd(name)
    if rate != 1.0:                                    # a playback-rate change, like AudioBufferSourceNode.playbackRate
        n = int(len(s) / rate)
        idx = np.arange(n) * rate
        s = np.stack([np.interp(idx, np.arange(len(s)), s[:, c]) for c in (0, 1)], axis=1)
    s = s * db(gain)
    if pan:
        s = s * np.array([min(1, 1 - pan), min(1, 1 + pan)], dtype=np.float32)
    i0 = int(round(t * SR))
    if i0 >= len(mix):
        return
    i1 = min(len(mix), i0 + len(s))
    mix[i0:i1] += s[:i1 - i0]

def wind(n, seed=7):
    """pink noise band-passed 600 to 1,600 Hz (as js/audio.js), in the frequency domain, two decorrelated channels"""
    rng = np.random.default_rng(seed)
    out = np.zeros((n, 2), dtype=np.float32)
    f = np.fft.rfftfreq(n, 1 / SR)
    shape = np.zeros_like(f)
    nz = f > 0
    shape[nz] = 1 / np.sqrt(f[nz])                     # pink
    # gentle band-pass: 2nd-order-ish skirts around 600 and 1,600 Hz
    shape *= 1 / np.sqrt(1 + (600 / np.maximum(f, 1)) ** 4) / np.sqrt(1 + (f / 1600) ** 4)
    for c in (0, 1):
        spec = np.fft.rfft(rng.standard_normal(n)) * shape
        x = np.fft.irfft(spec, n)
        out[:, c] = x / (np.abs(x).max() + 1e-9)
    return out

def env(points, n):
    """piecewise-linear gain envelope from (seconds, gain) points"""
    ts = np.array([p[0] for p in points]) * SR
    gs = np.array([p[1] for p in points])
    return np.interp(np.arange(n), ts, gs).astype(np.float32)

# game event -> sound, after js/audio.js wire()
GATES = ['gate', 'gate-b', 'gate-c', 'gate-d']
SEMI = 2 ** (1 / 12)

def event_hits(mix, sd, cues):
    s = sd['seg']
    tag, a, b = s[1], s[2], s[3]
    m = meta[tag]
    frames = m['frames']
    t0, t1 = frames[a]['t'], frames[b - 1]['t']
    seg_t0 = sd['start'] / FPS
    ft = np.array([f['t'] for f in frames])
    rr, star_last, star_run, last = 0, -9, 0, {}
    for e in m.get('gameEvents', []):
        et = e['t']
        if et < t0 - 1e-6 or et > t1 + 1e-6:
            continue
        k = int(np.searchsorted(ft, et - 1e-6))          # the first frame that shows it
        at = seg_t0 + (k - a) / FPS
        if sd['xf'] and k - a < sd['xf']:                 # quieter while the picture is still crossfading in
            continue
        nm, p = e['name'], e.get('payload') or {}
        def lim(key, gap):
            if at - last.get(key, -9) < gap:
                return False
            last[key] = at
            return True
        if nm == 'ring:thread':
            if p.get('first'):
                place(mix, GATES[rr % 4], at, -3); rr += 1
                if p.get('kind') == 'language':
                    place(mix, 'ui', at + 0.04, -5)
            elif lim('extra', 0.08):
                place(mix, 'gate', at, -9, 1.5)
        elif nm == 'star:catch' and lim('star', 0.06):
            star_run = 0 if et - star_last > 0.6 else min(12, star_run + 1)
            star_last = et
            place(mix, 'pickup', at, -11, SEMI ** star_run)
        elif nm == 'mote:catch' and lim('mote', 0.06):
            place(mix, 'tileland', at, -16, 1.6)
        elif nm == 'bug:pop' and lim('pop', 0.08):
            place(mix, 'bugpop', at, -8, 1.0)
        elif nm == 'player:sorry':
            place(mix, 'hurt', at, -1)
            place(mix, 'impact', at, -8)
        elif nm == 'year:pass':
            place(mix, 'era', at, -8, 0.75)
        elif nm == 'gate:era':
            place(mix, 'era', at, -2); place(mix, 'impact', at, -10, 0.6)
        elif nm == 'hero:start':
            place(mix, 'impact', at, -7, 0.7)
        elif nm == 'hero:result' and p.get('success'):
            for i, r in enumerate((1.0, 1.26, 1.5)):
                place(mix, 'era', at + 0.09 * i, -3, r)
        elif nm == 'camera:kick' and (p.get('deg') or 0) >= 8:   # the sling's FOV kick: the 'sling' cue
            place(mix, 'jump', at, -4)
        elif nm == 'boost:start':
            place(mix, 'jump', at, -12, 1.2)

def render_audio(path_wav):
    n = int((TOTAL / FPS + 0.5) * SR)
    mix = np.zeros((n, 2), dtype=np.float32)
    dur = TOTAL / FPS
    # bed: the ambience loop, faded in and out
    amb = snd('ambience')
    reps = int(np.ceil(n / len(amb)))
    bed = np.tile(amb, (reps, 1))[:n] * db(-9)
    bed *= env([(0, 0), (1.5, 1), (dur - 3.0, 1), (dur, 0)], n)[:, None]
    mix += bed
    # wind: up under the footage, down under the cards, with slow gusts
    w = wind(n) * db(-25)
    pts = [(0, 0.0)]
    for sd in segs:
        t0, t1 = sd['start'] / FPS, (sd['start'] + sd['n']) / FPS
        g = 0.25 if sd['seg'][0] == 'card' else (0.3 if sd['start'] == 0 else 1.0)   # no flight wind on the title yet
        pts += [(t0 + 0.25, g), (t1 - 0.25, g)]
    pts += [(dur - 2.5, 0.4), (dur, 0.0)]
    pts.sort()
    gust = 0.8 + 0.2 * np.sin(np.arange(n) / SR * 2 * np.pi * 0.17) * np.sin(np.arange(n) / SR * 2 * np.pi * 0.061 + 1.0)
    mix += w * (env(pts, n) * gust)[:, None]
    cues = []
    for sd in segs:
        s = sd['seg']
        at = sd['start'] / FPS
        if s[0] == 'card':
            if s[1] == 'card-end':
                for i, r in enumerate((1.0, 1.26, 1.5)):
                    place(mix, 'era', at + 0.15 + 0.11 * i, -4, r)
            else:
                place(mix, 'era', at + 0.05, -5, 1.0)
                place(mix, 'impact', at + 0.05, -14, 0.6)
        else:
            event_hits(mix, sd, cues)
            for c in (s[6] if len(s) > 6 else []):
                if c[0] == 'ticks':                    # ['ticks', from frame, to frame, every n frames, sound, gain]
                    _, f0, f1, every, name, gain = c
                    rng = np.random.default_rng(f0)
                    for fk in range(max(f0, s[2]), min(f1, s[3]), every):
                        place(mix, name, at + (fk - s[2]) / FPS, gain, float(rng.uniform(0.9, 1.1)))
                    continue
                fk, name, gain, rate = c                # [frame in clip, sound, gain dB, playback rate]
                if s[2] <= fk < s[3]:
                    place(mix, name, at + (fk - s[2]) / FPS, gain, rate)
    peak = float(np.abs(mix).max())
    if peak > 0.95:
        mix *= 0.95 / peak
    pcm = (np.clip(mix, -1, 1) * 32767).astype('<i2')
    import wave
    with wave.open(path_wav, 'wb') as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR); wf.writeframes(pcm.tobytes())

def loudnorm(src, dst):
    r = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'],
                       capture_output=True, text=True)
    js = r.stderr[r.stderr.rindex('{'):r.stderr.rindex('}') + 1]
    m = json.loads(js)
    af = (f"loudnorm=I=-16:TP=-1.5:LRA=11:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
          f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true,"
          f"aresample={SR}")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', af, '-c:a', 'pcm_s16le', dst], check=True)

if __name__ == '__main__':
    lines = []
    for sd in segs:
        s = sd['seg']
        src = f"{s[1]} frames {s[2]}-{s[3] - 1}" if s[0] == 'clip' else f"card {s[1]}"
        lines.append(f"{sd['start'] / FPS:6.2f}-{(sd['start'] + sd['n']) / FPS:6.2f}  {'x' if sd['xf'] else ' '} {sd['label']}  ({src})")
    open(os.path.join(OUT, 'cutlist.txt'), 'w').write('\n'.join(lines) + f"\ntotal {TOTAL / FPS:.2f} s\n")
    print('\n'.join(lines)); print('total', TOTAL / FPS)
    vid = os.path.join(WORK, 'video.mp4'); wav = os.path.join(WORK, 'mix.wav'); wavn = os.path.join(WORK, 'mix-norm.wav')
    if os.environ.get('SKIP_VIDEO') != '1':
        render_video(vid)
    render_audio(wav)
    loudnorm(wav, wavn)
    out = os.path.join(OUT, 'trailer.mp4')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', vid, '-i', wavn, '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                    '-c:a', 'aac', '-b:a', '160k', '-ar', str(SR), '-shortest', '-movflags', '+faststart', out], check=True)
    # poster: the frame of the cut at POSTER seconds (default 2.0 s: the title screen)
    pf = int(float(os.environ.get('POSTER', '2.0')) * FPS)
    if pf is not None:
        Image.fromarray(np.clip(frame_at(pf) + 0.5, 0, 255).astype(np.uint8)).save(os.path.join(OUT, 'poster.jpg'), quality=92)
    print('wrote', out)
