
import sheet_modules from './*/sheet.js';
import proxies from './*/proxy.js';

class HeartActor extends Actor {
    get stressQueue() {
        if (!this._stressQueue) this._stressQueue = new foundry.utils.Semaphore(1);
        return this._stressQueue;
    }

    get proxy() {
        if(this._proxy === undefined && this.constructor.proxies[this.type] !== undefined) {
            this._proxy = this.constructor.proxies[this.type](this);
        }

        return this._proxy;
    }

    *allApplicableEffects() {
        yield* super.allApplicableEffects();
        if (this.type !== 'character') return;
        // Foundry only transfers persisted item effects. Class traits and ability grants are derived from item data.
        const {class: class_, calling} = this.proxy;
        const abilities = this.items.filter(item => item.type === 'ability');
        for (const item of [class_, calling, ...abilities]) yield* item?.proxy?.effects ?? [];
    }

    get heart_effects() {
        if(this.proxy !== undefined) {
            const effects = new Collection(this.effects.entries());
            this.proxy.effects.forEach(effect => {
                effects.set(effect.id, effect);
            });
            return effects;
        } else {
            return this.effects;
        }
    }

    getEmbeddedDocument(embeddedName, embeddedId) {
        if(embeddedName.startsWith('@')) {
            if(this.system.children === undefined) 
            return;
        
            const child_data = this.system.children[embeddedId];
            if(child_data === undefined)
                return undefined;
            const documentName = embeddedName.slice(1) || child_data.documentName;
            return new CONFIG[documentName].documentClass(child_data, {
                parentItem: this
            });
        } else {
            return super.getEmbeddedDocument(embeddedName, embeddedId);
        }
    };
}

HeartActor.proxies = {};

export function initialise() {
    console.log('heart | Registering actor sheets');
    const {DocumentSheetConfig} = foundry.applications.apps;
    DocumentSheetConfig.unregisterSheet(Actor, 'core', foundry.appv1.sheets.ActorSheet);

    sheet_modules.forEach(function(module) {
        const Sheet = module.default;
        const type = Sheet.type;

        if(game.heart.actors === undefined) {
            game.heart.actors = {}
        }

        if(game.heart.actors[type] === undefined) {
            game.heart.actors[type] = {}
        }
        
        CONFIG.Actor.typeLabels[type] = `heart.${type}.label-single`;

        game.heart.actors[type].sheet = Sheet

        if(type === 'base') return;

        DocumentSheetConfig.registerSheet(Actor, 'heart', Sheet, {
            types: [type],
            makeDefault: true,
            label: `heart.${type}`
        });
    });

    CONFIG.Actor.documentClass = HeartActor;

    proxies.forEach(function(module) {
        Object.entries(module.default).forEach(([type, proxy]) => {
            HeartActor.proxies[type] = proxy;
        });
    });
}