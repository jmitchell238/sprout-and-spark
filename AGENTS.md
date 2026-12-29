# AGENTS.md - read this first, every session

You are helping James build **Sprout & Spark**, a free, kid-friendly merge game that runs in the browser on an iPad. James's son Anakin (age 5, cannot read well) and his daughter Tenley will play it. James is a software engineer and a pastor; keep everything clean and family-friendly.

You do not know this game yet. This file explains it. Read the docs below before you write any code.

## 1. Read these, in this order

1. `docs/superpowers/specs/2026-12-19-sprout-and-spark-design.md` - the approved design. **Source of truth for what the game is and why.**
2. `docs/GAME_SPEC.md` - the rules with the starter numbers (all marked "starter - James to approve").
3. `docs/ARCHITECTURE.md` - how the code is organized and what goes where.
4. `docs/WHERE_WE_ARE.md` - what is built right now.
5. `docs/ARCADE_HUB.md` - how it plugs into James's Arcade Hub.

Adding a new world (map)? Follow `docs/ADDING_A_WORLD.md`.

Then run `bd ready` and `bd show <id>`. The beads under the epic "Sprout & Spark v1" are the build plan.

## 2. The game, in plain words

This is a **merge game**. The main screen is a grid (it starts 4 wide by 3 tall and grows as the player climbs levels). Little creatures sit in the cells. There are four **elements**: Fire (the first one is Spark), Water, Earth (the first one is Sprout), and Air. Each element has creatures from level 1 up to level 10, and every level is a new, bigger, fancier creature.

