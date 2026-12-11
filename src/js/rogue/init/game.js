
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
import { getGrid } from '../display/layout';

import {
  telemetry,
  heroSnapshot
} from '../lib/hero-telemetry';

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
    this.projectileFrame = null;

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
  
  attachDisplay(area) {
    this.displayArea = area;

    this.resizeDisplay(false);

    if(window.ResizeObserver) {
      this.resizeObserver = new window.ResizeObserver(() => {
        this.resizeDisplay();
      });

      this.resizeObserver.observe(area);
    } else {
      this.resizeListener = () => this.resizeDisplay();

      window.addEventListener(
        'resize',
        this.resizeListener
      );
    }
  }

  resizeDisplay(redraw = true) {
    if(!this.display || !this.displayArea) return false;

    // Postgame screens have their own animation timers.
    // Don't restart them by redrawing on resize.
    if(this.currentScreen &&
       !this.currentScreen.split &&
       this.currentScreen.name !== 'LoadScreen') {
      return false;
    }

    const count = this.currentScreen === SingleGameScreen
      ? 1
      : GameState.players.length || GameState.extra.players || 1;

    const { columns, rows } = getGrid(count);

    const options = this.display.getOptions();
    const canvas = this.display.getContainer();

    const glyphHeight = canvas.height / options.height;

    // Bound each adventurer's viewport according
    // to the selected party arrangement.
    const maxPaneWidth = 80;
    const maxPaneHeight = 24;

    // Include the separator cells between panes.
    const maxWidth = columns * maxPaneWidth + columns - 1;
    const maxHeight = rows * maxPaneHeight + rows - 1;

    const minimumRows = Math.min(
      maxHeight,
      Math.max(24, rows * 8 + rows - 1)
    );

    this.displayArea.style.minHeight =
      `${Math.ceil(minimumRows * glyphHeight)}px`;

    this.displayArea.style.maxHeight =
      `${Math.floor(maxHeight * glyphHeight)}px`;

    const [availableWidth, availableHeight] =
      this.display.computeSize(
        this.displayArea.clientWidth,
        this.displayArea.clientHeight
      );

    const width = Math.min(availableWidth, maxWidth);
    const height = Math.min(availableHeight, maxHeight);

    if(width < 1 || height < 1) return false;

    if(width === options.width &&
       height === options.height) {
      return false;
    }

    SETTINGS.screen.width = width;
    SETTINGS.screen.height = height;

    this.display.setOptions({ width, height });
    this.display.clear();

    if(redraw && this.currentScreen) {
      this.refresh();
    }

    return true;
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

  queueProjectile(projectile, path) {
    if(!this.currentScreen ||
      !this.currentScreen.drawProjectileOverlay ||
      document.hidden) {
      return;
    }

    projectile.path = path;
    projectile.startedAt = window.performance.now();

    projectile.duration = Math.min(
      140,
      Math.max(45, path.length * 18)
    );

    // Limit cosmetic work, never actual combat.
    if(GameState.projectiles.length >= 64) {
      GameState.projectiles.shift();
    }

    GameState.projectiles.push(projectile);

    if(this.projectileFrame === null) {
      this.projectileFrame = window.requestAnimationFrame(
        timestamp => this.advanceProjectiles(timestamp)
      );
    }
  }

  advanceProjectiles(timestamp) {
    this.projectileFrame = null;

    if(GameState.game !== this) return;

    if(!this.display ||
      !this.currentScreen ||
      !this.currentScreen.drawProjectileOverlay) {
      GameState.projectiles = [];
      return;
    }

    GameState.projectiles = GameState.projectiles.filter(
      projectile => {
        const elapsed = Math.max(
          0, timestamp - projectile.startedAt
        );

        if(elapsed >= projectile.duration) {
          return false;
        }

        const progress = elapsed / projectile.duration;

        const index = Math.min(
          projectile.path.length - 1,
          Math.floor(progress * projectile.path.length)
        );

        const position = projectile.path[index];

        projectile.x = position.x;
        projectile.y = position.y;

        return true;
      }
    );

    this.currentScreen.drawProjectileOverlay(this.display);

    if(GameState.projectiles.length) {
      this.projectileFrame = window.requestAnimationFrame(
        next => this.advanceProjectiles(next)
      );
    }
  }

  refresh() {
    if(!this.display || !this.currentScreen) return;

    if(this.currentScreen.beginProjectileFrame) {
      this.currentScreen.beginProjectileFrame();
    }

    this.display.clear();

    this.currentScreen.render(this.display);

    if(this.currentScreen.drawProjectileOverlay) {
      this.currentScreen.drawProjectileOverlay(
        this.display
      );
    }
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

    _.each(GameState.players, player => {
      if(!player.hp.atMin()) {
        heroSnapshot(player, 'hero-victory');
      }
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
      this.resizeDisplay(false);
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

    telemetry(null, 'adventure-start', {
      upgrades: GameState.upgrades,
      extra: GameState.extra,
      templates: GameState.templates,
      world: {
        width: GameState.world.width,
        height: GameState.world.height,
        depth: GameState.world.depth
      }
    });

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

      heroSnapshot(player, 'hero-start');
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
    if(this.projectileFrame !== null) {
      window.cancelAnimationFrame(this.projectileFrame);
      this.projectileFrame = null;
    }

    GameState.projectiles = [];
    if(this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if(this.resizeListener) {
      window.removeEventListener(
        'resize',
        this.resizeListener
      );

      this.resizeListener = null;
    }

    this.displayArea = null;    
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