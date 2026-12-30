import {grantEffects} from '../ability/grants';

export default {
    'class': function Class(item) {
        const skillId = foundry.utils.randomID();
        const domainId = foundry.utils.randomID();
        const grantIds = new Map();
        return {
            get effects() {
                const effect = (_id, name, key) => new CONFIG.ActiveEffect.documentClass({
                    _id,
                    name,
                    transfer: true,
                    system: {changes: [{key, value: true, type: "override", priority: 0}]}
                }, {parent: item});

                const effects = [];
                const {core_skill, core_domain} = item.system;
                if (game.heart.skills.includes(core_skill)) {
                    effects.push(effect(skillId, "Core Skill from Class", `system.skills.${core_skill}.value`));
                }
                if (game.heart.domains.includes(core_domain)) {
                    effects.push(effect(domainId, "Core Domain from Class", `system.domains.${core_domain}.value`));
                }
                effects.push(...grantEffects(item, grantIds));
                return effects;
            }
        };
    }
}