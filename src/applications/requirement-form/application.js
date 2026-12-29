import applicationHTML from './application.html';
import HeartApplication from '../base/application';

export default class RequirementApplication extends HeartApplication {
    static get defaultOptions() {
        return foundry.utils.mergeObject(super.defaultOptions, {
            template: applicationHTML.path,
        });
    }

    static get formType() {
        return 'requirement'
    }

    static build({requirements, callback, onCancel, type}) {
        new this({}, {
            type,
            requirements,
            callback,
            onCancel
        }).render(true);
    }

    static async collect(type, requirements, supplied = {}) {
        const missing = Object.entries(requirements).filter(([key]) => supplied[key] === undefined);
        if (!missing.length) return supplied;
        const answers = await new Promise(resolve => this.build({
            type,
            requirements: Object.fromEntries(missing),
            callback: resolve,
            onCancel: () => resolve(null)
        }));
        return answers && {...supplied, ...answers};
    }

    static async chooseResistance(type, selected) {
        const options = Object.fromEntries(game.heart.resistances.map(id => [id, game.i18n.localize(`heart.resistance.${id}`)]));
        const choice = await this.collect(type, {resistance: {options, value: selected}});
        return choice?.resistance;
    }

    async close(options) {
        this.options.onCancel?.();
        return super.close(options);
    }
    
    activateListeners(html) {
        super.activateListeners(html);
        const form = html.get(0);

        html.find('[data-action=submit]').click(async ev => {
            const data = new FormData(form);

            const output = Object.entries(this.options.requirements).reduce((map, [key, requirement]) => {
                if(requirement.isCheckbox) {
                    const value = data.get(key);
                    map[key] = value !== null;
                } else if(requirement.isMany) {
                    map[key] = data.getAll(key);
                } else {
                    map[key] = data.get(key);
                }

                return map;
            }, {});

            this.options.onCancel = undefined;
            this.options.callback(output);
            await this.close();
        });
    }
}