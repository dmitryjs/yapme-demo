"""Measure a local editing reference. Requires ffprobe and ffmpeg with scdet."""
import argparse
import json
from pathlib import Path
import re
from statistics import median
import subprocess


def analyze(path, db, threshold):
    src = ["-protocol_whitelist", "file", "-i", str(path.resolve(strict=True))]
    info = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", *src, "-show_entries",
        "format=duration:stream=codec_type,width,height", "-of", "json"]))
    duration = float(info["format"]["duration"])
    video = next((s for s in info["streams"] if s["codec_type"] == "video"), None)
    if not video:
        raise ValueError("В файле нет видеодорожки")
    audio = any(s["codec_type"] == "audio" for s in info["streams"])
    args = ["ffmpeg", "-nostdin", "-hide_banner", "-nostats", *src, "-map", "0:v:0",
            "-vf", f"setpts=PTS-STARTPTS,scale=320:-2,scdet=threshold={threshold}"]
    if audio:
        args += ["-map", "0:a:0", "-af",
                 f"asetpts=PTS-STARTPTS,silencedetect=noise={db}dB:d=0.12"]
    result = subprocess.run([*args, "-f", "null", "-"], capture_output=True, check=True,
                            encoding="utf-8", errors="replace")
    log = result.stderr
    cuts = [float(t) for t in re.findall(r"lavfi\.scd\.time:\s*([\d.]+)", log)
            if 0 < float(t) < duration]
    times = [0, *cuts, duration]
    pauses, start = [], None
    for event, val in re.findall(r"silence_(start|end):\s*([\d.]+)", log):
        if event == "start":
            start = float(val)
        elif start is not None:
            end = float(val)
            if .08 < start < end < duration - .08:
                pauses.append([round(start, 3), round(end, 3)])
            start = None
    gaps = [b - a for a, b in pauses]
    report = {
        "duration": round(duration, 3), "audio": audio, "noiseDb": db, "threshold": threshold,
        "possibleCuts": cuts, "medianShot": round(median(b - a for a, b in zip(times, times[1:])), 3),
        "internalSilences": pauses,
        "medianSilence": round(median(gaps), 3) if gaps else None,
    }
    # An edited reference reveals the remaining gap, not the original cut threshold.
    if len(gaps) >= 3 and .10 <= median(gaps) <= .6:
        gap = median(gaps)
        report["candidatePadding"] = {
            "keepAfterPhraseSeconds": round(gap * .42, 3),
            "keepBeforePhraseSeconds": round(gap * .58, 3),
        }
    return report


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("video", type=Path)
    cli.add_argument("--db", type=int, default=-35, choices=range(-80, -9), metavar="DB")
    cli.add_argument("--threshold", type=int, default=10, choices=range(1, 101), metavar="PERCENT")
    args = cli.parse_args()
    print(json.dumps(analyze(args.video, args.db, args.threshold), indent=2))
