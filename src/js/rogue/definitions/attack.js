
import _ from 'lodash';
import ROT from 'rot-js';
import dice from 'dice.js';
import Roll from '../lib/dice-roller';
import GameState from '../init/gamestate';
import MessageQueue, { MessageTypes } from '../display/message-handler';
import Abstract from './abstract';
import Glyph from './glyph';
import Log from '../lib/logger';
import { WeightedExtension } from '../lib/rot-extensions';
import MonsterSpawner from '../worldgen/monster-spawner';
import { rollUnderHit } from '../lib/combat-math';
import { recordAttack } from '../lib/hero-telemetry';
import Settings from '../constants/settings';
import { canFireProjectile, attackRange, attackRoll } from '../lib/projectile-rules';

export class Projectile {
  constructor(glyph) {
    this.glyph = glyph;
  }
}

export class Attack extends Abstract {
  
  constructor(opts) {
    super();
    _.extend(this, { roll: '1d4', toHit: '0d0', range: 1, chance: 100 }, opts);
    if(this.init) this.init();
  }
  
  value() {
    return dice.statistics(this.roll).mean + dice.statistics(this.toHit).mean + this.range * 3;
  }
  
  inRange(owner, target, launcher = null) {
    return owner.distBetween(target) <=
      attackRange(this, launcher);
  }
  
  possibleTargets(owner, launcher = null) {
    if(!canFireProjectile(owner, this, launcher)) {
      return [];
    }

    const possibleTargets = [];

    GameState.world.fov[owner.z].compute(
      owner.x, owner.y, attackRange(this, launcher),
      (x, y) => {
        const entity = GameState.world.getEntity(x, y, owner.z);
        if(!entity) return;
        // no target, can't attack target, or the target is invisible and hasn't attacked you yet
        const canOwnerSee = owner.canSee(entity);
        const sightCheck = canOwnerSee || owner._attackedBy === entity;
        if(!owner.canAttack(entity) || !sightCheck) return;
        possibleTargets.push(entity);
      }
    );
    return possibleTargets;
  }
  
  canUse(owner) { 
    if(ROT.RNG.getPercentage() > this.chance) return;
    return this.possibleTargets(owner).length > 0; 
  }
  
  canHit(owner, target, attackNum = 0) {
    if(owner.hp.atMin()) return false;

    const hitRoll = Roll('1d20');

    if(hitRoll === 1) return true;
    if(hitRoll === 20) return false;

    const targetAC = target.getAC();

    const accuracy =
      Roll(this.toHit)
      + owner.getToHit(target)
      + owner.getSkillLevelValue(this.getType())
      + (this._itemRef ? this._itemRef.buc - 1 : 0);

    const defense = targetAC >= 0
      ? targetAC
      : ROT.RNG.getUniformInt(targetAC, -1);

    return rollUnderHit(
      hitRoll,
      defense + owner.level + accuracy - attackNum
    );
  }

  animate(owner, target, callback) {
    if(!this.glyph) return callback();

    const game = GameState.game;

    const canPass = (x, y) => {
      const entity = GameState.world.getEntity(x, y, owner.z);
      const isAttackable = entity && owner.canAttack(entity);
      const isMe = owner.x === x && owner.y === y;

      return GameState.world.isTilePassable(
        x, y, owner.z, false
      ) || isMe || isAttackable;
    };

    const astar = new ROT.Path.AStar(
      target.x, target.y, canPass, { topology: 8 }
    );

    const path = [];

    astar.compute(owner.x, owner.y, (x, y) => {
      path.push({ x, y });
    });

    path.shift();

    if(!path.length) {
      path.push({ x: owner.x, y: owner.y });
    }

    const projectile = new Projectile(this.glyph);

    projectile.z = owner.z;
    projectile.x = path[0].x;
    projectile.y = path[0].y;

    const landing = path[path.length - 1];

    game.queueProjectile(projectile, path);

    return callback({
      x: landing.x,
      y: landing.y,
      z: owner.z
    });
  }
  
