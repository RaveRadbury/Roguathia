
import _ from 'lodash';
import Behavior, { Priority } from '../../definitions/behavior';
import GameState from '../../init/gamestate';
import { createPickupPolicy } from '../../lib/ammo-policy';

const isTargetBad = (me) => {
  return !me.target || (me.target && me.target.hp.atMin()) || (me.target && me.target.z !== me.z);
};

// retarget and find a new player to attack
const targetNewPlayer = (me) => {
  if(isTargetBad(me)) {
    me.setTarget(_(GameState.players).filter(player => !player.hp.atMin() && player.z === me.z).sample());
  }

  if(!me.target) return false; // they can wait, you may come back

  return true; // successful retarget
};

/* always seeks a target */
class BloodthirstyBehavior extends Behavior {
  constructor() { super(Priority.TARGET); }
  act(me) {
    if(!targetNewPlayer(me)) return;
    me.stepTowards(me.target);
    return false;
  }
}
export const Bloodthirsty = () => new BloodthirstyBehavior();

/* seeks a target if they're within vision range */
class SeeksTargetInSightBehavior extends Behavior {
  constructor() { super(Priority.MOVE); }
  act(me) {
    const possibleTargets = [];

    GameState.world.fov[me.z].compute(
      me.x, me.y, me.getSight(),
      (x, y) => {
        const entity = GameState.world.getEntity(x, y, me.z);
        if(!entity || !me.canAttack(entity) || !me.canSee(entity)) return;
        possibleTargets.push(entity);
      }
    );

    if(me.target && _.contains(possibleTargets, me.target)) {
      me.stepTowards(me.target);

    } else if(possibleTargets.length > 0) {
      me.setTarget(_.sample(possibleTargets));
      me.stepTowards(me.target);

    } else {
      me.stepRandomly();
    }

    return false;
  }
}
export const SeeksTargetInSight = () => new SeeksTargetInSightBehavior();

class SeeksTargetViaHearingBehavior extends Behavior {
  constructor(range = 50) {
    super(Priority.MOVE);
    this.range = range;
  }
  act(me) {
    if(!me.target || isTargetBad(me)) return true;
    me.stepTowards(me.target);
    return false;
  }
  hear(me, potentialTarget) {
    if(potentialTarget.hp.atMin() || potentialTarget.z !== me.z) return;

    const distBetweenTarget = me.distBetween(potentialTarget);
    if(distBetweenTarget > this.range) return;

    if(isTargetBad(me) || distBetweenTarget < me.distBetween(me.target)) {
      me.setTarget(potentialTarget);
    }
  }
}
export const SeeksTargetViaHearing = (range) => new SeeksTargetViaHearingBehavior(range);

/* wanders around aimlessly */
class WandersBehavior extends Behavior {
  constructor() { super(Priority.MOVE); }
  act(me) {
    me.stepRandomly();
    return false;
  }
}
export const Wanders = () => new WandersBehavior();

class ExploresDungeonBehavior extends Behavior {
  constructor() {
    super(Priority.MOVE);
    this.targets = [];
  }

  getCentralCoords(room) {
    return {
      x: room._x1 + ~~((room._x2 - room._x1)/2),
      y: room._y1 + ~~((room._y2 - room._y1)/2)
    };
  }

  checkForRoomActivity(me, ignoreCurrent = true) {
    // mark the current room, if any, as explored
    const currentRoom = _.find(GameState.world.tiles[me.z].rooms, room => {
      return room._x1 < me.x && room._x2 > me.x &&
        room._y1 < me.y && room._y2 > me.y;
    });

    if(!currentRoom || (ignoreCurrent && _.isEqual(this.target, this.getCentralCoords(currentRoom)))) return;
    currentRoom.isExplored = true;
  }

  rebuildPathToTarget(me) {
    this.pathToTarget = me.simplePathingMap(this.target.x, this.target.y);
  }

  buildListOfTargets(me) {
    this.targets = _.map(GameState.world.tiles[me.z].rooms, room => {
      const { x, y } = this.getCentralCoords(room);
      room.x = x;
      room.y = y;
      room.isRoom = true;
      return room;
    });
  }

