
import _ from 'lodash';
import ROT from 'rot-js';
import Character from './character';
import Settings from '../constants/settings';
import GameState from '../init/gamestate';
import MonsterSpawner from '../worldgen/monster-spawner';
import * as Behaviors from '../content/behaviors/_all';
import Factions from '../constants/factions';
import { Entities as Glyphs } from '../constants/glyphs';

export default class Player extends Character {
  
  constructor(x, y, z, opts = {}) {
    opts.stats = { behaviors: [
      Behaviors.Attacks(), Behaviors.Interacts(), Behaviors.PickUpItems(),
      Behaviors.DropsGold('0d0'), Behaviors.HealsBelowPercent(50),
      Behaviors.AlertsOnStep(), Behaviors.DropsItems()
    ] };
    super({ key: Glyphs.Player }, x, y, z, opts);
    this.factions.push(Factions.PLAYER);
    this.antiFactions.push(Factions.MONSTER);
    this.spawnSteps = Settings.game.spawnSteps; // spawn creatures every 100 steps
    this.totalXpEarned = 0;
    this.totalKpEarned = 0;
    this.conquest = {};
    
    this.name = _.trunc(this.name, { length: Settings.game.nameLength, omission: '' });
    this.brokenConduct.stubborn = false;
    this.getDefaultExploreBehavior(opts.template);
  }

  getDefaultExploreBehavior(template) {
    const behaviors = {
      Wander: Behaviors.Wanders,
      Explore: Behaviors.ExploresDungeon
    };
    this.behaviors.push(behaviors[template.ai || 'Explore']());
  }
  
  getSpawnSteps() {
    return this.getStat('spawnSteps');
  }
  
  gainXp(xp) {
    super.gainXp(xp);
    this.totalXpEarned += xp;
  }
  
  kill(dead) {
    super.kill(dead);
    this.totalKpEarned += ~~(dead.difficulty * Math.min(dead.killXp/Settings.game.killXpDivisor, 1));
    if(!this.conquest[dead.name]) this.conquest[dead.name] = 0;
    this.conquest[dead.name]++;
    
    // probably refactor this into a lose/gainAlign and some constants for common occurrences
    if(dead.hasFaction(Factions.PLAYER)) {
      this.align -= 50;
    }
  }
  
  act() {
    if(GameState.game.checkWin()) return;

    const engine = GameState.game.engine;
    engine.lock();

    const livingPlayers = _.reject(GameState.players, (player) => player.hp.atMin());

    if(!GameState.manualMove) {
      super.act();
      setTimeout(function() { engine.unlock(); }, Settings.game.turnDelay/livingPlayers.length);
    }

    this._path = this.rebuildPathingMap();
    
    if(this.currentTurn % this.getSpawnSteps() === 0) {
      this.spawnMonster();
    }

    // redraw counter, so we don't redraw once per player turn, just once for every player turn
    GameState.playerTurnsTaken++;

    if(GameState.playerTurnsTaken >= GameState.livingPlayers) {
      GameState.game.refresh();
      GameState.emit('redraw');

      GameState.playerTurnsTaken = 0;
    }
  }
  
  rebuildPathingMap(targetX = this.x, targetY = this.y) {
    const canPass = (x, y) => {
      const entity = GameState.world.getEntity(x, y, this.z);
      const isAttackable = entity && this.canAttack(entity);
      const isMe = this.x === x && this.y === y;
      const isPlayer = entity && entity.constructor.name === 'Player';
      return GameState.world.isTilePassable(x, y, this.z) || isPlayer || isMe || isAttackable;
    };
    
    return new ROT.Path.Dijkstra(targetX, targetY, canPass, { topology: 8 });
  }

  simplePathingMap(targetX = this.x, targetY = this.y) {
    const canPass = (x, y) => GameState.world.isTilePassable(x, y, this.z);
    return new ROT.Path.Dijkstra(targetX, targetY, canPass, { topology: 8 });
  }
  
  die(killer) {
    if(!super.die(killer)) return false;

    GameState.emit('redraw');
    GameState.emit('die', this);
    GameState.livingPlayers--;

    if(_.every(GameState.players, (player) => player.hp.atMin())) {
      GameState.game.gameOver();
      GameState.game.engine.lock();
    }
  }

  cleanUp() {
    super.cleanUp();
    this._path = null;
  }
  
  spawnMonster() {
    MonsterSpawner.spawn(this);
  }
  
  descend() {
    const world = GameState.world;
    const newFloor = GameState.currentFloor + 1;

    if(newFloor >= world.depth) return false;

    const stairs = world.stairs[newFloor] &&
      world.stairs[newFloor].up;

    if(!stairs) return false;

    const livingPlayers = _.reject(
      GameState.players,
      player => player.hp.atMin()
    );

    const arrivalTiles = [];
    const visited = {};
    const queue = [
      world.getTile(stairs[0], stairs[1], newFloor)
    ];

    // Find enough reachable arrival tiles for the entire party.
    while(queue.length && arrivalTiles.length < livingPlayers.length) {
      const tile = queue.shift();

      if(!tile.glyph.key || tile.isDense()) continue;

      const key = `${tile.x},${tile.y}`;

      if(visited[key]) continue;
      visited[key] = true;

      if(world.isTileEmpty(tile.x, tile.y, newFloor)) {
        arrivalTiles.push(tile);
      }

      const neighbors = world.getAllTilesInRange(
        tile.x, tile.y, newFloor, 1
      );

      _.each(neighbors, neighbor => {
        if(neighbor.glyph.key && !neighbor.isDense()) {
          queue.push(neighbor);
        }
      });
    }

    // Do not descend if the entire party cannot arrive safely.
    if(arrivalTiles.length < livingPlayers.length) return false;

    _.each(livingPlayers, (player, i) => {
      const tile = arrivalTiles[i];
      world.moveEntity(player, tile.x, tile.y, newFloor);
    });

    GameState.currentFloor = newFloor;

    _.each(livingPlayers, player => {
      player._path = player.rebuildPathingMap();
      player.doBehavior('descend');
    });

    world.descend();
    GameState.emit('descend');
    return true;
  }
  
  ascend() {
    GameState.currentFloor--;
  }
  
  getScore() {
    return this.currentTurn + this.gold + this.totalXpEarned;
  }
}