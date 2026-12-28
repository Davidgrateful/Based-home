"""Record every line in tools/voice/lines.json with Kokoro (local neural TTS),
treat each by who is speaking and how (radio, black-box tape, the Choir...),
and pack the results for the game:

    public/voice/<pack>.mp3      concatenated MP3 clips (one stream per pack)
    public/voice/manifest.json   key -> [pack, offset, bytes, ms] (+ "#b" keys:
                                 the player's lines in the second voice)

    pip install kokoro-onnx soundfile
    KOKORO=/path/to/dir-with-kokoro-v1.0.onnx-and-voices-v1.0.bin python3 tools/voice/render.py

Re-running only renders lines whose text or treatment changed (cache by hash).

ENGINE=chatterbox records every line with Chatterbox (Resemble AI, MIT) instead:
each character keeps the timbre of their Kokoro voice (a synthetic reference
read from refs/, so no real person is cloned) but the delivery is acted, with
an intensity per character and line. Every take is transcribed back with
faster-whisper and checked against the script; a take that drops or invents
words, or runs long, is recorded again (up to 4 tries, best kept). The result
of every line goes in chatterbox-report.json and RECORDING.md.

    pip install chatterbox-tts faster-whisper

Recorded voices: put actors' takes in tools/voice/recorded/ named by the line
IDs in cast.json (the voice script's IDs), e.g. WAKE-02.wav; the player's lines
come in two voices, WAKE-01-A.wav and WAKE-01-B.wav. A recorded take replaces
the TTS for that line and gets the same treatment (radio, tape, echo...); any
line without one keeps its TTS voice.
"""
import hashlib, json, os, subprocess, sys, tempfile, time

import soundfile as sf
from kokoro_onnx import Kokoro

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "../.."))
KDIR = os.environ.get("KOKORO", HERE)
CACHE = os.path.join(KDIR, "cache")
OUT = os.environ.get("VOICE_OUT", os.path.join(ROOT, "public", "voice"))
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)

k = Kokoro(os.path.join(KDIR, "kokoro-v1.0.onnx"), os.path.join(KDIR, "voices-v1.0.bin"))
ENGINE = os.environ.get("ENGINE", "kokoro")

# ---------------------------------------------------------------- treatments
def pitch(f):  # shift pitch by factor f, keep the length
    return f"asetrate=24000*{f},aresample=24000,atempo={1 / f:.4f}"

ROOM = "aecho=0.8:0.35:18|31:0.18|0.1"
FX = {
    "dry": "highpass=f=70",
    "cabin": f"highpass=f=90,{ROOM}",
    "radio": "highpass=f=320,lowpass=f=3300,acompressor=threshold=0.12:ratio=5:attack=4:release=60,volume=1.6",
    "tape": "highpass=f=220,lowpass=f=3800,vibrato=f=0.7:d=0.025,aecho=0.8:0.3:40:0.15,acompressor=threshold=0.15:ratio=4,volume=1.4",
    "hollow": f"{pitch(0.8)},aecho=0.8:0.7:60|130:0.4|0.25,acrusher=bits=11:mix=0.25,lowpass=f=5200",
    "whisper": f"{pitch(0.94)},aecho=0.8:0.8:90|220:0.45|0.3,highpass=f=200",
    "warden": f"{pitch(0.74)},lowpass=f=5000,aecho=0.8:0.85:110|240:0.5|0.3,volume=1.3",
    "teo": f"{pitch(0.9)},highpass=f=80,{ROOM}",
    "soft": "highpass=f=90,volume=0.75",
    "choir": "highpass=f=140,aecho=0.8:0.88:170|390|720:0.42|0.3|0.2",
}

ECHO_VOICES = ["af_bella", "am_adam", "bf_isabella", "am_eric", "af_kore", "bm_daniel", "af_river", "am_liam", "bf_alice", "am_echo", "af_aoede"]
YOU_VOICES = {"a": "am_michael", "b": "af_sarah"}


