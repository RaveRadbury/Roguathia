
import _ from 'lodash';
import ROT from 'rot-js';
import Character from './character';
import Settings from '../constants/settings';
import GameState from '../init/gamestate';
import MonsterSpawner from '../worldgen/monster-spawner';
import * as Behaviors from '../content/behaviors/_all';
import Factions from '../constants/factions';
import { Entities as Glyphs } from '../constants/glyphs';
import Log from '../lib/logger';
import { rememberVisible } from '../lib/hero-ai';

import {
  telemetry,
  accumulate,
  heroStats,
  conductReport
} from '../lib/hero-telemetry';

export default class Player extends Character {
  
  constructor(x, y, z, opts = {}) {
    opts.stats = { behaviors: [
      Behaviors.Retreats(),
      Behaviors.MaintainsRangedWeapons(),
      Behaviors.Attacks(),
      Behaviors.Interacts(),
      Behaviors.PickUpItems(),
      Behaviors.RecoversAmmo(),
      Behaviors.DropsGold('0d0'),
      Behaviors.HealsBelowPercent(50),
      Behaviors.AlertsOnStep(),
      Behaviors.DropsItems()
    ] };
    super({ key: Glyphs.Player }, x, y, z, opts);
    this._combatReady = true;
    this._equipmentDirty = true;
    this.factions.push(Factions.PLAYER);
    this.antiFactions.push(Factions.MONSTER);
    this.spawnSteps = Settings.game.spawnSteps; // spawn creatures every 100 steps
    this.totalXpEarned = 0;
    this.totalKpEarned = 0;
    this.conquest = {};
    
    this.brokenConduct.stubborn = false;
    this.getDefaultExploreBehavior(opts.template);
  }

  getDefaultExploreBehavior(template = {}) {
    const behaviors = {
      Wander: Behaviors.Wanders,
      Explore: Behaviors.ExploresDungeon,
      Follow: Behaviors.FollowsLeader
    };

    const selected =
      behaviors[template.ai] || Behaviors.ExploresDungeon;

    if(template.ai === 'Follow') {
      this.addBehavior(Behaviors.KeepsUpWithLeader());
    }

    this.addBehavior(selected());
  }

    const selected =
      behaviors[template.ai] || Behaviors.ExploresDungeon;

    this.addBehavior(selected());
  }
  
  getSpawnSteps() {
    return this.getStat('spawnSteps');
  }
  
  gainXp(xp, source = 'other', details = {}) {
    if(this.hp.atMin()) return;

    const previousLevel = this.level;
    const previousXp = this.xp.cur;
    const requiredXp = this.xp.max;

    super.gainXp(xp);

    this.totalXpEarned += xp;

    accumulate(this, `${source}Xp`, xp);

    telemetry(this, 'experience-gain', {
      source,
      details,
      amount: xp,
      applied: Math.min(xp, requiredXp - previousXp),
      previousLevel,
      level: this.level,
      previousXp,
      requiredXp,
      remainingXp: this.xp.cur
    });
  }

  levelup() {
    const before = heroStats(this);

    super.levelup();

    const after = heroStats(this);

    accumulate(
      this, 'levelupHp',
      after.hp.cur - before.hp.cur
    );

    accumulate(
      this, 'levelupMp',
      after.mp.cur - before.mp.cur
    );

    telemetry(this, 'level-up', {
      before,
      after,
      hpRestored: after.hp.cur - before.hp.cur,
      mpRestored: after.mp.cur - before.mp.cur
    });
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

    const game = GameState.game;
    const engine = game.engine;
    engine.lock();

    const livingPlayers = _.reject(
      GameState.players,
      player => player.hp.atMin()
    );

    if(!GameState.manualMove) {
      try {
        super.act();
      } finally {
        game.defer(() => engine.unlock(),
          Settings.game.turnDelay / Math.max(1, livingPlayers.length));
      }
    }

    if(this.hp.atMin()) return;

    rememberVisible(this);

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
    const canPass = (x, y) => {
      const world = GameState.world;
      const entity = world.getEntity(x, y, this.z);

      return world.isTilePassable(x, y, this.z) ||
        entity === this ||
        world.canSwapHeroes(this, entity);
    };

    return new ROT.Path.Dijkstra(
      targetX, targetY, canPass, { topology: 8 }
    );
  }
  
  die(killer) {
    if(!super.die(killer)) return false;

    telemetry(this, 'hero-death-report', {
      conquest: Object.assign({}, this.conquest),
      conducts: conductReport(this),
      lifetimeTotals: Object.assign({}, this._telemetry)
    });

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

    const livingPlayers = _.reject(
      GameState.players,
      player => player.hp.atMin()
    );

    const positions = world.prepareArrival(
      newFloor, livingPlayers.length
    );

    if(!positions) {
      if(GameState.failedDescentFloor !== newFloor) {
        GameState.failedDescentFloor = newFloor;

        Log('World',
          `Invalid arrival reservation on floor ${newFloor + 1}.`);
      }

      return false;
    }

    _.each(livingPlayers, (player, i) => {
      const [x, y] = positions[i];
      world.moveEntity(player, x, y, newFloor);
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