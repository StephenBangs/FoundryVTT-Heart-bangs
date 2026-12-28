export default {
    'ability': function Ability(item) {
        return new Proxy({}, {
            get(_, name) {
                if (name === 'abilities') {
                    return item.children.filter(child => child.type === "ability");
                }
            }
        });
    }
}