def cast(l, alt="a"):
    """-> (list of (voice, speed, pitch factor)), fx key"""
    i, name, radio = l["id"], l["name"], l["radio"]
    if i == "RHEA":
        if name == "From the trees":
            return [("af_heart", 0.9, 1)], "whisper"
        return [("af_heart", 1.03, 1)], "radio" if radio else "cabin"
    if i == "YOU":
        v = YOU_VOICES[alt]
        if name == "The patient":
            return [(v, 0.8, 1)], "soft"
        if name.startswith("Patient"):
            return [(v, 0.98, 1)], "tape"
        return [(v, 1.0, 1)], "dry"
    if i == "PILOT":
        if "recording" in name:
            return [("bm_george", 0.95, 1)], "tape"
        return [("bm_george", 0.98, 1)], "radio" if radio else "cabin"
    if i == "DEZ":
        return [("am_puck", 1.12, 1)], "cabin"
    if i == "HOLLOW":
        if name in ("In the trees", "By the wreck"):
            return [("am_fenrir", 0.78, 1)], "whisper"
        return [("am_onyx", 0.86, 1)], "hollow"
    if i == "WARDEN":
        return [("bm_lewis", 0.84, 1)], "warden"
    if i == "CHOIR":
        return [("af_nicole", 0.85, 1.0), ("bf_emma", 0.85, 0.94), ("am_onyx", 0.85, 1.12)], "choir"
    if i == "ECHO":
        n = sum(map(ord, name))
        return [(ECHO_VOICES[n % len(ECHO_VOICES)], 0.95, 1)], "tape"
    if i == "INES":
        return [("bf_emma", 1.02, 1)], "dry"
    if i == "TRADER":
        return [("am_puck", 1.02, 0.94)], "teo"  # Dez, nine years older
    if i == "TEO":
        return [("bm_fable", 0.88, 1)], "teo"
    raise ValueError(i)


def lang(v):
    return "en-gb" if v[0] == "b" else "en-us"


# ---------------------------------------------------------------- chatterbox
# how hard each character plays it: (exaggeration, cfg weight). Higher
# exaggeration is more emotional; lower cfg is slower and more deliberate.
ACT = {
    "RHEA": (0.6, 0.4), "YOU": (0.6, 0.4), "PILOT": (0.45, 0.5), "DEZ": (0.55, 0.5),
    "HOLLOW": (0.7, 0.3), "WARDEN": (0.85, 0.3), "CHOIR": (0.4, 0.3), "ECHO": (0.5, 0.4),
    "INES": (0.55, 0.45), "TRADER": (0.5, 0.45), "TEO": (0.55, 0.4),
}
REF_TEXT = ("The road goes on past the last houses, and nobody has driven it since that night. "
            "If you listen, the wind carries the sound of the fields. I keep walking, and I keep counting the poles.")
TRIES = 4  # with the cut-to-script and the plans in perform()
report = {}

