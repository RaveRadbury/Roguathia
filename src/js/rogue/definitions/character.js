
import _ from 'lodash';
import ROT from 'rot-js';
import Roll from '../lib/dice-roller';
import Entity from './entity';
import NumberRange from '../lib/number-range';
import Professions from '../content/professions/_all';
import Races from '../content/races/_all';
import * as Behaviors from '../content/behaviors/_all';
import * as Traits from '../content/traits/_all';
import GameState from '../init/gamestate';
import Attacks from '../content/attacks/_all';
import MessageQueue, { MessageTypes } from '../display/message-handler';
import loadValue from '../lib/value-assign';
import calc from '../lib/directional-probability';
import Log from '../lib/logger';
import Id from '../lib/gen-id';
import SkillThresholds, * as Thresholds from '../constants/skill-thresholds';
import { SkilledAttack } from '../definitions/attack';
import Settings from '../constants/settings';
import Names from '../content/flavor/names';
import { heroSnapshot, isHero } from '../lib/hero-telemetry';
import { canEnterBlastTile } from '../lib/blast-hazards';

const defaultBehaviors = [Behaviors.RegeneratesHp(), Behaviors.RegeneratesMp()];

export default class Character extends Entity {

  constructor(glyph, x, y, z, opts = { stats: {}, attributes: {}, template: {} }) {
    super(glyph, x, y, z);

    this.__id = Id();

    this.factions = [];
    this.antiFactions = [];
    this.traits = [];
    this.traitHash = {};
    this.skills = {};
    this.brokenConduct = {};

    this.currentTurn = 0;

    _.extend(this, Settings.game.defaultStats.attributes, opts.attributes, loadValue);
    _.extend(this, Settings.game.defaultStats.stats, opts.stats);

    this.behaviors.push(...defaultBehaviors);

    this.loadFromTemplate(opts.template);

    this.professionInst = new Professions[this.profession]();
    const [profHp, profMp] = [this.professionInst.hp, this.professionInst.mp];
    this.hp = new NumberRange(0, this.spawnHp+profHp, this.spawnHp+profHp);
    this.mp = new NumberRange(0, this.spawnMp+profMp, this.spawnMp+profMp);
    this.xp = new NumberRange(0, 0, this.calcLevelXp(this.level));
    this.factions.push(...this.professionInst.addFactions);
    this.behaviors.push(...this.professionInst.addBehaviors);

    this.raceInst = new Races[this.race]();
    this.factions.push(...this.raceInst.addFactions);
    this.behaviors.push(...this.raceInst.addBehaviors);

    if(opts.addFactions) this.factions.push(...opts.addFactions);
    if(opts.addAntiFactions) this.antiFactions.push(...opts.addAntiFactions);

    this.sortBehaviors();

    this.inventory = [];
    this.equipment = {};

    GameState.world.moveEntity(this, this.x, this.y, this.z);

    GameState.game.scheduler.add(this, true);

    this.doBehavior('spawn');

    this.behaviors = _.uniq(this.behaviors, b => b.constructor.name);

    this.loadStartingEquipment();
    this.loadStartingTraits(opts.template);
    this.loadStartingSkills();

    this.mp.max = Math.max(
      0,
      this.mp.max + this.calcStatBonus('wis')
    );

    // calculate levelup bonuses
    for(let i=1; i<this.level; i++) {
      this.levelupStatBoost();
    }

    this.xp.max = this.calcLevelXp(this.level);
    this.hp.toMax();
    this.mp.toMax();
  } 

  // region Static functions
  calcLevelXp(level) {
    return 20 * Math.pow(2, level);
  }

  rollOrAdd(val) {
    val = _.isString(val) ? Roll(val) : val;
    return !val || _.isNaN(val) || !_.isNumber(val) ? 0 : val;
  }
  // endregion

  // region Trait functions
  getTraits() {
    return this.traits.concat(this.raceInst.traits).concat(this.professionInst.traits).concat(_.flatten(_.values(this.equipment)));
  }

  hasTrait(propertyName) {
    return this.getTraitValue(propertyName) > 0;
  }