- **Tap to merge.** The player taps a creature. If an identical one (same element, same level) is on the board, it hops over and the two become one creature one level higher. That is the heart of the game. It must feel fast and good. Matches glow softly. Dragging one onto another also works.
- **No automatic chains.** A merge joins only the two creatures the child chose. If the new creature has a match, it glows and waits for a tap (James decided this 2026-12-19).
- **Mixes.** Two different elements at the same level can mix into a **hybrid** (Steam, Lava, Lightning, Mud, Rain Cloud, Dust Bunny). Hybrids go in the collection book.
- **Eggs.** One big egg button hatches ONE creature into the first empty cell per tap (James, 2026-12-20). There are no coins; the button refills by itself. An egg hatches at (the player's best level of that element minus 2), never below 1. About 1 egg in 5 is **lucky** and hatches one level higher, with gold sparkle. This is what removes the grind: new creatures come fast.
- **Power.** Each level is worth double the level below it.
- **Fights.** A big sword picture button sends the team against a small enemy team for a ~10 second automatic battle at fast speed. It can be skipped. Strengths: water beats fire, fire beats earth, earth beats air, air beats water (1.5x damage). Win: stars and map progress. Too weak: a free lucky egg and try again, nothing is lost. Nobody can lose in a punishing way.
- **Map.** Fight levels sit on a world path. A boss every 10 levels. Endless levels after the hand-made ones.
- **Reveal.** The first time a creature is made there is a big reveal moment, and it goes into the **book**.
- **Book.** One page per element showing found creatures; unfound ones are silhouettes (like a sticker book).
- **Daily gift.** One random lucky egg a day. No streak.
- **Players.** Each child has their own save, chosen by tapping a face.

The player's decisions are: which creature to tap, when to press the egg, when to fight. That is the whole game. Anakin loves merging; he hates the grind of building up low creatures to unlock better ones. If reaching the next creature level takes long, that is a bug.

## 3. Hard rules (never break these)

1. **One bead at a time.** Do exactly the bead James names (or the first ready one). When it is done and committed, **stop and report**, then wait for James's review. Never start the next bead or "also quickly add" something from a later one.
2. **Numbers live in `data/*.json`, not in code.** Names of creatures, elements and screens come from the design, the spec and `data/`. Do not invent new creatures, rules or screens. Do not rename things.
3. **Original names and art only.** This game is inspired by a *genre* of merge-and-battle elemental games. Never use the name, characters, creatures, levels, art or sounds of any existing game, and never copy their data. Do not trace or imitate. Do not name any existing game in code, data, comments, filenames, UI text or commit messages. Also never use these banned words anywhere in code or data: bloon, moab, ninja kiwi, monkey (they belong to another of James's games). `tests/data.test.ts` checks the data.
4. **The game logic is pure TypeScript.** Everything in `src/sim` must work in plain Node. It may not import Phaser or touch the DOM, and may not use `Date`, `performance.now`, `Math.random`, `window`, `document` or `localStorage`. Randomness comes in as a seeded `rng` argument. `tests/purity.test.ts` enforces this. Phaser code lives only in `src/render` and `src/main.ts`. Rendering reads sim state; input goes into the sim only as function calls that return a new state plus events.
5. **Tech stack is fixed:** Phaser 4 + TypeScript (strict) + Vite + Vitest, as an installable PWA. Small tools already in `package.json` (zod, idb-keyval, vite-plugin-pwa) are fine. Ask before adding anything else.
6. **The target is iPad Safari**, installed as a PWA, landscape. Think about touch (no hover, no keyboard, no right-click), memory (keep textures small) and 60 fps. Do not use browser features Safari lacks.
7. **Kid rules (age 5).** No ads. No in-app purchases. No accounts or sign-in. No analytics or trackers. No chat. No external links except the Home button to the Arcade Hub. No scary things. **No streaks, no timers that pressure the player, no loot-box or gambling feel, no currency to save up.** Touch targets are at least **110 x 110 world units**. The game must be playable **with no reading**: pictures, sounds and numbers only.
8. **Balance is James's call.** Do not change `data/` numbers or the docs to make a test pass. If a number looks wrong, or a test cannot pass with the data as it is, stop and tell James what you found. Every number in the docs is a starter until James approves it.
9. **Ask, don't guess.** If the spec is silent or unclear, or two docs disagree, stop and ask James a specific question with your suggested answer. Do not invent a rule and keep going.
10. **Stay inside the bead's scope.** If you need to touch something else, say why in your report. No drive-by refactors.
11. **Commit messages have no co-author lines.** Format: `0.1.004: short plain summary`.
12. **Bump `GAME_VERSION` in `public/js/config.js` (format X.Y.ZZZ) on every commit you push.** The commit message starts with the new version.
13. **One dev server at a time.** Before `npm run dev`, check nothing is already serving this game (and stop yours when you are done). It runs at http://localhost:5173/sprout-and-spark/.

## 3b. Never break old saves

Never break old saves: when the save shape changes, add a new frozen fixture to `tests/fixtures/saves`; the old fixtures must keep loading unchanged. Never delete a fixture. (`tests/save-compat.test.ts` checks every fixture.)

## 4. Environment

- James's PC runs **Windows**. Use PowerShell (or git bash). Paths use `\` in the shell but `/` in code and config.
- Node: an LTS version. Package manager: **npm**. Do not switch to pnpm or yarn.
- **Remote:** `origin` is `git@github.com:jmitchell238/sprout-and-spark.git` (public). Pages (GitHub Actions, `.github/workflows/deploy.yml`) serves https://jmitchell238.github.io/sprout-and-spark/. After each finished bead: bump GAME_VERSION, commit (no co-author lines), `git push origin main`, watch the deploy, check the live `js/config.js`. Never force-push or add another remote.
- Windows line endings: `.gitattributes` is already set. Do not "fix" line endings across the repo.
- Commit only files you meant to change (`git add <paths>`). Never commit `node_modules`, `dist` or secrets. Commit `.beads/issues.jsonl` with the bead; do not commit `.beads/embeddeddolt/`.

## 5. Definition of done (every bead)

1. The bead's **acceptance criteria** all pass.
2. `npm test` passes (including new tests for what you changed; sim code needs thorough unit tests).
3. `npm run typecheck` passes (no `any` unless justified in a comment).
4. `npm run build` passes.
5. It **runs in the browser** (`npm run dev`): load the page, exercise what you changed, confirm no console errors. Stop the dev server after.
6. `GAME_VERSION` bumped if you pushed; the bead is closed (`bd close <id> --reason "..."`); everything is committed.
7. You wrote a short report to James (below) and stopped.

If you cannot meet one of these, do not mark the bead done. Say exactly which check failed and why.

## 6. What to report after each bead

- Which bead, and the commit hash.
- Which acceptance criteria passed, and the test counts.
- Anything that surprised you, anything you were unsure about, and any questions.
- What James should look at (a URL or a screen), if anything.
- "Waiting for your OK before the next bead."

## 7. Where things go

| Thing | Location |
|---|---|
| Game logic (pure) | `src/sim/` |
| Data loading and validation | `src/data/` |
| Phaser scenes, views, UI | `src/render/` |
| Audio, save, platform helpers | `src/audio/`, `src/save/`, `src/platform/` |
| Tests | `tests/` |
| Game data (JSON) | `data/` |
| Source art (not shipped) | `art/` |
| Shipped art and audio | `public/assets/` |
| Dev scripts | `tools/` |

Leafguard (`C:\Users\jmitc\workspace\Games\leafguard`) is the sibling game this one follows. Its saves, log, grown-up tools, debug menu and PWA setup are ported, not reinvented; the beads say which files.

## 8. Issue tracking

Beads are set up with prefix `ss`. `bd ready` shows the next bead. When you start one, `bd update <id> --status in_progress`; when you commit it, `bd close <id> --reason "..."`. Do not create a markdown TODO list. `docs/WHERE_WE_ARE.md` is a map of what exists, not a checklist.

## 9. If you are stuck

Stop. Write what you tried, what you expected, and what happened. Ask James. A good question is better than a guess that has to be undone.

---

# Agent Instructions

This project uses **bd** (beads) for issue tracking. Run `bd prime` for full workflow context.

> **Architecture in one line:** Issues live in a local Dolt database
> (`.beads/dolt/`); cross-machine sync uses `bd dolt push/pull` (a
> git-compatible protocol), stored under `refs/dolt/data` on your git
> remote — separate from `refs/heads/*` where your code lives.
> `.beads/issues.jsonl` is a passive export, not the wire protocol.
>
> See [sync-concepts](https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md)
> for the one-screen overview and anti-patterns (don't treat JSONL as the
> source of truth; don't `bd import` during normal operation; don't
> reach for third-party Dolt hosting before trying the default).

## Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work atomically
bd close <id>         # Complete work
bd dolt push          # Push beads data to remote
```

## Non-Interactive Shell Commands

**ALWAYS use non-interactive flags** with file operations to avoid hanging on confirmation prompts.

Shell commands like `cp`, `mv`, and `rm` may be aliased to include `-i` (interactive) mode on some systems, causing the agent to hang indefinitely waiting for y/n input.

**Use these forms instead:**
```bash
# Force overwrite without prompting
cp -f source dest           # NOT: cp source dest
mv -f source dest           # NOT: mv source dest
rm -f file                  # NOT: rm file

# For recursive operations
rm -rf directory            # NOT: rm -r directory
cp -rf source dest          # NOT: cp -r source dest
```

**Other commands that may prompt:**
- `scp` - use `-o BatchMode=yes` for non-interactive
- `ssh` - use `-o BatchMode=yes` to fail instead of prompting
- `apt-get` - use `-y` flag
- `brew` - use `HOMEBREW_NO_AUTO_UPDATE=1` env var

<!-- BEGIN BEADS INTEGRATION v:1 profile:minimal hash:1105d646 -->
## Beads Issue Tracker

This project uses **bd (beads)** for issue tracking. Run `bd prime` to see full workflow context and commands.

### Quick Reference

```bash
bd ready              # Find available work
bd show <id>          # View issue details
bd update <id> --claim  # Claim work
bd close <id>         # Complete work
```

### Rules

- Use `bd` for ALL task tracking — do NOT use TodoWrite, TaskCreate, or markdown TODO lists
- Run `bd prime` for detailed command reference and session close protocol
- Use `bd remember` for persistent knowledge — do NOT use MEMORY.md files

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.

## Agent Context Profiles

The managed Beads block is task-tracking guidance, not permission to override repository, user, or orchestrator instructions.

- **Conservative (default)**: Use `bd` for task tracking. Do not run git commits, git pushes, or Dolt remote sync unless explicitly asked. At handoff, report changed files, validation, and suggested next commands.
- **Minimal**: Keep tool instruction files as pointers to `bd prime`; use the same conservative git policy unless active instructions say otherwise.
- **Team-maintainer**: Only when the repository explicitly opts in, agents may close beads, run quality gates, commit, and push as part of session close. A current "do not commit" or "do not push" instruction still wins.

## Session Completion

This protocol applies when ending a Beads implementation workflow. It is subordinate to explicit user, repository, and orchestrator instructions.

1. **File issues for remaining work** - Create beads for anything that needs follow-up
2. **Run quality gates** (if code changed) - Tests, linters, builds
3. **Update issue status** - Close finished work, update in-progress items
4. **Handle git/sync by active profile**:
   ```bash
   # Conservative/minimal/default: report status and proposed commands; wait for approval.
   git status

   # Team-maintainer opt-in only, unless current instructions forbid it:
   git pull --rebase
   git push
   git status
   ```
5. **Hand off** - Summarize changes, validation, issue status, and any blocked sync/commit/push step

**Critical rules:**
- Explicit user or orchestrator instructions override this Beads block.
- Do not commit or push without clear authority from the active profile or the current user request.
- If a required sync or push is blocked, stop and report the exact command and error.
<!-- END BEADS INTEGRATION -->

<!-- BEGIN BEADS CODEX SETUP: generated by bd setup codex -->
## Beads Issue Tracker

Use Beads (`bd`) for durable task tracking in repositories that include it. Use the `beads` skill at `.agents/skills/beads/SKILL.md` (project install) or `~/.agents/skills/beads/SKILL.md` (global install) for Beads workflow guidance, then use the `bd` CLI for issue operations.

### Quick Reference

```bash
bd ready                # Find available work
bd show <id>            # View issue details
bd update <id> --claim  # Claim work
bd close <id>           # Complete work
bd prime                # Refresh Beads context
```

### Rules

- Use `bd` for all task tracking; do not create markdown TODO lists.
- Run `bd prime` when Beads context is missing or stale. Codex 0.129.0+ can load Beads context automatically through native hooks; use `/hooks` to inspect or toggle them.
- Keep persistent project memory in Beads via `bd remember`; do not create ad hoc memory files.

**Architecture in one line:** issues live in a local Dolt DB; sync uses `refs/dolt/data` on your git remote; `.beads/issues.jsonl` is a passive export. See https://github.com/gastownhall/beads/blob/main/docs/core-concepts/sync-concepts.md for details and anti-patterns.
<!-- END BEADS CODEX SETUP -->