if ENGINE == "chatterbox":
    import difflib, re
    import librosa, torch
    from chatterbox.tts import ChatterboxTTS
    from faster_whisper import WhisperModel
    cbx = ChatterboxTTS.from_pretrained("cpu")
    asr = WhisperModel("base.en", device="cpu", compute_type="int8")
    REFS = os.path.join(KDIR, "refs")
    os.makedirs(REFS, exist_ok=True)

    def ref(v):
        f = os.path.join(REFS, v + ".wav")
        if not os.path.exists(f):
            a, sr = k.create(REF_TEXT, voice=v, speed=1.0, lang=lang(v))
            sf.write(f, a, sr)
        return f

    ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
    TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()

    def num(n):
        n = int(n)
        if n < 20:
            return ONES[n]
        if n < 100:
            return TENS[n // 10] + ("" if n % 10 == 0 else " " + ONES[n % 10])
        if n < 1000:
            return ONES[n // 100] + " hundred" + ("" if n % 100 == 0 else " " + num(n % 100))
        if n < 1000000:
            return num(n // 1000) + " thousand" + ("" if n % 1000 == 0 else " " + num(n % 1000))
        return " ".join(ONES[int(d)] for d in str(n))

    def words(t):
        t = t.lower().replace("’", "'")
        t = re.sub(r"(?<=\d),(?=\d{3})", "", t)  # 10,001 -> 10001
        t = re.sub(r"\d+", lambda m: " " + num(m.group()) + " ", t)
        # "ten thousand and one" / "10,001": the and is said or not, either way
        return [w for w in re.findall(r"[a-z]+", t.replace("'", "")) if w != "and"]

    def match(want, got):
        """How much of the script was said: by word, or by letters (a name
        the recogniser spells its own way, "Rhea" heard as "Ria")."""
        wr = difflib.SequenceMatcher(None, want, got).ratio()
        cr = difflib.SequenceMatcher(None, "".join(want), "".join(got)).ratio()
        return max(wr, cr)

    def act(l, fx):
        ex, cfg = ACT[l["id"]]
        if fx == "whisper" or l["name"] == "The patient":
            ex = min(ex, 0.35)
        if "!" in l["say"]:
            ex += 0.15
        if "..." in l["say"] or "…" in l["say"]:
            cfg = min(cfg, 0.3)
        return round(min(ex, 1.1), 2), cfg

    def passes(score, want):
        return score >= (0.7 if len(want) <= 2 else 0.85)

    def perform(text, v, ex, cfg):
        """Record one line, checked: -> (samples, sr, score, heard, tries).
        Each take is cut to the script: from just before its first word to
        just after its last, by the recogniser's word timings, so a breath,
        noise or rambling after the line never reaches the game."""
        want = words(text)
        best = None
        # later tries play it straighter: calmer, closer to the text
        plans = [(ex, cfg), (ex, cfg), (round(ex * 0.8, 2), 0.5), (0.5, 0.5)]
        for t, (e, c) in enumerate(plans[:TRIES]):
            torch.manual_seed(1000 + t * 7919)
            a = cbx.generate(text, audio_prompt_path=ref(v), exaggeration=e, cfg_weight=c).squeeze(0).numpy()
            a16 = librosa.resample(a, orig_sr=cbx.sr, target_sr=16000)
            segs = asr.transcribe(a16, beam_size=1, language="en", word_timestamps=True)[0]
            ws = [(w2, wd.start, wd.end) for sg in segs for wd in (sg.words or []) for w2 in words(wd.word)]
            got = [w for w, _, _ in ws]
            blocks = [b for b in difflib.SequenceMatcher(None, want, got).get_matching_blocks() if b.size]
            if blocks:
                i0 = blocks[0].b
                i1 = blocks[-1].b + blocks[-1].size - 1
            else:  # nothing recognisable: keep the start, score it as it is
                i0, i1 = 0, len(ws) - 1
            if ws:
                st = max(0.0, ws[i0][1] - 0.12)
                en = min(len(a) / cbx.sr, ws[i1][2] + 0.3)
                a = a[int(st * cbx.sr):int(en * cbx.sr)]
                got = got[i0:i1 + 1]
            heard = " ".join(got)
            score = match(want, got)
            secs = len(a) / cbx.sr
            # even cut, a few words can't run past ~1 s each plus a breath
            if secs > 1.6 + 0.75 * max(1, len(want)):
                score *= 0.5
            if best is None or score > best[2]:
                best = (a, cbx.sr, score, heard, t + 1)
            if passes(score, want):
                break
        return best


REC = os.path.join(HERE, "recorded")
IDS = {c["key"]: c["id"] for c in json.load(open(os.path.join(HERE, "cast.json")))}


def recorded(l, alt):
    """The actor's take for this line, if there is one."""
    rid = IDS.get(l["key"])
    if not rid:
        return None
    name = f"{rid}-{alt.upper()}" if l["id"] == "YOU" else rid
    for ext in (".wav", ".flac", ".mp3"):
        f = os.path.join(REC, name + ext)
        if os.path.exists(f):
            return f
    return None


def render(l, alt):
    voices, fx = cast(l, alt)
    take = recorded(l, alt)
    if take:
        # an actor's take: same treatment as the TTS line it replaces, minus
        # the Choir's layering (a recorded Choir is layered in the session)
        st = os.stat(take)
        h = hashlib.sha1(json.dumps([take, st.st_size, st.st_mtime, FX[fx]]).encode()).hexdigest()[:16]
        mp3 = os.path.join(CACHE, "rec-" + h + ".mp3")
        if not os.path.exists(mp3):
            chain = f"[0:a]aformat=channel_layouts=mono,aresample=24000,{FX[fx]},apad=pad_dur=0.12,loudnorm=I=-17:TP=-1.5:LRA=9[o]"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", take, "-filter_complex", chain, "-map", "[o]",
                            "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", mp3], check=True)
        ms = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3],
                                  capture_output=True, text=True).stdout) * 1000
        return mp3, round(ms)
    sig = json.dumps([l["say"], voices, FX[fx]] + ([ENGINE, act(l, fx), REF_TEXT, TRIES, "cut-to-script v2"] if ENGINE == "chatterbox" else []))
    h = hashlib.sha1(sig.encode()).hexdigest()[:16]
    mp3 = os.path.join(CACHE, ("cbx-" if ENGINE == "chatterbox" else "") + h + ".mp3")
    if ENGINE == "chatterbox" and os.path.exists(mp3) and h not in report and os.path.exists(REPORT):
        report.update({k_: v_ for k_, v_ in json.load(open(REPORT)).items() if k_ == h})
    if not os.path.exists(mp3):
        with tempfile.TemporaryDirectory() as tmp:
            parts = []
            for n, (v, speed, p) in enumerate(voices):
                w = os.path.join(tmp, f"{n}.wav")
                if ENGINE == "chatterbox":
                    ex, cfg = act(l, fx)
                    s, sr, score, heard, tries = perform(l["say"], v, ex, cfg)
                    kept = None
                    if not passes(score, words(l["say"])):
                        # no take said the line right: this line keeps its old voice, and the
                        # report names it (better the old voice than a wrong line)
                        s, sr = k.create(l["say"], voice=v, speed=1.0, lang=lang(v))
                        kept = "kokoro"
                    sf.write(w, s, sr)
                    # the Choir records three voices: the line is as good as its weakest
                    if n == 0 or score < report[h]["score"]:
                        report[h] = {"score": round(score, 3), "heard": heard, "tries": tries, "act": [ex, cfg], "voice": v, "kept": kept}
                    if speed != 1:
                        # Chatterbox has no speed control: the character's pace, after the fact
                        w2 = os.path.join(tmp, f"{n}s.wav")
                        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", w, "-af", f"atempo={speed}", w2], check=True)
                        w = w2
                else:
                    s, sr = k.create(l["say"], voice=v, speed=speed, lang=lang(v))
                    sf.write(w, s, sr)
                parts.append((w, p))
            ins = sum((["-i", w] for w, _ in parts), [])
            # trim the silence a take starts and ends with
            TRIM = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse," if ENGINE == "chatterbox" else ""
            if len(parts) == 1:
                chain = f"[0:a]aresample=24000,{TRIM}{FX[fx]},apad=pad_dur=0.12,loudnorm=I=-17:TP=-1.5:LRA=9[o]"
            else:
                # the Choir: the same words in several voices, slightly apart
                pre = ";".join(f"[{n}:a]aresample=24000,{TRIM}{pitch(p)},adelay={n * 35}[v{n}]" for n, (_, p) in enumerate(parts))
                mix = "".join(f"[v{n}]" for n in range(len(parts)))
                chain = f"{pre};{mix}amix=inputs={len(parts)}:normalize=0,{FX[fx]},apad=pad_dur=0.4,loudnorm=I=-18:TP=-1.5:LRA=9[o]"
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *ins, "-filter_complex", chain, "-map", "[o]",
                            "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", mp3], check=True)
    ms = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", mp3],
                              capture_output=True, text=True).stdout) * 1000
    return mp3, round(ms)


