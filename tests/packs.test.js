const {test} = require('node:test');
const assert = require('node:assert/strict');
const {cpSync, mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const translations = require('../dist/lang/en.json');
const model = require('../dist/template.json');

const traits = {
    skills: Object.keys(model.Actor.templates.skills.skills),
    domains: Object.keys(model.Actor.templates.domains.domains),
};
const resistances = Object.keys(model.Actor.templates.resistance.resistances);

// Read a copy so a running Foundry holding the LevelDB lock cannot break the test.
async function readPack(name) {
    const {extractPack} = await import('@foundryvtt/foundryvtt-cli');
    const dir = mkdtempSync(join(tmpdir(), `heart-${name}-`));
    try {
        cpSync(join(__dirname, '../dist/packs', name), join(dir, 'pack'), {recursive: true});
        const items = [];
        const walk = item => {
            items.push(item);
            Object.values(item.system?.children ?? {}).forEach(walk);
        };
        await extractPack(join(dir, 'pack'), join(dir, 'out'), {transformEntry: item => {
            if (item._key.startsWith('!items!')) walk(item);
            return false;
        }});
        return items;
    } finally {
        rmSync(dir, {recursive: true, force: true});
    }
}

const packs = Promise.all(['callings', 'classes', 'fallouts', 'tags'].map(readPack)).then(items => items.flat());
const text = key => translations[`heart.${key}`];

test('every pack name and description key has English text', async () => {
    const missing = (await packs).flatMap(item => [item.name, item.system.description])
        .filter(key => /^(class|calling|fallout|tag)\./.test(key ?? '') && text(key) === undefined);
    assert.deepEqual([...new Set(missing)], []);
});

test('pack equipment and resources carry valid dice, resistances and domains', async () => {
    const items = await packs;
    const dice = ['d4', 'd6', 'd8', 'd10', 'd12'];
    for (const item of items.filter(item => item.type === 'equipment')) {
        assert.ok(dice.includes(item.system.die_size), `${item.name} die size`);
        const listed = item.system.resistances ?? [];
        assert.ok(Array.isArray(listed), `${item.name} resistances must be a list`);
        assert.ok(listed.every(id => resistances.includes(id)), `${item.name} resistances`);
        if (item.system.type === 'mend') assert.ok(listed.length, `${item.name} must say what it mends`);
    }
    const resources = items.filter(item => item.type === 'resource');
    assert.equal(resources.length, 9);
    for (const item of resources) {
        assert.ok(dice.includes(item.system.die_size), `${item.name} die size`);
        assert.ok(traits.domains.includes(item.system.domain), `${item.name} domain`);
    }
});

test('ability grants name valid traits that their rules text mentions', async () => {
    const abilities = (await packs).filter(item => item.type === 'ability');
    let granted = 0;
    for (const ability of abilities) {
        assert.deepEqual(Object.keys(ability.system.grants).sort(), ['domains', 'skills'], ability.name);
        for (const [kind, ids] of Object.entries(ability.system.grants)) {
            for (const [id, value] of Object.entries(ids)) {
                granted++;
                assert.equal(value, true);
                assert.ok(traits[kind].includes(id), `${ability.name} grants unknown ${kind} ${id}`);
                assert.match(text(ability.system.description), new RegExp(`\\b${id}\\b`, 'i'), ability.name);
            }
        }
    }
    assert.equal(granted, 72);
});
