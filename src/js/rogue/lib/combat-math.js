import dice from 'dice.js';
import ROT from 'rot-js';
import Settings from '../constants/settings';
import { attackRoll } from './projectile-rules';

const diceCache = new Map();

const clamp = (value, min, max) =>
  Math.max(min, Math.min(max, value));

export function contestChance(percent) {
  return clamp(percent, 5, 95);
}

export function rollContest(percent) {
  return ROT.RNG.getPercentage() <= contestChance(percent);
}

export function rollUnderHit(roll, threshold) {
  if(roll === 1) return true;
  if(roll === 20) return false;
  return roll < threshold;
}

// Cached distributions for ordinary additive dice expressions.
export function diceProfile(value) {
  if(value == null) value = 0;

  if(typeof value === 'number') {
    return {
      min: value,
      max: value,
      mean: value,
      outcomes: [{ value, probability: 1 }]
    };
  }

  const key = String(value)
    .replace(/\s/g, '')
    .replace(/\+\-/g, '-')
    .toLowerCase();

  if(diceCache.has(key)) return diceCache.get(key);

  const terms = key.match(/[+-]?(?:\d+d\d+|\d+)/g);

  let min = 0;
  let max = 0;
  let mean = 0;
  let distribution = { 0: 1 };

  if(terms && terms.join('') === key) {
    terms.forEach(term => {
      const sign = term[0] === '-' ? -1 : 1;
      const body = term.replace(/^[+-]/, '');
      const match = /^(\d+)d(\d+)$/.exec(body);

      if(!match) {
        const n = sign * Number(body);

        min += n;
        max += n;
        mean += n;

        if(distribution) {
          const next = {};

          Object.keys(distribution).forEach(k => {
            next[Number(k) + n] = distribution[k];
          });

          distribution = next;
        }

        return;
      }

      const count = Number(match[1]);
      const sides = Number(match[2]);

      if(!count || !sides) return;

      min += sign > 0 ? count : -count * sides;
      max += sign > 0 ? count * sides : -count;
      mean += sign * count * (sides + 1) / 2;

      // Bound expensive distribution construction.
      if(count > 64 || sides > 100 || max - min > 256) {
        distribution = null;
      }

      if(!distribution) return;

      for(let i = 0; i < count; i++) {
        const next = {};

        Object.keys(distribution).forEach(k => {
          for(let face = 1; face <= sides; face++) {
            const result = Number(k) + sign * face;

            next[result] = (next[result] || 0) +
              distribution[k] / sides;
          }
        });

        distribution = next;
      }
    });
  } else {
    // Graceful fallback for unusual dice expressions.
    // Unknown maximum damage is treated conservatively.
    try {
      mean = dice.statistics(value).mean || 0;
    } catch(error) {
      mean = 0;
    }

    min = 0;
    max = Infinity;
    distribution = null;
  }

  const profile = {
    min,
    max,
    mean,
    outcomes: distribution
      ? Object.keys(distribution).map(k => ({
          value: Number(k),
          probability: distribution[k]
        }))
      : [{ value: mean, probability: 1 }]
  };

  // Prevent indefinite growth from dynamically created expressions.
  if(diceCache.size >= 512) diceCache.clear();

  diceCache.set(key, profile);

  return profile;
}

function sumProfiles(values) {
  return values.reduce((sum, value) => {
    const p = diceProfile(value);

    sum.min += p.min;
    sum.max += p.max;
    sum.mean += p.mean;

    return sum;
  }, { min: 0, max: 0, mean: 0 });
}

function addProfiles(a, b) {
  return {
    min: a.min + b.min,
    max: a.max + b.max,
    mean: a.mean + b.mean
  };
}

// Account for Roguathia's randomized negative AC.
function probabilityAgainstAC(ac, bonus) {
  ac = Math.round(ac);

  if(ac >= 0) {
    return contestChance(
      (Math.ceil(ac + bonus) - 1) * 5
    ) / 100;
  }

  // Sum the bounded success counts without looping
  // over every possible negative armor roll.
  const offset = Math.ceil(bonus) - 1;
  const low = ac + offset;
  const high = -1 + offset;

  const ones = Math.max(
    0, Math.min(1, high) - low + 1
  );

  const nineteens = Math.max(
    0, high - Math.max(19, low) + 1
  );

  const middleLow = Math.max(2, low);
  const middleHigh = Math.min(18, high);

  const middleCount = Math.max(
    0, middleHigh - middleLow + 1
  );

  const middleSum =
    middleCount * (middleLow + middleHigh) / 2;

  return (
    ones + middleSum + nineteens * 19
  ) / (20 * (high - low + 1));
}

