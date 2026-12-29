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

test('helpers need a relevant trait, count once and still share risk when the roller is untrained', async t => {
    const {actor, game, HeartRoll, Message} = setup(t);
    actor.system.skills.hunt.value = false;
    for (const [id, hunt, wild] of [['Hunter', true, false], ['Guide', false, true], ['Other', false, false]]) {
        game.actors.set(id, {id, name: id, type: 'character',
            system: {skills: {hunt: {value: hunt}}, domains: {wild: {value: wild}}}});
    }
    const build = helpers => HeartRoll.build({
        character: actor.id, skill: 'hunt', domain: 'wild', difficulty: 'dangerous', mastery: false, helpers
    });
    const exhausted = await build(['Hunter', 'Hunter', 'Other', actor.id]);
    assert.equal(exhausted._formula, '1d10');
    assert.equal(exhausted.options.result_set, 'difficult');
    const roll = await build(['Hunter', 'Guide', 'Other', 'deleted']);
    assert.equal(roll._formula, '{1d10[Base], 1d10[Hunter], 1d10[Guide]}dh2kh');
    const msg = new Message({rolls: [await roll.evaluate()]});
    const html = await msg.renderHTML();
    assert.match(html.textContent, /Hunter, Guide/);
    msg.isContentVisible = false;
    assert.doesNotMatch((await msg.renderHTML()).textContent, /Hunter|Guide/);
});

test('normal and exhausted results use different stress outcomes at the extremes', async t => {
    const {HeartRoll, StressRoll} = setup(t);
    const build = difficulty => HeartRoll.build({
        character: 'hero', difficulty, skill: null, domain: null, mastery: false, helpers: []
    });
    const normal = await build('standard');
    const difficult = await build('risky');
    for (const [total, result] of [[1, 'critical_failure'], [5, 'failure'], [6, 'success_at_a_cost'],
        [7, 'success_at_a_cost'], [8, 'success'], [10, 'critical_success']]) {
        normal.total = total;
        assert.equal(normal.result, result);
    }
    for (const [roll, formula] of [[normal, '2 * {d6}'], [difficult, 'd6']]) {
        roll.total = 1;
        const stress = await StressRoll.build({
            character: 'hero', result: roll.result, die_size: 'd6', resistance: 'blood', ignoreProtection: false
        });
        assert.equal(stress._formula, formula);
    }
});

test('only a passive normal 6–7 steps down incoming stress, with a D4 minimum', async t => {
    const {game, Message, HeartRoll, ItemRoll} = setup(t);
    async function stress(difficulty, total, die, passive) {
        const roll = await HeartRoll.build({
            character: 'hero', difficulty, skill: null, domain: null, mastery: false, helpers: []
        });
        const msg = new Message({rolls: [await roll.evaluate()]});
        roll.total = total;
        game.heart.applications.RequirementApplication.build = ({requirements, callback}) => {
            assert.equal(!!requirements.passive, total === 6 || total === 7);
            callback({die_size: die, passive, resistance: 'blood', ignoreProtection: false});
        };
        const prepare = await cardAction(msg, 'roll-stress');
        await prepare();
        return msg.stressRoll._formula;
    }
    assert.equal(await stress('standard', 6, 'd6', true), 'd4');
    assert.equal(await stress('standard', 7, 'd4', true), 'd4');
    assert.equal(await stress('standard', 7, 'd8', false), 'd8');
    assert.equal(await stress('risky', 10, 'd8', false), 'd8');
    const item = {system: {die_size: 'd6'}};
    assert.equal(ItemRoll.build({item}, {}, {stepDecrease: true})._formula, 'd4');
});

