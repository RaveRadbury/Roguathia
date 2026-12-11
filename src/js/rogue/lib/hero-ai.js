import _ from 'lodash';
import ROT from 'rot-js';
import Roll from './dice-roller';
import GameState from '../init/gamestate';
import Attacks from '../content/attacks/_all';
import SkillThresholds from '../constants/skill-thresholds';
import MessageQueue, { MessageTypes } from '../display/message-handler';
import { getInventoryIndex } from './inventory-index';
import { createCombatEstimator } from './combat-math';
import { describeItem } from './hero-telemetry';
import { canFireProjectile, attackRange, isPhysicalProjectile } from './projectile-rules';
import { createPickupPolicy, collectGroundItems } from './ammo-policy';
import { deathBlasts, blastDamageAt, blastWouldKillHero } from './blast-hazards';

const states = new WeakMap();

function decision(me, event, data) {
  MessageQueue.archive({
    entity: me,
    type: MessageTypes.DECISION,
    message: JSON.stringify(
      Object.assign({
        event,
        actorTurn: me.currentTurn,
        x: me.x,
        y: me.y,
        hp: me.hp.cur,
        maxHp: me.hp.max
      }, data),
      (key, value) =>
        typeof value === 'number' && !Number.isFinite(value)
          ? String(value)
          : value
    )
  }, false);
}

const equipped = owner =>
  _.flatten(_.values(owner.equipment));

const distance = (a, b) => Math.max(
  Math.abs(a.x - b.x),
  Math.abs(a.y - b.y)
);

const coord = (x, y) => `${x},${y}`;

function stateFor(me) {
  let state = states.get(me);

  if(!state) {
    state = {
      context: null,
      gearMode: null,
      gearTarget: null,
      retreating: false,
      lastRetreat: null,
    };

    states.set(me, state);
  }

  return state;
}

function contextFor(me) {
  const state = stateFor(me);
  if(state.floor !== me.z) {
    endRetreat(me, state, 'floor-change');

    state.floor = me.z;
    state.gearTarget = null;
    state.context = null;
  }
  const old = state.context;

  if(old &&
     old.turn === me.currentTurn &&
     old.x === me.x &&
     old.y === me.y &&
     old.z === me.z) {
    return old;
  }

  const fields = Object.create(null);

  const context = {
    me,
    turn: me.currentTurn,
    x: me.x,
    y: me.y,
    z: me.z,
    sight: Math.max(0, Math.floor(me.getSight())),
    estimator: createCombatEstimator(),

    visible(range) {
      range = Math.min(this.sight, range);

      if(fields[range]) return fields[range];

      const result = {
        tiles: [],
        entities: [],
        keys: Object.create(null)
      };

      GameState.world.fov[me.z].compute(
        me.x, me.y, range,
        (x, y) => {
          const key = coord(x, y);

          if(result.keys[key]) return;

          result.keys[key] = true;

          if(!GameState.world.isVoid(x, y, me.z)) {
            result.tiles.push({ x, y });
          }

          const entity =
            GameState.world.getEntity(x, y, me.z);

          if(entity) result.entities.push(entity);
        }
      );

      fields[range] = result;

      return result;
    }
  };

  context.enemies = context.visible(context.sight)
    .entities.filter(entity =>
      me.canAttack(entity) &&
      (me.canSee(entity) || me._attackedBy === entity)
    );

  state.context = context;

  return context;
}

export function rememberVisible(me) {
  const state = stateFor(me);
  const old = state.context;
  const world = GameState.world;

  if(old &&
     old.turn === me.currentTurn &&
     old.x === me.x &&
     old.y === me.y &&
     old.z === me.z) {

    old.visible(old.sight).tiles.forEach(tile =>
      world.setExplored(tile.x, tile.y, me.z, true)
    );

    return;
  }

  world.fov[me.z].compute(
    me.x, me.y, me.getSight(),
    (x, y) => world.setExplored(x, y, me.z, true)
  );
}

