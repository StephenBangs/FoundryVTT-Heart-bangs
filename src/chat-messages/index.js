import './chat-message.sass';

class HeartChatMessage extends ChatMessage {
    get isRollRequest() {
        return this.getFlag('heart', 'roll-request') !== undefined;
    }

    get stressRoll() {
        if (this.rolls[0] instanceof game.heart.rolls.StressRoll) return this.rolls[0];
        const data = this.getFlag('heart', 'stress-roll');
        if (data) return Roll.fromData(data);
    }

    get falloutRoll() {
        if (this.rolls[0] instanceof game.heart.rolls.FalloutRoll) return this.rolls[0];
        const data = this.getFlag('heart', 'fallout-roll');
        if (data) return Roll.fromData(data);
    }

    get showStressRollButton() {
        return !this.stressRoll && (this.getFlag('heart', 'show-stress-roll-button') ?? true);
    }

    get showTakeStressButton() {
        return !!this.stressRoll && (this.getFlag('heart', 'show-take-stress-button') ?? true);
    }

    get showFalloutRollButton() {
        return !this.falloutRoll && (this.getFlag('heart', 'show-fallout-roll-button') ?? true);
    }

    get showClearStressButton() {
        const roll = this.falloutRoll;
        return !!roll && (this.getFlag('heart', 'show-clear-stress-button') ?? (roll.result !== 'no-fallout'));
    }

    async renderHTML(options) {
        const html = await super.renderHTML(options);
        if (!this.isContentVisible) return html;

        // Core already renders the primary roll with {message: this}.
        if (this.isRoll) {
            for (const roll of [this.stressRoll, this.falloutRoll]) {
                if (!roll || roll === this.rolls[0]) continue;
                const content = document.createElement('div');
                content.className = 'message-content';
                content.innerHTML = await roll.render({message: this});
                html.append(content);
            }
        }

        if (this.isRollRequest) {
            const data = this.getFlag('heart', 'roll-request');
            const content = await foundry.applications.handlebars.renderTemplate(
                'heart:applications/prepare-roll-request/chat-message.html', data
            );
            html.insertAdjacentHTML('beforeend', content);
        }

        html.addEventListener('click', event => this._onHeartClick(event));
        for (const item of html.querySelectorAll('.heart .item[data-item-id]')) {
            item.draggable = true;
            item.addEventListener('dragstart', event => {
                event.stopPropagation();
                const data = {type: 'Item', uuid: item.dataset.itemId};
                event.dataTransfer.setData('text/plain', JSON.stringify(data));
            });
        }
        return html;
    }

    async _onHeartClick(event) {
        const target = event.target.closest('.heart [data-action]');
        if (!target) return;
        if (target.matches('[data-action=view]') && target.closest('[data-item-id]')) {
            const item = await foundry.utils.fromUuid(target.closest('[data-item-id]').dataset.itemId);
            return item.sheet.render(true);
        }

        if (this.isRollRequest && target.matches('form.roll-request [data-action=roll][data-character]')) {
            event.preventDefault();
            const character = target.dataset.character;
            const data = new FormData(target.form);
            const roll = await game.heart.rolls.HeartRoll.build({
                character,
                difficulty: data.get('difficulty'),
                skill: data.get('skill'),
                domain: data.get('domain'),
                mastery: data.has('mastery'),
                helpers: data.getAll('helper')
            });
            return roll.toMessage({speaker: {actor: character}});
        }

        if (!this.isRoll || !target.matches('.dice-roll button')) return;
        event.preventDefault();
        const {HeartRoll, StressRoll, FalloutRoll} = game.heart.rolls;
        const roll = this.rolls[0];
        switch (target.dataset.action) {
            case 'roll-stress':
                if (!(roll instanceof HeartRoll) || !this.showStressRollButton) return;
                await this._addFollowUp(await StressRoll.build({
                    character: roll.options.character, result: roll.result
                }), 'stress-roll', 'showStressRoll3dDice');
                break;
            case 'take-stress':
                if (!this.showTakeStressButton) return;
                await this.stressRoll.takeStress();
                await this.setFlag('heart', 'show-take-stress-button', false);
                break;
            case 'roll-fallout':
                if (!this.stressRoll || !this.showFalloutRollButton) return;
                await this._addFollowUp(await FalloutRoll.build({
                    character: this.stressRoll.options.character
                }), 'fallout-roll', 'showFalloutRoll3dDice');
                break;
            case 'clear-stress':
                if (!this.showClearStressButton) return;
                await this.falloutRoll.clearStress(this);
                break;
            default:
                return;
        }
        await ui.chat.scrollBottom({popout: true});
    }

    async _addFollowUp(roll, flag, setting) {
        await roll.evaluate();
        if (game.dice3d && game.settings.get('heart', setting)) {
            await game.dice3d.showForRoll(roll, game.user, true);
        }
        await this.setFlag('heart', flag, roll.toJSON());
    }
}

class HeartTextEditor extends CONFIG.ux.TextEditor {
    static async _createContentLink(match, options = {}) {
        const [, type, target] = match;
        if (type === 'UUID') {
            const doc = await foundry.utils.fromUuid(target, {relative: options.relativeTo});
            const template = `heart:items/${doc?.type}/preview.html`;
            if (doc?.documentName === 'Item' && Handlebars.partials[template]) {
                const div = document.createElement('div');
                div.classList.add('heart', 'sheet');
                div.innerHTML = await foundry.applications.handlebars.renderTemplate(template, await doc.sheet.getData());
                return div;
            }
        }
        return super._createContentLink(match, options);
    }
}

export function initialise() {
    console.log('heart | Registering ChatMessage');
    CONFIG.ChatMessage.documentClass = HeartChatMessage;
    CONFIG.ux.TextEditor = HeartTextEditor;
}
