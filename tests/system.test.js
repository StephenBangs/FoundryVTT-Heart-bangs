const {test} = require('node:test');
const assert = require('node:assert/strict');
const {existsSync} = require('node:fs');
const {join} = require('node:path');
const {setImmediate} = require('node:timers/promises');
const {boot} = require('./foundry');
const manifest = require('../dist/system.json');

test('v14 init registers sheets and templates for every built type without legacy globals', t => {
    const {sheets, game, window} = boot(t);
    for (const cls of ['Actor', 'Item']) {
        for (const type of game.model[cls].types) {
            const sheet = sheets.get(`${cls}.${type}`);
            assert.equal(sheet.type, type);
            assert.equal(typeof window.Handlebars.partials[new sheet().template], 'function', type);
        }
    }
    for (const pack of manifest.packs) {
        assert.ok(existsSync(join(__dirname, '../dist', pack.path)), pack.path);
        assert.ok(pack.type && !('entity' in pack));
    }
});

test('startup binds an existing changelog tab in every shipped language and respects opt-out', async t => {
    for (const {lang, path} of manifest.languages) {
        const {game, hooks, foundry, window} = boot(t);
        game.system = manifest;
        game.i18n.translations = foundry.utils.expandObject(require(join(__dirname, '../dist', path)));
        game.i18n._fallback = foundry.utils.expandObject(require('../dist/lang/en.json'));
        const versions = game.i18n.translations.heart.versions ?? game.i18n._fallback.heart.versions;
        const element = window.document.createElement('div');
        foundry.applications.ux = {Tabs: class {
            constructor(options) { this.options = options; }
            bind(root) {
                const current = `v${manifest.version}`;
                const first = root.querySelector(`${this.options.navSelector} [data-tab]`);
                const hasCurrent = Object.values(versions).some(entry => entry.version === current);
                assert.equal(this.options.initial, hasCurrent ? current : first.dataset.tab, lang);
                assert.ok(root.querySelector(`.tab[data-tab="${this.options.initial}"]`), lang);
            }
        }};
        foundry.applications.api.DialogV2.wait = options => {
            element.innerHTML = options.content;
            options.render({}, {element});
            return options.buttons.find(button => button.action === 'prevent').callback();
        };
        await hooks.get('ready')();
        assert.equal(element.querySelectorAll('.tab').length, Object.keys(versions).length, lang);
        assert.equal(game.settings.get('heart', 'showStartupMessage'), false);
    }
    const {game, hooks, foundry} = boot(t);
    game.settings.set('heart', 'showStartupMessage', false);
    foundry.applications.api.DialogV2.wait = t.mock.fn();
    await hooks.get('ready')();
    assert.equal(foundry.applications.api.DialogV2.wait.mock.callCount(), 0);
});

test('compendium localization preserves the core entry and leaves other packs untouched', t => {
    const {window, hooks} = boot(t);
    const html = window.document.createElement('div');
    html.innerHTML = '<li class="document" data-entry-id="1"><a class="entry-name">skill.hunt</a></li>';
    const entry = html.querySelector('a');
    const index = new Map([['1', {name: 'skill.hunt'}]]);
    const render = collection => hooks.get('renderCompendium')({collection: {collection, index}}, html);
    render('world.demo');
    assert.equal(entry.textContent, 'skill.hunt');
    render('heart.classes');
    assert.equal(entry.textContent, 'Hunt');
    assert.equal(index.get('1').name, 'skill.hunt');
});

test('a nested child survives the flattened parent update and reloading the parent', async t => {
    const {CONFIG, foundry} = boot(t);
    foundry.utils.randomID = () => 'child';
    const Item = CONFIG.Item.documentClass;
    const parent = new Item({_id: 'parent', type: 'class', system: {children: {}}});
    const update = t.mock.method(parent, 'update');
    await parent.addChildren([{documentName: 'Item', type: 'ability', system: {active: true, children: {}}}]);
    const [changes] = update.mock.calls[0].arguments;
    assert.equal(changes['system.children.child.system.active'], true);
    assert.deepEqual(changes['system.children.child.system.children'], {});
    const reloaded = new Item(structuredClone(parent.toObject()));
    const child = reloaded.getEmbeddedDocument('@Item', 'child');
    assert.equal(child.uuid, 'Item.parent.@Item.child');
    assert.equal(child.type, 'ability');
    assert.equal(child.system.active, true);
    assert.notEqual(child, parent.children.get('child'));
});

test('class traits contribute dice through actor effects without changing stored traits', async t => {
    const {CONFIG, game, foundry} = boot(t);
    let id = 0;
    foundry.utils.randomID = () => String(++id);
    const system = {skills: {hunt: {value: false}}, domains: {wild: {value: false}}};
    const actor = new CONFIG.Actor.documentClass({
        _id: 'hero', type: 'character', system: structuredClone(system), items: []
    });
    game.actors.set(actor.id, actor);
    const item = new CONFIG.Item.documentClass({
        _id: 'class', type: 'class', system: {children: {}, core_skill: 'hunt', core_domain: 'wild'}
    }, {parent: actor});
    actor.items.push(item);
    const pool = async () => {
        actor.system = structuredClone(system);
        actor.applyActiveEffects();
        const roll = await game.heart.rolls.HeartRoll.build({
            character: actor.id, difficulty: 'standard', skill: 'hunt', domain: 'wild', mastery: false, helpers: []
        });
        return roll._formula;
    };
    assert.equal(await pool(), '{1d10[Base], 1d10[Hunt], 1d10[Wild]}kh');
    assert.equal(actor.heart_effects.size, 2);
    assert.equal(item.heart_effects.size, 2);
    assert.equal(item.effects.size, 0);
    actor.items.pop();
    assert.equal(await pool(), '{1d10[Base]}kh');
});