function trainingMode(me) {
  return me.hp.cur * 2 > me.hp.max;
}

function proficiencyPriority(me, attack) {
  const type = attack.getType();
  const skill = me.skills[type];

  if(!skill) return 0;

  if(!trainingMode(me)) {
    return me.getSkillLevelValue(type);
  }

  if(skill.atMax()) return 0;

  return Math.max(0, _.findIndex(
    SkillThresholds,
    threshold => threshold.max === skill.max
  ));
}

function better(a, b) {
  if(!b) return true;

  if(a.rank !== b.rank) {
    return a.rank > b.rank;
  }

  if(a.expected !== b.expected) {
    return a.expected > b.expected;
  }

  return (a.kept || 0) > (b.kept || 0);
}

function option(attack, launcher = null, bash = false) {
  return { attack, launcher, bash };
}

function shotsFor(candidate) {
  if(!candidate.launcher) return 1;

  const item = candidate.attack._itemRef;

  return Math.min(
    candidate.launcher.range.numShots || 1,
    item.charges == null ? 1 : item.charges
  );
}

// A launcher develops the projectile's Shot proficiency,
// not merely its own emergency melee proficiency.
function attackGroup(owner, attack) {
  const item = attack._itemRef;

  if(item && item.range && attack.getType() === 'ranged') {
    const ammo = getInventoryIndex(owner).attacks
      .filter(candidate =>
        candidate.getType() === 'shot' &&
        candidate._itemRef.canUse(owner) &&
        _.contains(
          item.range.ammo,
          candidate._itemRef.getType()
        )
      )
      .map(candidate => option(candidate, item));

    return {
      primary: ammo,
      fallback: option(attack, null, true)
    };
  }

  return {
    primary: [option(attack)],
    fallback: null
  };
}

function naturalAttacks(me) {
  return (me.attacks || []).concat(
    me.raceInst.attacks || []
  );
}

function equippedGroups(me) {
  let attacks = naturalAttacks(me);

  equipped(me).forEach(item => {
    if(item.attacks && item.canUse(me)) {
      attacks = attacks.concat(item.attacks);
    }
  });

  if(!attacks.length) {
    attacks = [Attacks.Unarmed()];
  }

  return attacks.map(attack => attackGroup(me, attack));
}

function inventoryOptions(me) {
  return getInventoryIndex(me).attacks
    .filter(attack =>
      attack._itemRef &&
      attack._itemRef.canUse(me) &&
      canFireProjectile(me, attack)
    )
    .map(attack => option(attack));
}

function scoreOption(me, target, candidate, context,
                     attackNum = 0) {
  const shots = shotsFor(candidate);

  let expected = 0;
  let hitProbability = null;

  for(let i = 0; i < shots; i++) {
    const estimate = context.estimator.estimate(
      me, target, candidate.attack,
      attackNum + i, candidate.launcher
    );

    if(i === 0) hitProbability = estimate.hit;

    expected += estimate.expected;
  }

  return {
    candidate,
    target,
    shots,
    expected,
    hitProbability,
    rank: expected > 0
      ? proficiencyPriority(me, candidate.attack)
      : 0
  };
}

// ==========================================================
// EQUIPMENT
// ==========================================================

function weaponScore(me, item, target, context) {
  let rank = 0;
  let expected = 0;

  (item.attacks || []).forEach(attack => {
    const group = attackGroup(me, attack);
    let best = null;

    group.primary.forEach(candidate => {
      const score = scoreOption(
        me, target, candidate, context
      );

      if(score.expected > 0 && better(score, best)) {
        best = score;
      }
    });

    if(!best && group.fallback) {
      best = scoreOption(
        me, target, group.fallback, context
      );
    }

    if(best) {
      rank = Math.max(rank, best.rank);
      expected += best.expected;
    }
  });

  return { rank, expected };
}

