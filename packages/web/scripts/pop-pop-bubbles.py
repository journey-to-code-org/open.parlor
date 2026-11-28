"""Plays the score of Pop Pop Bubbles (src/peekaboo/pop-pop-bubbles.json) into an mp3.

Everything is made here, from the score: a ukulele strumming the chords (a plucked-string model),
a round bass, the tune on a soft glockenspiel and flute, a little drum kit and a shaker, and a
bubble popping on every "pop". No samples, nothing recorded.

    python3 scripts/pop-pop-bubbles.py src/peekaboo/pop-pop-bubbles.json src/peekaboo/pop-pop-bubbles.mp3

Needs numpy and ffmpeg. The same score and seed always make the same song.
"""
import json
import subprocess
import sys

import numpy as np

RATE = 44100
rng = np.random.default_rng(20261128)

score = json.load(open(sys.argv[1]))
out_path = sys.argv[2]
BEAT = 60.0 / score["bpm"]
TAIL = 2.0
length = int((score["beats"] * BEAT + TAIL) * RATE)
mix = {name: np.zeros(length) for name in ["uke", "bass", "lead", "glock", "kick", "snare", "shaker", "pops"]}


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def at(beat):
    return int(beat * BEAT * RATE)


def add(track, start, sound):
    end = min(length, start + len(sound))
    if start < length and end > start:
        mix[track][start:end] += sound[: end - start]


def env(n, attack, release_from=None):
    """Linear attack, then hold, then (from `release_from`) an exponential fade to silence."""
    e = np.ones(n)
    a = max(1, int(attack * RATE))
    e[:a] = np.linspace(0, 1, a)
    if release_from is not None:
        r = int(release_from * RATE)
        if r < n:
            e[r:] *= np.exp(-np.linspace(0, 7, n - r))
    return e


# The ukulele: Karplus-Strong plucked strings, strummed across four strings.
def pluck(f, seconds, bright=0.5):
    n = int(seconds * RATE)
    period = max(2, int(RATE / f))
    buf = rng.uniform(-1, 1, period)
    # A softer pick: the noise smoothed a little.
    buf = np.convolve(buf, np.ones(3) / 3, mode="same")
    out = np.empty(n)
    decay = 0.996
    for i in range(n):
        j = i % period
        out[i] = buf[j]
        nxt = buf[(j + 1) % period]
        buf[j] = decay * (bright * buf[j] + (1 - bright) * nxt) if i >= period else buf[j]
    return out * env(n, 0.002, seconds * 0.7)


# Ukulele voicings (re-entrant G C E A tuning), as MIDI numbers.
UKE = {"C": [67, 60, 64, 72], "F": [69, 65, 69, 72], "G": [67, 62, 67, 71], "Am": [69, 60, 64, 69]}
ROOT = {"C": 36, "F": 41, "G": 43, "Am": 45}
pluck_cache = {}


def strum(chord, beat, down=True, vol=0.18):
    strings = UKE[chord] if down else list(reversed(UKE[chord]))
    for k, m in enumerate(strings):
        key = (m, round(vol, 3))
        if key not in pluck_cache:
            pluck_cache[key] = pluck(hz(m), 1.1) * vol
        add("uke", at(beat) + int(k * 0.011 * RATE), pluck_cache[key])


def bass_note(m, beat, beats):
    n = int(beats * BEAT * RATE * 0.95)
    t = np.arange(n) / RATE
    f = hz(m)
    # Its octave and twelfth loud enough to hear on a phone, whose speaker can't play the note itself.
    tone = 0.7 * np.sin(2 * np.pi * f * t) + 0.6 * np.sin(2 * np.pi * 2 * f * t) + 0.25 * np.sin(2 * np.pi * 3 * f * t)
    add("bass", at(beat), tone * env(n, 0.008, beats * BEAT * 0.5) * 0.2)


def lead_note(m, beat, beats):
    """The tune: a flute (sine and a little of its octave, with a gentle vibrato) and a glockenspiel strike on top."""
    seconds = beats * BEAT
    n = int(seconds * RATE * 0.97)
    t = np.arange(n) / RATE
    f = hz(m + 12)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.5 * t) * np.clip(t / 0.25, 0, 1)
    phase = 2 * np.pi * np.cumsum(f * vib) / RATE
    flute = np.sin(phase) + 0.18 * np.sin(2 * phase) + 0.03 * rng.standard_normal(n) * np.exp(-t * 8)
    add("lead", at(beat), flute * env(n, 0.03, seconds * 0.75) * 0.2)
    gn = int(1.2 * RATE)
    gt = np.arange(gn) / RATE
    g = hz(m + 24)
    glock = (np.sin(2 * np.pi * g * gt) + 0.3 * np.sin(2 * np.pi * g * 2.76 * gt) * np.exp(-gt * 9)) * np.exp(-gt * 3.2)
    add("glock", at(beat), glock * env(gn, 0.001) * 0.09)


def kick(beat, vol=0.6):
    n = int(0.35 * RATE)
    t = np.arange(n) / RATE
    f = 45 + 110 * np.exp(-t * 30)
    add("kick", at(beat), np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 9) * vol)


def clap(beat, vol=0.35):
    n = int(0.25 * RATE)
    t = np.arange(n) / RATE
    noise = rng.standard_normal(n)
    # Band-limited a little: the difference of two smoothings.
    noise = np.convolve(noise, np.ones(2) / 2, mode="same") - np.convolve(noise, np.ones(24) / 24, mode="same")
    burst = np.exp(-t * 28) + 0.6 * np.exp(-np.maximum(0, t - 0.012) * 40) * (t > 0.012)
    add("snare", at(beat), noise * burst * vol)


