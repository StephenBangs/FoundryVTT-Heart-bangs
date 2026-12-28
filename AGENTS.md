# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

## Start here

1. **Read [`NOTES_TODO.md`](./NOTES_TODO.md) first.** It holds the current focus, open decisions, the prioritized
   backlog, and a log of completed work. Treat it as the source of truth for "what are we doing right now".
2. **Update `NOTES_TODO.md` before you finish a task**: tick off/move completed items into the *Completed log*
   (date, issue/branch, one-line summary), add anything new you discovered, and record verified facts
   (e.g. "works in 14.371", "still throws X").
3. Keep changes scoped to the issue/branch you are on. Don't refactor unrelated code in passing; add it to the
   backlog instead.

## Project context

- This is a **Foundry Virtual Tabletop game system** (`id: heart`) for the TTRPG *Heart: The City Beneath*.
- It is a fork of [`hitcherland/FoundryVTT-Heart`](https://github.com/hitcherland/FoundryVTT-Heart), whose `main` has
  not been updated since Sept 2024 and declares compatibility with Foundry **v12**.
- **Goal of this fork:** run the system on **Foundry VTT v14, Release 14.371 (Stable)** for a home game with friends
  (likely self-hosted). Tracked in issue
  [#1 "Update to v14 Foundry"](https://github.com/StephenBangs/FoundryVTT-Heart-bangs/issues/1).
- Reference material for the migration:
  - Foundry 14.371 release notes: <https://foundryvtt.com/releases/14.371>
  - API docs: <https://foundryvtt.com/api/>
  - Other forks that attempted updates (untested): `rmgodoy/FoundryVTT-Heart` (v14), `CyricPL/FoundryVTT-Heart` (v13 + UI overhaul).
  - Upstream branch `origin/heart-2026` (Jan 2026, by the original author): a ground-up rewrite with DataModels,
    no webpack, targeting v13. Not merged into `main`; useful as a reference for modern patterns.

## Repository layout

```
src/                  Source bundled by webpack into dist/heart.js
  index.js            Entry point: Handlebars helpers/partials, settings, init/ready hooks, Quench tests
  actors/<type>/      Actor types: base, character, adversary, delve, landmark
  items/<type>/       Item types: base, ability, beat, calling, class, equipment, fallout, haunt, resource, tag
  rolls/<type>/       Roll subclasses: heart-roll, stress-roll, fallout-roll, item-roll
  applications/       FormApplication dialogs (prepare roll request, beat tracker, requirement form)
  chat-messages/      HeartChatMessage document class + chat listeners + TextEditor override
  common/             Shared sheet mixin/template
  templates/          Misc templates (startup dialog, compendium override)
  manifest.json       Partial system manifest; completed by dev-utils/build-manifest.js
static/               Copied verbatim into dist/ (assets, lang/*.json, packs/macros.db)
pack-data/<pack>/     YAML source for compendium packs (classes, callings, fallouts, tags)
dev-utils/            Node build scripts (manifest, packs, template.json, webpack html loader)
foundryvtt.config.js  System id/title/authors/compatibility used by the build scripts
dist/                 BUILD OUTPUT (gitignored). This folder *is* the installable system.
```

### How the code is wired (important conventions)

- **Glob auto-registration.** `webpack-import-glob-loader` lets `src/index.js` import `./**/index.js`; every such
  module that exports `initialise()` is called during the Foundry `init` hook. New subsystems follow the same pattern.
- **Per-type folders.** Each actor/item type lives in its own folder with some of: `template.json` (data schema),
  `sheet.js` + `sheet.html` (sheet class/template), `preview.html` (inline preview partial), `proxy.js`
  (computed properties via JS `Proxy`), `*.sass` (styles). `src/actors/index.js` and `src/items/index.js` glob these
  in and register sheets/proxies. Item sheets can export a `data` object instead of a class and get a generated sheet
  from `ItemSheetFactory`.
- **Templates are Handlebars partials named by path.** `dev-utils/templates-loader.js` turns
  `src/items/tag/sheet.html` into a partial called `heart:items/tag/sheet.html`. Reference templates with that
  `heart:` prefix (e.g. `renderTemplate('heart:templates/startup.html', ...)`), not a `systems/heart/...` URL.
- **Data schema = merged `template.json`.** `dev-utils/build-template.js` deep-merges every `src/**/template.json`
  into `dist/template.json` (the "key already defined" warnings it prints are expected noise).
- **Nested child items.** Items such as classes and callings store child items (abilities, equipment, beats, tags…)
  as plain data under `system.children`. `HeartItem` (`src/items/index.js`) materializes them as in-memory documents
  with a `parentItem`; child UUIDs look like `<parentUuid>.@<childUuid>`. Updates/deletes on a child are routed
  through the parent. Be careful here — it is the most fragile part of the system.
- **i18n.** Strings live in `static/lang/<lang>.json` under the `heart.*` namespace. Use the `localizeHeart` helper
  (Handlebars and `window.localizeHeart`), which falls back to the raw key if no translation exists. Pack content uses
  translation keys as names, localized on `preCreateItem`/`preCreateActor`. Add new keys to `en.json` at minimum.
- **Compendium packs.** `dev-utils/build-packs.js` converts `pack-data/**/*.yaml` to LevelDB packs in `dist/packs/`
  via `@foundryvtt/foundryvtt-cli` and appends entries to `dist/system.json`. Document `_id`s are **randomly
  regenerated on every build**. `static/packs/macros.db` is a legacy NeDB pack copied as-is.

## Environment

Development happens in **WSL2 (Ubuntu 24.04)**. Foundry 14.371 requires **Node.js 24+** for its server, and the
build has been verified with **Node 24.24.0 / npm 11**.

> ⚠️ **WSL gotcha:** WSL may not have a Linux Node installed, in which case `npm`/`npx` silently resolve to the
> *Windows* install (`/mnt/c/Program Files/nodejs/...`). Do **not** build with Windows npm from WSL (UNC path
> problems and wrong native binaries for `classic-level`). Check with `which node npm` — both should be Linux paths.
> Install Linux Node 24 with [nvm](https://github.com/nvm-sh/nvm): `nvm install 24 && nvm use 24`.

## Build, check, and test

Run from the repo root:

```shell
npm ci                 # install exact deps from package-lock.json
npm run build-local    # full dev build into dist/ (code + manifest v0.8.6 + packs + template.json + static)
npx eslint src dev-utils   # syntax/parse check only — .eslintrc enables no rules
```

Individual steps (what CI in `.github/workflows/check-build.yml` runs, with a production bundle):

```shell
npm run build-prod                 # or build-code (development mode)
npm run build-manifest -- 0.X.Y    # writes dist/system.json with the given version
npm run build-packs                # needs dist/system.json to exist; writes dist/packs/*
npm run build-template             # writes dist/template.json
npm run copy-static                # copies LICENSE + static/* into dist/
```

Ordering gotchas:

- webpack has `output.clean: true`, so **`build-code`/`build-prod` wipes `dist/`**. Always run it first, then the other
  steps. Running `npm run build-prod` on its own after `build-local` leaves you with an incomplete system.
- `build-packs` reads and rewrites `dist/system.json`, so `build-manifest` must run before it.
- `npm ci` with npm 11 warns that `classic-level`'s install script is not approved; the build still works because
  prebuilt binaries are used.

There is **no automated unit test suite**. Verification options:

1. `npm run build-local` must succeed (minimum bar for any change).
2. In-Foundry tests via the [Quench](https://github.com/Ethaks/FVTT-Quench) module: non-production builds register
   batches `game.packs` (`src/index.js`) and `dragging_and_dropping` (`src/items/index.js`).
3. Manual smoke test in Foundry (see below): create a world with the Heart system, open each actor/item sheet,
   make a roll / stress roll / fallout roll, open compendiums, and watch the browser console (F12) for errors and
   `Deprecated since Version …` warnings.

## Running it in Foundry

`dist/` is the installable system; it must end up at `<FoundryData>/Data/systems/heart/`.

- **Foundry desktop app on Windows (recommended for testing on this machine):** the Data folder is
  `%LOCALAPPDATA%\FoundryVTT\Data` (`/mnt/c/Users/<WindowsUser>/AppData/Local/FoundryVTT/Data` from WSL). Build in WSL,
  then copy:
  ```shell
  rsync -a --delete dist/ /mnt/c/Users/<WindowsUser>/AppData/Local/FoundryVTT/Data/systems/heart/
  ```
  Restart the world (or the Foundry server if `system.json` changed) and hard-refresh the browser.
- **Foundry Node.js server inside WSL:** point `--dataPath` at a Linux directory and symlink or rsync `dist/` into
  `Data/systems/heart`. Requires Linux Node 24+. Remote players need port 30000 forwarded through Windows to WSL.
- `npm run launch` uses `npx fvtt package workon/launch`, which requires prior `npx fvtt configure` setup; it is
  unverified in this fork.
- Never develop against the Foundry instance/world you run real games from; back up worlds before testing.

## Foundry v14 migration guidance

The code was written against the v10–v12 APIs. In v14.371 (verified by reading the installed client source):

| API used in this repo | Status in v14 | Replacement |
| --- | --- | --- |
| Globals `renderTemplate`, `loadTemplates`, `Tabs`, `ActorSheet`, `ItemSheet`, `Actors`, `Items`, `Compendium` | Deprecated shims (since v13, **removed in v15**) | `foundry.applications.handlebars.renderTemplate`, `foundry.applications.ux.Tabs`, `foundry.appv1.sheets.*`, `foundry.documents.collections.*`, `foundry.applications.apps.DocumentSheetConfig` |
| `Application`, `FormApplication`, `Dialog`, `DocumentSheet` (AppV1) | Deprecated (since v13, **removed in v16**) | ApplicationV2 / `HandlebarsApplicationMixin`, `DialogV2`, `ActorSheetV2`, `ItemSheetV2` |
| Bare global `flattenObject(...)` | **Not defined** | `foundry.utils.flattenObject` |
| `ChatMessage#getHTML` override | Compat path (since v13, removed in v15) | `ChatMessage#renderHTML` (returns `HTMLElement`) |
| `renderChatLog` / `renderChatPopout` hook `html` arg | Now an `HTMLElement`, **not jQuery** | Use DOM APIs (`querySelector`, `addEventListener`) |
| `CONST.ACTIVE_EFFECT_MODES` | Deprecated in v14 (Active Effects V2) | See v14 Active Effect docs |
| System `template.json` | Deprecated, **removed in v16** | `documentTypes` in `system.json` + `TypeDataModel` |

Rules of thumb:

- Prefer the namespaced `foundry.*` APIs and `foundry.utils.*` in any code you touch.
- Don't mix in v15+-only APIs; the target is 14.371. Update `compatibility` in `foundryvtt.config.js` when the
  system has actually been verified on v14.
- New UI should use ApplicationV2; jQuery (`html.find`, `$(...)`) is used heavily in existing V1 sheets and only works
  where Foundry still passes jQuery objects (AppV1 `activateListeners`).
- When you confirm something works or breaks in a running Foundry instance, record it in `NOTES_TODO.md`.

## Code style

- ES modules, `class` syntax, mostly 4-space indentation (some files use 2 — match the file you're editing).
- Log with a `heart | ` prefix, e.g. `console.log('heart | Registering actor sheets')`.
- Keep comments sparse; explain *why*, not *what*.
- Don't commit `dist/`, `node_modules/`, or `tmp-packs/`.

## Git workflow

- Remote `origin` is this fork (`StephenBangs/FoundryVTT-Heart-bangs`). There is no `upstream` remote; never push to
  `hitcherland/FoundryVTT-Heart`.
- Branch per issue, named `<issue-number>-<slug>` (e.g. `1-update-to-v14-foundry`), and reference the issue
  (`#1`) in commit messages/PRs.
- CI (`check-build.yml`) runs the build on every push; `release.yml` is a manual workflow that zips `dist/` into a
  GitHub release (its manifest/download URLs still point at the upstream repo — see `NOTES_TODO.md`).