REPORT = os.path.join(KDIR, "chatterbox-report.json")
if ENGINE == "chatterbox" and os.path.exists(REPORT):
    report.update(json.load(open(REPORT)))
lines = json.load(open(os.path.join(HERE, "lines.json")))
jobs = [(l, "a") for l in lines] + [(l, "b") for l in lines if l["id"] == "YOU"]
if os.environ.get("ONLY"):  # a few lines by script ID (write them to VOICE_OUT, not the game)
    only = set(os.environ["ONLY"].split(","))
    jobs = [(l, alt) for l, alt in jobs if IDS.get(l["key"]) in only]
if os.environ.get("SAMPLE"):  # one line per character, to audition the cast
    seen, pick = set(), []
    for l, alt in jobs:
        tag = (l["id"], l["name"], l["radio"], alt)
        if tag not in seen:
            seen.add(tag)
            pick.append((l, alt))
    jobs = pick
packs, manifest = {}, {}
t0 = time.time()
done_keys = []
for n, (l, alt) in enumerate(jobs):
    mp3, ms = render(l, alt)
    if ENGINE == "chatterbox":
        json.dump(report, open(REPORT, "w"), indent=0)  # saved as it goes, so a restart keeps it
        done_keys.append((l, alt, os.path.basename(mp3)[4:20]))
    data = open(mp3, "rb").read()
    buf = packs.setdefault(l["pack"], bytearray())
    key = l["key"] + ("#b" if alt == "b" else "")
    manifest[key] = [l["pack"], len(buf), len(data), ms]
    buf.extend(data)
    if ENGINE == "chatterbox" or n % 20 == 0:
        print(f"{n}/{len(jobs)} {time.time() - t0:.0f}s  {l['id']:7s} {l['say'][:60]}", flush=True)

