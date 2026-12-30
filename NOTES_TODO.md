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

The incremental port and review fixes have been smoke-tested in 14.371. Next: repeat the smoke checklist with a
non-GM player and decide how to distribute the fork. Run `npm test` for every code change.

## Environment snapshot (2026-12-28, updated same day)

- Dev shell: WSL2, Ubuntu 24.04, default **NAT** networking (no `.wslconfig`; WSL IP 172.31.x.x).
- Linux **Node 24.24.0** / npm 11 installed via **nvm** (`~/.nvm`), plus global `pm2`. Non-login shells may still
  resolve the Windows `npm` (`/mnt/c/Program Files/nodejs`, Node v23.10.0) first — run builds via
  `bash -lc 'source ~/.nvm/nvm.sh && …'` or check `which node npm`.
- Build *verified* with Node **24.24.0** / npm 11: `npm ci`, `npm run build-local`, `npm run build-prod`, and
  `npx eslint src dev-utils` all succeed.
- Foundry **Node.js build 14.371** installed in WSL at `~/foundry` with data at `~/foundryuserdata`; *verified* it
  starts with `node ~/foundry/resources/app/main.js --dataPath=$HOME/foundryuserdata` (port 30000; UPnP mapping fails,
  see notes at the bottom). The `heart-smoke-47d8` test world was used for #1 with `--port=30147 --noupnp`.
  The server is stopped. Its test installation is a copy, not a symlink; rebuild and deploy before retesting.
- Foundry desktop app **14.371.0** (bundled Node 24) is also installed on the Windows side; its Data folder
  (`%LOCALAPPDATA%\FoundryVTT\Data`) has the Heart **0.10.0 production build** in `systems/heart` (installed
  2026-12-30 via rsync) and no worlds yet. `options.json`: port 30000, UPnP on.
- Sibling clone of the original upstream repo exists at `~/FoundryVTT-Heart` (`hitcherland/FoundryVTT-Heart`, `main`).
- Rulebook PDFs, OCR markdown and sheet PNGs live in `heart_game_pdf_and_md/` (**gitignored**, copyrighted — never
  commit). The OCR markdown was patched against the PDF text layer; originals are not kept in the repo.
  Rules summary for agents: [`.github/instructions/heart_game_rules.instructions.md`](./.github/instructions/heart_game_rules.instructions.md).

## Open decisions (need Stephen's input)