// Bounded dynamic programming over hand slots and skill rank.
// No exponential enumeration of equipment combinations.
function chooseLoadout(me, candidates, slots, target, context, scores) {
  let states = [{
    used: 0,
    rank: 0,
    expected: 0,
    kept: 0,
    items: []
  }];

  candidates.forEach(item => {
    const score = weaponScore(me, item, target, context);
    scores.set(item, score);    
    const next = Object.create(null);

    function insert(state) {
      const key = `${state.used}:${state.rank}`;

      if(better(state, next[key])) {
        next[key] = state;
      }
    }

    states.forEach(state => {
      insert(state);

      const used = state.used + item.slotsTaken;

      if(used > slots || score.expected <= 0) return;

      insert({
        used,
        rank: Math.max(state.rank, score.rank),
        expected: state.expected + score.expected,
        kept: state.kept + (me.isEquipped(item) ? 1 : 0),
        items: state.items.concat([item])
      });
    });

    states = Object.keys(next).map(key => next[key]);
  });

  let best = null;

  states.forEach(state => {
    if(better(state, best)) best = state;
  });

  return best;
}

export function maintainHeroEquipment(me) {
  const state = stateFor(me);
  const context = contextFor(me);

  const mode = trainingMode(me)
    ? 'training'
    : 'survival';

  const target = _.contains(
    context.enemies, state.gearTarget
  )
    ? state.gearTarget
    : context.enemies.length
      ? _.min(context.enemies, enemy => distance(me, enemy))
      : null;

  const newOpponent =
    target && target !== state.gearTarget;

  if(me._equipmentDirty === false &&
     state.gearMode === mode &&
     !newOpponent) {
    state.gearTarget = target;
    return;
  }

  const index = getInventoryIndex(me);

  const current = me.equipment.hands || [];

  // Cursed weapons cannot be automatically removed.
  const locked = current.filter(item => item.isCursed());

  const occupied = locked.reduce(
    (sum, item) => sum + item.slotsTaken, 0
  );

  const slots = Math.max(
    0, (me.raceInst.slots.hands || 0) - occupied
  );

  const candidates = _.uniq(
    current.concat(index.hands)
  ).filter(item =>
    !_.contains(locked, item) &&
    me.raceInst.canEquipType(item) &&
    (!item.range || item.hasValidAmmo(me))
  );

  const scores = new Map();
  const previous = current.slice();

  let best = chooseLoadout(
    me, candidates, slots, target, context, scores
  );

  // Permit dedicated unarmed characters to remain unarmed.
  if(!locked.length && !naturalAttacks(me).length) {
    const unarmed = scoreOption(
      me, target, option(Attacks.Unarmed()), context
    );

    if(better(unarmed, best)) {
      best = {
        items: [],
        rank: unarmed.rank,
        expected: unarmed.expected
      };
    }
  }

  const selected = locked.concat(best.items);

  let changed = false;

  current.slice().forEach(item => {
    if(!_.contains(selected, item) && me.unequip(item)) {
      changed = true;

      MessageQueue.add({
        entity: me,
        type: MessageTypes.ITEM,
        message: `${me.name} put away ${item.name} (${mode}).`
      });
    }
  });

  selected.forEach(item => {
    if(!me.isEquipped(item) && me.equip(item)) {
      changed = true;

      MessageQueue.add({
        entity: me,
        type: MessageTypes.ITEM,
        message: `${me.name} equipped ${item.name} (${mode}).`
      });
    }
  });

  me._equipmentDirty = false;

  state.gearMode = mode;
  state.gearTarget = target;

  if(changed) {
    const describe = item => Object.assign(
      describeItem(item),
      {
        score: scores.get(item) || null,
        cursed: item.isCursed()
      }
    );

    decision(me, 'equipment-selection', {
      mode,
      target: target ? target.name : null,
      previous: previous.map(describe),
      selected: selected.map(describe),
      equipped: (me.equipment.hands || []).map(describe),
      selectedRank: best.rank,
      selectedExpectedDamage: best.expected
    });

    state.context = null;
  }
}

