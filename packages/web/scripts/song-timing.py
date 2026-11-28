"""Works out when each line (and each spelled-out letter) of a song is sung, for Peekaboo's play-along.

A play-along song's words are known (they're in the mp3's tags). What isn't known is when each is
sung, and the game needs that to the beat: the block for A appears as "A is for Apple" starts, the
lion as "Lion says roar". So:

1. The voice is separated from the band with Spleeter (two-stem model). This step runs outside
   the parlor's tools, in Python 3.10:

       uv venv -p 3.10 sp && VIRTUAL_ENV=sp uv pip install spleeter
       # the model: https://github.com/deezer/spleeter/releases/download/v1.4.0/2stems.tar.gz, unpacked in pretrained_models/2stems
       MODEL_PATH=pretrained_models sp/bin/spleeter separate -p spleeter:2stems -o sep abc-song-1.mp3

2. This script lines the known words up against that voice (forced alignment with PocketSphinx,
   whose English model comes with it), finds the beat in the band's part (librosa), and writes the
   line, letter and beat times:

       pip install pocketsphinx librosa
       python3 scripts/song-timing.py lyrics.txt sep/abc-song-1 abc-1 > abc-1.json

   lyrics.txt is the words from the tags, without stage directions that aren't sung ("Fade").

The result is checked by the game's tests: lines start on a beat, in order.
"""
import json
import re
import sys
import wave

import librosa
import numpy as np
from pocketsphinx import Decoder

lyrics_path, stems, take = sys.argv[1], sys.argv[2], sys.argv[3]

sections, lines, section = [], [], None
for raw in open(lyrics_path):
    raw = raw.strip()
    if raw.startswith("["):
        section = raw
    elif raw:
        lines.append(raw)
        sections.append(section)


def words(line):
    """A line as the recognizer's words: letters spelled out one at a time ("A-B-C" is three words)."""
    line = line.replace("’", "'").replace("—", " ").replace("ABCs", "a b c's").replace("YEE-HAW", "yee haw").replace("Yo-yo", "yo yo").replace("-and-", " and ")
    line = re.sub(r"\b([A-Z])-(?=[A-Z])", r"\1 ", line)
    line = re.sub(r"(?<=[A-Z])-([A-Z])", r" \1", line)
    return [w for w in re.sub(r"[^a-z' ]", " ", line.lower().replace("-", " ")).split() if w]


# Words its dictionary lacks, and ones that sound close enough to line them up.
SOUNDS_LIKE = {"oink": "ink", "waggin'": "wagon", "color's": "colors", "yellow's": "yellows"}
# Singing is far from the speech the model knows: a very wide search, or it finds no path at all.
decoder = Decoder(samprate=16000, bestpath=False, beam=1e-120, wbeam=1e-100, pbeam=1e-120)
decoder.set_align_text(" ".join(SOUNDS_LIKE.get(w, w) for line in lines for w in words(line)))
voice, _ = librosa.load(f"{stems}/vocals.wav", sr=16000)
decoder.start_utt()
decoder.process_raw((np.clip(voice, -1, 1) * 32767).astype("<i2").tobytes(), full_utt=True)
decoder.end_utt()
said = [(s.word, s.start_frame / 100) for s in decoder.seg() if s.word not in ("<sil>", "<s>", "</s>", "[NOISE]")]
assert len(said) == sum(len(words(l)) for l in lines), "not every word was lined up"

band, sr = librosa.load(f"{stems}/accompaniment.wav", sr=22050)
_, beats = librosa.beat.beat_track(y=band, sr=sr, units="time")

out, i = [], 0
for line, sec in zip(lines, sections):
    n = len(words(line))
    these = said[i : i + n]
    i += n
    letters = [[w.split("(")[0].upper(), round(t * 1000)] for w, t in these if re.fullmatch(r"[a-z](\(\d\))?", w)]
    out.append({"text": line, "section": sec.strip("[]").split(" — ")[0].lower(), "at": round(these[0][1] * 1000), "letters": letters})

json.dump({"take": take, "beats": [round(b * 1000) for b in beats], "lines": out}, sys.stdout)
print()