  getTraitValue(property, defaultVal = 0) {
    if(defaultVal === 0 &&
       Object.prototype.hasOwnProperty.call(this.traitHash, property)) {
      return this.traitHash[property];
    }

    const value = _.reduce(this.getTraits(), (prev, prop) => {
      if(typeof prop[property] !== 'function' || !prop.canUse(this)) {
        return prev;
      }

      return prev + this.rollOrAdd(prop[property]());
    }, defaultVal);

    if(defaultVal === 0) this.traitHash[property] = value;
    return value;
  }

  addTrait(property) {
    this.traits.push(property);
    this.flushTraits();
  }

  removeTrait(property) {
    this.traits = _.without(this.traits, property);
    this.flushTraits();
  }

  flushTraits() {
    this.traitHash = {};
    this._equipmentDirty = true;
  }
  // endregion

  // region Skill-related functions
  increaseSkill(type) {
    const skill = this.skills[type];

    if(!skill || skill.atMax()) return;

    const previousRank = this.getSkillLevelValue(type);

    skill.add(1);

    const rank = this.getSkillLevelValue(type);

    if(skill.atMax() || rank !== previousRank) {
      this._equipmentDirty = true;

      MessageQueue.archive({
        entity: this,
        type: MessageTypes.DECISION,
        message: JSON.stringify({
          event: 'proficiency-advancement',
          actorTurn: this.currentTurn,
          skill: type,
          previousRank,
          rank,
          rankName: this.getSkillLevel(type).name,
          experience: skill.cur,
          cap: skill.max,
          mastered: skill.atMax()
        })
      }, false);
    }
  }

  getSkillLevel(type) {
    if(!this.skills[type]) return;
    const curNum = this.skills[type].cur;
    const level = _.reject(SkillThresholds, threshold => threshold.max < curNum)[0];
    return level;
  }

  getSkillLevelValue(type) {
    const level = this.getSkillLevel(type);
    return level ? Thresholds[level.name] : 0;
  }
  // endregion

  // region Loading functions (skills, equipment)
  loadFromTemplate(template) {
    if(!template) return;
    template = _.clone(template);
    if(!template.profession) template.profession = _.sample(GameState.unlocked.profession) || 'Tourist';
    if(!template.race) template.race = _.sample(GameState.unlocked.race) || 'Human';
    if(template.align == null) template.align = _.random(-200, 200);
    if(!template.gender) template.gender = _.sample(['Male', 'Female']);
    if(!template.name) template.name = _.sample(Names);
    if(!template.color) template.color = '#fff';
    if(!template.ai) template.ai = 'Wander';

    this.glyph.fg = template.color;

    _.extend(this, template);
  }

  loadStartingTraits(template) {
    if(!template || !template.trait) return;
    const { utility, buff } = template.trait;
    let { greater, lesser } = template.trait;

    if(greater) {
      greater = greater.toLowerCase();
      this[greater] += 3;
    }
    if(lesser) {
      lesser = lesser.toLowerCase();
      this[lesser] += 1;
    }
    if(utility) this.addTrait(Traits[utility]({ level: 1 }));
    if(buff) this.handleStartingBuff(buff);
  }

  handleStartingBuff(buff) {
    const possessions = _.uniq(
      this.inventory.concat(
        _.flatten(_.values(this.equipment))
      )
    );

    const acts = {
      'Charged Gear': () => _.each(possessions, item => {
        if(item.charges != null) {
          item.charges += 3;
        }
      }),

      'Enchanted Gear': () => _.each(
        _.uniq(this.inventory.concat(_.flatten(_.values(this.equipment)))),
        item => {
          item.enchantment = (item.enchantment || 0) + 1;
        }
      ),

      'Higher Level': () => this.level += 2
    };

    if(acts[buff]) acts[buff]();
    this.markInventoryChanged();

    this.flushTraits();
  }

