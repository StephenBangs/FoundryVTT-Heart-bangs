const {test} = require('node:test');
const assert = require('node:assert/strict');
const {setImmediate} = require('node:timers/promises');
const {boot} = require('./foundry');

function setup(t) {
    const {game, CONFIG, window, foundry} = boot(t);
    const actor = new CONFIG.Actor.documentClass({
        _id: 'hero', name: 'Hero', type: 'character', isOwner: true, items: [],
        system: {
            skills: {hunt: {value: true}}, domains: {wild: {value: false}},
            resistances: {blood: {value: 2, protection: 1}, mind: {value: 3, protection: 0}}
        }
    });
    game.actors.set(actor.id, actor);
    actor.update = async changes => {
        for (const [key, value] of Object.entries(changes)) {
            const [, , resistance] = key.split('.');
            actor.system.resistances[resistance].value = value;
        }
    };
    return {actor, game, window, foundry, Message: CONFIG.ChatMessage.documentClass, ...game.heart.rolls};
}

test('Heart pools include trained traits, exclude self-help and never drop the last die', async t => {
    const {HeartRoll} = setup(t);
    const build = (difficulty, skill = null) => HeartRoll.build({
        character: 'hero', difficulty, skill, domain: 'wild', helpers: ['hero'], mastery: false
    });
    const risky = await build('risky', 'hunt');
    assert.equal(risky._formula, '{1d10[Base], 1d10[Hunt]}dh1kh');
    for (const roll of [await build('risky'), await build('dangerous', 'hunt')]) {
        assert.equal(roll._formula, '1d10');
        roll.total = 10;
        assert.equal(roll.result, 'success_at_a_cost');
    }
    const impossible = await build('impossible');
    assert.equal(impossible._formula, '0');
    assert.equal(impossible.result, 'failure');
});

test('request icon creates a roll for the selected owner with form choices', async t => {
    const {window, Message} = setup(t);
    const request = {characters: ['hero'], difficulty: 'standard', skills: ['hunt'], domains: [], validHelpers: []};
    const msg = new Message({flags: {heart: {'roll-request': request}}});
    const send = t.mock.fn();
    window.Roll.prototype.toMessage = send;
    const html = await msg.renderHTML();
    html.querySelector('[name=mastery]').checked = true;
    html.querySelector('button span').click();
    await setImmediate();
    assert.equal(send.mock.callCount(), 1);
    const call = send.mock.calls[0];
    assert.equal(call.arguments[0].speaker.actor, 'hero');
    assert.equal(call.this.options.mastery, true);
    assert.equal(call.this.options.skill, 'hunt');
    msg.isContentVisible = false;
    assert.equal((await msg.renderHTML()).querySelector('form'), null);
});

test('chat rerenders advance stress and fallout once, respect protection and confirm minor clearing', async t => {
    const {actor, game, foundry, Message, HeartRoll} = setup(t);
    const roll = await HeartRoll.build({
        character: 'hero', difficulty: 'standard', skill: null, domain: null, mastery: false, helpers: []
    });
    const msg = new Message({rolls: [await roll.evaluate()]});
    game.heart.applications.RequirementApplication.build = ({callback}) =>
        callback({die_size: 'd4', resistance: 'blood', ignoreProtection: false});
    async function click(action) {
        const html = await msg.renderHTML();
        assert.deepEqual(Array.from(html.querySelectorAll('button'), button => button.dataset.action), [action]);
        html.querySelector('button span').click();
        await setImmediate();
    }
    await click('roll-stress');
    await click('take-stress');
    assert.equal(actor.system.resistances.blood.value, 5);
    await click('roll-fallout');
    assert.equal(msg.falloutRoll.options.totalStress, 8);
    foundry.applications.api.DialogV2.confirm = async () => false;
    await click('clear-stress');
    assert.equal(actor.proxy.totalStress, 8);
    foundry.applications.api.DialogV2.confirm = async () => true;
    await click('clear-stress');
    assert.equal(actor.system.resistances.blood.value, 0);
    assert.equal(actor.system.resistances.mind.value, 3);
    const html = await msg.renderHTML();
    assert.equal(html.querySelectorAll('.dice-roll').length, 3);
    assert.equal(html.querySelector('button'), null);
    msg.isContentVisible = false;
    const hidden = await msg.renderHTML();
    assert.equal(hidden.querySelectorAll('.dice-roll').length, 1);
    assert.equal(hidden.querySelector('button'), null);
});

test('standalone fallout uses the selected actor, including the major and no-fallout boundaries', async t => {
    const {actor, Message, FalloutRoll, foundry} = setup(t);
    actor.system.resistances.mind.value = 5;
    const roll = await FalloutRoll.build({character: actor.id});
    const msg = new Message({rolls: [await roll.evaluate()]});
    roll.total = 8;
    assert.equal((await msg.renderHTML()).querySelector('button'), null);
    roll.total = 7;
    assert.equal(roll.result, 'major-fallout');
    foundry.applications.api.DialogV2.confirm = async () => true;
    await roll.clearStress(msg);
    assert.equal(actor.proxy.totalStress, 0);
    assert.equal(msg.showClearStressButton, false);
});

test('stress cannot heal through protection and can bypass it when requested', async t => {
    const {actor, StressRoll} = setup(t);
    actor.system.resistances.blood.protection = 5;
    const roll = await StressRoll.build({
        result: 'failure', die_size: 'd4', character: actor.id, resistance: 'blood', ignoreProtection: false
    });
    await assert.rejects(roll.takeStress(), /unevaluated/);
    await roll.evaluate();
    await roll.takeStress();
    assert.equal(actor.system.resistances.blood.value, 2);
    await roll.takeStress(actor.id, 'blood', true);
    assert.equal(actor.system.resistances.blood.value, 6);
});