export function createCombatEstimator() {
  const cache = new WeakMap();

  function memo(entity, key, build) {
    let values = cache.get(entity);

    if(!values) {
      values = Object.create(null);
      cache.set(entity, values);
    }

    if(!Object.prototype.hasOwnProperty.call(values, key)) {
      values[key] = build();
    }

    return values[key];
  }

  function trait(entity, property) {
    return memo(entity, `trait:${property}`, () => {
      if(entity.traitHash &&
         Object.prototype.hasOwnProperty.call(
           entity.traitHash, property
         )) {
        return diceProfile(entity.traitHash[property]);
      }

      const values = [];

      entity.getTraits().forEach(prop => {
        if(typeof prop[property] === 'function' &&
           prop.canUse(entity)) {
          values.push(prop[property]());
        }
      });

      return sumProfiles(values);
    });
  }

  function stat(entity, property) {
    return memo(entity, `stat:${property}`, () =>
      addProfiles(
        sumProfiles([
          entity[property],
          entity.professionInst[property],
          entity.raceInst[property]
        ]),
        trait(entity, property)
      )
    );
  }

  function versus(entity, target, suffix) {
    let result = { min: 0, max: 0, mean: 0 };

    if(target) {
      target.factions.forEach(faction => {
        result = addProfiles(
          result,
          trait(entity, faction + suffix)
        );
      });
    }

    return result;
  }

  function statBonus(entity, property, kind) {
    return Math.floor(
      Math.max(0, stat(entity, property)[kind]) / 2
    ) - 4;
  }

  function armorClass(target) {
    if(!target) return Settings.game.baseAC;

    return Settings.game.baseAC
      + stat(target, 'ac').mean
      - statBonus(target, 'dex', 'mean')
      - trait(target, 'Protection').mean;
  }

  function estimate(owner, target, attack,
                    attackNum = 0, launcher = null) {
    const item = attack._itemRef;

    const activation = clamp(
      attack.chance == null ? 100 : attack.chance,
      0, 100
    ) / 100;

    const accuracy =
      owner.level +
      owner.getSkillLevelValue(attack.getType()) +
      stat(owner, 'toHit').mean +
      versus(owner, target, 'Bane').mean +
      (item ? item.buc - 1 : 0) -
      attackNum;

    const ac = armorClass(target);

    let hit = diceProfile(attack.toHit).outcomes.reduce(
      (sum, outcome) => sum +
        outcome.probability *
        probabilityAgainstAC(ac, accuracy + outcome.value),
      0
    );

    // Automatic explosions are not contested accuracy rolls.
    if(attack.getType() === 'explode') hit = 1;

    if(target && attack.element &&
       trait(target, `${attack.element}Resistance`).mean > 0) {
      return {
        hit, activation,
        meanDamage: 0,
        expected: 0,
        maxDamage: 0
      };
    }

    const damageStat = attack.getDamageStat();

    const roll = attackRoll(attack, launcher);

    const damageDice = launcher
      ? diceProfile(
          `${roll}+${launcher.range.damageBoost}`
        )
      : diceProfile(roll);

    const enchantment =
      (item ? item.enchantment || 0 : 0) +
      (launcher ? launcher.enchantment || 0 : 0);

    const bonus = addProfiles(
      stat(owner, 'bonusDamage'),
      versus(owner, target, 'Fury')
    );

    const meanModifier =
      statBonus(owner, damageStat, 'mean') +
      bonus.mean + enchantment;

    const maxModifier =
      statBonus(owner, damageStat, 'max') +
      bonus.max + enchantment;

    const meanDamage = damageDice.outcomes.reduce(
      (sum, outcome) => sum +
        Math.max(0, outcome.value + meanModifier) *
        outcome.probability,
      0
    );

    return {
      hit,
      activation,
      meanDamage,
      expected: activation * hit * meanDamage,
      maxDamage: activation > 0
        ? Math.max(0, damageDice.max + maxModifier)
        : 0
    };
  }

  return { estimate, stat, trait };
}