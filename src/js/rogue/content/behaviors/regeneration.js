
import _ from 'lodash';
import Behavior, { Priority } from '../../definitions/behavior';
import dice from 'dice.js';
import GameState from '../../init/gamestate';
import MessageQueue, { MessageTypes } from '../../display/message-handler';
import { getInventoryIndex } from '../../lib/inventory-index';
import { accumulate } from '../../lib/hero-telemetry';

class RegeneratesHpBehavior extends Behavior {
  constructor(amount = 1) {
    super(Priority.ALWAYS);
    this.amount = amount;
  }

  act(me) {
    if(me.currentTurn % me.getRegenHp() === 0) {
      const before = me.hp.cur;

      me.hp.add(this.amount);

      accumulate(me, 'regeneratedHp', me.hp.cur - before);
    }
  }
}

export const RegeneratesHp = () => new RegeneratesHpBehavior();

class RegeneratesMpBehavior extends Behavior {
  constructor(amount = 1) {
    super(Priority.ALWAYS);
    this.amount = amount;
  }

  act(me) {
    if(me.currentTurn % me.getRegenMp() === 0) {
      const before = me.mp.cur;

      me.mp.add(this.amount);

      accumulate(me, 'regeneratedMp', me.mp.cur - before);
    }
  }
}

export const RegeneratesMp = () => new RegeneratesMpBehavior();

class HealsBelowPercentBehavior extends Behavior {
  constructor(percent = 50) {
    super(Priority.HEAL);
    this.healPercent = percent;
  }

  act(me) {
    const healItems = _.filter(
      getInventoryIndex(me).healing,
      item => item.canUse(me)
    );

    if(!healItems.length) return true;

    const targets = [me];

    const spells = _.filter(healItems, item =>
      item.healAllies && item.manaCost
    );

    if(spells.length && _.contains(GameState.players, me)) {
      GameState.world.fov[me.z].compute(
        me.x, me.y, me.getSight(),
        (x, y) => {
          const ally = GameState.world.getEntity(x, y, me.z);

          if(!ally || ally === me ||
             !_.contains(GameState.players, ally) ||
             ally.hp.atMin() ||
             !me.canSee(ally)) return;

          targets.push(ally);
        }
      );
    }

    const injured = _(targets)
      .uniq()
      .filter(target =>
        target.hp.cur * 100 <=
          target.hp.max * this.healPercent
      )
      .sortBy(target => target.hp.cur / target.hp.max)
      .value();

    for(const target of injured) {
      const missing = target.hp.max - target.hp.cur;

      let options = spells;

      if(target === me && !options.length) {
        options = healItems;
      }

      if(!options.length) continue;

      const selected = _.min(options, item =>
        Math.abs(
          missing - dice.statistics(item.healRoll).mean
        )
      );

      const restored = selected.use(me, {
        healTarget: target
      });

      if(selected.manaCost) {
        if(restored > 0 && target !== me) {
          me.gainXp(restored, 'healing', {
            recipientId: target.__id,
            recipientName: target.name,
            spell: selected.name
          });
        }

        MessageQueue.add({
          entity: me,
          type: MessageTypes.CHARACTER,
          message: `${me.name} cast ${selected.name} on ${target.name}, restoring ${restored} HP.`
        });
      }

      return false;
    }

    return true;
  }
}

export const HealsBelowPercent = (percent) => new HealsBelowPercentBehavior(percent);