  loadStartingSkills() {
    const skillCaps = this.professionInst.skillCaps;
    const skillBonus = this.raceInst.skillBonus;
    const defaultLevel = Thresholds.Basic;
    _.each(_.values(Attacks), (atk) => {
      if(!(atk.real.prototype instanceof SkilledAttack)) return;
      const atkName = atk.real.name.toLowerCase();
      let maxLevel = defaultLevel + (skillCaps[atkName] || 0);
      maxLevel = Math.min(maxLevel, Thresholds.Legendary);
      let level = skillBonus[atkName] || 0;
      if(this.trait && this.trait.buff === 'Proficient') {
        level += 2;
      }
      this.skills[atkName] = new NumberRange(0, SkillThresholds[level].max, SkillThresholds[maxLevel].max);
    });
  }

  loadStartingEquipment(list = this.professionInst.startingItems) {
    if(!list) return;
    _.each(list, (item) => {
      if(item.probability && ROT.RNG.getPercentage() > item.probability) return;

      let inst = null;
      if(item.choices) {
        const choice = ROT.RNG.getWeightedValue(item.choices);
        inst = item.choicesInit[choice]();
      } else {
        inst = item.init();
      }

      if(!_.isArray(inst)) {
        inst = [inst];
      }

      _.each(inst, item => this.addToInventory(item));
    });
  }
  // endregion

  // region Inventory functions (stacking, add, remove, etc)
  tryToStack(item) {
    if(!item.canStack) return false;

    let didStack = false;

    _.each(this.inventory, testItem => {
      if(didStack || !testItem.canStack) return;

      if(testItem.getType() !== item.getType() ||
         testItem.getParentType() !== item.getParentType() ||
         testItem.realName !== item.realName ||
         testItem.buc !== item.buc ||
         testItem.enchantment !== item.enchantment) return;

      if(testItem.charges == null) testItem.charges = 1;

      testItem.charges += item.charges == null ? 1 : item.charges;
      didStack = true;
    });

    return didStack;
  }

  hasInInventory(itemProto) {
    return _.find(this.inventory, (item) => item.getType() === itemProto.name.toLowerCase());
  }

  dropItem(item) {
    if(!item) return false;

    if(this.isEquipped(item)) {
      if(!this.unequip(item)) return false;
    }

    if(!_.contains(this.inventory, item)) return false;

    item._droppedBy = this.__id;
    item._canPickUpTurn = this.currentTurn + 5;

    this.removeFromInventory(item);
    GameState.world.moveItem(item, this.x, this.y, this.z);
    return true;
  }

  markInventoryChanged() {
    this._inventoryRevision =
      (this._inventoryRevision || 0) + 1;

    this._equipmentDirty = true;
  }

  addToInventory(item) {
    if(!item ||
      this.hp.atMin() ||
      this.isEquipped(item) ||
      _.contains(this.inventory, item)) return;

    if(item.goldValue) {
      this.gold += item.goldValue;
      return;
    }

    if(this.tryToStack(item)) {
      this.markInventoryChanged();
      return;
    }

    // Heroes evaluate newly acquired weapons through
    // the combat AI rather than the old rarity system.
    if(!this._combatReady ||
      item.getParentType() !== 'hands') {
      if(this.tryEquip(item)) return;
    }

    this.inventory.push(item);
    this.markInventoryChanged();
  }

  removeFromInventory(item) {
    this.inventory = _.without(this.inventory, item);
    this.markInventoryChanged();
  }
  // endregion

  // region Equip-related (slot-checking, equip, unequip, etc)
  isEquipped(item) {
    const slot = item.getParentType();
    return _.contains(this.equipment[slot], item);
  }

  slotsTaken(slot) {
    if(!this.equipment[slot]) return 0;
    return _.reduce(this.equipment[slot], ((prev, item) => prev + item.slotsTaken), 0);
  }

  canEquip(item) {
    return this.raceInst.canEquip(this, item);
  }

  equip(item) {
    if(!item || this.hp.atMin() ||
       this.isEquipped(item) || !this.canEquip(item)) {
      return false;
    }

    this.removeFromInventory(item);

    const slot = item.getParentType();
    if(!this.equipment[slot]) this.equipment[slot] = [];

    this.equipment[slot].push(item);
    this.breakConduct('stubborn');

    if(slot !== 'hands') {
      this.breakConduct('nudist');
    }

    if(item.equip) item.equip(this);

    this.flushTraits();
    return true;
  }

