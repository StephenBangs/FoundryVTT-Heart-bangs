import chatTemplateHTML from './roll.html';
import './roll.sass';

const fallout_results = {
    'no-fallout': (total, totalStress) => total > totalStress,
    'minor-fallout': (total, totalStress) => total <= totalStress && total <= 6,
    'major-fallout': (total, totalStress) => total <= totalStress && total > 6
};

export function initialise() {
    game.heart.fallout_results = Object.keys(fallout_results);
}

export default class FalloutRoll extends Roll {
    static get CHAT_TEMPLATE() { return chatTemplateHTML.path; }

    static get requirements() {
        const characters = game.actors.filter(x => x.type === 'character');
        return {
            character: {
                label: game.i18n.localize(`heart.character.label-single`),
                options: characters.reduce((map, char) => {
                    map[char.id] = char.name
                    return map;
                }, {})
            }, 
        }
    }

    static build({character}={}, data={}, options={}) {
        return new Promise((resolve, reject) => {
            const requirements = this.requirements;
        
            if(character !== undefined) delete requirements.character;

            const buildData = {character};
            if(Object.keys(requirements).length > 0) {
                game.heart.applications.RequirementApplication.build({
                    requirements,
                    callback: moreData => {
                        foundry.utils.mergeObject(buildData, moreData)
                        resolve(this._build(buildData, data, options));
                    },
                    type: 'prepare-fallout-roll',
                });
            } else {
                return resolve(this._build(buildData, data, options));
            }
        })
    }

    static _build({character}, data={}, options={}) {
        const actor = game.actors.get(character).proxy;
        options.character = character;
        options.totalStress = actor.totalStress;
        return new this('1d12', data, options);
    }

    get result() {
        return Object.keys(fallout_results).find(result => fallout_results[result](this.total, this.options.totalStress));
    }

    async render(chatOptions = {}) {
        const {isPrivate, message, showClearStressButton = message?.showClearStressButton ?? false} = chatOptions;

        // Execute the roll, if needed
        if (!this._evaluated) await this.evaluate();

        const description = game.i18n.format('heart.rolls.fallout-roll.description(totalStress)', {
            totalStress: this.options.totalStress
        });

        // Define chat data
        const chatData = {
            description: isPrivate ? '???' : description,
            formula: isPrivate ? "???" : this._formula,
            flavor: isPrivate ? null : chatOptions.flavor,
            user: chatOptions.user ?? game.user.id,
            tooltip: isPrivate ? "" : await this.getTooltip(),
            total: isPrivate ? "?" : this.total,
            result: isPrivate ? "?" : this.result,
            showClearStressButton: isPrivate ? false : showClearStressButton,
        };

        // Render the roll display template
        return foundry.applications.handlebars.renderTemplate(chatOptions.template ?? this.constructor.CHAT_TEMPLATE, chatData);
    }

    async clearStress(msg) {
        if (!msg.showClearStressButton) return;
        const actor = game.actors.get(this.options.character || msg.rolls[0].options.character || msg.speaker.actor);
        const minor = this.result === 'minor-fallout';
        const resistance = minor && await game.heart.applications.RequirementApplication.chooseResistance(
            'clear-stress', msg.getFlag('heart', 'stress-resistance') || msg.stressRoll?.options.resistance
        );
        if (minor && !resistance) return;
        const confirmed = await foundry.applications.api.DialogV2.confirm({
            window: {title: game.i18n.localize('heart.rolls.fallout-roll.confirm-title')},
            content: game.i18n.format(`heart.rolls.fallout-roll.confirm-${minor ? 'minor' : 'major'}`, {
                name: foundry.utils.escapeHTML(actor.name),
                resistance: minor ? game.i18n.localize(`heart.resistance.${resistance}`) : ''
            })
        });
        if (!confirmed || !msg.showClearStressButton) return;

        await msg.updateStress(actor, 'clear-stress', () => {
            const keys = minor ? [resistance] : Object.keys(actor.system.resistances);
            const changes = {};
            for (const key of keys) {
                if (actor.system.resistances[key].value) changes[`system.resistances.${key}.value`] = 0;
            }
            return changes;
        });
    }
}