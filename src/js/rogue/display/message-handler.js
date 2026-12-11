import _ from 'lodash';
import GameState from '../init/gamestate';
import Settings from '../constants/settings';
import LogStore from '../lib/log-store';

export default class MessageQueue {

  static archive(messageObj, visible = true) {
    const entity = messageObj.entity;

    const turn = GameState.players.length ?
      _.max(_.pluck(GameState.players, 'currentTurn')) :
      null;

    LogStore.add({
      type: messageObj.type,
      message: messageObj.message,
      turn,
      floor: entity && entity.z != null ?
        entity.z + 1 : GameState.currentFloor + 1,
      entityId: entity ? entity.__id : null,
      entityName: entity ? entity.name : null,
      visible
    });

    return turn;
  }

  static add(messageObj) {
    let isInRange = !messageObj.entity;

    if(messageObj.entity) {
      _.each(GameState.players, player => {
        if(player.distBetween(messageObj.entity) <=
           player.getSight()) {
          isInRange = true;
        }
      });
    }

    // Archive before discarding messages from the display.
    messageObj.turn = this.archive(messageObj, isInRange);

    if(!isInRange) return;

    GameState.messages.unshift({
      turnsLeft: Settings.game.display.turns,
      message: messageObj.message
    });

    if(GameState.messages.length > Settings.game.display.log) {
      GameState.messages.length = Settings.game.display.log;
    }

    GameState.emit('log', messageObj);
  }

  static viewAllMessages() {
    GameState.messages = _(GameState.messages)
      .compact()
      .each(msg => msg.turnsLeft--)
      .reject(msg => msg.turnsLeft <= 0)
      .value();
  }
}

export const MessageTypes = {
  COMBAT: 'Combat',
  CHARACTER: 'Character',
  DUNGEON: 'Dungeon',
  META: 'Meta',
  ITEM: 'Item',
  SYSTEM: 'System',
  ERROR: 'Error',
  DECISION: 'Decision'
};
