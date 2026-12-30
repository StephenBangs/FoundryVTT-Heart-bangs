const KINDS = ['skills', 'domains'];

function grantedIds(grants) {
    if (Array.isArray(grants)) return grants;
    return Object.keys(grants ?? {}).filter(id => grants[id]);
}

// Walk source data, not the cached child documents: Foundry re-prepares the actor before
// HeartItem#_onUpdate refreshes those caches. Nested abilities only count under an active parent.
function* activeChildGrants(children, path) {
    for (const [id, ability] of Object.entries(children ?? {})) {
        if (ability?.type !== 'ability' || !ability.system?.active) continue;
        yield* abilityGrants(ability, `${path}.${id}`);
    }
}

function* abilityGrants(ability, path) {
    for (const kind of KINDS) {
        for (const id of grantedIds(ability.system?.grants?.[kind])) {
            yield {ability, kind, id, key: `${path}.${kind}.${id}`};
        }
    }
    yield* activeChildGrants(ability.system?.children, path);
}

export function grantEffects(item, effectIds) {
    const grants = item.type === 'ability'
        ? (item.system.active ? abilityGrants(item, item.id) : [])
        : activeChildGrants(item.system.children, item.id);

    const effects = [];
    for (const {ability, kind, id, key} of grants) {
        if (!game.heart[kind].includes(id)) continue;
        if (!effectIds.has(key)) effectIds.set(key, foundry.utils.randomID());
        effects.push(new CONFIG.ActiveEffect.documentClass({
            _id: effectIds.get(key),
            name: globalThis.localizeHeart?.(ability.name) ?? ability.name,
            transfer: true,
            system: {changes: [{key: `system.${kind}.${id}.value`, value: true, type: "override", priority: 0}]}
        }, {parent: item}));
    }
    return effects;
}
