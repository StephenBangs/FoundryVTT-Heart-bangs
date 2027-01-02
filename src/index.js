import templates from './**/*.@(html|handlebars|hbs)';
import './index.sass';
import './common/sheet.sass';

import modules from './**/index.js';

function activateTemplates() {
    templates.forEach(function (module) {
        const template = module.default;
        const compiled = Handlebars.compile(template.source);
        Handlebars.registerPartial(template.path, compiled);
    });
}

function registerSettings() {
    game.settings.register('heart', 'showStartupMessage', {
        name: 'Show Startup Message',
        hint: 'Show the startup message, which provides a brief tutorial on how to use Heart.',
        scope: 'client',
        config: true,
        default: true,
        type: Boolean,
    });

    game.settings.register('heart', 'showTextboxesBelowItems', {
        name: 'Show Textboxes Below Item Lists',
        hint: 'On the character sheet, toggle the legacy text boxes',
        scope: 'client',
        config: true,
        default: true,
        type: Boolean,
    });

    game.settings.register('heart', 'showStressRoll3dDice', {
      name: 'Show 3D Dice for Stress Rolls',
      hint: 'Shows 3D Dice rolls for Stress Rolls using modules like Dice So Nice!',
      scope: 'client',
      config: true,
      default: true,
      type: Boolean,
    });

    game.settings.register('heart', 'showFalloutRoll3dDice', {
      name: 'Show 3D Dice for Fallout Rolls',
      hint: 'Shows 3D Dice rolls for Fallout Rolls using modules like Dice So Nice!',
      scope: 'client',
      config: true,
      default: true,
      type: Boolean,
    });

    game.settings.register('heart', 'showTotalStress', {
      name: 'Show Total Stress on Character Sheet',
      hint: 'Show Total Stress on Character Sheet',
      scope: 'client',
      config: true,
      default: true,
      type: Boolean,
    });

    game.settings.register('heart', 'showStressInputBox', {
      name: 'Show Input Box Beside Character Resistances',
      hint: 'Show Input Box Beside Character Resistances for editing',
      scope: 'client',
      config: true,
      default: false,
      type: Boolean,
    });

    game.settings.register('heart', 'preSelectStressType', {
      name: 'Select Stress Type When Beginning a Stress Roll',
      hint: 'Select Stress Type When Beginning a Stress Roll',
      scope: 'client',
      config: true,
      default: true,
      type: Boolean,
    });
}

function initialise() {
    registerSettings();
    activateTemplates();

    game.heart = {
        difficulties: ['standard', 'risky', 'dangerous', 'impossible'],
        resistances: ['blood', 'mind', 'echo', 'fortune', 'supplies'],
        skills: ['compel', 'delve', 'discern', 'endure', 'evade', 'hunt', 'kill', 'mend', 'sneak'],
        domains: ['cursed', 'desolate', 'haven', 'occult', 'religion', 'technology', 'warren', 'wild'],
        stress_dice: ['d4', 'd6', 'd8', 'd10', 'd12'],
        die_sizes: ['d4', 'd6', 'd8', 'd10', 'd12'],
    };

    console.log(`heart | Registering ${modules.length} modules`);
    modules.forEach(module => {
        if (module.initialise !== undefined) {
            module.initialise();
        }
    });

    Handlebars.registerHelper('ordered-checkable', function (value, max) {
        let output = '';
        for (let i = 0; i < max; i++) {
            output += `<a data-index="${i}" class="ordered-checkable-box${i < value ? ' checked' : ''}"></a>`;
        }
        return output;
    });

    Handlebars.registerHelper('join', function (separator, ...items) {
        const options = items.pop();
        const array = options.hash.array || [];
        return [...items, ...array].join(separator);
    });

    Handlebars.registerHelper('concat', function (a, b) {
        return a + b;
    });

    Handlebars.registerHelper('undef', function (a) {
        return a === undefined;
    });

    Handlebars.registerHelper('titlecase', function (a) {
        return a[0].toUpperCase() + a.slice(1);
    });

    Handlebars.registerHelper('includes', function (array, item, options) {
        if (array === undefined) {
            console.warn('includes has undefined array', array, item, options);
            return false;
        }
        return array.includes(item);
    });

    Handlebars.registerHelper('randomID', function () {
        return foundry.utils.randomID();
    });

    Handlebars.registerHelper('numEq', function (a, b) {
        return a == b;
    });

    Handlebars.registerHelper('not', function (a) {
        return !Boolean(a);
    });

    Handlebars.registerHelper('notification', function (target, targetName, options) {
        const fa = Boolean(target) ? 'check' : 'times';
        let type = options.hash.optional ? 'optional' : 'required';
        const title = game.i18n.localize(`heart.notification:${type}`);
        return `<span class="fas fa-${fa}-circle" data-notification="${type}" data-target="${targetName}" title="${title}" data-type="${options.hash.type}"></span>`;
    });

    Handlebars.registerHelper('getActor', function (id) {
        return game.actors.get(id);
    });

    Handlebars.registerHelper('itemIsKillOrMend', function (itemType) {
      return ["kill", "mend"].includes(itemType);
    });

    Handlebars.registerHelper('getHeartResistances', function () {
      return game.heart.resistances;
    });

    function localizeHeart(...args) {
        let options = {};
        if (typeof (args[args.length - 1]) === "object") {
            options = args.splice(-1, 1)[0];
        }

        const key = args.join('.');
        const value = `heart.${key}`;
        const response = game.i18n.localize(value);
        if (response == value) {
            return key;
        } else {
            return response;
        }
    }

    window.localizeHeart = localizeHeart;

    Handlebars.registerHelper('localizeHeart', localizeHeart);

    Handlebars.registerHelper('ownsAnyActors', function (ids) {
        for (let id of ids) {
            const actor = game.actors.get(id);
            if (!actor) continue;

            if (actor.isOwner) return true;
        }

        return false;
    });
}

