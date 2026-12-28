export default {
    'class': function Class(item) {
        return {
            get effects() {
                const effect = (name, key) => new CONFIG.ActiveEffect.documentClass({
                    _id: foundry.utils.randomID(),
                    name,
                    transfer: true,
                    system: {changes: [{key, value: true, type: "override", priority: 0}]}
                }, {parent: item});

                return [
                    effect("Core Skill from Class", `system.skills.${item.system.core_skill}.value`),
                    effect("Core Domain from Class", `system.domains.${item.system.core_domain}.value`)
                ];
            }
        };
    }
}