// ==========================================================
// ATTACK SELECTION
// ==========================================================

function usableOption(me, candidate) {
  const item = candidate.attack._itemRef;

  return (!item || item.canUse(me)) &&
    (!candidate.launcher ||
      me.isEquipped(candidate.launcher)) &&
    canFireProjectile(
      me, candidate.attack, candidate.launcher
    );
}

function canTarget(me, target, candidate, context) {
  const range = attackRange(
    candidate.attack, candidate.launcher
  );

  return me.canAttack(target) &&
    target.z === me.z &&
    (me.canSee(target) || me._attackedBy === target) &&
    distance(me, target) <= range &&
    context.visible(range)
      .keys[coord(target.x, target.y)];
}

function canFinishSafely(
  me, target, candidate, context,
  attackNum, shots = shotsFor(candidate)
) {
  if(!deathBlasts(target).length) return true;

  const estimate = context.estimator.estimate(
    me, target, candidate.attack,
    attackNum, candidate.launcher
  );

  // Nonlethal attacks need not trigger the blast.
  if(estimate.maxDamage * shots < target.hp.cur) {
    return true;
  }

  return !blastWouldKillHero(
    me,
    target,
    context.visible(context.sight).entities
  );
}

function bestAction(me, candidates, context, attackNum) {
  let best = null;

  candidates.forEach(candidate => {
    if(!usableOption(me, candidate)) return;

    context.enemies.forEach(target => {
      if(!canTarget(me, target, candidate, context) ||
         !canFinishSafely(
           me, target, candidate, context, attackNum
         )) {
        return;
      }

      const score = scoreOption(
        me, target, candidate, context, attackNum
      );

      if(score.expected > 0 && better(score, best)) {
        best = score;
      }
    });
  });

  return best;
}

function bestGroup(me, group, context, attackNum) {
  return bestAction(
    me, group.primary, context, attackNum
  ) || (
    group.fallback
      ? bestAction(
          me, [group.fallback], context, attackNum
        )
      : null
  );
}

export function heroAttack(me) {
  const context = contextFor(me);

  // Do not enumerate attack profiles during uneventful turns.
  if(!context.enemies.length) return false;

  const groups = equippedGroups(me);

  let plan = {
    rank: 0,
    expected: 0,
    actions: []
  };

  let attackNum = 0;

  groups.forEach(group => {
    const action = bestGroup(
      me, group, context, attackNum
    );

    if(!action) return;

    action.group = group;

    plan.actions.push(action);
    plan.rank = Math.max(plan.rank, action.rank);
    plan.expected += action.expected;

    attackNum += action.shots;
  });

  // Preserve the existing action economy:
  // one inventory attack versus the equipped attack sequence.
  const inventory = bestAction(
    me, inventoryOptions(me), context, 0
  );

  if(inventory && better(inventory, plan)) {
    plan = {
      rank: inventory.rank,
      expected: inventory.expected,
      actions: [inventory]
    };
  }

  let acted = false;
  attackNum = 0;

  plan.actions.forEach(action => {
    if(me.hp.atMin()) return;

    if(!usableOption(me, action.candidate) ||
       !canTarget(
         me, action.target, action.candidate, context
       )) {
      action = action.group
        ? bestGroup(me, action.group, context, attackNum)
        : null;
    }

    if(!action) return;

    const candidate = action.candidate;
    const attack = candidate.attack;
    const target = action.target;

    if(attack.chance < 100 &&
       ROT.RNG.getPercentage() > attack.chance) {
      return;
    }

    const shots = shotsFor(candidate);

    for(let i = 0; i < shots; i++) {
      if(me.hp.atMin() ||
         !usableOption(me, candidate) ||
         !canTarget(me, target, candidate, context) ||
         !canFinishSafely(
           me, target, candidate, context, attackNum, 1
         )) {
        break;
      }

      acted = true;

      if(i === 0) {
        decision(me, 'attack-selection', {
          mode: trainingMode(me) ? 'training' : 'survival',
          target: target.name,
          targetId: target.__id,
          targetHp: target.hp.cur,
          distance: distance(me, target),
          attack: attack.getType(),
          weapon: attack._itemRef ? attack._itemRef.name : null,
          launcher: candidate.launcher
            ? candidate.launcher.name
            : null,
          bash: candidate.bash,
          inventoryAttack: !action.group,
          attackNum,
          plannedShots: action.shots,
          hitProbability: action.hitProbability,
          expectedDamage: action.expected,
          priority: action.rank,
          proficiency: me.getSkillLevelValue(attack.getType())
        });
      }

      if(candidate.bash) {
        target._attackedBy = me;
        attack.tryHit(me, target, attackNum++);
      } else {
        const launcher = candidate.launcher;

        const boost = launcher
          ? Roll(launcher.range.damageBoost) +
            launcher.enchantment
          : 0;

        attack.use(me, target, attackNum++, boost, launcher);
      }
    }
  });

  return acted;
}