def shake(beat, vol=0.07):
    n = int(0.07 * RATE)
    t = np.arange(n) / RATE
    noise = rng.standard_normal(n)
    noise = noise - np.convolve(noise, np.ones(6) / 6, mode="same")
    add("shaker", at(beat), noise * np.sin(np.pi * t / 0.07) * vol)


def pop(beat, pitch=1.0, vol=0.4):
    """A bubble popping: a quick downward chirp and a click."""
    n = int(0.12 * RATE)
    t = np.arange(n) / RATE
    f = (1400 * pitch) * np.exp(-t * 22) + 300
    chirp = np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-t * 40)
    click = rng.standard_normal(n) * np.exp(-t * 400) * 0.4
    add("pops", at(beat), (chirp + click) * vol)


def bloop(beat, vol=0.18):
    """A bubble blown: a soft rising bloop."""
    n = int(0.22 * RATE)
    t = np.arange(n) / RATE
    f = 300 * np.exp(t * 4)
    add("pops", at(beat), np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.sin(np.pi * t / 0.22) * vol)


# The parts, bar by bar.
chords = score["chords"]
INTRO_BARS = 4
LAST = len(chords) - 1
for bar, chord in enumerate(chords):
    b = bar * 4
    # Strum: down, down-up, up-down-up (on the eighths 0, 1, 1.5, 2.5, 3, 3.5); just a held chord to end.
    if bar == LAST:
        strum(chord, b, vol=0.2)
    else:
        for x, down in [(0, True), (1, True), (1.5, False), (2.5, False), (3, True), (3.5, False)]:
            strum(chord, b + x, down, vol=0.16 if down else 0.11)
    root = ROOT[chord]
    if bar >= 2:
        bass_note(root, b, 1.5)
        bass_note(root + 7, b + 1.5, 1)
        bass_note(root, b + 2.5, 1.5 if bar != LAST else 4)
    # Drums come in after two bars, and the last bar is one big hit.
    if bar == LAST:
        kick(b)
        clap(b, 0.25)
        continue
    if bar >= 2:
        kick(b)
        kick(b + 2)
        if bar % 2 == 1:
            kick(b + 2.5, 0.5)
        clap(b + 1)
        clap(b + 3)
    for e in range(8):
        shake(b + e / 2, 0.08 if e % 2 else 0.05)

# A few bubbles blown in the intro, before the tune.
for x in [0.5, 1.75, 2.5, 6.5, 9.75, 13.5]:
    bloop(x)

# The tune: the hook to open with, then each line of words.
pos = 0.0
for m, beats in score["intro"]:
    if m:
        lead_note(m, pos, beats)
    pos += beats
for line in score["lines"]:
    pos = float(line["at"])
    notes = []
    for m, beats in line["notes"]:
        if m:
            lead_note(m, pos, beats)
        notes.append(pos)
        pos += beats
    for k in line.get("pops", []):
        pop(notes[k] + 0.02, pitch=1.0 + 0.15 * k)

# A last flurry of pops over the final chord.
for k, x in enumerate([148.5, 149, 149.5, 150.25, 151]):
    pop(x, pitch=0.8 + 0.12 * k, vol=0.28)

# The mix: levels, a little width, and a small room around it all.
level = {"uke": 1.4, "bass": 1.2, "lead": 1.5, "glock": 1.6, "kick": 0.75, "snare": 1.3, "shaker": 2.6, "pops": 1.1}
pan = {"uke": -0.25, "bass": 0.0, "lead": 0.05, "glock": 0.3, "kick": 0.0, "snare": 0.1, "shaker": 0.35, "pops": -0.1}
left = np.zeros(length)
right = np.zeros(length)
for name, track in mix.items():
    p = pan[name]
    left += track * level[name] * np.sqrt((1 - p) / 2) * np.sqrt(2)
    right += track * level[name] * np.sqrt((1 + p) / 2) * np.sqrt(2)


def room(x):
    """A few feedback echoes at prime-ish spacings, low and dark: a small, warm room."""
    wet = np.zeros_like(x)
    for delay_ms, gain in [(29.7, 0.42), (37.1, 0.4), (41.1, 0.38), (43.7, 0.36)]:
        d = int(delay_ms * RATE / 1000)
        y = x.copy()
        for k in range(1, 7):
            shift = d * k
            if shift >= len(x):
                break
            y[shift:] += x[:-shift] * gain**k
        wet += y
    wet = np.convolve(wet, np.ones(8) / 8, mode="same")
    return wet / 4


left = left + 0.18 * room(left)
right = right + 0.18 * room(right)

stereo = np.stack([left, right], axis=1)
# Gentle glue: a soft saturation, then up to just under full scale.
stereo = np.tanh(stereo * 1.4) / np.tanh(1.4)
# As loud as Little Feet Go Stomp (about -11.5 LUFS), which also leaves room under full scale:
# an mp3's peaks come out higher than what went in (the clicks of the pops by over 2 dB).
stereo /= np.max(np.abs(stereo)) / 0.6
fade = int(1.2 * RATE)
stereo[-fade:] *= np.linspace(1, 0, fade)[:, None]

pcm = (stereo * 32767).astype("<i2").tobytes()
subprocess.run(
    ["ffmpeg", "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(RATE), "-ac", "2", "-i", "-", "-codec:a", "libmp3lame", "-b:a", "128k",
     "-metadata", f"title={score['title']}", "-metadata", "artist=open.parlor", out_path],
    input=pcm,
    check=True,
)
print(f"{out_path}: {length / RATE:.1f} s")
