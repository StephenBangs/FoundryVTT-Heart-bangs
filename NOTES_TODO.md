# NOTES_TODO

Living status file for this fork. **Agents: read this before starting work and update it before finishing**
(see [`AGENTS.md`](./AGENTS.md)).

How to maintain this file:

- Keep **Current focus** pointing at the active issue/branch.
- Check off backlog items as they are done, then move them to the **Completed log** with the date, issue/branch, and a
  one-line summary (newest first).
- Mark how a finding was established: *static* (read the code/v14 source), *verified* (observed in a running
  Foundry 14.371), or *assumed*. Upgrade the label when you confirm it.
- Add newly discovered problems to the backlog instead of fixing them in unrelated changes.

---

## Current focus

**Issue [#1 — Update to v14 Foundry](https://github.com/StephenBangs/FoundryVTT-Heart-bangs/issues/1)** on branch
`1-update-to-v14-foundry`. Target: Foundry VTT **Version 14, Release 14.371 (Stable)**.

Next step: get the system loading in a Foundry 14.371 test world and record the real console errors, starting with
the P0 items below.

## Environment snapshot (2026-12-28)

- Dev shell: WSL2, Ubuntu 24.04. **No Linux Node installed** — `npm` on PATH resolves to the Windows install
  (`/mnt/c/Program Files/nodejs`, Node v23.10.0). Install Linux Node 24 via nvm before building in WSL.
- Build *verified* with a portable Node **24.24.0** / npm 11.21.3: `npm ci`, `npm run build-local`,
  `npm run build-prod`, and `npx eslint src dev-utils` all succeed.
- Foundry desktop app **14.371.0** (bundled Node 24) is installed on the Windows side; its Data folder
  (`%LOCALAPPDATA%\FoundryVTT\Data`) has no systems or worlds yet. `options.json`: port 30000, UPnP on.
- Sibling clone of the original upstream repo exists at `~/FoundryVTT-Heart` (`hitcherland/FoundryVTT-Heart`, `main`).

## Open decisions (need Stephen's input)

1. **Where to host games.** Recommendation: run the **Windows desktop app** for hosting (already on 14.371, UPnP
   enabled, no Node install, no WSL→Windows port forwarding, doesn't stop when WSL idles). Keep **WSL for
   development**, deploying `dist/` into the Windows Data folder with `rsync`. Hosting inside WSL is possible but needs
   Linux Node 24, the Foundry Node.js build, and port forwarding (WSL2 NAT or mirrored networking).
2. **Migration strategy.**
   - (a) Patch this codebase incrementally until it runs cleanly on 14.371 (smallest change; deprecation shims buy
     time until v15/v16), or
   - (b) Port/adopt upstream's `origin/heart-2026` rewrite (DataModels, `documentTypes`, no webpack, targets v13) and
     bring it to v14, or
   - (c) Cherry-pick from community forks `rmgodoy/FoundryVTT-Heart` (claims v14) / `CyricPL/FoundryVTT-Heart` (v13).
   - Suggested: start with (a) to get a playable game quickly, while evaluating (c) for ready-made fixes.
3. **Release/distribution.** Whether to publish releases from this fork (manifest URLs currently point upstream) or
   just install from a local build.

## Backlog — Issue #1 (v14 migration)

### P0 — likely to break on load or core gameplay (*static*, confirm in Foundry)

- [ ] `src/index.js:81-87` — `Compendium.defaultOptions` is `undefined` in v14 (`Compendium` is now an
      ApplicationV2 with `DEFAULT_OPTIONS`), so `_compendium_opts.template` throws inside the `init` hook **before**
      templates, sheets, rolls, and chat classes are registered. Probably the first fatal error. Remove the override
      or reimplement `src/templates/apps/compendium.html` (localized pack entry names) for AppV2.
- [ ] `src/chat-messages/index.js:183-213,252-253` — `renderChatLog`/`renderChatPopout` now pass an `HTMLElement`,
      not jQuery; `html.on(...)`/`html.find(...)` throw, so roll-request buttons and item "view" links in chat are dead.
- [ ] `src/rolls/index.js:22-24` and `static activateListeners` in `src/rolls/heart-roll/roll.js:241`,
      `src/rolls/stress-roll/roll.js:189`, `src/rolls/fallout-roll/roll.js:157` — same jQuery-on-HTMLElement issue
      breaks the Roll Stress / Take Stress / Roll Fallout / Clear Stress chat buttons.
- [ ] `src/items/index.js:157` — bare global `flattenObject` no longer exists → `ReferenceError` in
      `HeartItem.addChildren` (adding nested children to classes/callings). Use `foundry.utils.flattenObject`.
- [ ] `src/chat-messages/index.js:250` — `TextEditor = HeartTextEditor` reassigns a global, but v14 enriches via
      `CONFIG.ux.TextEditor`; the inline item-preview override is likely ineffective. Consider
      `CONFIG.ux.TextEditor = HeartTextEditor`.

### P1 — works in v14 with deprecation warnings, removed in v15

- [ ] Namespaced globals: `renderTemplate` (`src/index.js:213`, `src/chat-messages/index.js:158`, rolls),
      `Tabs` (`src/index.js:228`), `ActorSheet`/`ItemSheet`/`Actors`/`Items` (`src/actors/index.js:48,68`,
      `src/items/index.js:287,319`, sheet base classes).
- [ ] `HeartChatMessage#getHTML` (`src/chat-messages/index.js:118`) → `renderHTML` returning an `HTMLElement`.
- [ ] `CONST.ACTIVE_EFFECT_MODES` in `src/items/class/proxy.js:14,28` (Active Effects V2 in v14).
- [ ] Startup dialog (`src/index.js:207-236`): `Dialog` + `Tabs` → `DialogV2` or a small ApplicationV2.

### P2 — removed in v16 (plan, not urgent for 14.371)

- [ ] AppV1 → ApplicationV2: all actor/item sheets (`src/actors/*/sheet.js`, `src/items/*/sheet.js`,
      `src/common/sheet.js`) and `src/applications/base/application.js` (`FormApplication`). Heavy jQuery use in
      `src/actors/landmark/sheet.js`, `src/actors/base/sheet.js`, `src/items/base/sheet.js`.
- [ ] `template.json` → `documentTypes` in `system.json` + `TypeDataModel` classes (v14 logs a deprecation warning).

### Tooling / packaging

- [ ] Set `compatibility` in `foundryvtt.config.js` (currently `minimum: "12", verified: "12"`) once verified on 14.371.
- [ ] Remove the obsolete `entity` key from pack entries (`src/manifest.json`, `dev-utils/build-packs.js:271`).
- [ ] Confirm the legacy NeDB `static/packs/macros.db` still loads/migrates in v14 (else convert to LevelDB source).
- [ ] Pack `_id`s are random on every build (`dev-utils/build-packs.js:7`); consider stable IDs so compendium links
      and re-imports survive rebuilds (relevant to v14's stricter `keepId` duplicate checks).
- [ ] Pin Node 24 (`.nvmrc` and/or `engines` in `package.json`) and set `node-version` in
      `.github/workflows/*.yml` (currently unset; `actions/*@v3`).
- [ ] Add a `deploy`/copy script for the WSL → Windows Foundry Data folder workflow.
- [ ] `dev-utils/build-manifest.js:20-23` — `url`/`manifest`/`download`/`readme` point at `hitcherland/FoundryVTT-Heart`;
      also it reads `config.author` but the config defines `authors`.
- [ ] README "Contributing" originally described a `foundryvttPath` setting and automatic symlink that never existed
      in the build scripts; it now points to `AGENTS.md`. Revisit once a deploy script exists.
- [ ] `npm audit` reports 46 vulnerabilities in dev dependencies (webpack 5.88, webpack-cli 4, eslint 7, etc.);
      consider upgrading the toolchain after the system runs on v14.

### Smoke-test checklist (run in a 14.371 test world after each milestone)

- [ ] World with the Heart system loads with no red console errors.
- [ ] Create and open each actor type: character, adversary, delve, landmark.
- [ ] Create and open each item type; drag items onto a character; nested children on class/calling.
- [ ] Compendiums open and show localized names; import a class and a calling onto a character.
- [ ] Heart roll → Roll Stress → Take Stress → Roll Fallout → Clear Stress chat flow.
- [ ] Roll request from the character sheet and from the macro compendium.
- [ ] Startup dialog and system settings.
- [ ] A second (player) user connecting from another machine.

## Completed log

- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Added `AGENTS.md` and `NOTES_TODO.md`; updated `README.md` with
  fork context and pointers. Verified the build on Node 24.24.0; analyzed the code against the installed Foundry
  14.371 client source to produce the P0–P2 backlog above.
