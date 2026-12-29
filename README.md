# Heart - The City Beneath

> **About this fork:** this is a fork of [hitcherland/FoundryVTT-Heart](https://github.com/hitcherland/FoundryVTT-Heart)
> (last updated September 2024, built for Foundry v12). This fork targets **Foundry VTT v14** and has been
> smoke-tested on **14.371**. See issue [#1](https://github.com/StephenBangs/FoundryVTT-Heart-bangs/issues/1).
>
> - [`NOTES_TODO.md`](./NOTES_TODO.md) has the current status, the migration backlog, and a log of completed work.
> - [`AGENTS.md`](./AGENTS.md) explains the architecture, build, and test workflow for AI agents and contributors.
> - [`.github/instructions/heart_game_rules.instructions.md`](./.github/instructions/heart_game_rules.instructions.md)
>   summarizes the game rules (paraphrased) and maps them to the code, pack data, and character sheet.

This is a simplistic implementation of [Heart - The City Beneath](https://rowanrookanddecard.com/product/heart-the-city-beneath-rpg/) for [FoundryVTT](https://foundryvtt.com/) . It provides a character sheet based on the one provided inside Heart. Includes a number of useful dynamic tools for rolling and assessing results.
## Features

* Character sheets to track all the stuff you want to track
    * Resistances, Protections
    * Name, Class, Calling
    * Beats, Equipment, Resources, Abilities, Fallout, Skills, Domains
    * Notes
* Multiline inputs use FoundryVTT's inbuilt rich text editor
* A character's class grants its core skill and domain while equipped. Other skills and domains can be checked manually.
* Resistances and Protections can be increased and decreased by clicking on the boxes.
* Rollable buttons (and macros for the GM) in character sheets for rolling, stress and fallout.
* Clickable chat messages to perform rolls.

## Usage

Buttons are available in the character sheet for players, or from the hotbar via macros for the GM.


![An example character sheet](readme-imgs/heartcharactersheet.png)

![Macros](https://i.imgur.com/wlnKvE4.png)

### Roll Requests

A roll request is a clickable chat message that allows the players to roll with specific parameters. Rolls can be made via: 
* "Request Roll" button in a Character Sheet
* "Prepare Roll Request" Macro

Clicking on either of these will open a window like below:

![Blank Roll Request window](readme-imgs/heartblankrollrequest.png)
 
For example, preparing a roll request like this:

![Preparing a Roll Request](readme-imgs/heartrollrequest.png)

will create a chat message like this:

![Roll Request in Chat](readme-imgs/heartrollrequestchatmsg.png)

### Rolls

This is a typical "Heart" `1d10` roll. Rolls can be made with the following: 
* "Roll" button in a Character sheet
* "Roll" button in chat message
* "Prepare Roll" Macro

As before, this will open a new window. 

![Prepare roll](readme-imgs/heartblankroll.png)

Again, this might result in chat messages like:

![Success roll](readme-imgs/heartrollsuccess.png)
![Failure roll](readme-imgs/heartrollfailure.png)

Each other character with the selected skill or domain can contribute one helper die, even if the roller
lacks that trait. When the result calls for stress, the card lists the helpers. Resolve their stress separately;
the card does not change their sheets.

If Risky or Dangerous removes the whole pool, the replacement D10 gives a failure on 1–9 and success at a cost
on 10. A 1 on this die does not double stress.

### Stress

We also can manage stress rolls.

Stress rolls can be made with the following: 
* "Roll Stress" button in a Character sheet
* "Roll Stress" button in chat message
* "Prepare Stress Roll" Macro

From the macro:

![Prepare stress roll](readme-imgs/heartstressroll.png)

From chat:
![Stress Roll button](readme-imgs/heartfailurestressrollbutton.png)

which might result in:

![Stress chat message](readme-imgs/heartstressresult.png)

On a 6–7, if the character was only trying to avoid harm, check **Passive action** when rolling stress from
the action card. Select the original die; the system steps it down once, to a minimum of D4.

Click "Take Stress" to apply the roll to the chosen resistance. If protection absorbs the whole roll, the card
ends without a fallout check, even if the character already has stress. Follow-up buttons require permission to
update both the character and the chat message. A GM can resolve a card that a player cannot edit.

Have one person resolve a character's cards at a time. Updates queue in one client, not across computers.
If a save fails and the button stays hidden, check the character's stress before making any manual correction.

![Take Stress button](readme-imgs/hearttakestressbutton.png)

### Fallout

Only the GM rolls for fallout. Once a character takes stress, the GM can use "Roll Fallout" on the chat
card, including a player's card. The GM can also use:
* "Roll Fallout" button in a Character sheet
* "Prepare Fallout Roll" Macro

An example chat message as a result:

![Fallout Chat Message](readme-imgs/heartrollfallout.png)

For minor fallout, choose which resistance to clear and confirm. The last resistance used on the card is
preselected, but you can change it. Major fallout clears all resistances after confirmation.

![Fallout Result Message](readme-imgs/heartfalloutresult.png)

## Translations

If you're considering writing a translation, firstly: thank you! You can provide translation by submitting a pull request.

You can find the English translation at `lang/en.json`, and I encourage you to use this as a base for your translation efforts.
Version info is optional. The startup dialog uses the English changelog when a translation omits it.

## Contributing
It is not recommended to develop on the instance on Foundry you run games from. If you need help installing another version of Foundry or a dev environment this isn't the guide for that.

To test your changes (requires Node.js 24+):

```shell
npm ci
npm test
```

`npm test` builds the system into `dist/` and runs Node's built-in test runner against the bundle without
requiring Foundry. Add or update tests alongside code changes. Use `npm run build-local` to build without testing.

Copy or symlink `dist/` into your Foundry Data folder as `Data/systems/heart`,
then start Foundry and create a world using the Heart system. The build does not install into Foundry for you.
Do not use Foundry’s system updater for this local build: the update URL still points to the upstream project.

See [`AGENTS.md`](./AGENTS.md) for the full build/test workflow (including WSL notes and build-order gotchas) and
[`NOTES_TODO.md`](./NOTES_TODO.md) for what is currently being worked on.


## TODO

Current work for this fork is tracked in [`NOTES_TODO.md`](./NOTES_TODO.md). The list below is the original
upstream feature checklist.

- [x] Make a basic fillable character sheet.
- [x] Get a hold of the fonts, or something like them (main one is "The Bartender Condensed Serif Press" by Vintage Voyage Design Supply)
- [x] Convert Equipment, Resources, Abilities and Fallout from a textfield to a list of textfields
- [x] Make Equipment & Resources Rollable
- [x] Add a roller that lets you pick skill, domain, knacks & mastery, difficulty etc
- [x] Add a stress roller
- [x] Add a fallout roller
- [x] Cleanup translation file
- [x] Cleanup CSS file
- [x] Add ChatMessage buttons to clear stress when receiving fallout
- [x] Make "class" and "calling" items
- [x] Look into making class and calling packs
- [x] Add editable tags to taggables (resources, equipment etc)
- [x] Add ability to include and control the minor abilities defined inside Major Abilities.
