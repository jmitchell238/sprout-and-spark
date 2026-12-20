# Sound and music (ElevenLabs)

Sound effects (16 cues) and two music loops are recorded with ElevenLabs. The prompts live in `data/sounds.json`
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

Clips go to `public/audio/sfx/<id>.mp3` and `public/audio/music/<id>.mp3`; `public/audio/manifest.json` lists the ones that exist.
Commit the mp3 files and the manifest. The PWA caches `*.mp3`, so sound works offline.

## Playing

- merge and mix: one clip each, playback speed 1.0 (level 1) to 1.6 (level 10).
- shoot: one clip, speed bent per element (water 0.85, earth 0.7, air 1.25).
- music loops with `AudioBufferSourceNode.loop = true`; a track change crossfades. If a loop is not seamless, regenerate it with `--only meadow --force`.
- Tune loudness with `gain` in `data/sounds.json`, then rerun (the manifest is rewritten; no regeneration needed for gain only: run with `--dry`-free `--only` skipped means existing files are kept).
