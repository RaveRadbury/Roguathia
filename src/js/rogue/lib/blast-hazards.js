import GameState from '../init/gamestate';
import { diceProfile } from './combat-math';

const distance = (a, b) => Math.max(
  Math.abs(a.x - b.x),
  Math.abs(a.y - b.y)
);

const coord = (x, y) => `${x},${y}`;

export function deathBlasts(entity) {
  return (entity.behaviors || [])
    .filter(behavior =>
      behavior.constructor.name === 'ExplodesBehavior' &&
      behavior.percent > 0
    )
    .map(behavior => ({
      range: behavior.range,
      damage: Math.max(
        0, diceProfile(behavior.roll).max
      ),
      roll: behavior.roll,
      chance: behavior.percent
    }));
}

export function blastDamageAt(blasts, separation) {
  return blasts.reduce((sum, blast) =>
    sum + (
      separation <= blast.range
        ? blast.damage
        : 0
    ),
    0
  );
}

function visibleBlastHazards(me) {
  const world = GameState.world;
  const sight = Math.max(
    0, Math.floor(me.getSight())
  );

  // Avoid computing another field of vision if there
  // are no nearby potential death-explosion hazards.
  const candidates = world.getValidEntitiesInRange(
    me.x, me.y, me.z, sight,
    entity =>
      entity !== me &&
      !entity.hp.atMin() &&
      me.canSee(entity) &&
      deathBlasts(entity).length > 0
  );

  if(!candidates.length) return [];

  const visible = Object.create(null);

  world.fov[me.z].compute(
    me.x, me.y, sight,
    (x, y) => {
      visible[coord(x, y)] = true;
    }
  );

  return candidates
    .filter(entity =>
      visible[coord(entity.x, entity.y)]
    )
    .map(entity => ({
      entity,
      blasts: deathBlasts(entity)
    }));
}

export function canEnterBlastTile(me, x, y) {
  if(!me._combatReady) return true;

  const hazards = visibleBlastHazards(me);

  if(!hazards.length) return true;

  function riskAt(position) {
    return hazards.reduce((sum, hazard) =>
      sum + blastDamageAt(
        hazard.blasts,
        distance(hazard.entity, position)
      ),
      0
    );
  }

  const before = riskAt(me);
  const after = riskAt({ x, y });

  // Do not enter a potentially lethal blast zone.
  // Allow movement within existing danger when it
  // does not increase exposure.
  return after < me.hp.cur || after <= before;
}

export function blastWouldKillHero(
  me, target, visibleEntities
) {
  const visible = visibleEntities.filter(entity =>
    entity &&
    !entity.hp.atMin() &&
    me.canSee(entity)
  );

  const heroes = [me].concat(
    visible.filter(entity =>
      entity !== me && entity._combatReady
    )
  );

  const hazards = [target].concat(
    visible.filter(entity =>
      entity !== target &&
      deathBlasts(entity).length > 0
    )
  );

  const affected = Array.from(new Set(
    heroes.concat(hazards)
  ));

  const accumulated = new Map();
  const detonated = new Set();
  const pending = [target];

  // Follow potential chain reactions through known
  // explosive creatures, visiting each at most once.
  for(let i = 0; i < pending.length; i++) {
    const source = pending[i];

    if(detonated.has(source)) continue;

    detonated.add(source);

    const blasts = deathBlasts(source);

    for(let j = 0; j < affected.length; j++) {
      const entity = affected[j];

      if(entity === source) continue;

      const damage = blastDamageAt(
        blasts, distance(source, entity)
      );

      if(!damage) continue;

      const total =
        (accumulated.get(entity) || 0) + damage;

      accumulated.set(entity, total);

      if(total < entity.hp.cur) continue;

      if(heroes.indexOf(entity) !== -1) {
        return true;
      }

      if(hazards.indexOf(entity) !== -1 &&
         !detonated.has(entity)) {
        pending.push(entity);
      }
    }
  }

  return false;
}