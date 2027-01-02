import {grantEffects} from './grants';

export default {
    'ability': function Ability(item) {
        const effectIds = new Map();
        return new Proxy({}, {
            get(_, name) {
                if (name === 'abilities') {
                    return item.children.filter(child => child.type === "ability");
                }

                if (name === 'effects') {
                    return grantEffects(item, effectIds);
                }
            }
        });
    }
}