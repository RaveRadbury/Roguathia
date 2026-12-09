
import _ from 'lodash';
import loadValue from '../lib/value-assign';
import Settings from '../constants/settings';
import Log from '../lib/logger';

export default class Race {
  constructor(opts = {}) {
    this.slots = _.extend({}, Settings.game.defaultStats.equipmentSlots, opts.slots);
    _.extend(this, _.cloneDeep(Settings.game.defaultStats.race), opts.stats, loadValue);
    this.addFactions.push(this.constructor.name);
  }
  canEquipType(item) {
    if(!item) return false;

    const slot = item.getParentType();
    const totalSlots = this.slots[slot] || 0;

    return item.slotsTaken <= totalSlots;
  }

  canEquip(owner, item) {
    if(!this.canEquipType(item)) return false;

    const slot = item.getParentType();
    const slotsTaken = owner.slotsTaken(slot);
    const totalSlots = this.slots[slot];

    return item.slotsTaken <= totalSlots - slotsTaken;
  }
}