// ==========================================================
// THREAT ASSESSMENT
// ==========================================================

function threatProfile(enemy, me, context) {
  const blasts = deathBlasts(enemy);

  const attacks =
    enemy.canAttack(me) &&
    (enemy.canSee(me) || enemy._attackedBy === me) &&
    _.some(enemy.behaviors, behavior =>
      behavior.constructor.name === 'AttacksBehavior'
    );

  if(!attacks && !blasts.length) return null;

  function summarize(candidate) {
    const estimate = context.estimator.estimate(
      enemy, me, candidate.attack, 0, candidate.launcher
    );

    return {
      attack: candidate.attack.getType(),
      weapon: candidate.attack._itemRef
        ? candidate.attack._itemRef.name
        : null,
      range: attackRange(
        candidate.attack, candidate.launcher
      ),
      damage: estimate.maxDamage * shotsFor(candidate)
    };
  }

  const groups = attacks
    ? equippedGroups(enemy).map(group => {
        const choices = group.primary.slice();

        if(group.fallback) {
          choices.push(group.fallback);
        }

        return choices.map(summarize);
      })
    : [];

  const inventory = attacks
    ? inventoryOptions(enemy).map(summarize)
    : [];

  function speed(entity) {
    return Math.max(
      1,
      context.estimator.stat(entity, 'speed').mean +
      context.estimator.trait(entity, 'Haste').mean
    );
  }

  return {
    enemy,
    groups,
    inventory,
    blasts,
    turns: Math.max(
      1, Math.ceil(speed(enemy) / speed(me))
    )
  };
}

function potentialDamage(
  profile, separation, includeBlast = true
) {
  const reach = separation - (profile.turns - 1);

  function maximum(choices, suicidal) {
    return choices.reduce((max, choice) => {
      if((choice.attack === 'explode') !== suicidal) {
        return max;
      }

      if(choice.range < reach) return max;

      return Math.max(max, choice.damage);
    }, 0);
  }

  const equippedDamage = profile.groups.reduce(
    (sum, group) =>
      sum + maximum(group, false),
    0
  );

  const repeatable = Math.max(
    equippedDamage,
    maximum(profile.inventory, false)
  ) * profile.turns;

  // A successful damaging suicide attack can only
  // occur once, regardless of the attacker's speed.
  const suicidal = Math.max(
    0,
    maximum(profile.inventory, true),
    ...profile.groups.map(group =>
      maximum(group, true)
    )
  );

  const blast = includeBlast
    ? blastDamageAt(profile.blasts, separation)
    : 0;

  return repeatable + suicidal + blast;
}

function dangerAt(profiles, position) {
  return profiles.reduce((sum, profile) =>
    sum + potentialDamage(
      profile, distance(profile.enemy, position)
    ), 0
  );
}

// ==========================================================
// BOUNDED LOCAL PATHFINDING
// ==========================================================

