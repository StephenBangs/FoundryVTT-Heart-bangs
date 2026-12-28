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