  findMatchingTarget() {
    return _.findWhere(this.targets, this.target);
  }

  addTarget(targets) {
    this.targets.unshift(...targets);
    this.targets = _.uniq(this.targets);
  }

  removeTarget(target) {
    this.targets = _.without(this.targets, target);
  }

  act(me) {
    if(!me._path) return;

    const pickup = createPickupPolicy(me);

    if(!this.targets.length) {
      this.buildListOfTargets(me);
    }

    // Remove obsolete loot targets.
    this.targets = _.filter(this.targets, target => {
      if(target.isRoom) return true;
      if(target.z !== me.z) return false;

      if(target.constructor.name === 'StairsDown') {
        return me.z !== GameState.world.depth - 1;
      }

      const items = GameState.world.getItemsAt(target.x, target.y, me.z);
      return _.some(items, pickup.canCollect);
    });

    const meSight = me.getSight();

    this.stairsInRange = GameState.world.getValidTilesInRange(
      me.x, me.y, me.z, meSight,
      tile => tile.constructor.name === 'StairsDown'
    )[0];

    if(this.stairsInRange && me.z !== GameState.world.depth - 1) {
      this.addTarget([this.stairsInRange]);
    }

    const tilesWithItems = GameState.world.getValidTilesInRange(
      me.x, me.y, me.z, meSight, tile => {
        const items = GameState.world.getItemsAt(tile.x, tile.y, me.z);

        return _.some(items, pickup.canCollect);
      }
    );

    this.addTarget(tilesWithItems);

    const nextTarget = _.find(this.targets, target => !target.isExplored);

    if(!nextTarget) {
      me.stepRandomly();
      return;
    }

    this.target = { x: nextTarget.x, y: nextTarget.y };

    if(!this.pathToTarget || !_.isEqual(this.target, this.lastTarget)) {
      this.rebuildPathToTarget(me);
    }

    this.lastTarget = this.target;

    if(me.x !== this.target.x || me.y !== this.target.y) {
      if(!me.stepTowards(this.target, this.pathToTarget)) {
        me.stepRandomly();
      }
    }

    if(this.target.x === me.x && this.target.y === me.y) {
      if(nextTarget.isRoom) {
        nextTarget.isExplored = true;
      } else {
        this.removeTarget(nextTarget);
      }
    }
  }

  step(me) {
    this.checkForRoomActivity(me, false);
  }

  descend(me) {
    this.target = null;
    this.lastTarget = null;
    this.pathToTarget = null;
    this.stairsInRange = null;
    this.buildListOfTargets(me);
  }
}
export const ExploresDungeon = () => new ExploresDungeonBehavior();

/* has very loud footsteps. pretty much, only players have or need this */
class AlertsOnStepBehavior extends Behavior {
  constructor() { super(Priority.ALWAYS); }
  step(me) {
    me.alertAllInRange();
  }
}

export const AlertsOnStep = () => new AlertsOnStepBehavior();

class FollowsLeaderBehavior extends Behavior {
  constructor() {
    super(Priority.MOVE);
  }

  act(me) {
    const candidates = [];
    const charisma = me.getCha();

    GameState.world.fov[me.z].compute(
      me.x, me.y, me.getSight(),
      (x, y) => {
        const hero = GameState.world.getEntity(x, y, me.z);

        if(!hero ||
           hero === me ||
           !_.contains(GameState.players, hero) ||
           hero.hp.atMin() ||
           !me.canSee(hero) ||
           hero.getCha() <= charisma) {
          return;
        }

        candidates.push(hero);
      }
    );

    if(!candidates.length) {
      me.stepRandomly();
      return false;
    }

    const leader = _.max(
      candidates,
      hero => hero.getCha()
    );

    const distance = Math.max(
      Math.abs(me.x - leader.x),
      Math.abs(me.y - leader.y)
    );

    if(distance > 1) {
      const path = leader._path ||
        me.simplePathingMap(leader.x, leader.y);

      me.stepTowards(leader, path);
    }

    return false;
  }
}

export const FollowsLeader = () =>
  new FollowsLeaderBehavior();
