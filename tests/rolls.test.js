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
    const Message = CONFIG.ChatMessage.documentClass;
    const stressCard = async (resistance = 'blood') => {
        const roll = await game.heart.rolls.StressRoll.build({
            result: 'failure', die_size: 'd4', character: actor.id, resistance, ignoreProtection: false
        });
        return new Message({rolls: [await roll.evaluate()]});
    };
    return {actor, game, window, foundry, Message, stressCard, ...game.heart.rolls};
}

async function cardAction(msg, action) {
    const html = await msg.renderHTML();
    const target = html.querySelector(`[data-action="${action}"]`);
    assert.ok(target, action);
    return () => msg._onHeartClick({target, preventDefault() {}});
}

test('Heart pools include trained traits, exclude self-help and never drop the last die', async t => {
    const {HeartRoll} = setup(t);
    const build = (difficulty, skill = null) => HeartRoll.build({
        character: 'hero', difficulty, skill, domain: 'wild', helpers: ['hero'], mastery: false
    });
    const risky = await build('risky', 'hunt');
    assert.equal(risky._formula, '{1d10[Base], 1d10[Hunt]}dh1kh');
    risky.total = 1;
    assert.equal(risky.result, 'critical_failure');
    for (const roll of [await build('risky'), await build('dangerous', 'hunt')]) {
        assert.equal(roll._formula, '1d10');
        for (const total of [1, 9]) {
            roll.total = total;
            assert.equal(roll.result, 'failure');
        }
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

test('chained minor fallout suggests the last track but clears only the confirmed choice', async t => {
    const {actor, game, foundry, Message, HeartRoll, window} = setup(t);
    actor.system.resistances.mind.value = 8;
    const roll = await HeartRoll.build({
        character: 'hero', difficulty: 'standard', skill: null, domain: null, mastery: false, helpers: []
    });
    const msg = new Message({rolls: [await roll.evaluate()]});
    game.heart.applications.RequirementApplication.build = options => {
        if (options.type === 'prepare-stress-roll') {
            return options.callback({die_size: 'd4', resistance: 'blood', ignoreProtection: false});
        }
        const form = window.document.createElement('div');
        form.innerHTML = window.Handlebars.partials['heart:applications/requirement-form/application.html']({options});
        assert.equal(form.querySelector('option[selected]').value, 'blood');
        options.callback({resistance: 'mind'});
    };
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
    assert.equal(msg.falloutRoll.options.totalStress, 13);
    foundry.applications.api.DialogV2.confirm = async () => false;
    await click('clear-stress');
    assert.equal(actor.proxy.totalStress, 13);
    foundry.applications.api.DialogV2.confirm = async () => true;
    await click('clear-stress');
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal(actor.system.resistances.mind.value, 0);
    const html = await msg.renderHTML();
    assert.equal(html.querySelectorAll('.dice-roll').length, 3);
    assert.equal(html.querySelector('button'), null);
    msg.isContentVisible = false;
    const hidden = await msg.renderHTML();
    assert.equal(hidden.querySelectorAll('.dice-roll').length, 1);
    assert.equal(hidden.querySelector('button'), null);
});

test('pending, failed and repeated Take Stress clicks cannot double-apply a card', {timeout: 3000}, async t => {
    const {actor, stressCard} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const pending = Promise.withResolvers();
    const save = t.mock.method(msg, 'update', () => pending.promise);
    const first = take();
    await setImmediate();
    await take();
    assert.equal(save.mock.callCount(), 1);
    assert.equal(actor.system.resistances.blood.value, 2);
    pending.reject(new Error('Message update refused'));
    await assert.rejects(first, /Message update refused/);
    assert.equal(actor.system.resistances.blood.value, 2);
    assert.equal(msg.showTakeStressButton, true);
    save.mock.restore();
    await take();
    await take();
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal(msg.showTakeStressButton, false);
});

test('taking stress uses the latest track value after the card is saved', async t => {
    const {actor, stressCard} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const save = msg.update.bind(msg);
    t.mock.method(msg, 'update').mock.mockImplementationOnce(async changes => {
        await actor.update({'system.resistances.blood.value': 6});
        return save(changes);
    });
    await take();
    assert.equal(actor.system.resistances.blood.value, 9);
});

test('a hook veto cannot consume an unapplied roll or make an applied roll repeatable', async t => {
    const {actor, stressCard} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const save = t.mock.method(msg, 'update');
    save.mock.mockImplementationOnce(async () => undefined);
    await assert.rejects(take(), /stress update/);
    assert.equal(actor.system.resistances.blood.value, 2);
    assert.equal(msg.showTakeStressButton, true);

    const update = t.mock.method(actor, 'update');
    update.mock.mockImplementationOnce(async () => undefined);
    await assert.rejects(take(), /stress update/);
    assert.equal(msg.showTakeStressButton, true);
    assert.equal(msg.showFalloutRollButton, false);

    save.mock.mockImplementationOnce(async () => undefined, save.mock.callCount() + 1);
    await assert.rejects(take(), /stress update/);
    await take();
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal(msg.showTakeStressButton, false);
});

test('stress and clearing require update access to both actor and message, including stale buttons', async t => {
    const {actor, stressCard, FalloutRoll, Message} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const roll = await FalloutRoll.build({character: actor.id});
    const fallout = new Message({rolls: [await roll.evaluate()]});
    const clear = await cardAction(fallout, 'clear-stress');
    const save = t.mock.method(actor, 'update');
    for (const actorOwned of [false, true]) {
        actor.isOwner = actorOwned;
        msg.isOwner = fallout.isOwner = !actorOwned;
        assert.equal((await msg.renderHTML()).querySelector('button'), null);
        assert.equal((await fallout.renderHTML()).querySelector('button'), null);
        await take();
        await clear();
    }
    assert.equal(save.mock.callCount(), 0);
    assert.equal(actor.proxy.totalStress, 5);
});

test('fully absorbed stress consumes the card without offering fallout on existing stress', async t => {
    const {actor, stressCard} = setup(t);
    actor.system.resistances.blood.protection = 5;
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    await take();
    assert.equal(actor.proxy.totalStress, 5);
    assert.equal((await msg.renderHTML()).querySelector('button'), null);
    assert.equal(msg.showFalloutRollButton, false);
});

test('closing stress and resistance forms leaves the cards usable', {timeout: 3000}, async t => {
    const {actor, stressCard, game, foundry, HeartRoll, Message, FalloutRoll} = setup(t);
    foundry.appv1.api.FormApplication.prototype.render = function() { return this.close(); };
    const roll = await HeartRoll.build({
        character: actor.id, difficulty: 'standard', skill: null, domain: null, mastery: false, helpers: []
    });
    const heart = new Message({rolls: [await roll.evaluate()]});
    const prepare = await cardAction(heart, 'roll-stress');
    await prepare();
    assert.equal(heart.showStressRollButton, true);
    const falloutRoll = await FalloutRoll.build({character: actor.id});
    const fallout = new Message({rolls: [await falloutRoll.evaluate()]});
    const clear = await cardAction(fallout, 'clear-stress');
    await clear();
    assert.equal(fallout.showClearStressButton, true);
    const msg = await stressCard('');
    const take = await cardAction(msg, 'take-stress');
    await take();
    assert.equal(actor.proxy.totalStress, 5);
    assert.equal(msg.showTakeStressButton, true);
    game.heart.applications.RequirementApplication.build = ({callback}) => callback({resistance: 'mind'});
    await take();
    assert.equal(actor.system.resistances.mind.value, 7);
    assert.equal(msg.showFalloutRollButton, true);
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
