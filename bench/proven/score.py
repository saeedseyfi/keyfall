"""Scores what Keyfall read in recorded takes against the MIDI of the same playing (README.md).

    python score.py takes

The folder holds the WAV files Keyfall saved, each with its reading as a comment, and the MIDI
recorded on a computer meanwhile. None of Keyfall's code runs here.
"""
import json
import re
import sys
import warnings
from pathlib import Path

import mido
import numpy as np
from scipy.signal import fftconvolve
from scipy.stats import beta, t as student

warnings.filterwarnings("ignore")
import mir_eval
from parangonar import DualDTWNoteMatcher

# Each mark and the limit its 95% interval must keep to (README.md). They stay as they are.
MARKS = {
    "keys named that were struck": (0.98, 0.95),
    "keys struck that were named": (0.95, 0.90),
    "notes put in their place": (0.98, 0.95),
    "wrong keys let through": (0.05, 0.10),
    "missing notes let through": (0.05, 0.10),
}
MOVED = 0.04
NEAR = 0.1
GOOD = dict(notes=0.9, in_time=0.9, tempo=0.85, marks=0.6)

# The ten takes: what was planned, and for a note or a stop the hand, bar and beat.
PLAN = [
    ("mary-had-a-little-lamb", "well"),
    ("mary-had-a-little-lamb", "wrong note", "R", 4, 2),
    ("mary-had-a-little-lamb", "stop", "R", 5, 1),
    ("hot-cross-buns", "well"),
    ("hot-cross-buns", "misread rhythm"),
    ("hot-cross-buns", "too slow"),
    ("aunt-rhody", "well"),
    ("aunt-rhody", "dynamics ignored"),
    ("mary-both-hands", "well"),
    ("mary-both-hands", "missed note", "L", 5, 1),
]
# Played instead when both hands together are still too hard.
INSTEAD = {8: ("lightly-row", "well"), 9: ("lightly-row", "missed note", "R", 4, 2)}

# The page ---------------------------------------------------------------------------------

STEPS = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
BEATS = dict(w=4, h=2, q=1, e=0.5, s=0.25, t=0.125)
LOUD = ["pp", "p", "mp", "mf", "f", "ff"]
NAMES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"]
WORD = re.compile(r"(\(?)(r|[A-G][#bn]*\d(?:\+[A-G][#bn]*\d)*)([whqest]?)(\.?)(?:@\d+)?([>']*)(~?)(\)?)")


def key_of(pitch):
    return 12 * (int(pitch[-1]) + 1) + STEPS[pitch[0]] + pitch.count("#") - pitch.count("b")


def page(piece):
    """The notes of a piece from its text, by start and then pitch, with their hand, loudness and slur."""
    notes, slurs = [], 0
    for hand, side in (("R", "rh"), ("L", "lh")):
        voices = piece.get(side) or []
        for voice in [voices] if isinstance(voices, str) else voices:
            at, beats, loud, slur, tied = 0.0, 1.0, None, None, {}
            for word in voice.split():
                if set(word) <= set("|]"):
                    continue
                if word[0] == "!" and word[1:] in LOUD:
                    loud = LOUD.index(word[1:])
                    continue
                m = WORD.fullmatch(word)
                if not m or m[5]:
                    sys.exit(f"{piece['id']}: no way yet to score {word}")
                if m[1]:
                    slur, slurs = slurs, slurs + 1
                beats = BEATS[m[3]] * (1.5 if m[4] else 1) if m[3] else beats
                held, tied = tied, {}
                for pitch in [] if m[2] == "r" else m[2].split("+"):
                    note = held.get(key_of(pitch))
                    if note:
                        note["beats"] += beats
                    else:
                        note = dict(start=at, beats=beats, key=key_of(pitch), hand=hand, loud=loud, slur=slur)
                        notes.append(note)
                    if m[6]:
                        tied[note["key"]] = note
                if m[7]:
                    slur = None
                at += beats
    return sorted(notes, key=lambda n: (n["start"], n["key"]))