  getWorseItemsThan(item) {
    const slot = item.getParentType();
    return _(this.equipment[slot] || [])
      .filter(equip => !equip.isCursed() && equip.value() < item.value())
      .sortBy(equip => equip.value())
      .value();
  }

  getEquipmentReplacements(item) {
    if(!this.raceInst.canEquipType(item)) return null;

    if(this.profession !== 'Monster' &&
      item.range &&
      !item.hasValidAmmo(this)) {
      return null;
    }

    const slot = item.getParentType();
    const totalSlots = this.raceInst.slots[slot] || 0;

    if(item.slotsTaken > totalSlots) return null;

    let freeSlots = totalSlots - this.slotsTaken(slot);
    const replacements = [];

    if(freeSlots >= item.slotsTaken) return replacements;

    const worseItems = this.getWorseItemsThan(item);

    for(const equip of worseItems) {
      replacements.push(equip);
      freeSlots += equip.slotsTaken;
      if(freeSlots >= item.slotsTaken) return replacements;
    }

    return null;
  }

  shouldEquip(item) {
    return this.getEquipmentReplacements(item) !== null;
  }

  tryEquip(item) {
    if(!item || this.hp.atMin() || this.isEquipped(item)) {
      return false;
    }

    const replacements = this.getEquipmentReplacements(item);
    if(replacements === null) return false;

    _.each(replacements, equip => this.unequip(equip));

    return this.equip(item);
  }

  unequip(item, force = false) {
    if(!item || !this.isEquipped(item)) return false;
    if(item.isCursed() && !force) return false;

    const slot = item.getParentType();

    this.equipment[slot] = _.without(this.equipment[slot], item);

    if(!_.contains(this.inventory, item)) {
      this.inventory.push(item);
    }

    if(item.unequip) item.unequip(this);

    this.flushTraits();
    this.markInventoryChanged();
    return true;
  }

  // endregion

  // region Behavior-related functions
  doBehavior(action, args = []) {
    args.unshift(this);

    _.each(this.behaviors, behavior => {
      if(action === 'act' && this.hp.atMin()) return false;

      if(behavior[action]) {
        return behavior[action].apply(behavior, args);
      }
    });
  }

  sortBehaviors() {
    this.behaviors = _.sortBy(this.behaviors, 'priority');
  }

  addBehavior(behavior) {
    this.behaviors.push(behavior);
    this.sortBehaviors();
  }

  hasBehavior(behavior) {
    if(!_.contains(behavior, 'Behavior')) behavior = `${behavior}Behavior`;
    return _.contains(_.pluck(this.behaviors, 'constructor.name'), behavior);
  }

  addUniqueBehavior(behavior) {
    if(this.hasBehavior(behavior.constructor.name)) return;
    this.addBehavior(behavior);
  }

  removeBehavior(behavior) {
    this.behaviors = _.without(this.behaviors, behavior);
  }
  // endregion

  // region Damage / dying / targetting
    takeDamage(damage, attacker) {
    if(this.killerName || this.hp.atMin()) return;

    this.hp.sub(damage);
    this.doBehavior('takeDamage', [attacker]);

    if(this.hp.atMin()) {
      this.die(attacker);
    }
  }

  die(killer) {
    if(this.killerName) return false;

    this.hp.toMin();
    this.__killerId = killer.__id;
    this.killerName = killer.name;

    if(isHero(this)) {
      heroSnapshot(this, 'hero-death', {
        killerId: killer.__id,
        killerName: killer.name,
        killerLevel: killer.level
      });
    }

    this.doBehavior('die');

    MessageQueue.add({
      entity: this,
      message: `${this.name} was killed by ${killer.name}!`,
      type: MessageTypes.COMBAT
    });

    if(killer !== this && killer.kill) {
      killer.kill(this);
    }

    this.removeSelf();
    return true;
  }


  removeSelf() {
    GameState.world.removeEntity(this);
    GameState.game.scheduler.remove(this);
  }

