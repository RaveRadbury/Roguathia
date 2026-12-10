
import _ from 'lodash';
import ROT from 'rot-js';
import SETTINGS from '../constants/settings';
import World from '../worldgen/world';
import GameState from './gamestate';

import { SingleGameScreen } from '../display/screens/game';
import DeadScreen from '../display/screens/dead';
import WinScreen from '../display/screens/win';

import Player from '../definitions/player';
import * as Victories from '../constants/victories';

import Log from '../lib/logger';
import MessageQueue, { MessageTypes } from '../display/message-handler';

let sharedDisplay = null;

export default class Game {
  constructor() {
    if(!sharedDisplay) {
      sharedDisplay = new ROT.Display({
        fontSize: 14,
        fontStyle: 'bold',
        font: 'Fixedsys500c',
        width: SETTINGS.screen.width,
        height: SETTINGS.screen.height
      });
    }

    this.display = sharedDisplay;
    this.display.clear();
    this.currentScreen = null;

    this.listeners = {};
    this.timers = [];

    const bindToScreen = (event) => {
      const listener = (e) => {
        if(this.currentScreen === null) return;

        this.currentScreen.handleInput(event, e);
      };

      window.addEventListener(event, listener);
      this.listeners[event] = listener;
    };
    
    _.each(['keydown', 'keypress'], (event) => bindToScreen(event));
  }
  
  defer(callback, delay) {
    const timer = setTimeout(() => {
      this.timers = _.without(this.timers, timer);

      if(GameState.game !== this) return;

      callback();
    }, delay);

    this.timers.push(timer);
    return timer;
  }

  refresh() {
    if(!this.display) return;
    this.display.clear();
    this.currentScreen.render(this.display);
  }
  
  gameOver() {
    MessageQueue.archive({
      message: 'Game over! Everyone died.',
      type: MessageTypes.META
    });

    MessageQueue.archive({
      message: `You earned ${GameState.spEarned} SP and ${GameState.kpEarned} KP.`,
      type: MessageTypes.META
    });

    GameState.emit('gameend.gameover');
    this.switchScreen(DeadScreen);
  }

  checkWin() {
    const didWin = GameState.winCondition.check();
    if(didWin) this.win();
    return didWin;
  }

  win() {
    MessageQueue.archive({
      message: 'You win!',
      type: MessageTypes.META
    });

    MessageQueue.archive({
      message: `You earned ${GameState.spEarned} SP, ${GameState.kpEarned} KP, and ${GameState.vpEarned} VP.`,
      type: MessageTypes.META
    });

    GameState.emit('gameend.victory');
    this.switchScreen(WinScreen);
  }

  
  safeSwitchScreen(me, newScreen) {
    if(this.currentScreen !== me) return;
    this.switchScreen(newScreen);
  }

  changeSplitScreen() {
    if(!this.currentScreen.split || GameState.players.length === 1) return;
    GameState.splitScreen = !GameState.splitScreen;
    this.switchScreen(this.currentScreen.split);
  }
  
  switchScreen(screen) {
    if(this.currentScreen) {
      this.currentScreen.exit(this.display);
    }
    
    this.currentScreen = screen;

    if(this.currentScreen) {
      this.currentScreen.enter(this.display);
      this.refresh();
    }
  }
  
  setup() {
    this.scheduler = new ROT.Scheduler.Speed();
    this.engine = new ROT.Engine(this.scheduler);
    
/*    if(false) {
      this.loadOldData();
      return;
    }
*/

    this.startNewGame();
  }
  
  loadOldData() {}
  
  startNewGame() {
    GameState.winCondition = _(Victories).values().sample();

    GameState.world = new World();
    GameState.world.generateWorld({ depth: GameState.upgrades.depth, height: GameState.upgrades.squarity, width: GameState.upgrades.squarity });
    const playerLocations = GameState.world.stairs[0].arrival;

    if(GameState.players.length > 0) {
      Log('Game', 'A second game started somehow.');
    }

    const spawnedPlayers = Math.min(4, Math.max(1, GameState.extra.players));

    for(let i = 0; i < spawnedPlayers; i++) {
      const [x, y] = playerLocations[i];

      const player = new Player(
        x, y, 0,
        { template: GameState.templates[i] || {} }
      );

      GameState.players.push(player);
    }

    GameState.livingPlayers = GameState.players.length;
    GameState.playerTurnsTaken = 0;

    _.each(GameState.players, player => {
      MessageQueue.archive({
        type: MessageTypes.META,
        message: `${player.name}, a ${player.getAlign()} ${player.gender} ${player.race} ${player.profession}, enters the dungeon.`,
        entity: player
      });
    });

    this.engine.start();
    GameState.emit('start');
    
    this.defer(() => {
      if(this.currentScreen.name !== 'LoadScreen') return;

      this.switchScreen(SingleGameScreen);
      if(GameState.players.length > 1) this.changeSplitScreen();
    }, 100);
  }

  cleanUp() {
    _.each(this.timers, timer => clearTimeout(timer));
    this.timers = [];

    if(this.currentScreen) {
      this.currentScreen.exit(this.display);
    }

    if(this.display) {
      this.display.clear();
    }

    this.display = null;
    this.currentScreen = null;
    this.scheduler = null;
    this.engine = null;

    _.each(['keydown', 'keypress'], event =>
      window.removeEventListener(event, this.listeners[event]));

    this.listeners = null;
  }
}