1. **Where to host games.** Recommendation: run the **Windows desktop app** for hosting (already on 14.371, UPnP
   enabled, no Node install, no WSL→Windows port forwarding, doesn't stop when WSL idles). Keep **WSL for
   development**, deploying `dist/` into the Windows Data folder with `rsync`. The Foundry Node.js server is now also
   installed in WSL (`~/foundry`) and is fine for local testing; hosting friends from it additionally needs
   Windows→WSL port forwarding (`netsh interface portproxy` or WSL `networkingMode=mirrored`), a Windows Firewall
   rule, and a router port forward, because UPnP can't work from behind WSL's NAT.
2. **Release/distribution.** Whether to publish releases from this fork (manifest URLs currently point upstream) or
   just install from a local build. Related: `build-local` hard-codes `build-manifest -- 0.8.6` (upstream leftover
   since 2023-09-11, `5358818`), so local builds call themselves **v0.8.6** although the branch contains upstream's
   0.9.4 tag. Releases get the number from `release.yml`'s `version` input. The startup changelog stops at v0.8.7.
   The built `manifest` URL points at upstream, whose latest `system.json` is **0.9.4** (compatibility 12/12,
   fetched 2026-12-30). Foundry 14.371's own `isNewerVersion` (used by its package update check) reports 0.9.4 as an
   upgrade over a local **0.8.6** but not over **0.10.0**. Until the URLs are fixed, stamp Windows installs with
   `build-manifest -- 0.10.0` (or higher) and never click *Update* for Heart. Pick the fork version together with
   the URLs.

## Backlog — Issue #1 (v14 migration)

### Follow-up verification on 14.371

- [ ] Verify chat permissions with a second user: players should be able to answer GM roll requests, but not
      change stress using a card they cannot update or roll fallout. Permission combinations are covered in Node.
- [ ] Verify simultaneous stress actions across clients. The actor queue serializes cards in **one client** only;
      use one operator per character until cross-client coordination is tested.
- [ ] Check the equipment group deletion confirmation and chat popout.
- [ ] Check the integrated browser's Electron version warning separately from Heart (also seen on `/join`).

### P2 — removed in v16 (plan, not urgent for 14.371)

- [ ] AppV1 → ApplicationV2: all actor/item sheets (`src/actors/*/sheet.js`, `src/items/*/sheet.js`,
      `src/common/sheet.js`) and `src/applications/base/application.js` (`FormApplication`). Heavy jQuery use in
      `src/actors/landmark/sheet.js`, `src/actors/base/sheet.js`, `src/items/base/sheet.js`.
- [ ] `template.json` → `documentTypes` in `system.json` + `TypeDataModel` classes (v14 logs a deprecation warning).

### Tooling / packaging

- [ ] GitHub Actions has never run in this fork (the API lists 0 workflow runs on any branch). Enable workflows
      in the fork's Actions tab and confirm `check-build.yml` (Node from `.nvmrc`, `node --test`) passes on GitHub.
- [ ] Pack `_id`s are random on every build (`dev-utils/build-packs.js:7`); consider stable IDs so compendium links
      and re-imports survive rebuilds (relevant to v14's stricter `keepId` duplicate checks).
- [ ] Add a `deploy`/copy script for the WSL → Windows Foundry Data folder workflow.
- [ ] `dev-utils/build-manifest.js:20-23` — `url`/`manifest`/`download`/`readme` point at `hitcherland/FoundryVTT-Heart`;
      also it reads `config.author` but the config defines `authors`.
- [ ] README "Contributing" originally described a `foundryvttPath` setting and automatic symlink that never existed
      in the build scripts; it now points to `AGENTS.md`. Revisit once a deploy script exists.
- [ ] `npm audit` reports 46 vulnerabilities in dev dependencies (webpack 5.88, webpack-cli 4, eslint 7, etc.);
      consider upgrading the toolchain after the system runs on v14.

### Rules fidelity — code/data vs the 2026 Delve Edition rulebook (*static*, from the 2026-12-28 cross-check)

Decision (Stephen): **the 2026 book wins**; fix these in dedicated, scoped changes (not mixed into v14 API work).
Rules context: [`.github/instructions/heart_game_rules.instructions.md`](./.github/instructions/heart_game_rules.instructions.md).
Confirm roll behaviour in a running 14.371 world before changing it.

Pack data (`pack-data/`) — fixed 2026-12-30 (see *Completed log*):

- [x] Hound resource `bottle_of_rotgut_liquor` → D6 Haven; Heretic resource key renamed to its candle name.
- [x] Added Heretic **Blessed Deprivation**, Hound **Hard as Nails** and Incarnadine **Crave → Viral** (en.json
      already had their text).
- [x] Cleaver's signature "Cleaver" weapon → Kill D8; "Perfect Machine" → "A Perfect Machine"; "Deadeye" → "Dead Eye".
- [x] Witch *Physiker's bag* `resistances: [blood]` (was a scalar, so no resistance showed).
- [x] Deep Apiarist **Thrice-warded** lang key typo (en/pt) and "Yo ur"; "wit hmastery" typo.
- [x] Ability text drift: Lair Endure+Occult, Oath of Sagacity weapon tags, Implacable "+1 protection in a resistance",
      Quartermaster Training "Kill D6", Recharge "domains", 5 page cross-references (Angel, Forest, Grey, Hive, bonds).
- [x] `aetheric_scourge` removed from Minor Echo; its spell text now ends the Mind fallout *Collateral Magic*.
      *Shattered* added to Minor Supplies ("[also: Blood]"), following the per-resistance duplicate convention.
- [x] Ability automation decision: **unconditional skill/domain grants are automated** (72 `grants:` in
      `classes.yaml`/`callings.yaml`, checked against the book). An active ability (owned, class child under an active
      parent chain, or calling core) adds a derived override effect, like the class core skill/domain. Players tick
      "Gain one of …" choices in the ability sheet's *Grants* box.
- [ ] Still manual: protection bonuses, spell/ability "weapons", and conditional or temporary grants (Oath of Fury,
      Wild Hunt, Vermissian Plate, Temporary Perfection, …). Consider effects for "+N protection" later.
- [ ] **Existing worlds:** classes/abilities already on characters keep their old data without `grants`. Re-add the
      class from the compendium, or tick the trait in each ability's *Grants* box.
- Known limit: a granted skill/domain shows ticked on the character sheet but can't be unticked there (AppV1 drops
  effect-overridden fields, same as the class core skill). Deactivate the ability or untick its grant instead.
- *Checked OK:* fallout lists (47 minor / 42 major / 21 critical), calling beats, class core skills/domains,
  Vermissian Knight and Witch ability tiers (the OCR had them wrong, the YAML is right).
- *Checked OK (2026-12-28 class/spell audit of the built pack):* all 9 classes; every book ability is present at the
  right tier except the gaps above; Heretic oath and Knight *Back-to-Back* nesting is right (the OCR interleaves
  columns); class equipment/resources match the book apart from the Cleaver and Hound items above; callings
  (5 callings, 5 core abilities, 163 beats) and fallouts (110) have no unresolved lang keys.

Sheets / templates:

- [ ] Character sheet lacks **Bonds** (max 3; can take stress and fallout, book p. 102) and **History &
      Relationships** (official sheet page 2). Add as small, scoped fields; don't redesign the sheet.
- [ ] `src/actors/adversary/template.json:8-10` — `resistance`/`protection` default to strings and `resistanceMax`
      to `"5"`; no `domains`/`fallout` fields although the book's stat block has them.
- [ ] `src/actors/delve/template.json:6` — delve `stress` defaults to `""` (should be a die size).
- [ ] `src/items/haunt/template.json:6` — haunt `upgradeTrack` is a string; book uses a 6-mark track.

### Smoke-test checklist (run in a 14.371 test world after each milestone)

- [x] World with the Heart system loads without Heart initialization errors (see Electron warning above).
- [x] Create and open each actor type: character, adversary, delve, landmark.
- [x] Create and open all nine Heart item types; drop class/calling onto a character; add a nested class ability.
- [x] Compendiums open and show localized names; import a class and a calling onto a character.
- [x] Heart roll → Roll Stress → Take Stress → Roll Fallout → Clear Stress chat flow.
- [x] Exhausted Risky/Dangerous pools use the difficult table; normal 1 still doubles stress.
- [ ] Verify the remaining normal roll outcomes (p. 77) with a player.
- [x] Roll request from the character sheet and from the macro compendium.
- [x] Startup dialog and system settings (opt-out covered by Node).
- [ ] A second (player) user connecting from another machine.

## Completed log

- **2026-12-30** — `#1`: Re-ran upstream tag `0.9.4` (built with `build-local`) in WSL Foundry 14.371 to record what
  originally broke. `init` dies at `Compendium.defaultOptions.template` (the v14 `Compendium` is AppV2 and has no
  `defaultOptions`), so no Heart sheets, document classes, rolls, partials or `localizeHeart` load. Removing just that
  override exposed the next layer: `renderChatLog` listeners call `html.on` on an `HTMLElement`, so clicking Roll Stress
  submits the card's form and reloads the page; `addChildren` throws `flattenObject is not defined`; the `TextEditor`
  override never applies; compendium entries show raw keys. Also latent: the `effects` proxy throws a TypeError.
  The exhausted (`total 0`) and Impossible (`{}…kh` parse error) roll formulas also fail, though not shown to be
  v14-specific. Our 0.10.0 build in the same world shows none of these errors, and Roll Stress → Roll creates a stress
  roll without reloading.
- **2026-12-30** — `#1`: Checked the WSL → Windows deploy path and installed the build there. A production build
  (`build-prod`, `build-manifest -- 0.10.0`, `build-packs`, `build-template`, `copy-static`) passes `node --test`
  (30/30), stamps 0.10.0 / min 14 / verified 14.371, contains no Quench registration, and keeps sheet class names
  (`keep_classnames`). With the Windows app closed, `rsync -a --delete dist/` to
  `C:\Users\Client\AppData\Local\FoundryVTT\Data\systems\heart` copied all 49 files; `diff -r` shows them identical.
  Not yet started in the Windows app. That app logs 14.371 on port 30000 with UPnP requested; whether UPnP succeeded
  is not logged.
- **2026-12-30** — `#1` / `1-update-to-v14-foundry`: Fixed the class/spell audit findings (*Rules fidelity*) and
  automated unconditional ability skill/domain grants (`src/items/ability/grants.js`, class/calling/ability proxies,
  `HeartActor#allApplicableEffects`, ability-sheet *Grants* box, `grants:` validated by `build-packs.js`). 30 Node
  tests and ESLint pass; new `tests/packs.test.js` checks built pack keys, dice, resistances, resources and grants.
  *Verified in 14.371* (temporary actor, deleted): class/calling/owned/nested grants applied, a child toggle via
  Foundry's real update order took effect immediately, stored traits stayed false, roll pool
  `{1d10[Base],1d10[Kill],1d10[Cursed]}kh`; ticking Hunt on an old-data owned ability and Wild on a nested class
  ability granted them; the character sheet rendered without errors. Packs in that world were not reinstalled.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Audited the built classes pack against the 2026 book (names,
  tiers, nested minors, numeric sentences, equipment) and ran real pack items in the jsdom harness. Found 3 data
  gaps (Physiker's bag resistance, Thrice-warded lang key, Crave/Viral) and ability-text drift; recorded under
  *Rules fidelity*. Corrected the stale "Mend equipment doesn't record its resistance" item.

- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Reviewed `2360996` against the 2026 Delve Edition
  (pp. 76–81). *Verified in 14.371* two simultaneous cards with 4 stress vs 1 protection changed Blood
  2 → 5 before queuing and 2 → 8 after. An actor veto left 2 and allowed retry; GM fallout checked against 8.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* duplicate/untrained helpers no
  longer inflate pools, a class-trained helper counts once, and the card names helpers for separate stress
  resolution. Passive 6–7 and item step-down both changed D6 → D4. Canceling Heart/fallout preparation resolved.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: 25 tests passed on dev and production builds, ESLint
  passed and five macro commands parsed. Node regressions cover late save failures, vetoed follow-ups before
  dice animation, stale permissions, GM-only fallout and resistance display after selection or veto.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Review fixes passed all 17 Node cases on dev and production
  builds and `npx eslint src dev-utils tests`. CI's `.nvmrc` is tracked. Startup tested with all four built
  languages, including English changelog fallback for Spanish and Italian.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* that `preUpdateChatMessage` can veto
  only the card in `modifyBatch`, leaving the actor changed. The fix saves the card first: a veto left Blood at 2,
  two clicks applied 4 minus 1 protection once (2 → 5), and an actor veto restored the action. A failed final
  save reports an error without re-enabling Take Stress; roll fallout from the character sheet if needed.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* that 4 stress vs 5 protection offers
  no fallout. Canceling preparation left the card usable. Minor fallout suggested Blood but allowed Mind
  (Blood 5, Mind 8 → Blood 5, Mind 0); major cleared all stress. Exhausted Risky/Dangerous 1 now fails normally.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* class traits via `allApplicableEffects`:
  Hunt and Cursed changed the pool from one to three dice without changing stored checkboxes. Both effect
  collections contained the same two IDs. A nested ability survived parent update and reconstruction.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Reviewed the v14 port and testing changes. All 10 Node
  tests and ESLint passed; additional Node probes and installed v14 source checks identified review follow-ups.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Added `npm test` (Node test runner, jsdom, Handlebars),
  Node 24 CI/release checks, and required companion tests in `AGENTS.md`. Ten cases pass on dev and production builds.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* that the old `init` failed reading
  `Compendium.defaultOptions.template`. Replaced the override with localized pack entries, registered sheets via
  `DocumentSheetConfig`, namespaced v14 APIs, migrated dialogs and set compatibility to minimum 14 / verified 14.371.
  All five packs opened; Foundry migrated five NeDB macros. Removed obsolete `entity` and corrected LevelDB paths.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* message-local DOM actions, roll
  requests, nested item UUID preview/view/drag, and major fallout clearing (total stress 14 → 16 → 0).
  Fixed nested updates, asynchronous stress writes and standalone fallout actor selection. Converted class effects to
  `system.changes` and isolated computed properties from read-only Foundry fields (Node-tested).
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: *Verified in 14.371* `{1d10[base]}dh1kh` produced 0
  and `{}dhInfinitykh` failed parsing. Exhausted Risky/Dangerous pools now roll a D10 (maximized: 10, cost);
  Impossible uses a constant 0 (failure, no dice). The difficult-table discrepancy on 1 was fixed in review.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Added rules context. Cross-checked the OCR'd 2026 Delve
  Edition rulebook/quickstart against the PDF text layer and patched the local (gitignored) markdown; created
  `.github/instructions/heart_game_rules.instructions.md`; audited rolls, pack data and the character sheet against
  the book (new *Rules fidelity* backlog); gitignored `heart_game_pdf_and_md/`; refreshed the environment snapshot.
- **2026-12-28** — `#1` / `1-update-to-v14-foundry`: Added `AGENTS.md` and `NOTES_TODO.md`; updated `README.md` with
  fork context and pointers. Verified the build on Node 24.24.0; analyzed the code against the installed Foundry
  14.371 client source to produce the P0–P2 backlog above.


## Misc install info from `https://foundryvtt.wiki/en/setup/linux-installation`

- Might need this for pm2 startup:

```bash
 pm2 startup

                        -------------

__/\\\\\\\\\\\\\____/\\\\____________/\\\\____/\\\\\\\\\_____
 _\/\\\/////////\\\_\/\\\\\\________/\\\\\\__/\\\///////\\\___
  _\/\\\_______\/\\\_\/\\\//\\\____/\\\//\\\_\///______\//\\\__
   _\/\\\\\\\\\\\\\/__\/\\\\///\\\/\\\/_\/\\\___________/\\\/___
    _\/\\\/////////____\/\\\__\///\\\/___\/\\\________/\\\//_____
     _\/\\\_____________\/\\\____\///_____\/\\\_____/\\\//________
      _\/\\\_____________\/\\\_____________\/\\\___/\\\/___________
       _\/\\\_____________\/\\\_____________\/\\\__/\\\\\\\\\\\\\\\_
        _\///______________\///______________\///__\///////////////__


                          Runtime Edition

        PM2 is a Production Process Manager for Node.js applications
                     with a built-in Load Balancer.

                Start and Daemonize any application:
                $ pm2 start app.js

                Load Balance 4 instances of api.js:
                $ pm2 start api.js -i 4

                Monitor in production:
                $ pm2 monitor

                Make pm2 auto-boot at server restart:
                $ pm2 startup

                To go further checkout:
                http://pm2.io/


                        -------------

[PM2] Init System found: systemd
[PM2] To setup the Startup Script, copy/paste the following command:
sudo env PATH=$PATH:/home/bangs/.nvm/versions/node/v24.24.0/bin /home/bangs/.nvm/versions/node/v24.24.0/lib/node_modules/pm2/bin/pm2 startup systemd -u bangs --hp /home/bangs
```

### node main.js startup output

- Need to use following commands instead of baseline setup from `https://foundryvtt.wiki/en/setup/linux-installation` when installing on linux to test development changes and validate.
```text
Foundry v12 and earlier or MODULE NOT FOUND ERROR

The location of main.js changed for the NodeJS package (only) in Foundry v13 and onward. In all other packages, such as the Linux package, the launch command for main.js will need to be modified to:

node $HOME/foundry/resources/app/main.js --dataPath=$HOME/foundryuserdata

Both the command in this step and in C10 will need to be modified.
```

- Why is there a failure for upnp mapping?

  **Answer (agent, 2026-12-28):** WSL2 is in the default NAT mode (WSL IP `172.31.73.175`, gateway `172.31.64.1`,
  no `.wslconfig`). UPnP discovery is multicast on the local network, and it can't get past WSL's virtual NAT
  switch to the home router, so Foundry can't ask the router to open port 30000. It's harmless: the server still
  listens on 30000, and `http://localhost:30000` works from Windows. To let friends connect to the WSL server you'd
  need (1) Windows→WSL forwarding (`netsh interface portproxy add v4tov4 listenport=30000 connectport=30000
  connectaddress=<WSL IP>`, re-run when the WSL IP changes, or `networkingMode=mirrored` in
  `%UserProfile%\.wslconfig` on Windows 11), (2) a Windows Firewall inbound rule for TCP 30000, and (3) a router port
  forward to the Windows PC (manual, or UPnP from the Windows desktop app). Set `"upnp": false` in
  `~/foundryuserdata/Config/options.json` to silence the error. This is a reason to prefer the Windows app for hosting.

```bash
bangs@DESKTOP-9831EKS:~$ node $HOME/foundry/resources/app/main.js --dataPath=$HOME/foundryuserdata
FoundryVTT | 2026-12-28 12:27:24 | [info] Running on Node.js - Version 24.24.0
FoundryVTT | 2026-12-28 12:27:24 | [info] Foundry Virtual Tabletop - Version 14 Build 371
FoundryVTT | 2026-12-28 12:27:24 | [info] User Data Directory - "/home/bangs/foundryuserdata"
FoundryVTT | 2026-12-28 12:27:24 | [info] Saved application configuration options to /home/bangs/foundryuserdata/Config/options.json
FoundryVTT | 2026-12-28 12:27:24 | [info] Application Options:
{
  "compressStatic": true,
  "fullscreen": false,
  "hostname": null,
  "language": "en.core",
  "localHostname": null,
  "port": 30000,
  "proxyHops": 1,
  "proxyPort": null,
  "proxySSL": false,
  "routePrefix": null,
  "updateChannel": "stable",
  "upnp": true,
  "adminUsername": null,
  "awsConfig": null,
  "compressSocket": true,
  "cssTheme": "dark",
  "tempDir": null,
  "deleteNEDB": false,
  "hotReload": false,
  "unixSocket": null,
  "externalAdminAuth": false,
  "sslCert": null,
  "sslKey": null,
  "world": null,
  "serviceConfig": null,
  "noBackups": false
}
FoundryVTT | 2026-12-28 12:27:24 | [warn] Software license requires signature.
FoundryVTT | 2026-12-28 12:27:24 | [info] Requesting UPnP port forwarding from public port 30000 to private port 30000
FoundryVTT | 2026-12-28 12:27:27 | [error] Failed to create requested UPnP mapping
FoundryVTT | 2026-12-28 12:27:27 | [info] Server started and listening on port 30000
```
 