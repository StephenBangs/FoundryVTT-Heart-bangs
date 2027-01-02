import chatTemplateHTML from './roll.html';
import {stepDecrease} from '../item-roll/roll';

export default class StressRoll extends Roll {
    static get CHAT_TEMPLATE() { return chatTemplateHTML.path; }

    static get requirements() {
        const characters = game.actors.filter(x => x.type === 'character');
        const results = game.heart.stress_results;
        const die_sizes = game.heart.stress_dice;
        //Prepend resistances array with a blank string so that users don't have to select one
        const resistances = [''].concat(game.heart.resistances);
        let requirements = {
            character: {
                label: game.i18n.localize(`heart.character.label-single`),
                options: characters.reduce((map, char) => {
                    map[char.id] = char.name
                    return map;
                }, {})
            },
            result: {
                label: game.i18n.localize(`heart.result.label-single`),
                options: results.reduce((map, difficulty) => {
                    map[difficulty] = game.i18n.localize(`heart.result.${difficulty}`)
                    return map;
                }, {})
            },
            die_size: {
                label: game.i18n.localize(`heart.die_size.label-single`),
                options: die_sizes.reduce((map, die_size) => {
                    map[die_size] = game.i18n.format(`heart.die_size.d(N)`, {N: die_size.replace(/^d/, '')})
                    return map;
                }, {})
            },
            resistance: undefined,
            ignoreProtection: {
              label: game.i18n.localize(`heart.rolls.stress-roll.ignore-protection`),
              isCheckbox: true,
            }
        };
        if (game.settings.get('heart', 'preSelectStressType')){
          const resistance = {
            label: game.i18n.localize(`heart.resistance.label-single`),
            options: resistances.reduce((map, resistance) => {
                map[resistance] = game.i18n.format(`heart.resistance.${resistance}`)
                if(resistance === "") map[resistance] = resistance
                return map;
            }, {})
          };
          requirements["resistance"] = resistance;
        }
        if (requirements.resistance === undefined) delete requirements.resistance
        return requirements;
    }

    static async build(values = {}, data = {}, options = {}) {
        const requirements = this.requirements;
        const partial = values.result === 'success_at_a_cost' && [6, 7].includes(values.actionTotal);
        if (partial) {
            requirements.passive = {
                label: game.i18n.localize('heart.rolls.stress-roll.passive'),
                isCheckbox: true
            };
        }
        const inputs = await game.heart.applications.RequirementApplication.collect('prepare-stress-roll', requirements, values);
        if (!inputs) return null;
        const die_size = partial && inputs.passive ? stepDecrease(inputs.die_size, game.heart.stress_dice) : inputs.die_size;
        return this._build({...inputs, die_size}, data, options);
    }

    static _build({result, die_size, character, resistance, ignoreProtection}, data={}, options={}) {
        options.result = result;
        options.die_size = die_size;
        options.character = character;
        options.resistance = resistance;
        options.ignoreProtection = ignoreProtection;

        let formula = die_size;
        if(result === 'critical_failure') {
            formula = `2 * {${die_size}}`;
        }

        return new this(formula, data, options);
    }

    async render(chatOptions = {}) {
        const {
            isPrivate, message,
            showTakeStressButton = message?.showTakeStressButton ?? false,
            showFalloutRollButton = message?.showFalloutRollButton ?? false
        } = chatOptions;

        // Execute the roll, if needed
        if (!this._evaluated) await this.evaluate();

        const description = game.i18n.format('heart.rolls.stress-roll.description(die_size)', {
            die_size: this.options.die_size,
            result: game.i18n.localize(`heart.result.${this.options.result}`)
        });

        // Define chat data
        const chatData = {
            character: chatOptions.character || this.options.character,
            description: isPrivate ? '???' : description,
            formula: isPrivate ? "???" : this._formula,
            flavor: isPrivate ? null : chatOptions.flavor,
            user: chatOptions.user ?? game.user.id,
            tooltip: isPrivate ? "" : await this.getTooltip(),
            showTakeStressButton: isPrivate ? false : showTakeStressButton,
            showFalloutRollButton: isPrivate ? false : !showTakeStressButton && showFalloutRollButton,
            resistance: isPrivate ? "" : message?.getFlag('heart', 'stress-resistance') || this.options.resistance,
            ignoreProtection: isPrivate ? "" : this.options.ignoreProtection,
            total: isPrivate ? "?" : this.total,
            result: isPrivate ? "?" : this.result
        };

        // Render the roll display template
        return foundry.applications.handlebars.renderTemplate(chatOptions.template ?? this.constructor.CHAT_TEMPLATE, chatData);
    }

    async takeStress(character, resistance, ignoreProtection, message) {
        resistance = resistance || this.options.resistance ||
            await game.heart.applications.RequirementApplication.chooseResistance("take-stress");
        if (!resistance || (message && !message.showTakeStressButton)) return;
        return this.applyStress(character || this.options.character, resistance,
            ignoreProtection || this.options.ignoreProtection, message);
    }

    applyStress(character, resistance, ignoreProtection, message) {
        if (this.total == null) throw new Error('heart | Cannot apply an unevaluated stress roll');
        const actor = game.actors.get(character);
        const getChanges = () => {
            const track = actor.system.resistances[resistance];
            const amount = Math.max(0, this.total - (ignoreProtection ? 0 : track.protection));
            return amount ? {[`system.resistances.${resistance}.value`]: track.value + amount} : {};
        };
        if (message) return message.updateStress(actor, 'take-stress', getChanges, resistance);
        return actor.stressQueue.add(() => {
            const changes = getChanges();
            return Object.keys(changes).length ? actor.update(changes) : actor;
        });
    }
}