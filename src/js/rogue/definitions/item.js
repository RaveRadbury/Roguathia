
import _ from 'lodash';
import ROT from 'rot-js';
import Roll from '../lib/dice-roller';
import Glyph from './glyph';
import { GetColor } from '../lib/valid-colors';
import GameState from '../init/gamestate';
import Abstract from './abstract';
import Log from '../lib/logger';
import MessageQueue, { MessageTypes } from '../display/message-handler';

export class Item extends Abstract {

  get name() {
    let name = !this.isIdentified() && this.fakeName ? this.fakeName : this.realName;
    if(!name) name = this.getCanonName();
    const enchant = this.enchantment ? `+${this.enchantment} ${name}` : name;
    const buc = this.bucName !== 'uncursed' ? `${this.bucName} ${enchant}` : enchant;
    return buc;
  }

  constructor(opts) {
    super(opts);
    opts.glyph = _.extend({ fg: GetColor(), key: opts.symbol }, opts.glyph);
    _.extend(this, opts);
    this.enchantment = this.enchantment || 0;
    this.slotsTaken = this.slotsTaken || 1;
    if(this.attacks) {
      _.each(this.attacks, (attack) => attack._itemRef = this);
    }
    if(this.range) {
      this.range = _.extend({ numShots: 1, damageBoost: '0d0', ammo: [] }, this.range);
    }
    if(this.charges) this.charges = Roll(this.charges);
    if(this.startIdentified) this.identify();
    this.glyph = new Glyph(opts.glyph.key, opts.glyph.fg);
    this.generateBUC(opts.bucProb);
    if(!this.material) {
      Log('Item', `${this.getType()} has no material set.`);
    }
  }
  
  isIdentified() {
    const key = `${this.getParentType()}:${this.getType()}`;
    return GameState.identification[key] === true;
  }

  identify() {
    const key = `${this.getParentType()}:${this.getType()}`;
    GameState.identification[key] = true;
  }

  pickFakeName(choices) {
    const category = this.getParentType();
    const type = this.getType();

    if(!GameState._idMap[category]) {
      GameState._idMap[category] = {};
    }

    const appearances = GameState._idMap[category];

    if(appearances[type]) {
      return appearances[type];
    }

    const validTypes = _.difference(choices, _.values(appearances));
    const name = _.sample(validTypes) ||
      `unfamiliar ${_.size(appearances) + 1}`;

    appearances[type] = name;
    return name;
  }

  canPickUp(owner) {
    return this._droppedBy !== owner.__id ||
      this._canPickUpTurn == null ||
      owner.currentTurn >= this._canPickUpTurn;
  }  
  
  canUse(owner) {
    if(this.manaCost) return owner.mp.gte(this.manaCost);
    if(this.charges != null) return this.charges > 0;
    return owner.isEquipped(this);
  }

  hasValidAmmo(owner) {
    return this.getValidAmmo(owner).length > 0;
  }

  getValidAmmo(owner) {
    return _.filter(owner.inventory, item =>
      item.canUse(owner) && _.contains(this.range.ammo, item.getType()));
  }

  getRangedAttacks(owner) {
    return _(this.getValidAmmo(owner))
      .pluck('attacks')
      .flatten()
      .value();
  }

  use(owner, extra = {}) {
    if(this.charges != null && this.charges <= 0) return;
    if(this.manaCost && !owner.mp.gte(this.manaCost)) return;

    if(this.manaCost) owner.mp.sub(this.manaCost);
    if(this.healRoll) owner.heal(extra.healVal != null ? extra.healVal : Roll(this.healRoll));
    if(this.charges != null) {
      this.charges--;
      if(this.charges <= 0 && this.autoRemove) this.disintegrate(owner);
    }
  }

  pewpew(owner, target, attackNum) {
    let fired = false;

    for(let i=0; i<this.range.numShots; i++) {
      const attacks = _.filter(this.getRangedAttacks(owner),
        atk => _.contains(atk.possibleTargets(owner), target));

      const attack = _.sample(attacks);
      if(!attack) break;

      attack.use(owner, target, attackNum + i, Roll(this.range.damageBoost));
      fired = true;
    }

    return fired;
  }


  disintegrate(owner) {
    if(owner.isEquipped(this)) {
      owner.unequip(this, true);
    }

    owner.removeFromInventory(this);
    MessageQueue.add({ message: `${this.name} crumbled to dust.`, type: MessageTypes.ITEM });
  }

  isCursed() { return this.bucName === 'cursed'; }

  curse() {
    this.bucName = 'cursed';
    this.setBUC();
  }

  uncurse() {
    this.bucName = 'uncursed';
    this.setBUC();
  }

  bless() {
    this.bucName = 'blessed';
    this.setBUC();
  }

  setBUC() {
    const hash = { cursed: -1, uncursed: 1, blessed: 2 };
    this.buc = hash[this.bucName];
  }
  
  generateBUC(opts = { cursed: 5, blessed: 5, uncursed: 90 }) {
    if(!this.bucName) {
      const status = ROT.RNG.getWeightedValue(opts);
      this.bucName = status;
    }
    this.setBUC();
  }
  
  value() {
    const atkValue = _.reduce(this.attacks, ((prev, cur) => prev + cur.value()), 0);
    return this.buc * (100 - this.constructor.rarity) + this.enchantment*5 + atkValue;
  }
  
  toJSON() {
    const me = _.omit(this, ['bucProb', 'startIdentified', '_tempAttackBoost', 'symbol']);
    return JSON.stringify(me);
  }
}