function walkArea(me, limit, knownOnly = false, visible = null, allowSwap = () => true) {
  const world = GameState.world;

  const visited = Object.create(null);

  const root = {
    x: me.x,
    y: me.y,
    depth: 0,
    unknown: 0,
    first: null
  };

  const queue = [root];

  visited[coord(me.x, me.y)] = true;

  for(let i = 0; i < queue.length; i++) {
    const node = queue[i];

    if(node.depth >= limit) continue;

    for(let dx = -1; dx <= 1; dx++) {
      for(let dy = -1; dy <= 1; dy++) {
        if(!dx && !dy) continue;

        const x = node.x + dx;
        const y = node.y + dy;
        const key = coord(x, y);

        if(visited[key]) continue;

        visited[key] = true;

        const known = world.isExplored(x, y, me.z);

        if(knownOnly &&
           !known &&
           !(visible && visible.keys[key])) {
          continue;
        }

        const occupant = world.getEntity(x, y, me.z);

        const passable = world.isTileEmpty(x, y, me.z) ||
          (
            world.isTilePassable(x, y, me.z, false) &&
            world.canSwapHeroes(me, occupant) &&
            allowSwap(x, y, occupant)
          );

        if(!passable) continue;

        queue.push({
          x,
          y,
          depth: node.depth + 1,
          unknown: node.unknown + (known ? 0 : 1),
          first: node.first || { x, y }
        });
      }
    }
  }

  return queue;
}

function lexLess(a, b) {
  if(!b) return true;

  for(let i = 0; i < a.length; i++) {
    if(a[i] < b[i]) return true;
    if(a[i] > b[i]) return false;
  }

  return false;
}

// ==========================================================
// RETREAT
// ==========================================================

export function isRetreating(me) {
  return stateFor(me).retreating;
}

function endRetreat(me, state, reason, data = {}) {
  if(state.retreating) {
    decision(me, 'retreat-end', Object.assign({
      reason,
      duration: state.retreatStarted == null
        ? null
        : me.currentTurn - state.retreatStarted
    }, data));
  }

  state.retreating = false;
  state.retreatStarted = null;
  state.lastRetreat = null;
  state.lastCorneredLog = null;
}

