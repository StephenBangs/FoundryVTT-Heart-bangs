import chatTemplateHTML from './roll.html';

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

    static build({result, die_size, character, resistance, ignoreProtection}={}, data={}, options={}) {
        return new Promise((resolve, reject) => {
            const requirements = this.requirements;

            if(result !== undefined) delete requirements.result;
            if(die_size !== undefined) delete requirements.die_size;
            if(character !== undefined) delete requirements.character;
            if(resistance !== undefined) delete requirements.resistance;
            if(ignoreProtection !== undefined) delete requirements.ignoreProtection;

            const buildData = {
                result,
                die_size,
                character,
                resistance,
                ignoreProtection
            };

            if(Object.keys(requirements).length > 0) {
                game.heart.applications.RequirementApplication.build({
                    requirements,
                    callback: moreData => {
                        foundry.utils.mergeObject(buildData, moreData)
                        resolve(this._build(buildData, data, options));
                    },
                    onCancel: () => resolve(null),
                    type: 'prepare-stress-roll',
                });
            } else {
                return resolve(this._build(buildData, data, options));
            }
        })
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
            result: game.i18n.localize(`heart.result:${this.options.result}`)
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
            resistance: isPrivate ? "" : this.options.resistance,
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
        const changes = getChanges();
        return Object.keys(changes).length ? actor.update(changes) : actor;
    }
}