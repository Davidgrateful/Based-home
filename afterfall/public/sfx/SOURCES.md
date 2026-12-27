# World sounds: sources

Every recording here is CC0 (public domain), from OpenGameArt. Each was cut, mixed down to mono
and level-matched for the game (`tools` notes in the commit that added them).

| File | From | Page | Licence |
|---|---|---|---|
| wind.mp3 | "Mild wind background noise", 2–32 s | https://opengameart.org/content/mild-wind-background-noise | CC0 |
| trees.mp3 | "Park ambiences" (wind), 100–135 s | https://opengameart.org/content/park-ambiences | CC0 |
| birds.mp3 | "Park ambiences" (birds), 20–50 s | https://opengameart.org/content/park-ambiences | CC0 |
| crickets.mp3 | "Crickets ambient noise (loopable)" | https://opengameart.org/content/crickets-ambient-noise-loopable | CC0 |
| rain.mp3 | "Rain, long thunder", 0.5–21 s (before the thunder) | https://opengameart.org/content/rain-long-thunder | CC0 |
| crow1.mp3 | "Crow caw" | https://opengameart.org/content/crow-caw | CC0 |
| crow2.mp3, crow3.mp3, flock.mp3 | "Crows singing", cut into calls | https://opengameart.org/content/crows-singing | CC0 |
| dog1–4.mp3 | "Dog barking (mono)", one bark each | https://opengameart.org/content/dog-barking-mono | CC0 (dual CC0 / OGA-BY 3.0) |
| creak1–3.mp3 | "Tree creaking" | https://opengameart.org/content/tree-creaking | CC0 |

Measured loudness (ffmpeg ebur128) is in `BEDS` in src/audio.ts, which sets each one's place in the mix.