  cleanUp() {
    _.each(this.attacks, a => a.cleanUp());
    this.behaviors = null;
    this.inventory = null;
    this.equipment = null;
    this.attacks = null;
    this._path = null;
    this._attackedBy = null;

    this.professionInst = null;
    this.raceInst = null;

    this.conquest = null;
    this.traits = null;
    this.traitHash = null;
    this.skills = null;
  }

  kill(dead) {
    this.gainXp(dead.killXp, 'combat', {
      victimId: dead.__id,
      victimName: dead.name,
      victimLevel: dead.level
    });
    this.doBehavior('kill');
  }

  setTarget(newTarget) {
    this.target = newTarget;
  }
  // endregion

  // region Movement (pathfinding, stepping)
  stepRandomly() {
    const tiles = GameState.world.getAllTilesInRange(this.x, this.y, this.z, 1);
    let validTiles = _.map(tiles, (tile, i) =>
      tile.glyph.key &&
      GameState.world.isTileEmpty(tile.x, tile.y, tile.z)
        ? i + 1 : null
    );

    if(!_.some(validTiles)) {
      validTiles = _.map(tiles, (tile, i) =>
        tile.glyph.key &&
        GameState.world.canSwapHeroes(
          this,
          GameState.world.getEntity(tile.x, tile.y, tile.z)
        )
          ? i + 1 : null
      );
    }
    let direction = _(validTiles).compact().sample() - 1; // adjustment for array
    let newTile = tiles[direction]; // default to a random tile

    if(this.lastDirection !== undefined && this.lastDirection !== null) {
      const probs = calc(this.lastDirection + 1); // adjust for array
      const choices = _(validTiles).map(tileIndex => tileIndex ? [tileIndex, probs[tileIndex]] : null).compact().zipObject().value();
      direction = parseInt(ROT.RNG.getWeightedValue(choices)) - 1;
      newTile = tiles[direction];
    }

    if(!newTile || !this.move(newTile)) return false; // surrounded

    this.lastDirection = direction;
    this.doBehavior('step');
    return true;
  }

  stepTowards(target, basePath = target && target._path) {
    if(!target || !basePath) return false;
    if(target.z != null && target.z !== this.z) return false;

    if(target.hp && !this.canSee(target)) {
      return this.stepRandomly();
    }

    const path = [];
    basePath.compute(this.x, this.y, (x, y) => path.push({ x, y }));

    path.shift();
    if(!path.length) return false;

    const isBlocked = route => _.some(route, step => {
      const entity = GameState.world.getEntity(step.x, step.y, this.z);
      return entity &&
        !this.canAttack(entity) &&
        !GameState.world.canSwapHeroes(this, entity);
    });

    let chosenPath = path;

    if(isBlocked(path)) {
      const altPath = this.getAlternatePathTo(target);

      if(altPath) {
        if(!isBlocked(altPath)) {
          chosenPath = altPath;
        } else {
          chosenPath = _.min([path, altPath], route => route.length);
        }
      }
    }

    const step = chosenPath[0];

    if(!this.moveTo(step.x, step.y)) return false;

    this.doBehavior('step');
    return true;
  }


  getAlternatePathTo(target) {
    const canPass = (x, y) => {
      const entity = GameState.world.getEntity(x, y, this.z);
      const isAttackable = entity && this.canAttack(entity);
      const isMe = this.x === x && this.y === y;
      return GameState.world.isTilePassable(x, y, this.z) || isMe || isAttackable || GameState.world.canSwapHeroes(this, entity);
    };
    const astar = new ROT.Path.AStar(target.x, target.y, canPass);

    const path = [];
    astar.compute(this.x, this.y, (x, y) => path.push({ x, y }));

    path.shift();
    if(!path.length) return null;
    return path;
  }

  moveTo(x, y, reason = 'movement') {
    const world = GameState.world;
    const occupant = world.getEntity(x, y, this.z);

    if(!canEnterBlastTile(this, x, y)) {
      return false;
    }

    if(world.canSwapHeroes(this, occupant)) {
      // Do not save ourselves by pushing an ally into
      // a potentially lethal blast zone.
      if(!canEnterBlastTile(
        occupant, this.x, this.y
      )) {
        return false;
      }

      return world.swapHeroes(this, occupant, reason);
    }

    return world.moveEntity(this, x, y, this.z);
  }