export function retreat(me) {
  const context = contextFor(me);
  const state = stateFor(me);

  const threats = context.enemies
    .map(enemy => threatProfile(enemy, me, context))
    .filter(profile => !!profile);

  if(!threats.length) {
    endRetreat(me, state, 'no-visible-threats');
    return false;
  }

  const currentRisk = dangerAt(threats, me);

  const totalPotential = threats.reduce(
    (sum, profile) =>
      sum +
      potentialDamage(profile, 0, false) +
      blastDamageAt(
        profile.blasts,
        distance(profile.enemy, me)
      ),
    0
  );

  if(currentRisk >= me.hp.cur) {
    if(!state.retreating) {
      state.retreatStarted = me.currentTurn;

      decision(me, 'retreat-start', {
        currentRisk,
        totalPotential,
        threats: threats.map(profile => ({
          enemy: profile.enemy.name,
          enemyId: profile.enemy.__id,
          distance: distance(profile.enemy, me),
          turns: profile.turns,
          potentialDamage: potentialDamage(
            profile, distance(profile.enemy, me)
          ),
          equippedAttacks: profile.groups,
          inventoryAttacks: profile.inventory,
          deathBlasts: profile.blasts
        }))
      });
      MessageQueue.add({
        entity: me,
        type: MessageTypes.CHARACTER,
        message:
          `${me.name} retreats from lethal danger ` +
          `(${me.hp.cur} HP, ${currentRisk} potential damage).`
      });
    }

    state.retreating = true;
  }

  if(state.retreating && me.hp.cur > totalPotential) {
    endRetreat(me, state, 'risk-below-health', {
      currentRisk,
      totalPotential
    });
  }

  if(!state.retreating) return false;

  const world = GameState.world;

  const nearestThreat = position =>
    Math.min(...threats.map(profile =>
      distance(profile.enemy, position)
    ));

  const currentDistance = nearestThreat(me);

  const riskCache = Object.create(null);

  function risk(position) {
    const key = coord(position.x, position.y);

    if(!Object.prototype.hasOwnProperty.call(riskCache, key)) {
      riskCache[key] = dangerAt(threats, position);
    }

    return riskCache[key];
  }

  let best = null;
  let bestScore = null;

  // At most 121 coordinates in a five-step local search.
  walkArea(me, 5).forEach(node => {
    if(!node.first) return;

    const destinationRisk = risk(node);
    const firstRisk = risk(node.first);
    const separation = nearestThreat(node);

    if(firstRisk > currentRisk) return;

    if(destinationRisk > currentRisk) return;

    if(destinationRisk === currentRisk &&
       separation <= currentDistance) return;

    const backtracking = state.lastRetreat &&
      node.first.x === state.lastRetreat.x &&
      node.first.y === state.lastRetreat.y;

    const swap = world.getEntity(
      node.first.x, node.first.y, me.z
    );

    const score = [
      destinationRisk,
      firstRisk,
      node.unknown,
      backtracking ? 1 : 0,
      swap ? 1 : 0,
      -separation,
      node.depth
    ];

    if(lexLess(score, bestScore)) {
      best = node;
      bestScore = score;
    }
  });

  // Cornered: allow emergency healing or fighting.
  if(!best) {
    if(state.lastCorneredLog == null ||
       me.currentTurn - state.lastCorneredLog >= 20) {
      decision(me, 'retreat-cornered', {
        currentRisk,
        totalPotential,
        nearestThreat: currentDistance
      });

      state.lastCorneredLog = me.currentTurn;
    }

    return false;
  }

  const previous = { x: me.x, y: me.y };

  if(!me.moveTo(best.first.x, best.first.y, 'retreat')) {
    return false;
  }

  state.lastRetreat = previous;
  state.lastCorneredLog = null;

  decision(me, 'retreat-step', {
    from: previous,
    step: best.first,
    destination: { x: best.x, y: best.y },
    currentRisk,
    stepRisk: bestScore[1],
    destinationRisk: bestScore[0],
    unknownTiles: best.unknown,
    pathLength: best.depth
  });

  me.doBehavior('step');

  return true;
}

// ==========================================================
// AMMUNITION RECOVERY
// ==========================================================

export function recoverAmmo(me) {
  const state = stateFor(me);

  if(state.retreating) return false;

  const context = contextFor(me);
  const visible = context.visible(context.sight);
  const world = GameState.world;
  const pickup = createPickupPolicy(me);
  const targets = Object.create(null);

  visible.tiles.forEach(tile => {
    const items = world.getItemsAt(
      tile.x, tile.y, me.z
    );

    if(_.some(items, item =>
      isPhysicalProjectile(item) &&
      pickup.canCollect(item)
    )) {
      targets[coord(tile.x, tile.y)] = true;
    }
  });

  if(!Object.keys(targets).length) return false;

  const destination = _.find(
    walkArea(
      me,
      Math.min(context.sight, 8),
      true,
      visible,

      // Only swap into the ammunition destination itself.
      // Never repeatedly swap through allies along the route.
      (x, y) => !!targets[coord(x, y)]
    ),
    node => node.first &&
      targets[coord(node.x, node.y)]
  );

  if(!destination) return false;

  const from = { x: me.x, y: me.y };

  if(!me.moveTo(
    destination.first.x,
    destination.first.y,
    'ammunition-recovery'
  )) {
    return false;
  }

  let collected = 0;

  if(me.x === destination.x &&
     me.y === destination.y) {
    collected = collectGroundItems(
      me, isPhysicalProjectile
    );
  }

  decision(me, 'ammunition-recovery', {
    from,
    step: destination.first,
    destination: {
      x: destination.x,
      y: destination.y
    },
    pathLength: destination.depth,
    collected
  });

  me.doBehavior('step');

  return true;
}