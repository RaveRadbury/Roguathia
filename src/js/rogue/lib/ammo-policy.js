import GameState from '../init/gamestate';
import MessageQueue, { MessageTypes } from '../display/message-handler';

import {
  isPhysicalProjectile,
  compatibleLauncher
} from './projectile-rules';

import { getInventoryIndex } from './inventory-index';
import { telemetry } from './hero-telemetry';

const deferred = new WeakMap();

const coord = (x, y) => `${x},${y}`;

function visibleField(hero) {
  const field = Object.create(null);

  GameState.world.fov[hero.z].compute(
    hero.x,
    hero.y,
    hero.getSight(),
    (x, y) => {
      field[coord(x, y)] = true;
    }
  );

  return field;
}

function betterCollector(first, second) {
  const a = first.skills.shot;
  const b = second.skills.shot;

  const rankA = first.getSkillLevelValue('shot');
  const rankB = second.getSkillLevelValue('shot');

  if(rankA !== rankB) {
    return rankA > rankB;
  }

  if(a.cur !== b.cur) {
    return a.cur < b.cur;
  }

  if(a.max !== b.max) {
    return a.max > b.max;
  }

  return GameState.players.indexOf(first) <
    GameState.players.indexOf(second);
}

export function createPickupPolicy(me) {
  let myField = null;
  let nearby = null;

  const availability = new WeakMap();

  function eligible(hero, item) {
    if(!hero.skills || !hero.skills.shot ||
       !item.canPickUp(hero) ||
       !(item.charges > 0)) {
      return false;
    }

    if(!item.requiresLauncher) return true;

    let types = availability.get(hero);

    if(!types) {
      types = Object.create(null);
      availability.set(hero, types);
    }

    const type = item.getType();

    if(!Object.prototype.hasOwnProperty.call(types, type)) {
      const launchers = (hero.equipment.hands || [])
        .concat(getInventoryIndex(hero).launchers);

      types[type] = launchers.some(launcher =>
        compatibleLauncher(item, launcher) &&
        hero.raceInst.canEquipType(launcher)
      );
    }

    return types[type];
  }

  function nearbyHeroes() {
    if(nearby) return nearby;

    myField = visibleField(me);

    nearby = GameState.players
      .filter(hero =>
        hero !== me &&
        !hero.hp.atMin() &&
        hero.z === me.z &&
        myField[coord(hero.x, hero.y)] &&
        me.canSee(hero) &&
        hero.canSee(me)
      )
      .map(hero => ({
        hero,
        field: visibleField(hero)
      }))
      .filter(entry =>
        entry.field[coord(me.x, me.y)]
      );

    return nearby;
  }

  function claimant(item) {
    if(!item || !item.canPickUp(me)) return null;

    if(!me._combatReady ||
       !isPhysicalProjectile(item)) {
      return me;
    }

    if(!eligible(me, item)) return null;

    const candidates = nearbyHeroes();
    const location = coord(item.x, item.y);

    if(item.z !== me.z || !myField[location]) {
      return null;
    }

    let winner = me;

    candidates.forEach(entry => {
      const hero = entry.hero;

      if(entry.field[location] &&
         eligible(hero, item) &&
         betterCollector(hero, winner)) {
        winner = hero;
      }
    });

    return winner;
  }

  return {
    claimant,
    canCollect: item => claimant(item) === me
  };
}

export function collectGroundItems(
  me, filter = () => true
) {
  const world = GameState.world;
  const pickup = createPickupPolicy(me);
  const items = (
    world.getItemsAt(me.x, me.y, me.z) || []
  ).slice();

  let collected = 0;

  items.forEach(item => {
    if(!filter(item)) return;

    const winner = pickup.claimant(item);

    if(winner !== me) {
      if(winner && me._combatReady &&
         isPhysicalProjectile(item)) {

        let claims = deferred.get(item);

        if(!claims) {
          claims = Object.create(null);
          deferred.set(item, claims);
        }

        if(claims[me.__id] !== winner.__id) {
          claims[me.__id] = winner.__id;

          telemetry(me, 'ammo-deference', {
            item: item.name,
            itemType: item.getType(),
            charges: item.charges,
            claimantId: winner.__id,
            claimantName: winner.name,
            ownRank: me.getSkillLevelValue('shot'),
            ownExperience: me.skills.shot.cur,
            claimantRank:
              winner.getSkillLevelValue('shot'),
            claimantExperience:
              winner.skills.shot.cur
          });
        }
      }

      return;
    }

    if(world.removeItem(item) === false) return;

    me.addToInventory(item);
    collected++;

    MessageQueue.add({
      entity: me,
      message: `${me.name} picked up ${item.name}.`,
      type: MessageTypes.ITEM
    });
  });

  return collected;
}