test('active class, calling and owned abilities grant skills and domains; nested grants need an active parent', async t => {
    const {CONFIG, game} = boot(t);
    const templates = game.model.Actor.templates;
    const system = structuredClone(Object.assign({}, ...game.model.Actor.character.templates.map(name => templates[name])));
    const actor = new CONFIG.Actor.documentClass({_id: 'hero', type: 'character', system: structuredClone(system), items: []});
    game.actors.set(actor.id, actor);
    const ability = (active, grants = {}, children = {}) => ({type: 'ability', system: {active, grants, children}});
    const Item = CONFIG.Item.documentClass;
    const class_ = new Item({_id: 'class', type: 'class', system: {core_skill: '', core_domain: '', children: {
        endure: ability(true, {skills: {endure: true}}),
        cursed: ability(false, {domains: {cursed: true}}),
        unchosen: ability(true, {skills: {sneak: false, flying: true}}),
        spell: ability(false, {}, {kill: ability(true, {skills: {kill: true}})}),
        oath: ability(true, {}, {wild: ability(true, {domains: {wild: true}}), hunt: ability(false, {skills: {hunt: true}})}),
        bag: {type: 'equipment', system: {active: true, grants: {skills: {mend: true}}}}
    }}}, {parent: actor});
    const calling = new Item({_id: 'calling', type: 'calling', system: {children: {
        methods: ability(true, {skills: {discern: true}})
    }}}, {parent: actor});
    const owned = new Item({_id: 'owned', type: 'ability', ...ability(true, {domains: {haven: true}})}, {parent: actor});
    const shelved = new Item({_id: 'shelved', type: 'ability', ...ability(false, {skills: {compel: true}})}, {parent: actor});
    actor.items.push(class_, calling, owned, shelved);
    class_.children;

    const traits = () => {
        actor.system = structuredClone(system);
        actor.applyActiveEffects();
        const on = group => Object.keys(actor.system[group]).filter(id => actor.system[group][id].value).sort();
        return {skills: on('skills'), domains: on('domains')};
    };
    assert.deepEqual(traits(), {skills: ['discern', 'endure'], domains: ['haven', 'wild']});
    const ids = [...actor.heart_effects.keys()];
    assert.deepEqual([...actor.heart_effects.keys()], ids, 'derived effect ids stay stable between reads');

    const roll = await game.heart.rolls.HeartRoll.build({
        character: actor.id, difficulty: 'standard', skill: 'endure', domain: 'wild', mastery: false, helpers: []
    });
    assert.equal(roll._formula, '{1d10[Base], 1d10[Endure], 1d10[Wild]}kh');

    // Foundry re-prepares the actor before HeartItem#_onUpdate refreshes cached children.
    await class_.update({'system.children.cursed.system.active': true, 'system.children.endure.system.active': false});
    await class_.update({'system.children.spell.system.active': true, 'system.children.oath.system.active': false});
    await owned.update({'system.active': false});
    await shelved.update({'system.active': true});
    assert.deepEqual(traits(), {skills: ['compel', 'discern', 'kill'], domains: ['cursed']});
    assert.equal(class_.children.get('cursed').system.active, false, 'the cache is stale but grants are not');
});

test('the ability sheet shows its grants as editable trait checkboxes', async t => {
    const {CONFIG, foundry, window} = boot(t);
    const item = new CONFIG.Item.documentClass({_id: 'ability', type: 'ability', name: 'Gut Instinct', system: {
        active: true, description: '', type: 'minor', grants: {skills: {kill: true}, domains: {}}, children: {}
    }});
    const render = async editable => {
        const element = window.document.createElement('div');
        element.innerHTML = await foundry.applications.handlebars.renderTemplate('heart:items/ability/sheet.html', {
            document: item, item, system: item.system, editable, user: {isGM: true},
            skills: {evade: 'Evade', kill: 'Kill'}, domains: {wild: 'Wild'}
        });
        return name => element.querySelector(`input[name="system.grants.${name}"]`);
    };
    let input = await render(true);
    assert.equal(input('skills.kill').checked, true);
    assert.equal(input('skills.evade').checked, false);
    assert.equal(input('domains.wild').disabled, false);
    input = await render(false);
    assert.equal(input('skills.kill').checked, true);
    assert.equal(input('domains.wild').disabled, true);
});

test('item links support native preview clicks and synchronous drag data; other links use core', async t => {
    const {CONFIG, window, foundry} = boot(t);
    const item = {uuid: 'Item.parent.@Item.child', name: 'Test', type: 'tag', documentName: 'Item'};
    item.sheet = {getData: () => ({item}), render: t.mock.fn()};
    foundry.utils.fromUuid = async uuid => uuid === item.uuid ? item : null;
    const editor = CONFIG.ux.TextEditor;
    Object.getPrototypeOf(editor)._createContentLink = () => 'core';
    assert.equal(await editor._createContentLink(['', 'UUID', 'Actor.other']), 'core');
    const preview = await editor._createContentLink(['', 'UUID', item.uuid]);
    window.ChatMessage.prototype.renderHTML = async () => preview;
    const html = await new CONFIG.ChatMessage.documentClass().renderHTML();
    html.querySelector('[data-action=view] span').click();
    await setImmediate();
    assert.equal(item.sheet.render.mock.callCount(), 1);
    const event = new window.Event('dragstart', {bubbles: true});
    event.dataTransfer = {setData: t.mock.fn()};
    html.querySelector('.item').dispatchEvent(event);
    const [format, payload] = event.dataTransfer.setData.mock.calls[0].arguments;
    assert.equal(format, 'text/plain');
    assert.deepEqual(JSON.parse(payload), {type: 'Item', uuid: item.uuid});
});