for p, buf in packs.items():
    open(os.path.join(OUT, f"{p}.mp3"), "wb").write(buf)
json.dump(manifest, open(os.path.join(OUT, "manifest.json"), "w"), separators=(",", ":"))
sizes = {p: f"{len(b) / 1e6:.2f} MB" for p, b in packs.items()}
print("done", len(manifest), "clips", sizes, f"{time.time() - t0:.0f}s")

if ENGINE == "chatterbox":
    # the checklist: every line, what was heard, and anything to listen to again
    rows, flagged = [], []
    for l, alt, h in done_keys:
        r = report.get(h, {})
        key = l["key"] + ("#b" if alt == "b" else "")
        ok = passes(r.get("score", 0), words(l["say"])) and not r.get("kept")
        rows.append((IDS.get(l["key"], l["key"]) + ("-B" if alt == "b" else ""), l["id"], r.get("score", 0), r.get("tries", 0), ok))
        if not ok:
            flagged.append(f"| {rows[-1][0]} | {l['id']} | {r.get('score', 0):.2f} | {l['say']} | {r.get('heard', '')} |")
    missing = [l["key"] + ("#b" if alt == "b" else "") for l, alt in jobs if (l["key"] + ("#b" if alt == "b" else "")) not in manifest]
    with open(os.path.join(HERE, "RECORDING.md"), "w") as f:
        f.write("# Voice recording: Chatterbox\n\n")
        f.write(f"{len(rows)} takes ({len(lines)} script lines, the player's lines in both voices). "
                f"{sum(r[4] for r in rows)} passed the read-back check first time or on a retake; "
                f"{len(flagged)} kept their old voice because no take said the line right (listed below). "
                f"Missing from the game: {len(missing)}.\n\n")
        if flagged:
            f.write("## Kept the old voice\n\n| ID | Who | Best match | Script | Best take heard |\n|---|---|---|---|---|\n" + "\n".join(flagged) + "\n\n")
        f.write("## Every take\n\n| ID | Who | Match | Tries |\n|---|---|---|---|\n")
        f.write("\n".join(f"| {a} | {b} | {c:.2f} | {d} |" for a, b, c, d, _ in rows) + "\n")
    print("report: RECORDING.md,", len(flagged), "flagged")