def bar_of(piece, beat):
    length = 4 * piece["time"][0] / piece["time"][1]
    pickup = piece.get("pickup") or 0
    return int((beat - pickup) // length + 1 if beat >= pickup else 0), (beat - pickup) % length + 1


# The files ----------------------------------------------------------------------------------


def saved(path):
    """A take's samples, their rate, and what Keyfall wrote in its comment."""
    data, parts, at = path.read_bytes(), {}, 12
    while at < len(data):
        size = int.from_bytes(data[at + 4 : at + 8], "little")
        parts[data[at : at + 4]] = data[at + 8 : at + 8 + size]
        at += 8 + size + size % 2
    comment = parts[b"LIST"].split(b"ICMT", 1)[1][4:].split(b"\0")[0]
    return np.frombuffer(parts[b"data"], "<i2") / 32768, int.from_bytes(parts[b"fmt "][4:8], "little"), json.loads(comment)


def pressed(path):
    """The keys in a MIDI file: when each went down and up in seconds, which it was and how hard."""
    now, down, out = 0.0, {}, []
    for m in mido.MidiFile(path):
        now += m.time
        if m.type == "note_on" and m.velocity and m.note in down and now - down[m.note][0] < 0.03:
            continue  # the same press, sent on a second channel
        if m.type in ("note_on", "note_off") and m.note in down:
            at, hard = down.pop(m.note)
            out.append((at, max(now, at + 0.01), m.note, hard))
        if m.type == "note_on" and m.velocity:
            down[m.note] = (now, m.velocity)
    return np.array(sorted(out), dtype=[("on", float), ("off", float), ("key", int), ("hard", int)])


# Fitting the sound to the MIDI --------------------------------------------------------------

HOP = 0.01
LOW, HIGH = 48, 96


def spectra(x, rate, size, times):
    """The power spectrum around each time."""
    x = np.concatenate([np.zeros(size), x, np.zeros(size)])
    first = np.clip((np.asarray(times) * rate + size / 2).astype(int), 0, len(x) - size)
    return np.abs(np.fft.rfft(x[first[:, None] + np.arange(size)] * np.hanning(size))) ** 2


def growth(x, rate):
    """How much each semitone grew over 50 ms, every hundredth of a second."""
    size = 4096
    power = np.concatenate([spectra(x, rate, size, ts) for ts in np.array_split(np.arange(0, len(x) / rate, HOP), 40)])
    pitch = 69 + 12 * np.log2(np.maximum(np.fft.rfftfreq(size, 1 / rate), 1) / 440)
    bands = np.stack([power[:, np.abs(pitch - p) <= 0.6].sum(1) for p in range(LOW, HIGH)])
    level = np.log(bands + 1e-3 * bands.max())
    return np.maximum(0, level[:, 5:] - level[:, :-5])


def attack(x, rate, key, near):
    """When a key's tones grew fastest, within 150 ms of a time."""
    size, times = 512, near + np.arange(-0.15, 0.15, 0.002)
    power = spectra(x, rate, size, times)
    hz = np.fft.rfftfreq(size, 1 / rate)
    tones = 440 * 2 ** ((key - 69) / 12) * np.arange(1, 6)
    level = np.log(power[:, (np.abs(hz[:, None] - tones) < rate / size).any(1)].sum(1) + 1e-9)
    return times[np.argmax(level[5:] - level[:-5])] + 0.005


def fit(x, rate, notes):
    """The MIDI's time at the start of a recording, how surely it was found, and how far the two clocks part, in seconds."""
    grown = growth(x, rate)
    struck = np.zeros((HIGH - LOW, int(notes["off"].max() / HOP) + 200))
    for n in notes:
        for up in (0, 12, 19, 24):
            if LOW <= n["key"] + up < HIGH:
                struck[n["key"] + up - LOW, int(n["on"] / HOP) + 1] = 1
    alike = fftconvolve(struck, grown[:, ::-1], axes=1).sum(0)
    best = int(np.argmax(alike))
    others = np.concatenate([alike[: max(0, best - 100)], alike[best + 100 :], [0]])
    start = (best - grown.shape[1] + 1) * HOP
    inside = notes[(notes["on"] > start + 0.2) & (notes["on"] < start + len(x) / rate - 0.2)]
    late = np.array([attack(x, rate, n["key"], n["on"] - start) - (n["on"] - start) for n in inside])
    start -= np.median(late)
    late = np.array([attack(x, rate, n["key"], n["on"] - start) - (n["on"] - start) for n in inside])
    start -= np.median(late)
    smooth = [np.median(late[max(0, i - 2) : i + 3]) for i in range(len(late))]
    return start, alike[best] / others.max(), np.ptp(smooth)


# A good run, from the MIDI -------------------------------------------------------------------


def match(notes, struck, bpm):
    """Which key press is each note of the page, by Parangonar. It gives up on a note 1.5 s from where it is due, so longer waits than the page has are cut short for it."""
    longest = max(np.diff(sorted({n["start"] for n in notes}))) * 60 / bpm
    waits = np.diff(struck["on"], prepend=struck["on"][:1])
    times = struck["on"][0] + np.cumsum(np.minimum(waits, 1.5 * longest))
    s = np.array(
        [(n["start"], n["beats"], n["key"], 1, str(i), False) for i, n in enumerate(notes)],
        dtype=[("onset_beat", "f4"), ("duration_beat", "f4"), ("pitch", "i4"), ("voice", "i4"), ("id", "U8"), ("is_grace", "?")],
    )
    p = np.array(
        [(t, k["off"] - k["on"], k["key"], k["hard"], str(j)) for j, (t, k) in enumerate(zip(times, struck))],
        dtype=[("onset_sec", "f4"), ("duration_sec", "f4"), ("pitch", "i4"), ("velocity", "i4"), ("id", "U8")],
    )
    return {int(a["score_id"]): int(a["performance_id"]) for a in DualDTWNoteMatcher()(s, p) if a["label"] == "match"}


def typical(seconds, beats):
    """The middle number of seconds a beat took, each step weighing as much as its beats."""
    each = np.array(seconds) / beats
    order = np.argsort(each)
    return each[order][np.searchsorted(np.cumsum(np.array(beats)[order]), np.sum(beats) / 2)]


def chords_in(items, start, key, apart):
    """Sets of keys that start together."""
    out, last = [], None
    for i in items:
        if last is None or start(i) - last > apart:
            out.append(set())
        out[-1].add(key(i))
        last = start(i)
    return out


def goings_back(notes, struck, spare):
    """Runs of two chords or more played over again, and the presses that belong to them."""
    written = chords_in(notes, lambda n: n["start"], lambda n: n["key"], 1e-6)
    runs, used, taken = [], sorted(set(range(len(struck))) - set(spare)), set()
    for j in spare:
        if runs and not any(runs[-1][-1] < u < j for u in used):
            runs[-1].append(j)
        else:
            runs.append([j])
    count = 0
    for run in runs:
        again = chords_in(run, lambda j: struck[j]["on"], lambda j: struck[j]["key"], 0.08)
        if len(again) >= 2 and any(written[i : i + len(again)] == again for i in range(len(written))):
            count += 1
            taken |= set(run)
    return count, taken


def judged(notes, struck, found, bpm, length, bar):
    """What a good run is judged by, from the key presses themselves."""
    spare = [j for j in range(len(struck)) if j not in found.values()]
    back, again = goings_back(notes, struck, spare)
    spare = [j for j in spare if j not in again]
    at = {}
    for i, j in found.items():
        at.setdefault(notes[i]["start"], []).append(struck[j]["on"])
    beats = sorted(at)
    times = [float(np.mean(at[b])) for b in beats]
    # A strange key close to where a note is missing was struck in its place, and counts once.
    for i, n in enumerate(notes):
        due = np.interp(n["start"], beats, times)
        near = [j for j in spare if i not in found and abs(struck[j]["on"] - due) < 60 / bpm and abs(struck[j]["key"] - n["key"]) <= 7]
        if near:
            spare.remove(min(near, key=lambda j: abs(struck[j]["on"] - due)))

    steps = [(a, b, tb - ta) for a, b, ta, tb in zip(beats, beats[1:], times, times[1:])]
    pace = typical([s for *_, s in steps], [b - a for a, b, _ in steps])
    stops = [b for a, b, s in steps if s > (b - a) * pace + 0.8 * pace + 0.35]
    steps = [(a, b, s) for a, b, s in steps if b not in stops]
    pace = typical([s for *_, s in steps], [b - a for a, b, _ in steps])
    out, lengths = [], {}
    for i, (a, b, s) in enumerate(steps):
        near = [(d - c, u) for j, (c, d, u) in enumerate(steps) if j != i and abs((c + d) / 2 - (a + b) / 2) <= 8]
        here = float(np.clip(typical([u for _, u in near], [w for w, _ in near]), pace / 1.25, pace * 1.25))
        over = s / here - (b - a)
        off = 0 if abs(over) <= max(0.12 / here, min(0.3 * (b - a), 0.7)) else int(np.sign(over))
        slowing = off > 0 and b > length - bar + 1e-6
        if off and not slowing:
            out.append((a, b, off))
        ends = [n["start"] + n["beats"] for n in notes if n["start"] == a]
        if any(abs(e - b) < 1e-6 for e in ends) or all(e < b for e in ends):
            lengths.setdefault((b - a, any(abs(e - b) < 1e-6 for e in ends)), []).append((off, s / here / (b - a)))
    misread = None
    for (beat, _), all_ in lengths.items():
        way = 1 if np.median([r for _, r in all_]) > 1 else -1
        same = sum(o == way for o, _ in all_)
        if same >= 2 and same >= 2 / 3 * len(all_) and (way < 0 or np.median([r for _, r in all_]) >= 1.4):
            misread = (beat, way)

    louder, joined = [], []
    for hand in "RL":
        mine = [(n, struck[found[i]]) for i, n in enumerate(notes) if n["hand"] == hand and i in found]
        parts = []
        for n, k in mine:
            if n["loud"] is not None and (not parts or parts[-1][0] != n["loud"]):
                parts.append((n["loud"], []))
            if n["loud"] is not None:
                parts[-1][1].append(k["hard"])
        for (la, a), (lb, b) in zip(parts, parts[1:]):
            louder.append((np.mean(b) - np.mean(a)) * np.sign(lb - la) >= 0.05 * 127)
        for (n, k), (m, l) in zip(mine, mine[1:]):
            if n["slur"] is not None and n["slur"] == m["slur"] and n["start"] != m["start"]:
                joined.append(k["off"] >= l["on"] - 0.04)
    marks = louder + joined
    return dict(
        notes=len(found) / (len(notes) + len(spare) / 2),
        off=len(out),
        steps=len(steps),
        misread=misread,
        tempo=60 / pace,
        stops=stops,
        back=back,
        dynamics=(sum(louder), len(louder)),
        marks=sum(marks) / len(marks) if marks else None,
    )


def heard(r):
    """The same, as Keyfall read it from the sound."""
    touch = [t for t in r["touch"].values() if t]
    rhythm = r.get("rhythm") or dict(right=0, total=0, off=[])
    m = rhythm.get("misread")
    dynamics = r["touch"].get("dynamics") or dict(right=0, total=0)
    return dict(
        notes=r["accuracy"],
        off=rhythm["total"] - rhythm["right"],
        steps=rhythm["total"],
        misread=(m["beats"], 1 if m["long"] else -1) if m else None,
        tempo=r["bpm"],
        stops=[s["beat"] for s in r["stops"]],
        back=len(r["restarts"]),
        dynamics=(dynamics["right"], dynamics["total"]),
        marks=sum(t["right"] for t in touch) / sum(t["total"] for t in touch) if touch else None,
    )


def needs(j, bpm, sort):
    """Which of a good run's requirements were met."""
    return {
        "90% of the notes": j["notes"] >= GOOD["notes"],
        "90% in time": j["off"] <= max(1, int((1 - GOOD["in_time"]) * j["steps"] + 1e-9)),
        "no length misread": not j["misread"],
        "one stop or going back": len(j["stops"]) + j["back"] <= (1 if sort == "piece" else 0),
        "85% of the tempo": j["tempo"] >= GOOD["tempo"] * bpm,
        "60% of the marks": j["marks"] is None or j["marks"] >= GOOD["marks"],
    }


# Intervals -----------------------------------------------------------------------------------


def share(some, all_):
    """A share over all takes and its 95% interval: exact, and wider the more a take's notes go wrong together (Korn and Graubard, 1998)."""
    some, all_ = np.array(some, float), np.array(all_, float)
    n, k = all_.sum(), len(all_)
    p = some.sum() / n
    spread = k / (k - 1) * ((some - p * all_) ** 2).sum() / n**2 if k > 1 else 0
    size = min(n, (p * (1 - p) / spread if spread else n) * (student.ppf(0.975, n - 1) / student.ppf(0.975, max(1, k - 1))) ** 2)
    x = p * size
    return p, beta.ppf(0.025, x, size - x + 1) if x else 0.0, beta.ppf(0.975, x + 1, size - x) if x < size else 1.0


def verdict(name, p, low, high):
    mark, limit = MARKS[name]
    if mark < limit:
        p, low, high, mark, limit = 1 - p, 1 - high, 1 - low, 1 - mark, 1 - limit
    return "passes" if p >= mark and low >= limit else "fails" if high < mark else "not enough evidence"


# Putting it together --------------------------------------------------------------------------


def at_place(piece, notes, hand, bar, beat):
    return next(i for i, n in enumerate(notes) if n["hand"] == hand and bar_of(piece, n["start"]) == (bar, beat))


def shows(plan, piece, notes, j, wrong, bpm):
    """Whether a planned mistake is in a reading, or in the MIDI."""
    what, *place = plan[1:]
    if what in ("wrong note", "missed note"):
        return at_place(piece, notes, *place) in wrong
    if what == "stop":
        return any(abs(b - notes[at_place(piece, notes, *place)]["start"]) <= 1 for b in j["stops"])
    if what == "misread rhythm":
        return j["misread"] == (2, -1)
    if what == "dynamics ignored":
        return j["dynamics"][0] < GOOD["marks"] * j["dynamics"][1]
    return j["tempo"] < GOOD["tempo"] * bpm


def main(folder):
    midis = [(p, pressed(p)) for p in sorted(folder.glob("*.mid*"))]
    counts = {name: [] for name in MARKS}
    faults, whole, same, named, errors, last = [], [], [], [], [], -1.0
    changed = folder / "changed.json"
    changed = {t["file"]: t for t in json.loads(changed.read_text())} if changed.exists() else {}
    print("take  piece                    planned           MIDI at   surety  clocks part  outside  notes heard / struck  good run: Keyfall, MIDI")
    for k, path in enumerate(sorted(folder.glob("*.wav"), key=lambda p: saved(p)[2]["id"])):
        x, rate, take = saved(path)
        piece, r, bpm = take["def"], take["reading"], take["bpm"]
        notes = page(piece)
        plan = PLAN[k] if k < len(PLAN) else (take["activity"], "well")
        if k in INSTEAD and take["activity"] == INSTEAD[k][0]:
            plan = INSTEAD[k]
        if plan[0] != take["activity"]:
            sys.exit(f"{path.name}: take {k + 1} should be {plan[0]}")
        (start, sure, part), struck = max(((fit(x, rate, m), m) for _, m in midis), key=lambda f: f[0][1])
        seconds = len(x) / rate
        struck = struck[(struck["on"] > start - 1) & (struck["on"] < start + seconds + 1)].copy()
        struck["on"] -= start
        struck["off"] -= start
        outside = int(((struck["on"] < 0) | (struck["on"] > seconds)).sum())
        whole.append(not outside and part <= MOVED)
        if not whole[-1]:
            faults.append(f"take {k + 1}: {outside} keys outside the recording, clocks {part * 1000:.0f} ms apart")
        if start < last:
            faults.append(f"take {k + 1} was found before take {k} in the MIDI")
        last = start
        found = match(notes, struck, bpm)

        # Every key Keyfall names, against every key struck. A pass it heard but took a better one for isn't in its reading.
        claims = [(n["at"], n.get("played", notes[n["id"]]["key"])) for n in r["notes"] if n["verdict"] in ("right", "wrong")]
        claims += [(e["at"], e["midi"]) for e in r["extra"]]
        own = {n["at"] for n in r["notes"] if "at" in n}
        passes = [c["at"] for c in r["chords"] if c["at"] not in own]
        keys = [i for i, s in enumerate(struck) if not any(abs(s["on"] - t) <= NEAR for t in passes)]
        hz = lambda ks: 440 * 2 ** ((np.array(ks, float) - 69) / 12)
        pairs = mir_eval.transcription.match_notes(
            np.array([(struck[i]["on"], struck[i]["off"]) for i in keys]) + 1,
            hz([struck[i]["key"] for i in keys]),
            np.array([(t, t + 0.1) for t, _ in claims]) + 1,
            hz([m for _, m in claims]),
            onset_tolerance=NEAR,
            offset_ratio=None,
        )
        counts["keys named that were struck"].append((len(pairs), len(claims)))
        counts["keys struck that were named"].append((len(pairs), len(keys)))
        both = [n for n in r["notes"] if n["verdict"] == "right" and n["id"] in found]
        errors += [abs(n["at"] - struck[found[n["id"]]]["on"]) for n in both]
        placed = [n for n in both if abs(n["at"] - struck[found[n["id"]]]["on"]) <= NEAR]
        counts["notes put in their place"].append((len(placed), len(both)))

        # Pages with one note changed, wherever the key now written wasn't struck.
        if path.name in changed:
            beats = sorted({notes[i]["start"] for i in found})
            due = [np.mean([struck[j]["on"] for i, j in found.items() if notes[i]["start"] == b]) for b in beats]
            cases = [
                c
                for c in changed[path.name]["cases"]
                if not any(s["key"] == c["midi"] and abs(s["on"] - np.interp(c["beat"], beats, due)) < 0.35 for s in struck)
            ]
            for kind, name in (("wrong", "wrong keys let through"), ("missing", "missing notes let through")):
                slipped = [c["verdict"] in ("right", "unsure") for c in cases if c["kind"] == kind]
                counts[name].append((sum(slipped), len(slipped)))
            if not changed[path.name]["same"]:
                faults.append(f"take {k + 1} is read otherwise on this computer than on the phone")

        truth = judged(notes, struck, found, bpm, max(n["start"] + n["beats"] for n in notes), 4 * piece["time"][0] / piece["time"][1])
        said = heard(r)
        met, real = needs(said, bpm, take["sort"]), needs(truth, bpm, take["sort"])
        if all(met.values()) != take["run"]["good"]:
            print(f"      Keyfall's own verdict is {take['run']['good']}, by its reading {met}")
        same.append(met == real)
        where = lambda i: "bar {} beat {:g}".format(*bar_of(piece, notes[i]["start"])) + f" {notes[i]['hand']} {NAMES[notes[i]['key'] % 12]}"
        for n in r["notes"]:
            if (n["verdict"] == "right") != (n["id"] in found):
                faults.append(f"take {k + 1}, {where(n['id'])}, {n.get('at', 0):.2f} s: {'struck' if n['id'] in found else 'not struck'}, read as {n['verdict']}")
        for n in both:
            if n not in placed:
                faults.append(f"take {k + 1}, {where(n['id'])}: struck at {struck[found[n['id']]]['on']:.2f} s, put at {n['at']:.2f} s")
        for i in set(range(len(claims))) - {b for _, b in pairs}:
            faults.append(f"take {k + 1}, {claims[i][0]:.2f} s: named {NAMES[claims[i][1] % 12]}{claims[i][1] // 12 - 1}, which wasn't struck then")
        for i in set(range(len(keys))) - {a for a, _ in pairs}:
            s = struck[keys[i]]
            faults.append(f"take {k + 1}, {s['on']:.2f} s: {NAMES[s['key'] % 12]}{s['key'] // 12 - 1} was struck and not named")
        for need in met:
            if met[need] != real[need]:
                faults.append(f"take {k + 1}: {need} {'met' if met[need] else 'not met'}, by the MIDI {'met' if real[need] else 'not met'}\n    read {said}\n    MIDI {truth}")
        if plan[1] != "well":
            slips = {n["id"] for n in r["notes"] if n["verdict"] in ("wrong", "missed")}
            made = shows(plan, piece, notes, truth, set(range(len(notes))) - set(found), bpm)
            named.append(shows(plan, piece, notes, said, slips, bpm) if made else None)
            if not made:
                print(f"      the MIDI doesn't show the {plan[1]}: play that one again")
            elif not named[-1]:
                faults.append(f"take {k + 1}: the {plan[1]} isn't in the report")
        print(
            f"{k + 1:4}  {take['activity']:24} {plan[1]:17} {start:7.2f}  {sure:6.2f}  {part * 1000:8.0f} ms  {outside:7}  "
            f"{len(pairs):11} / {len(keys):<7} {'yes' if all(met.values()) else 'no':>12}, {'yes' if all(real.values()) else 'no'}"
        )

    print()
    for name, all_ in counts.items():
        if not all_:
            continue
        p, low, high = share([a for a, _ in all_], [b for _, b in all_])
        print(f"{name:36} {sum(a for a, _ in all_):4} of {sum(b for _, b in all_):<4} {p:6.1%}  ({low:.1%} to {high:.1%})  mark {MARKS[name][0]:.0%}, limit {MARKS[name][1]:.0%}: {verdict(name, p, low, high)}")
    for name, all_ in (("recordings whole and in step", whole), ("takes judged as by the MIDI", same), ("planned mistakes in the report", [n for n in named if n is not None])):
        if all_:
            p, low, high = share(all_, [1] * len(all_))
            print(f"{name:36} {sum(all_):4} of {len(all_):<4} {p:6.1%}  ({low:.1%} to {high:.1%})  none may miss: {'passes' if all(all_) else 'fails'}")
    print(f"times read are typically {np.median(errors) * 1000:.0f} ms from the key going down, 95% within {np.percentile(errors, 95) * 1000:.0f} ms")
    print(f"\n{len(faults)} faults")
    for f in faults:
        print(f"  {f}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
