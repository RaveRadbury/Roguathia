
import _ from 'lodash';
import Behavior, { Priority } from '../../definitions/behavior';
import GameState from '../../init/gamestate';
import MessageQueue, { MessageTypes } from '../../display/message-handler';
import { collectGroundItems } from '../../lib/ammo-policy';

/* retrieve items from the ground */
class PickUpItemsBehavior extends Behavior {
  constructor(blacklist = [], whitelist = []) {
    super(Priority.INTERACT);
    this.blacklist = blacklist;
    this.whitelist = whitelist;
  }

  act(me) {
    collectGroundItems(me, item => {
      const type = item.getType();

      if(this.whitelist.length &&
         !_.contains(this.whitelist, type)) {
        return false;
      }

      if(this.blacklist.length &&
         _.contains(this.blacklist, type)) {
        return false;
      }

      return true;
    });
  }
}

export const PickUpItems = (bl, wl) => new PickUpItemsBehavior(bl, wl);

/* interacts with everything */
class InteractsBehavior extends Behavior {
  constructor() { super(Priority.INTERACT); }
  act(me) {
    const tiles = GameState.world.getAllTilesInRange(me.x, me.y, me.z, 1);

    for(let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];

      if(tile.canInteract && tile.interact && tile.canInteract(me)) {
        const msg = tile.interact(me);
        if(msg) MessageQueue.add({ message: msg, type: MessageTypes.DUNGEON });
        return false;
      }
    }

    return true;
  }
}
export const Interacts = () => new InteractsBehavior();

/* breaks down doors that it finds */
class BreaksDoorsBehavior extends Behavior {
  constructor() { super(Priority.INTERACT); }
  act() {
    return false;
  }
}
export const BreaksDoors = () => new BreaksDoorsBehavior();

/* opens doors that it finds */
class OpensDoorsBehavior extends Behavior {
  constructor() { super(Priority.INTERACT); }
  act(me) {
    const doors = _.filter(
      GameState.world.getAllTilesInRange(me.x, me.y, me.z, 1),
      tile => tile.constructor.name === 'Door' && tile.density
    );
    if(doors.length > 0) {
      const door = doors[0];
      door.interact(me);
      return false;
    }

    return true;
  }
}
export const OpensDoors = () => new OpensDoorsBehavior();