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

test('startup dialog binds the current version and respects the opt-out', async t => {
    const {game, hooks, foundry, window} = boot(t);
    game.system = manifest;
    game.i18n.translations = {heart: {versions: [{version: `v${manifest.version}`}]}};
    const element = window.document.createElement('div');
    foundry.applications.ux = {Tabs: class {
        constructor(options) { this.options = options; }
        bind(root) {
            assert.ok(root.querySelector(`${this.options.navSelector} [data-tab="${this.options.initial}"]`));
        }
    }};
    const wait = t.mock.fn(options => {
        element.innerHTML = options.content;
        options.render({}, {element});
        options.buttons.find(button => button.action === 'prevent').callback();
    });
    foundry.applications.api.DialogV2.wait = wait;
    await hooks.get('ready')();
    await hooks.get('ready')();
    assert.equal(wait.mock.callCount(), 1);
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

test('nested children update the parent and class effects coexist with read-only v14 effects', async t => {
    const {CONFIG, foundry} = boot(t);
    let id = 0;
    foundry.utils.randomID = () => String(++id);
    foundry.utils.flattenObject = data => Object.fromEntries(
        Object.entries(data).flatMap(([path, children]) =>
            Object.entries(children).map(([id, child]) => [`${path}.${id}`, child]))
    );
    const parent = new CONFIG.Item.documentClass({
        _id: 'parent', type: 'class', system: {children: {}, core_skill: 'hunt', core_domain: 'wild'}
    });
    parent.update = t.mock.fn();
    await parent.addChildren([{documentName: 'Item', type: 'ability', system: {children: {}}}]);
    assert.equal(parent.update.mock.calls[0].arguments[0]['system.children.1'].type, 'ability');
    assert.equal(parent.getEmbeddedDocument('@Item', '1').uuid, 'Item.parent.@Item.1');
    const changes = Array.from(parent.heart_effects.values(), effect => effect.system.changes[0]);
    assert.deepEqual(changes.map(change => change.key), ['system.skills.hunt.value', 'system.domains.wild.value']);
    assert.ok(changes.every(change => change.type === 'override' && change.value));
    assert.equal(parent.effects.size, 0);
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