test('request icon creates a roll for the selected owner with form choices', async t => {
    const {actor, window, game, Message} = setup(t);
    game.user.isGM = false;
    const request = {characters: ['hero'], difficulty: 'standard', skills: ['hunt'], domains: [], validHelpers: []};
    const msg = new Message({isOwner: false, flags: {heart: {'roll-request': request}}});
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
    actor.isOwner = false;
    html.querySelector('button span').click();
    await setImmediate();
    assert.equal(send.mock.callCount(), 1);
    assert.equal(window.ui.notifications.warn.mock.callCount(), 1);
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

test('two different cards cannot overwrite each other on one character', async t => {
    const {actor, stressCard} = setup(t);
    const update = actor.update.bind(actor);
    actor.update = async changes => {
        await setImmediate();
        return update(changes);
    };
    const first = await cardAction(await stressCard(), 'take-stress');
    const second = await cardAction(await stressCard(), 'take-stress');
    await Promise.all([first(), second()]);
    assert.equal(actor.system.resistances.blood.value, 8);
});

test('a queued card remains available if access is lost before its turn', {timeout: 3000}, async t => {
    const {actor, game, stressCard} = setup(t);
    game.user.isGM = false;
    const first = await cardAction(await stressCard(), 'take-stress');
    const msg = await stressCard();
    const second = await cardAction(msg, 'take-stress');
    const pending = Promise.withResolvers();
    const save = actor.update.bind(actor);
    t.mock.method(actor, 'update').mock.mockImplementationOnce(async changes => {
        await pending.promise;
        return save(changes);
    });
    const saving = first();
    await setImmediate();
    const queued = second();
    await setImmediate();
    actor.isOwner = false;
    pending.resolve();
    await Promise.all([saving, assert.rejects(queued, /permission/)]);
    actor.isOwner = true;
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal(msg.showTakeStressButton, true);
});

test('an error after the actor save does not reopen a spent card', async t => {
    const {actor, stressCard} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const update = actor.update.bind(actor);
    t.mock.method(actor, 'update').mock.mockImplementationOnce(async changes => {
        await update(changes);
        throw new Error('Lost acknowledgement');
    });
    await assert.rejects(take(), /Lost acknowledgement/);
    await take();
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal(msg.showTakeStressButton, false);
    const next = await cardAction(await stressCard(), 'take-stress');
    await next();
    assert.equal(actor.system.resistances.blood.value, 8);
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
    const {actor, game, stressCard, FalloutRoll, Message} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    const roll = await FalloutRoll.build({character: actor.id});
    const fallout = new Message({rolls: [await roll.evaluate()]});
    const clear = await cardAction(fallout, 'clear-stress');
    const save = t.mock.method(actor, 'update');
    game.user.isGM = false;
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

test('players can mark stress but the GM makes the fallout check', async t => {
    const {actor, game, stressCard, FalloutRoll} = setup(t);
    game.user.isGM = false;
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    await take();
    assert.equal(actor.system.resistances.blood.value, 5);
    assert.equal((await msg.renderHTML()).querySelector('button'), null);
    assert.equal(await FalloutRoll.build({character: actor.id}), null);
    game.user.isGM = true;
    msg.isOwner = false;
    const check = await cardAction(msg, 'roll-fallout');
    game.user.isGM = false;
    msg.isOwner = true;
    await check();
    assert.equal(msg.falloutRoll, undefined);
    game.user.isGM = true;
    msg.isOwner = false;
    await check();
    assert.equal(msg.falloutRoll.options.totalStress, 8);
});

test('a vetoed follow-up is reported before showing dice, and can be retried', async t => {
    const {game, stressCard} = setup(t);
    const msg = await stressCard();
    const take = await cardAction(msg, 'take-stress');
    await take();
    const check = await cardAction(msg, 'roll-fallout');
    game.dice3d = {showForRoll: t.mock.fn()};
    t.mock.method(msg, 'update').mock.mockImplementationOnce(async () => undefined);
    await assert.rejects(check(), /stress update/);
    assert.equal(game.dice3d.showForRoll.mock.callCount(), 0);
    assert.equal(msg.showFalloutRollButton, true);
    await check();
    assert.equal(game.dice3d.showForRoll.mock.callCount(), 1);
    assert.equal(msg.showFalloutRollButton, false);
});

test('closing preparation and resistance forms leaves the cards usable', {timeout: 3000}, async t => {
    const {actor, stressCard, game, foundry, HeartRoll, Message, FalloutRoll} = setup(t);
    foundry.appv1.api.FormApplication.prototype.render = function() { return this.close(); };
    assert.equal(await HeartRoll.build(), null);
    assert.equal(await FalloutRoll.build(), null);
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
    t.mock.method(actor, 'update').mock.mockImplementationOnce(async () => undefined);
    await assert.rejects(take(), /stress update/);
    assert.doesNotMatch((await msg.renderHTML()).querySelector('.dice-total').textContent, /Mind/);
    await take();
    assert.equal(actor.system.resistances.mind.value, 7);
    assert.match((await msg.renderHTML()).querySelector('.dice-total').textContent, /Mind Stress/);
    assert.equal(msg.showFalloutRollButton, true);
});

test('standalone fallout uses the selected actor, including the major and no-fallout boundaries', async t => {
    const {actor, Message, FalloutRoll, foundry} = setup(t);
    actor.system.resistances.mind.value = 5;
    const roll = await FalloutRoll.build({character: actor.id});
    const msg = new Message({rolls: [await roll.evaluate()]});
    roll.total = 6;
    assert.equal(roll.result, 'minor-fallout');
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
