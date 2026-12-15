"""Estimate local offsets between edits of one take. Positive = reference is ahead."""
import argparse
import subprocess
import numpy as np
from scipy import signal

RATE = 8000


def speech(path, seconds):
    raw = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-nostdin', '-protocol_whitelist', 'file',
        '-i', path, '-t', str(seconds), '-map', '0:a:0', '-vn',
        '-ac', '1', '-ar', str(RATE), '-f', 'f32le', '-',
    ])
    samples = np.frombuffer(raw, '<f4').astype(float)
    if len(samples) < RATE // 4:
        raise ValueError('Need at least 250 ms of audio in both files')
    return signal.sosfiltfilt(signal.butter(4, (490, 3400), btype='bandpass',
                                            fs=RATE, output='sos'), samples)


def compare(first, reference, radius):
    size = RATE // 4
    energy = np.r_[0., np.cumsum(reference**2)]
    norms = np.sqrt(np.maximum(1e-12, energy[size:] - energy[:-size]))
    shift = 0
    for pos in range(0, len(first)-size+1, RATE//5):
        a = first[pos:pos+size]
        norm = np.linalg.norm(a)
        if norm < .0008 * np.sqrt(size):
            continue
        left = max(0, pos-shift-radius)
        right = min(len(reference), pos-shift+radius+size)
        if right-left < size:
            continue
        corr = signal.correlate(reference[left:right], a, mode='valid', method='fft')
        corr = np.abs(corr)/(norm*norms[left:right-size+1])
        peak = int(np.argmax(corr))
        if corr[peak] < .67:
            continue
        shift = pos-left-peak
        yield ((pos+size/2)/RATE, (left+peak+size/2)/RATE, shift/RATE, corr[peak])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('first')
    parser.add_argument('reference')
    parser.add_argument('--seconds', default=30, type=float)
    parser.add_argument('--radius', default=4, type=float)
    args = parser.parse_args()
    if not (1 <= args.seconds <= 600 and .25 <= args.radius <= 30):
        parser.error('Use 1–600 seconds and a search radius of 0.25–30 seconds')
    rows = list(compare(speech(args.first, args.seconds),
                        speech(args.reference, args.seconds+args.radius), round(args.radius*RATE)))
    if len(rows) < 3:
        raise SystemExit('Too few matching windows to compare timing')
    print('first_s,reference_s,lead_s,correlation')
    for row in rows:
        print(','.join(f'{v:.4f}' for v in row))


if __name__ == '__main__':
    main()
