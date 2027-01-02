#!/usr/bin/env python3
"""Makes korochat's own tones, from nothing but arithmetic.   packaging/tones.py FOLDER"""
import array, math, os, random, sys, wave
RATE = 48000
note = lambda n: 440 * 2 ** ((n - 69) / 12)  # from the number of the key on a keyboard

def tone(parts, long):
    """parts: (start, seconds until it has faded, frequency or function of the time, loudness, sharpness of the attack)"""
    out = [0.0] * int(long * RATE)
    for at, fade, freq, loud, attack in parts:
        phase, first = 0.0, int(at * RATE)
        for i in range(min(len(out) - first, int(fade * 1.6 * RATE))):
            t = i / RATE; phase += 2 * math.pi * (freq(t) if callable(freq) else freq) / RATE
            out[first + i] += loud * min(1, t / attack) * math.exp(-4.6 * t / fade) * math.sin(phase)
    return out
def pluck(at, freq, fade, loud, dull=.5):
    """A string: a burst of noise going round and round (Karplus and Strong)."""
    r = random.Random(round(freq)); n = round(RATE / freq); ring = [r.uniform(-1, 1) for _ in range(n)]; keep = .001 ** (1 / (freq * fade)); got = []
    for i in range(int(fade * RATE)):
        j = i % n; got.append(ring[j] * loud * min(1, i / 60)); ring[j] = keep * ((1 - dull) * ring[j] + dull * ring[(j + 1) % n])
    return int(at * RATE), got
def mix(long, *strings):
    out = [0.0] * int(long * RATE)
    for first, s in strings:
        for i, v in enumerate(s[:max(0, len(out) - first)]): out[first + i] += v
    return out
def room(s, *echoes):
    out = s[:]
    for late, loud in echoes:
        d = int(late * RATE)
        for i in range(d, len(out)): out[i] += s[i - d] * loud
    return out
bell = lambda at, f, loud, fade=1.5: [(at, fade * k, f * m, loud * a, .002) for m, a, k in ((1, 1, 1), (2.01, .45, .7), (2.76, .35, .5), (5.4, .2, .25), (8.9, .08, .12))]
glass = lambda at, n, loud: [(at, .7, note(n), loud, .001), (at, .25, note(n) * 4, loud * .3, .001), (at, .09, note(n) * 9.2, loud * .12, .001)]
TONES = {
    "gota": lambda: room(tone([(0, .16, lambda t: 520 + 5200 * t, 1, .004), (.15, .2, lambda t: 700 + 5600 * t, .8, .004)], .75), (.11, .22)),
    "campana": lambda: tone(bell(0, 660, 1) + bell(.22, 880, .9), 2.2),
    "arpa": lambda: room(mix(2.0, *(pluck(i * .075, note(n), 1.5, .8, .35) for i, n in enumerate((60, 64, 67, 71, 74, 79)))), (.13, .2)),
    "estrella": lambda: room(tone([p for i, n in enumerate((84, 88, 91, 96, 95, 100)) for p in glass(i * .07, n, .9 - i * .05)], 1.7), (.17, .3), (.34, .14)),
    "radar": lambda: room(tone([(0, 1.0, 1244, 1, .006), (0, .5, 2488, .15, .006)], 2.0), (.32, .35), (.64, .15)),
    "agente": lambda: room(mix(1.9, *(pluck(t, note(n), f, .9, .25) for t, n, f in ((0, 45, .8), (.16, 48, .8), (.32, 52, .8), (.48, 56, 1.4), (.48, 57, 1.4), (.48, 64, 1.2)))), (.09, .25)),
}
os.makedirs(sys.argv[1], exist_ok=True)
for name, make in TONES.items():
    s = make(); top = max(map(abs, s)); end = int(.05 * RATE)
    s = [v / top * .6 * min(1, (len(s) - 1 - i) / end) for i, v in enumerate(s)]
    with wave.open(f"{sys.argv[1]}/{name}.wav", "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes(array.array("h", (int(v * 32767) for v in s)).tobytes())
