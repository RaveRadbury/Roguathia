import _ from 'lodash';
import GameState from '../init/gamestate';
import ConductCalc from '../constants/conducts';
import Settings from '../constants/settings';
import SkillThresholds from '../constants/skill-thresholds';
import MessageQueue, { MessageTypes } from '../display/message-handler';
import { createCombatEstimator } from './combat-math';

export const RULESET = 'cooperative-ammo-1';

export function isHero(entity) {
  return !!(entity && entity._combatReady);
}

export function telemetry(entity, event, data = {}) {
  MessageQueue.archive({
    entity,
    type: MessageTypes.DECISION,
    message: JSON.stringify(Object.assign({
      event,
      ruleset: RULESET,
      actorTurn: entity ? entity.currentTurn : null
    }, data))
  }, false);
}

export function accumulate(me, key, amount) {
  if(!isHero(me) || !amount) return;

  if(!me._telemetry) me._telemetry = {};

  me._telemetry[key] =
    (me._telemetry[key] || 0) + amount;
}

export function describeItem(item) {
  if(!item) return null;

  return {
    type: item.getType(),
    name: item.name,
    realName: item.realName,
    identified: item.isIdentified(),
    enchantment: item.enchantment,
    buc: item.buc,
    bucName: item.bucName,
    charges: item.charges,
    slotsTaken: item.slotsTaken,
    manaCost: item.manaCost,
    healRoll: item.healRoll,
    requiresLauncher: !!item.requiresLauncher,
    handRoll: item.handRoll,
    handRange: item.handRange,    
    launcher: item.range || null,
    attacks: (item.attacks || []).map(attack => ({
      type: attack.getType(),
      roll: attack.roll,
      range: attack.range,
      toHit: attack.toHit,
      chance: attack.chance,
      element: attack.element
    }))
  };
}

function describeRange(range) {
  return {
    min: range.min,
    cur: range.cur,
    max: range.max
  };
}

export function heroStats(me) {
  const estimator = createCombatEstimator();
  const attributes = {};

  [
    'str', 'dex', 'con', 'int', 'wis', 'cha',
    'luk', 'ac', 'speed', 'sight',
    'regenHp', 'regenMp'
  ].forEach(key => {
    const profile = estimator.stat(me, key);

    attributes[key] = {
      base: me[key],
      race: me.raceInst[key],
      profession: me.professionInst[key],
      effectiveMean: profile.mean
    };
  });

  const trait = key =>
    estimator.trait(me, key).mean;

  return {
    level: me.level,
    hp: describeRange(me.hp),
    mp: describeRange(me.mp),
    xp: describeRange(me.xp),
    attributes,
    armorClass:
      Settings.game.baseAC +
      attributes.ac.effectiveMean -
      (Math.floor(Math.max(
        0, attributes.dex.effectiveMean
      ) / 2) - 4) -
      trait('Protection'),
    speed:
      attributes.speed.effectiveMean + trait('Haste'),
    sight:
      attributes.sight.effectiveMean +
      trait('Infravision')
  };
}

export function conductReport(me) {
  const estimator = createCombatEstimator();

  return ConductCalc({
    hp: me.hp,
    brokenConduct: me.brokenConduct,
    hasTrait: key =>
      estimator.trait(me, key).mean > 0,
    getSpeed: () =>
      estimator.stat(me, 'speed').mean +
      estimator.trait(me, 'Haste').mean,
    hasBehavior: key => me.hasBehavior(key),
    getAlign: () => me.getAlign()
  });
}

export function heroSnapshot(me, event, extra = {}) {
  const equipment = {};
  const skills = {};

  _.each(me.equipment, (items, slot) => {
    equipment[slot] = items.map(describeItem);
  });

  _.each(me.skills, (skill, type) => {
    const cap = _.find(SkillThresholds, threshold =>
      threshold.max === skill.max
    );

    skills[type] = {
      experience: skill.cur,
      maximum: skill.max,
      rank: me.getSkillLevel(type).name,
      maximumRank: cap ? cap.name : null
    };
  });

  telemetry(me, event, Object.assign({
    entityId: me.__id,
    partySlot: GameState.players.indexOf(me),
    name: me.name,
    gender: me.gender,
    race: me.race,
    profession: me.profession,
    alignment: me.align,
    alignmentName: me.getAlign(),
    configuration: me.trait || {},
    ai: me.ai,
    floor: me.z + 1,
    position: { x: me.x, y: me.y },
    stats: heroStats(me),
    equipment,
    inventory: me.inventory.map(describeItem),
    skills,
    traits: me.getTraits().map(trait => ({
      type: trait.constructor.name,
      level: trait.level,
      requirement: trait.req,
      active: trait.canUse(me)
    })),
    behaviors: me.behaviors.map(behavior =>
      behavior.constructor.name
    ),
    conducts: conductReport(me),
    brokenConducts: Object.assign({}, me.brokenConduct),
    conquest: Object.assign({}, me.conquest),
    gold: me.gold,
    score: me.getScore(),
    totalXpEarned: me.totalXpEarned,
    totalKpEarned: me.totalKpEarned,
    lifetimeTotals: Object.assign({}, me._telemetry)
  }, extra));
}

export function recordAttack(
  owner, target, attack, launcher, outcome,
  damage, before, after
) {
  if(!isHero(owner) && !isHero(target)) return;

  telemetry(owner, 'attack-resolution', {
    attackerId: owner.__id,
    attackerName: owner.name,
    attackerLevel: owner.level,
    targetId: target.__id,
    targetName: target.name,
    targetLevel: target.level,
    attack: attack.getType(),
    weapon: describeItem(attack._itemRef),
    launcher: describeItem(launcher),
    outcome,
    damage,
    targetHpBefore: before,
    targetHpAfter: after,
    hpLost: Math.max(0, before - after)
  });
}