Hooks.once('init', initialise);

Hooks.on('renderCompendium', (app, html) => {
    if (!app.collection.collection.startsWith('heart.')) return;
    for (const entry of html.querySelectorAll('.document[data-entry-id] .entry-name')) {
        const id = entry.closest('[data-entry-id]').dataset.entryId;
        entry.textContent = localizeHeart(app.collection.index.get(id).name);
    }
});

Hooks.once('ready', async function () {
    if (!game.settings.get('heart', 'showStartupMessage')) return;

    const version = game.system.version;
    // localize() only resolves strings, not the changelog dictionary.
    const changelog = game.i18n.translations.heart?.versions ?? game.i18n._fallback?.heart?.versions;
    const versions = Object.values(changelog ?? {})
        .sort((a, b) => b.version.localeCompare(a.version, undefined, {numeric: true}));
    const content = await foundry.applications.handlebars.renderTemplate('heart:templates/startup.html', {versions, version});
    await foundry.applications.api.DialogV2.wait({
        window: {title: game.i18n.format("heart.dialog.title(VERSION)", {VERSION: version})},
        content,
        buttons: [
            {action: "skip", icon: "fas fa-times", label: "heart.dialog.skip", default: true},
            {
                action: "prevent", icon: "fas fa-check", label: "heart.dialog.dont-show-again",
                callback: () => game.settings.set('heart', 'showStartupMessage', false)
            }
        ],
        render: (event, dialog) => {
            if (!versions.length) return;
            const current = versions.find(entry => entry.version === `v${version}`);
            const tabs = new foundry.applications.ux.Tabs({
                navSelector: ".tabs", contentSelector: ".content", initial: (current ?? versions[0]).version
            });
            tabs.bind(dialog.element);
        }
    });
});



Hooks.on('preCreateItem', function(document, data, options, userId) {
    document.updateSource({
        name: localizeHeart(document.name)
    });
});

Hooks.on('preCreateActor', function(document, data, options, userId) {
    document.updateSource({
        name: localizeHeart(document.name)
    });
});

if (module.hot) {
    module.hot.accept();

    (async () => {
        Hooks._ids = {};
        initialise();

        if (game.i18n !== undefined) {
            game.i18n.translations = {};
            await game.i18n.setLanguage(game.i18n.lang);
        }

        // Refresh all open windows with new css and/or html
        Object.values(ui.windows).forEach(function (window) {
            window.render(true);
        });

        ui.chat?.render({force: true});
    })()
}


if (process.env.NODE_ENV !== 'production') {
    Hooks.once("quenchReady", (quench) => {
        quench.registerBatch(
            "game.packs",
            (ctx) => {
                const {
                    describe,
                    it,
                    assert,
                    beforeEach,
                    afterEach,
                } = ctx;

                game.packs.filter(pack => pack.metadata.packageType !== "world").forEach((pack) => {
                    describe(pack.metadata.id, () => {
                        function assertInnerHTML(content) {
                            describe(`${content.name} (${content.type})#${content.uuid} `, () => {
                                let document;
                                let inner;
                                beforeEach("setup", async () => {
                                    document = await fromUuid(content.uuid);
                                    let data = await document.sheet.getData();
                                    inner = (await document.sheet._renderInner(data)).text();
                                });

                                it(`doesn't contain a heart.* missed translation`, async () => {
                                    assert.notMatch(inner, /heart\.[a-z]/);
                                });
                            });
                        }

                        if (pack.metadata.type !== "Macro") {
                            describe("content generates inner html", () => {
                                pack.index.values().forEach((document) => {
                                    if (document.type !== "macro") {
                                        assertInnerHTML(document);
                                    }
                                });
                            });
                        }
                    });
                });
            }
        );
    });
}