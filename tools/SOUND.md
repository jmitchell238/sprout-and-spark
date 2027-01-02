# Sound and music (ElevenLabs)

Sound effects are recorded with ElevenLabs. The prompts live in `data/sounds.json`
(id, prompt, duration, per-clip `gain`). When a clip exists the game plays it; otherwise the built-in synth cue or tune plays.

The key is never stored in the repo. It lives only in your environment (Windows user variable `ELEVENLABS_API_KEY`).
The key needs the **sound_generation** and **music_generation** permissions (an API key with only text-to-speech gets HTTP 401 `missing_permissions`).

## Run

    node tools/make-sound.mjs --dry              # list every clip; sends nothing, needs no key
    node tools/make-sound.mjs                    # make every clip that is missing (re-runs are cheap)
    node tools/make-sound.mjs --force            # redo every clip
    node tools/make-sound.mjs --only merge       # redo one id

From git bash, load the user variable through PowerShell:

    powershell -NoProfile -Command "$env:ELEVENLABS_API_KEY=[Environment]::GetEnvironmentVariable('ELEVENLABS_API_KEY','User'); node tools/make-sound.mjs"

Clips go to `public/audio/sfx/<id>.mp3`; `public/audio/manifest.json` lists the ones that exist.
Commit the mp3 files and the manifest. The PWA caches the effects, so they work offline.

## Playing

- A sound with `variants` picks one of its takes each time, never the same one twice running; `rate` brings a take to the others' pitch.
- merge and mix: playback speed 1.0 (level 1) to 1.6 (level 10). shoot: bent per element. megaRoar: deeper with each Mega level.
- `gain` in `data/sounds.json` sets each take's level; rerun `node tools/make-sound.mjs` to rewrite the manifest (no key needed when nothing is missing).

## Music

Songs are not made here. `data/music.json` says which song plays in which world; `data/tracks.json` (written by
`games-refresh/tools/get_music.py`) and the `more` list hold the credits. `src/audio/jukebox.ts` plays them: shuffled,
with a quiet gap, fetched after the first tap into their own cache so they work offline.