  use(owner, target, attackNum, launcherBoost = 0, launcher = null) {
    if(!canFireProjectile(owner, this, launcher)) return;    
    target._attackedBy = owner;

    this.tryHit(
      owner, target, attackNum, launcherBoost, launcher
    );
  }

  
  tryHit(owner, target, attackNum, launcherBoost = 0, launcher = null) {
    if(!target || target.hp.atMin() || owner.hp.atMin()) return;
    if(!canFireProjectile(owner, this, launcher)) return;

    const item = this._itemRef;

    const isProjectile = item &&
      this.getType() === 'shot' &&
      item.charges != null;

    let recovered = null;

    const destination = {
      x: target.x,
      y: target.y,
      z: target.z
    };

    if(item) {
      if(!item.canUse(owner)) return;

      if(isProjectile &&
        ROT.RNG.getPercentage() >
          Settings.game.projectileDestroyChance) {

        recovered = _.assign(
          Object.create(Object.getPrototypeOf(item)),
          item
        );

        recovered.charges = 1;
        recovered.canStack = true;

        recovered.x = undefined;
        recovered.y = undefined;
        recovered.z = undefined;

        recovered._droppedBy = null;
        recovered._canPickUpTurn = null;

        recovered.attacks = _.map(item.attacks, attack => {
          const copy = _.assign(
            Object.create(Object.getPrototypeOf(attack)),
            attack
          );

          copy._itemRef = recovered;

          return copy;
        });
      }

      item.use(owner, {
        silentDepletion: isProjectile
      });
    }

    const recover = (landing = destination) => {
      if(!isProjectile) return;

      if(recovered) {
        GameState.world.moveItem(
          recovered,
          landing.x,
          landing.y,
          landing.z
        );
      }

      MessageQueue.add({
        entity: owner,
        type: MessageTypes.ITEM,
        message: recovered
          ? `${item.name} landed intact.`
          : `${item.name} was destroyed.`
      });
    };

    if(!this.canHit(owner, target, attackNum)) {
      const miss = landing => {
        const extra = this.missCallback(owner, target);

        MessageQueue.add({
          message: this.missString(owner, target, extra) +
            this.weaponDescription(launcher),
          type: MessageTypes.COMBAT
        });

        recordAttack(
          owner, target, this, launcher, 'miss',
          0, target.hp.cur, target.hp.cur
        );

        recover(landing);
      };

      if(isProjectile) {
        this.animate(owner, target, miss);
      } else {
        miss();
      }

      return false;
    }

    this.animate(owner, target, landing => {
      recover(landing);
      this.hit(owner, target, launcherBoost, launcher);
    });
  }

  getDamageStat() {
    return this instanceof Magic &&
      (!this._itemRef || this._itemRef.manaCost)
      ? 'int'
      : 'str';
  }
  
  calcDamage(owner, target, launcherBoost = 0, launcher = null) {

    // you can resist some elemental damage!
    if(this.element && target.hasTrait(`${this.element}Resistance`)) {
      return 0;
    }

    let damageBoost = launcherBoost;
    if(this._itemRef) {
      damageBoost += this._itemRef.enchantment;
    }
    const damageStat = this.getDamageStat();

    const val = Roll(attackRoll(this, launcher))
      + owner.calcStatBonus(damageStat)
      + damageBoost
      + owner.getBonusDamage(target);

    if(!_.isNumber(val)) {
      Log('Attack', `Invalid attack roll
      Roll: ${this.roll}
      Stat: ${damageStat} (${owner.calcStatBonus(damageStat)})
      Boost: ${damageBoost}
      Ref: ${JSON.stringify(this._itemRef)}
      Bonus: ${owner.getBonusDamage(target)}
      MyBonusDamage: ${owner.bonusDamage} (${typeof owner.bonusDamage}) ${owner.rollOrAdd(owner.bonusDamage)}
      MyProfessionBonusDamage: ${owner.professionInst.bonusDamage} (${typeof owner.professionInst.bonusDamage}) ${owner.rollOrAdd(owner.professionInst.bonusDamage)}
      MyRaceBonusDamage: ${owner.raceInst.bonusDamage} (${typeof owner.raceInst.bonusDamage}) ${owner.rollOrAdd(owner.raceInst.bonusDamage)}
      MyTraitValue: ${owner.getTraitValue('bonusDamage')}
      MyFury: ${owner.getTraitVsOpponent(target, 'Fury')} (${typeof owner.getTraitVsOpponent(target, 'Fury')})
      `
      );
    }

    return val;
  }
  