  move(newTile) {
    return this.moveTo(newTile.x, newTile.y);
  }

  alertAllInRange(soundRange = this.getSoundEmission()) {
    const entities = GameState.world.getValidEntitiesInRange(this.x, this.y, this.z, soundRange, (entity) => entity.canAttack(this));
    _.each(entities, (entity) => {
      entity.doBehavior('hear', [this]);
    });
  }
  // endregion

  // region Attack-related (vision, attacking, etc)
  getAttacks() {
    const baseAttacks = this.attacks || [];
    const racialAttacks = baseAttacks.concat(this.raceInst.attacks);

    let attacks = racialAttacks.concat(
      _(this.equipment)
        .values()
        .flatten()
        .filter(item => item.attacks && item.canUse(this))
        .pluck('attacks')
        .flatten()
        .value()
    );

    if(!attacks.length) attacks = [Attacks.Unarmed()];

    const usableAttacks = _.filter(attacks, atk => atk.canUse(this));

    if(usableAttacks.length) return usableAttacks;

    const inventoryAttacks = _(this.inventory)
      .filter(item => item.attacks && item.canUse(this))
      .pluck('attacks')
      .flatten()
      .filter(atk => atk.canUse(this))
      .value();

    return _.compact([_.sample(inventoryAttacks)]);
  }

  canSenseAlly(entity) {
    if(!entity ||
       entity === this ||
       entity.z !== this.z ||
       entity.hp.atMin() ||
       !_.contains(GameState.players, this) ||
       !_.contains(GameState.players, entity)) {
      return false;
    }

    const range = this.getTraitValue('Telepathy');

    return range > 0 &&
      this.distBetween(entity) <= range;
  }

  getTelepathicAllies() {
    if(this.getTraitValue('Telepathy') <= 0) {
      return [];
    }

    return GameState.players.filter(hero =>
      this.canSenseAlly(hero)
    );
  }

  canSee(entity) {
    return this.getTraitValue('SeeInvisible') >=
      entity.getTraitValue('Invisible') ||
      this.canSenseAlly(entity);
  }

  canAttack(entity) {
    if(!entity || entity === this ||
       entity.hp.atMin()) return false;

    if(_.contains(this.factions, 'Player') &&
       _.contains(entity.factions, 'Player')) return false;

    // Explicit faction hostility takes precedence.
    if(_.intersection(entity.factions, this.antiFactions).length > 0) {
      return true;
    }

    if(!_.contains(this.antiFactions, 'all')) return false;

    // Monster is a generic profession, not a specific allegiance.
    const ownFactions = _.without(this.factions, 'Monster');
    const targetFactions = _.without(entity.factions, 'Monster');

    return _.intersection(ownFactions, targetFactions).length === 0;
  }

  doAttack(attack, hitNum) {
    const target = attack.possibleTargets(this)[0];
    if(!target) return; // possibly a multi-shot attack that has killed early
    attack.use(this, target, hitNum);
  }

  tryAttack() {
    const attacks = this.getAttacks();
    if(attacks.length === 0) return false;

    _.each(attacks, (atk, i) => this.doAttack(atk, i));
    return true;
  }
  // endregion

  // region Levelup/XP functions
  calcLevelHpBonus() {
    return this.rollOrAdd((this.professionInst.config.levelUp || {}).hp) + this.calcStatBonus('con');
  }

  calcLevelMpBonus() {
    return Math.max(0,
      this.rollOrAdd((this.professionInst.config.levelUp || {}).mp)
      + this.calcStatBonus('wis')
    );
  }

  gainXp(number) {
    if(this.hp.atMin()) return;
    this.xp.add(number);
    if(this.xp.atMax()) {
      this.levelup();
    }
  }

  levelup() {
    this.level += 1;
    this.flushTraits();
    this.xp.max = this.calcLevelXp(this.level);
    this.levelupStatBoost();

    // resets
    this.xp.toMin();
    this.hp.toMax();
    this.mp.toMax();

    this.flushTraits();
    MessageQueue.add({
      entity: this,
      message: `${this.name} has reached experience level ${this.level}!`,
      type: MessageTypes.CHARACTER
    });
  }

