#!/usr/bin/env python3
"""Builds the preview clips that give every song in MelodyNet something to play.

For each track in manifest.json it:
  1. downloads the full track from incompetech.com (cached, so reruns are fast),
  2. picks the loudest ~28 second stretch (so clips start on the music, not a quiet intro),
  3. fades it in and out, evens out the volume, and mixes it down to mono,
  4. encodes it as a small AAC .m4a (plays on iOS, Android and web),
and then writes:
  backend/public/audio/<song>.m4a    the clips the backend serves at /media/audio/
  backend/public/audio/credits.json  who made each clip and under what license
  db/seed/003_song_audio.sql         attaches the clips to the sample songs

Needs: macOS (uses the built-in `afconvert`), Python 3 with numpy.
Usage: python3 tools/audio/build.py [download-cache-dir]

All tracks are by Kevin MacLeod (incompetech.com), licensed CC BY 4.0
(https://creativecommons.org/licenses/by/4.0/). The clips are shortened and
volume-adjusted, which the credit text says, as the license asks.
"""
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
import wave

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parents[2]
MANIFEST = json.loads((ROOT / "tools/audio/manifest.json").read_text())
OUT = ROOT / "backend/public/audio"
SQL_OUT = ROOT / "db/seed/003_song_audio.sql"
CACHE = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / "melodynet-audio-src"

RATE = 44100
CLIP = MANIFEST["clip_seconds"]
FADE_IN, FADE_OUT = 1.0, 2.0
TARGET_RMS = 0.125          # about -18 dBFS
BITRATE = "64000"


def fetch(url, dest):
    if dest.exists() and dest.stat().st_size > 0:
        return
    req = urllib.request.Request(url, headers={"User-Agent": "melodynet-audio-build"})
    with urllib.request.urlopen(req, timeout=120) as resp, open(dest, "wb") as f:
        f.write(resp.read())


def decode(mp3, wav):
    subprocess.run(["afconvert", str(mp3), str(wav), "-f", "WAVE", "-d", f"LEI16@{RATE}"], check=True)


def load_mono(wav_path):
    with wave.open(str(wav_path)) as w:
        channels, frames = w.getnchannels(), w.readframes(w.getnframes())
    data = np.frombuffer(frames, dtype="<i2").astype(np.float32) / 32768.0
    return data.reshape(-1, channels).mean(axis=1)


def loudest_window(x):
    """Start (in samples) of the loudest CLIP-second window, searched in 1 s steps
    over the first ~75% of the track (endings tend to fade out)."""
    n = CLIP * RATE
    if len(x) <= n:
        return 0
    per_second = np.sqrt(np.mean(x[: len(x) // RATE * RATE].reshape(-1, RATE) ** 2, axis=1))
    last_start = max(int(len(per_second) * 0.75) - CLIP, 0)
    starts = range(0, last_start + 1)
    best = max(starts, key=lambda s: per_second[s : s + CLIP].mean())
    return best * RATE


def process(x):
    start = loudest_window(x)
    clip = x[start : start + CLIP * RATE].copy()
    fi, fo = int(FADE_IN * RATE), int(FADE_OUT * RATE)
    clip[:fi] *= np.linspace(0, 1, fi)
    clip[-fo:] *= np.linspace(1, 0, fo)
    rms = np.sqrt(np.mean(clip**2)) or 1e-9
    peak = np.max(np.abs(clip)) or 1e-9
    clip *= min(TARGET_RMS / rms, 0.85 / peak)
    return clip, start / RATE


def write_wav(path, x):
    pcm = (np.clip(x, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(pcm.tobytes())


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def sql_quote(s):
    return "'" + s.replace("'", "''") + "'"


def main():
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    catalog_path = CACHE / "pieces.json"
    fetch("https://incompetech.com/music/royalty-free/pieces.json", catalog_path)
    by_title = {p["title"]: p for p in json.loads(catalog_path.read_text())}

    credits, statements = {}, []
    for t in MANIFEST["tracks"]:
        piece = by_title[t["track"]]
        name = slug(t["song"])
        mp3 = CACHE / piece["filename"]
        source_url = MANIFEST["source_base"] + urllib.parse.quote(piece["filename"])
        print(f"{t['song']:20} <- {t['track']}")
        fetch(source_url, mp3)

        with tempfile.TemporaryDirectory() as tmp:
            full, clip_wav = pathlib.Path(tmp) / "full.wav", pathlib.Path(tmp) / "clip.wav"
            decode(mp3, full)
            clip, offset = process(load_mono(full))
            write_wav(clip_wav, clip)
            subprocess.run(
                ["afconvert", str(clip_wav), str(OUT / f"{name}.m4a"), "-f", "m4af", "-d", "aac", "-b", BITRATE],
                check=True,
            )

        credit = (
            f"\"{t['track']}\" by {MANIFEST['artist']} ({MANIFEST['source']}), "
            f"licensed {MANIFEST['license']}. Shortened and volume-adjusted."
        )
        url_path = f"/media/audio/{name}.m4a"
        credits[name] = {
            "song": t["song"],
            "song_artist": t["artist"],
            "url": url_path,
            "track": t["track"],
            "composer": MANIFEST["artist"],
            "license": MANIFEST["license"],
            "license_url": MANIFEST["license_url"],
            "source_url": source_url,
            "clip_starts_at_seconds": round(offset, 1),
            "credit": credit,
        }
        statements.append(
            "UPDATE songs s SET preview_url = {u}, audio_credit = {c}\n"
            "  FROM artists a WHERE s.artist_id = a.id AND a.name = {a} AND s.title = {s};".format(
                u=sql_quote(url_path), c=sql_quote(credit), a=sql_quote(t["artist"]), s=sql_quote(t["song"])
            )
        )

    (OUT / "credits.json").write_text(json.dumps(credits, indent=2, ensure_ascii=False) + "\n")
    SQL_OUT.write_text(
        "-- Attaches the audio clips built by tools/audio/build.py to the sample songs.\n"
        "-- Generated file: rerun that script instead of editing this one.\n"
        "-- Safe to run repeatedly. Needs db/migrations/004_song_audio.sql, and the sample\n"
        "-- songs from db/seed/001_artists_songs.sql and/or backend/scripts/seed.js.\n\n"
        + "\n".join(statements)
        + "\n"
    )
    total = sum(p.stat().st_size for p in OUT.glob("*.m4a"))
    print(f"\nwrote {len(credits)} clips, {total / 1e6:.1f} MB, to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
