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

    get canManageRoll() {
        const actor = game.actors.get(this.rolls[0]?.options.character ?? this.speaker?.actor);
        return this.canUserModify(game.user, 'update') && !!actor?.canUserModify(game.user, 'update');
    }

    get showStressRollButton() {
        return this.canManageRoll && !this.stressRoll && (this.getFlag('heart', 'show-stress-roll-button') ?? true);
    }

    get showTakeStressButton() {
        return this.canManageRoll && !!this.stressRoll && !this.falloutRoll &&
            (this.getFlag('heart', 'show-take-stress-button') ?? true);
    }

    get showFalloutRollButton() {
        return game.user.isGM && this.canManageRoll && !!this.stressRoll && !this.falloutRoll &&
            this.getFlag('heart', 'show-take-stress-button') === false &&
            (this.getFlag('heart', 'show-fallout-roll-button') ?? true);
    }

    get showClearStressButton() {
        const roll = this.falloutRoll;
        return this.canManageRoll && !!roll && roll.result !== 'no-fallout' &&
            (this.getFlag('heart', 'show-clear-stress-button') ?? true);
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

        html.addEventListener('click', event => this._onHeartClick(event).catch(error => {
            Hooks.onError('HeartChatMessage#_onHeartClick', error, {log: 'error', notify: 'error'});
        }));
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
            if (!game.actors.get(character)?.isOwner) {
                return ui.notifications.warn(game.i18n.localize('heart.rolls.roll-request.not-owner'));
            }
            const data = new FormData(target.form);
            const roll = await game.heart.rolls.HeartRoll.build({
                character,
                difficulty: data.get('difficulty'),
                skill: data.get('skill'),
                domain: data.get('domain'),
                mastery: data.has('mastery'),
                helpers: data.getAll('helper')
            });
            return roll?.toMessage({speaker: {actor: character}});
        }

        if (!this.isRoll || !target.matches('.dice-roll button')) return;
        event.preventDefault();
        if (this._heartActionPending) return;
        if (!this.canManageRoll) return ui.notifications.warn(game.i18n.localize('heart.rolls.no-permission'));

        this._heartActionPending = true;
        target.disabled = true;
        try {
            await this._onRollAction(target.dataset.action);
        } finally {
            this._heartActionPending = false;
            target.disabled = false;
        }
    }

    async _onRollAction(action) {
        const {HeartRoll, StressRoll, FalloutRoll} = game.heart.rolls;
        const roll = this.rolls[0];
        switch (action) {
            case 'roll-stress': {
                if (!(roll instanceof HeartRoll) || !this.showStressRollButton) return;
                const stress = await StressRoll.build({
                    character: roll.options.character, result: roll.result, actionTotal: roll.total
                });
                if (!stress || !this.showStressRollButton) return;
                await this._addFollowUp(stress, 'stress-roll', 'showStressRoll3dDice');
                break;
            }
            case 'take-stress': {
                if (!this.showTakeStressButton) return;
                const stress = this.stressRoll;
                const {character, resistance, ignoreProtection} = stress.options;
                await stress.takeStress(character, resistance, ignoreProtection, this);
                break;
            }
            case 'roll-fallout': {
                if (!this.showFalloutRollButton) return;
                const fallout = await FalloutRoll.build({character: this.stressRoll.options.character});
                if (!fallout || !this.showFalloutRollButton) return;
                await this._addFollowUp(fallout, 'fallout-roll', 'showFalloutRoll3dDice');
                break;
            }
            case 'clear-stress':
                if (!this.showClearStressButton) return;
                await this.falloutRoll.clearStress(this);
                break;
            default:
                return;
        }
        await ui.chat.scrollBottom({popout: true});
    }

    async updateStress(actor, action, getChanges, resistance) {
        // Different cards can target the same track. Read its value only after prior writes finish.
        return actor.stressQueue.add(async () => {
            if (!this.canManageRoll || !actor.canUserModify(game.user, 'update')) {
                throw new Error(game.i18n.localize('heart.rolls.no-permission'));
            }
            const taking = action === 'take-stress';
            if (!(taking ? this.showTakeStressButton : this.showClearStressButton)) return;

            // In 14.371 a preUpdate hook can drop just the message from modifyBatch. Claim the card first.
            const button = `show-${action}-button`;
            const flags = {[button]: false};
            if (taking) {
                flags['stress-resistance'] = resistance;
                flags['show-fallout-roll-button'] = false;
            }
            await this._saveStressFlags(flags);

            const changes = getChanges();
            if (!Object.keys(changes).length) return;

            // An explicit veto is safe to retry. A thrown error may come after the write committed.
            if (!await actor.update(changes)) {
                const restore = {[button]: true};
                if (taking) restore['stress-resistance'] = null;
                await this._saveStressFlags(restore);
                throw new Error(game.i18n.localize('heart.rolls.incomplete-update'));
            }
            if (taking) await this._saveStressFlags({'show-fallout-roll-button': true});
        });
    }

    async _saveStressFlags(flags) {
        if (!await this.update({flags: {heart: flags}})) {
            throw new Error(game.i18n.localize('heart.rolls.incomplete-update'));
        }
    }

    async _addFollowUp(roll, flag, setting) {
        await roll.evaluate();
        await this._saveStressFlags({[flag]: roll.toJSON()});
        if (game.dice3d && game.settings.get('heart', setting)) {
            await game.dice3d.showForRoll(roll, game.user, true);
        }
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