  levelupStatBoost() {
    this.professionInst.levelup();
    this.hp.max += this.calcLevelHpBonus();
    this.mp.max += this.calcLevelMpBonus();
  }
  // endregion

  // region Stat manipulation
  abuse(stat, loss = '1d1') {
    this._equipmentDirty = true;
    this[stat] = Math.max(this[stat]-(Roll(loss)), Settings.game.minStatValue);
  }

  exercise(stat, gain = '1d1') {
    this._equipmentDirty = true;
    this[stat] += (Roll(gain));
  }
  // endregion

  // region Getters (Stats, etc)
  getTraitVsOpponent(target, trait) {
    if(!target) return 0;
    return _.reduce(target.factions, (prev, cur) => prev + this.getTraitValue(`${cur}${trait}`), 0);
  }

  getAlign() {
    if(this.align <= -Settings.game.alignThreshold) return 'Evil';
    if(this.align >= Settings.game.alignThreshold) return 'Good';
    return 'Neutral';
  }

  getStat(stat) {
    return this.rollOrAdd(this[stat]) +
           this.rollOrAdd(this.professionInst[stat]) +
           this.rollOrAdd(this.raceInst[stat]) +
           this.getTraitValue(stat);
  }

  getStatWithMin(stat, min = 0) {
    return Math.max(min, this.getStat(stat));
  }

  getRegenHp() {
    return this.getStatWithMin('regenHp', 1);
  }

  getRegenMp() {
    return this.getStatWithMin('regenMp', 1);
  }

  getBonusDamage(target = null) {
    return this.getStat('bonusDamage') + this.getTraitVsOpponent(target, 'Fury');
  }

  getToHit(target = null) {
    return this.getStat('toHit') + this.getTraitVsOpponent(target, 'Bane');
  }

  getSight() {
    return this.getStatWithMin('sight') + this.getTraitValue('Infravision');
  }

  getSpeed() {
    return this.getStatWithMin('speed') + this.getTraitValue('Haste');
  }

  getSoundEmission() {
    return this.getStatWithMin('sound') - this.getTraitValue('Stealth');
  }

  getAC() {
    return Settings.game.baseAC + this.getStat('ac') - this.calcStatBonus('dex') - this.getTraitValue('Protection');
  }

  getStr() {
    return this.getStatWithMin('str');
  }

  getDex() {
    return this.getStatWithMin('dex');
  }

  getCon() {
    return this.getStatWithMin('con');
  }

  getInt() {
    return this.getStatWithMin('int');
  }

  getWis() {
    return this.getStatWithMin('wis');
  }

  getCha() {
    return this.getStatWithMin('cha');
  }

  getLuk() {
    return this.getStatWithMin('luk');
  }

  hasFaction(faction) {
    return _.contains(this.factions, faction);
  }
  // endregion (Stats, etc)

  act() {
    if(this.hp.atMin()) return;

    this.currentTurn++;

    if(this._pendingStrangulation) {
      this._pendingStrangulation = false;
      this.die({ name: 'amulet of strangulation' });
      return;
    }

    this.doBehavior('act');
  }

  breakConduct(conduct) {
    this.brokenConduct[conduct] = true;
  }

  calcDifficulty(entity) {
    return Math.max(1, Math.min(5, Math.floor((entity.level - this.level) / 2)));
  }

  heal(value) {
    if(!value || !_.isNumber(value) || _.isNaN(value)) {
      Log('Character', `Value given to heal was not well formed: ${value}`);
    }
    this.hp.add(value);
  }

  // -2 = 4/5, -1 = 6/7, 0 = 8, +1 = 9/10, +2 = 10/11 (etc)
  calcStatBonus(stat) {
    return Math.floor(this[`get${_.capitalize(stat)}`]() / 2) - 4;
  }

  toJSON() {
    const me = _.omit(this, ['game', '_path', 'traitHash', '_attackedBy', '__id', '__killerId']);
    return JSON.stringify(me);
  }
}