  weaponDescription(launcher) {
    const item = this._itemRef;

    if(launcher && item) {
      return ` [${item.name} fired from ${launcher.name}]`;
    }

    if(item && this.getType() === 'shot') {
      return ` [thrown ${item.name}]`;
    }

    if(item) return ` [${item.name}]`;

    if(this.getType() === 'unarmed') return ' [unarmed]';

    return ` [${this.getType()}]`;
  }

  hit(owner, target, launcherBoost = 0, launcher = null) {
    if(owner.hp.atMin() || target.hp.atMin()) return;

    const damage = this.calcDamage(
      owner, target, launcherBoost, launcher
    );
    const before = target.hp.cur;
    const description = this.weaponDescription(launcher);

    if(damage <= 0) {
      const extraBlockData = this.blockCallback(owner, target);

      MessageQueue.add({
        message:
          this.blockString(owner, target, extraBlockData) +
          description,
        type: MessageTypes.COMBAT
      });

      recordAttack(
        owner, target, this, launcher, 'blocked',
        damage, before, target.hp.cur
      );

      return false;
    }

    const extra = this.hitCallback(owner, target, damage);

    MessageQueue.add({
      message: this.hitString(owner, target, damage, extra) +
        description,
      type: MessageTypes.COMBAT
    });

    target.takeDamage(damage, owner);

    recordAttack(
      owner, target, this, launcher, 'hit',
      damage, before, target.hp.cur
    );

    this.afterHitCallback(owner, target);
  }
  
  hitString(owner, target, damage) { return `${owner.name} hit ${target.name} for ${damage} damage!`; }
  hitCallback(owner) {
    owner.breakConduct('pacifist');

    // TODO this should probably be a behavior
    if(this.spawn && ROT.RNG.getPercentage() <= this.spawnChance) {
      const spawnMe = WeightedExtension(this.spawn).key;
      const validTile = _.sample(GameState.world.getValidTilesInRange(owner.x, owner.y, owner.z, 1, (tile) => GameState.world.isTileEmpty(tile.x, tile.y, tile.z)));
      if(!validTile) return;
      MonsterSpawner.spawnSingle(spawnMe, validTile);
    }

    return ROT.RNG.getPercentage() <= this.percent;
  }
  
  blockString(owner, target) { return `${target.name} blocked ${owner.name}'s attack!`; }
  blockCallback() {}
  
  missString(owner, target) { return `${owner.name} missed ${target.name}!`; }
  missCallback() {}

  afterHitCallback() {}

  cleanUp() {
    this._itemRef = null;
  }
  
  toJSON() {
    const me = _.omit(this, ['_itemRef']);
    return JSON.stringify(me);
  }
}

export class SkilledAttack extends Attack {
  hitCallback(owner) {
    super.hitCallback(owner);
    if(this.getType() !== 'unarmed') {
      owner.breakConduct('wieldedWeapon');
    }
    owner.increaseSkill(this.getType());
  }
}

export class Reagent extends SkilledAttack {

  possibleTargets(owner) {
    if(this._itemRef && this._itemRef.canUse(owner)) {
      const targets = _(this._itemRef.getRangedAttacks(owner))
        .map(atk => atk.possibleTargets(owner, this._itemRef))
        .flatten()
        .uniq()
        .value();

      if(targets.length) return targets;
    }

    return super.possibleTargets(owner);
  }

  use(owner, target, attackNum) {
    if(this._itemRef && this._itemRef.canUse(owner)) {
      if(this._itemRef.pewpew(owner, target, attackNum)) return;
    }

    if(_.contains(super.possibleTargets(owner), target)) {
      return super.use(owner, target, attackNum);
    }
  }
}


export class Magic extends SkilledAttack {
  init() {
    this.glyph = new Glyph(')', '#f00');
  }
}