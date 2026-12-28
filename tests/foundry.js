const {readFileSync} = require('node:fs');
const {Script} = require('node:vm');
const {JSDOM, VirtualConsole} = require('jsdom');
const handlebars = require('handlebars');
const translations = require('../dist/lang/en.json');
const model = require('../dist/template.json');

// Execute the actual bundle: webpack resolves the glob imports, styles and template paths.
const bundle = new Script(readFileSync(require.resolve('../dist/heart.js'), 'utf8'), {filename: 'heart.js'});

function boot(t) {
    const virtualConsole = new VirtualConsole();
    virtualConsole.on('jsdomError', error => {
        // jsdom's CSS parser treats the semicolons in the font URL as rule terminators.
        if (error.type === 'css parsing' && error.detail.startsWith('@import url(https://fonts.googleapis.com/')) return;
        throw error;
    });
    virtualConsole.on('error', console.error);
    const dom = new JSDOM('', {runScripts: 'outside-only', virtualConsole});
    t.after(() => dom.window.close());
    const {window} = dom;
    const hooks = new Map();
    const settings = new Map();
    const sheets = new Map();
    const localize = key => translations[key] ?? key;
    const Handlebars = handlebars.create();
    Handlebars.registerHelper({
        localize, and: (a, b) => a && b, eq: (a, b) => a === b, lt: (a, b) => a < b
    });
    const renderTemplate = (path, data) => Handlebars.partials[path](data);

    class Document {
        constructor(data) {
            Object.assign(this, data);
            this.id = data._id;
            Object.defineProperty(this, 'effects', {value: new Map()});
        }
    }
    class Actor extends Document {}
    class Item extends Document {
        static TYPES = model.Item.types;
        get uuid() { return `Item.${this.id}`; }
        toObject() { return {_id: this.id, type: this.type, system: this.system}; }
    }
    class Roll {
        constructor(formula, data, options) {
            this._formula = formula;
            this.options = options;
            this.dice = [];
        }
        async evaluate() {
            this._evaluated = true;
            this.total = 4;
            return this;
        }
        getTooltip() { return ''; }
        toJSON() {
            return {class: this.constructor.name, formula: this._formula, options: this.options, total: this.total};
        }
        static fromData(data) {
            const Class = window.CONFIG.Dice.rolls.find(cls => cls.name === data.class);
            return Object.assign(new Class(data.formula, {}, data.options), {_evaluated: true, total: data.total});
        }
    }
    class ChatMessage {
        constructor({rolls = [], flags = {}, visible = true} = {}) {
            Object.assign(this, {rolls, flags, isRoll: !!rolls.length, isContentVisible: visible});
        }
        getFlag(scope, key) { return this.flags[scope]?.[key]; }
        async setFlag(scope, key, value) { (this.flags[scope] ??= {})[key] = structuredClone(value); }
        async renderHTML() {
            const html = window.document.createElement('li');
            for (const roll of this.rolls) {
                html.insertAdjacentHTML('beforeend', await roll.render({message: this, isPrivate: !this.isContentVisible}));
            }
            return html;
        }
    }

    Object.assign(window, {
        Actor, Item, Roll, ChatMessage, Handlebars, Collection: Map,
        Hooks: {on: hooks.set.bind(hooks), once: hooks.set.bind(hooks)},
        CONFIG: {
            Actor: {typeLabels: {}}, Item: {typeLabels: {}}, ChatMessage: {}, Dice: {rolls: []},
            ActiveEffect: {documentClass: Document}, ux: {TextEditor: class {}}
        },
        foundry: {
            appv1: {sheets: {ActorSheet: class {}, ItemSheet: class {}}, api: {FormApplication: class {}}},
            applications: {
                apps: {DocumentSheetConfig: {
                    unregisterSheet() {},
                    registerSheet(cls, scope, sheet, {types}) { sheets.set(`${cls.name}.${types[0]}`, sheet); }
                }},
                handlebars: {renderTemplate}, api: {DialogV2: {}}
            },
            utils: {mergeObject: Object.assign, escapeHTML: Handlebars.escapeExpression}
        },
        game: {
            model, user: {id: 'gm'}, actors: new Map(),
            settings: {
                register: (scope, key, options) => settings.set(key, options.default),
                get: (scope, key) => settings.get(key),
                set: (scope, key, value) => settings.set(key, value)
            },
            i18n: {localize, format: localize}
        },
        ui: {chat: {scrollBottom() {}}}
    });
    window.game.actors.filter = predicate => [...window.game.actors.values()].filter(predicate);
    bundle.runInContext(dom.getInternalVMContext());
    hooks.get('init')();
    return {window, hooks, sheets, game: window.game, CONFIG: window.CONFIG, foundry: window.foundry};
}

module.exports = {boot};
