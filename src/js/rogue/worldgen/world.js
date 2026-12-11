
import _ from 'lodash';
import ROT from 'rot-js';
import * as Tiles from './tiles/_all';
import Dungeon from './maptypes/dungeon';
import GameState from '../init/gamestate';
import ItemGenerator from './item-generator';
import Log from '../lib/logger';
import { telemetry } from '../lib/hero-telemetry';

const badTile = new Tiles.Void();

export default class World {
  constructor() {
    this.tiles = [];
    
    this.stairs = [];
    
    this.entities = [];
    this.items = [];
    
    this.fov = [];
    this.lighting = [];
    this.explored = [];
  }

  setMapAt(floor, i) {
    if(!floor) return false;

    const { map, mapName, rooms, shortMapName, stairs } = floor;
    const [upStairs, downStairs] = stairs;

    if(!upStairs ||
       !(map[upStairs.x][upStairs.y] instanceof Tiles.StairsUp)) {
      return false;
    }

    // Locate the room containing the arrival staircase.
    const arrivalRoom = _.find(rooms, room =>
      upStairs.x >= room.getLeft() &&
      upStairs.x <= room.getRight() &&
      upStairs.y >= room.getTop() &&
      upStairs.y <= room.getBottom()
    );

    if(!arrivalRoom) return false;

    const candidates = [];

    for(let x = arrivalRoom.getLeft(); x <= arrivalRoom.getRight(); x++) {
      for(let y = arrivalRoom.getTop(); y <= arrivalRoom.getBottom(); y++) {
        const tile = map[x][y];

        if(tile instanceof Tiles.DungeonFloor && !tile.isDense()) {
          candidates.push(tile);
        }
      }
    }

    // Reject floors without enough arrival space.
    if(candidates.length < 4) return false;

    const arrival = _(candidates)
      .sortBy(tile =>
        Math.pow(tile.x - upStairs.x, 2) +
        Math.pow(tile.y - upStairs.y, 2))
      .take(4)
      .map(tile => [tile.x, tile.y])
      .value();

    this.tiles[i] = map;
    this.tiles[i].mapName = mapName;
    this.tiles[i].shortMapName = shortMapName;
    this.tiles[i].rooms = rooms;

    this.stairs[i] = {
      up: [upStairs.x, upStairs.y],
      arrival: arrival
    };

    if(downStairs) {
      this.stairs[i].down = [downStairs.x, downStairs.y];
    }

    this.placeItemsOnMap(i);
    return true;
  }

  generateMapAt(generator, opts) {
    for(let attempt = 0; attempt < 20; attempt++) {
      const floor = generator.generate(opts);

      if(this.setMapAt(floor, opts.z)) {
        return true;
      }
    }

    throw new Error(
      `Could not generate valid dungeon floor ${opts.z + 1}.`
    );
  }
  
  generateWorld(opts = {}) {
    _.defaults(opts, { width: 70, height: 70, depth: 10 });

    const { width, height, depth } = opts;

    this.width = width;
    this.height = height;
    this.depth = depth;
    
    for(let i = 0; i < depth; i++) {
      const genOpts = { w: width, h: height, z: i };
      this.generateMapAt(Dungeon, genOpts);
    }

    if(GameState.winCondition.mapAdditions()) {
      this.depth = this.tiles.length;
    }

    this.setup();
  }

  // region Setup functions
  setup() {
    this.setupExplored();
    this.setupFOV();
  }

  setupExplored() {
    for(let z=0; z<this.depth; z++) {
      this.explored[z] = [];
      for(let x=0; x<this.width; x++) {
        this.explored[z][x] = [];
        for(let y=0; y<this.height; y++) {
          this.explored[z][x][y] = false;
        }
      }
    }
  }
  
  setupFOV() {
    for(let z = 0; z < this.depth; z++) {
      this.fov[z] = new ROT.FOV.RecursiveShadowcasting(
        (x, y) => {
          return !this.getTile(x, y, z).isBlockingLight();
        }
      );
    }
  }
  // endregion

  // region Exploration functions
  setExplored(x, y, z, state = true) {
    if(this.isVoid(x, y, z)) return;
    this.explored[z][x][y] = state;
  }

  isExplored(x, y, z) {
    return this.isVoid(x, y, z) ? false : this.explored[z][x][y];
  }
  // endregion

  // region Tile functions
  getTile(x, y, z) {
    const floor = this.tiles[z];
    if(!floor) return badTile;

    const column = floor[x];
    if(!column) return badTile;

    return column[y] || badTile;
  }

  placeNewTile(tileProto, x, y, z) {
    const tile = new tileProto();
    tile.x = x;
    tile.y = y;
    tile.z = z;
    this.tiles[z][x][y] = tile;
  }
  
  isVoid(x, y, z) {
    const tile = this.getTile(x, y, z);
    return !tile || !this.getTile(x, y, z).glyph.key;
  }
  
  isTileEmpty(x, y, z) {
    const tile = this.getTile(x, y, z);
    return tile && !tile.isDense() && !this.getEntity(x, y, z) && !this.isVoid(x, y, z);
  }
  
  isTilePassable(x, y, z, inclAIPass = true) {
    const tile = this.getTile(x, y, z);

    if(this.isVoid(x, y, z)) return false;

    if(!inclAIPass) {
      return !tile.isDense();
    }

    return !!tile._isAIPassable || this.isTileEmpty(x, y, z);
  }

  getAllTilesInRange(x, y, z, radius) {
    const tiles = [];

    // line these tiles up with the numpad
    for(let newY = y + radius; newY >= y - radius; newY--) {
      for(let newX = x - radius; newX <= x + radius; newX++) {
        const tile = this.getTile(newX, newY, z);
        tiles.push(tile);
      }
    }

    return tiles;
  }

  getValidTilesInRange(x, y, z, radius, filter = () => true) {
    const tiles = [];

    const lowerX = Math.max(x - radius, 0);
    const upperX = Math.min(x + radius, this.width - 1);
    const lowerY = Math.max(y - radius, 0);
    const upperY = Math.min(y + radius, this.height - 1);

    for(let newX = lowerX; newX <= upperX; newX++) {
      for(let newY = lowerY; newY <= upperY; newY++) {
        if(!this.tiles[z][newX]) continue;
        const tile = this.tiles[z][newX][newY];
        if(!tile) continue;
        if(!this.isTileEmpty(newX, newY, z)) continue;
        tiles.push(tile);
      }
    }

    return _.filter(tiles, filter);
  }
  // endregion

  // region Dual-purpose getters/setters
  getWithoutInits(x, y, z, list = 'entities') {
    if(!this[list][z]) return null;
    if(!this[list][z][x]) return null;
    if(!this[list][z][x][y]) return null;
    
    return this[list][z][x][y];
  }
  
  ensureLocation(x, y, z, list = 'entities', setTo = null) {
    if(!this[list][z]) this[list][z] = [];
    if(!this[list][z][x]) this[list][z][x] = [];
    if(!this[list][z][x][y]) this[list][z][x][y] = setTo;
  }
  // endregion

  // region Item functions
  placeItemsOnMap(z, itemsRemaining = GameState.upgrades.itemsInDungeon) {
    while(itemsRemaining > 0 && ROT.RNG.getPercentage() <= GameState.upgrades.itemDropChance) {
      itemsRemaining--;
      GameState.world.placeItemAtRandomLocation(ItemGenerator.spawn(), z);
    }
  }

  getItemsAt(x, y, z) {
    return this.getWithoutInits(x, y, z, 'items');
  }

  removeItem(item) {
    const myItems = this.getItemsAt(item.x, item.y, item.z);
    if(!_.contains(myItems, item)) {
      Log('World', `Invalid item removal attempt. ${item.name} not found in list: ${_.pluck(myItems, 'name').join(', ')}`);
      return false;
    }
    this.items[item.z][item.x][item.y] = _.without(this.items[item.z][item.x][item.y], item);
    item.x = item.y = item.z = undefined;
  }
  
  moveItem(item, x, y, z) {
    if(item.x != null && item.y != null && item.z != null) {
      this.removeItem(item);
    }

    this.ensureLocation(x, y, z, 'items', []);

    item.x = x;
    item.y = y;
    item.z = z;
    this.items[z][x][y].push(item);
  }

  placeItemAtRandomLocation(item, z) {
    const tile = _(this.tiles[z]).flatten().filter(tile => tile.glyph.key).reject(tile => tile.isDense()).sample();
    this.moveItem(item, tile.x, tile.y, z);
  }
  // endregion

    prepareArrival(z, count) {
    const reservation = this.stairs[z].arrival;
    const positions = reservation.slice(0, count);

    if(positions.length < count) return null;

    const blockers = [];

    for(const position of positions) {
      const [x, y] = position;
      const tile = this.getTile(x, y, z);

      if(!tile.glyph.key || tile.isDense()) return null;

      const occupant = this.getEntity(x, y, z);

      if(occupant) blockers.push(occupant);
    }

    // Normal descent needs no further processing.
    if(!blockers.length) return positions;

    // Displace unexpected occupants away from reserved tiles.
    const available = _.filter(_.flatten(this.tiles[z]), tile =>
      tile &&
      this.isTileEmpty(tile.x, tile.y, z) &&
      !_.some(reservation, position =>
        position[0] === tile.x && position[1] === tile.y)
    );

    if(available.length < blockers.length) return null;

    for(const blocker of blockers) {
      const nearest = _.min(available, tile =>
        Math.pow(tile.x - blocker.x, 2) +
        Math.pow(tile.y - blocker.y, 2)
      );

      if(!this.moveEntity(blocker, nearest.x, nearest.y, z)) {
        return null;
      }

      _.pull(available, nearest);
    }

    return positions;
  }

  // region Entity functions
  canSwapHeroes(first, second) {
    return !!(
      first &&
      second &&
      first !== second &&
      first.z === second.z &&
      _.contains(GameState.players, first) &&
      _.contains(GameState.players, second) &&
      !first.hp.atMin() &&
      !second.hp.atMin()
    );
  }

  swapHeroes(first, second, reason = 'movement') {
    if(!this.canSwapHeroes(first, second)) return false;

    const { x, y, z } = first;

    const distance = Math.max(
      Math.abs(x - second.x),
      Math.abs(y - second.y)
    );

    if(distance !== 1) return false;

    if(this.getEntity(x, y, z) !== first ||
      this.getEntity(second.x, second.y, z) !== second) {
      return false;
    }

    this.entities[z][x][y] = second;
    this.entities[z][second.x][second.y] = first;

    first.x = second.x;
    first.y = second.y;

    second.x = x;
    second.y = y;

    first._path = first.rebuildPathingMap();
    second._path = second.rebuildPathingMap();

    telemetry(first, 'hero-swap', {
      reason,
      firstId: first.__id,
      secondId: second.__id,
      firstName: first.name,
      secondName: second.name,
      firstTurn: first.currentTurn,
      secondTurn: second.currentTurn,
      firstFrom: { x, y },
      firstTo: { x: first.x, y: first.y },
      secondFrom: { x: first.x, y: first.y },
      secondTo: { x: second.x, y: second.y }
    });

    return true;
  }

  moveEntity(entity, x, y, z) {
    if(!this.isTileEmpty(x, y, z)) return false;
    
    this.ensureLocation(x, y, z);
    this.ensureLocation(entity.x, entity.y, entity.z);
    
    this.entities[entity.z][entity.x][entity.y] = null;
    
    entity.x = x;
    entity.y = y;
    entity.z = z;
    this.entities[z][x][y] = entity;
    return true;
  }

  removeEntity(entity) {
    const myEntity = this.getEntity(entity.x, entity.y, entity.z);
    if(myEntity !== entity) {
      Log('World', `Invalid entity removal attempt. ${entity ? entity.name : null} tried to remove ${myEntity ? myEntity.name : null}`);
      return false;
    }
    this.entities[entity.z][entity.x][entity.y] = null;
  }
  
  getEntity(x, y, z) {
    return this.getWithoutInits(x, y, z);
  }
  
  placeEntityAtRandomLocation(entity, z = entity.z) {
    const tile = _(this.tiles[z])
      .flatten()
      .filter(tile => tile &&
        this.isTileEmpty(tile.x, tile.y, z))
      .sample();

    if(!tile) return false;

    return this.moveEntity(entity, tile.x, tile.y, z);
  }
  
  getValidEntitiesInRange(x, y, z, radius, filter = () => true) {
    const entities = [];
    
    const lowerX = Math.max(x - radius, 0);
    const upperX = Math.min(x + radius, this.width - 1);
    const lowerY = Math.max(y - radius, 0);
    const upperY = Math.min(y + radius, this.height - 1);
    
    for(let newX = lowerX; newX <= upperX; newX++) {
      for(let newY = lowerY; newY <= upperY; newY++) {
        const entity = this.getEntity(newX, newY, z);
        if(!entity) continue;
        entities.push(entity);
      }
    }

    return _.filter(entities, filter);
  }
  // endregion

  // region Lighting functions
  addLighting(lightSource) {
    if(!this.lighting[lightSource.z]) this.lighting[lightSource.z] = [];
    this.lighting[lightSource.z].push(lightSource);
  }

  removeLighting(lightSource) {
    this.lighting[lightSource.z] = _.without(this.lighting[lightSource.z], lightSource);
  }
  // endregion

  descend() {
    if(!GameState.winCondition.shouldTrigger()) return;
    GameState.winCondition.trigger();
  }

  cleanUp() {
    _.each(_.compact(_.flattenDeep(this.entities)), e => e.removeSelf() && e.cleanUp());

    for(let z = 0; z < this.tiles.length; z++) {
      for(let x = 0; x < this.tiles[z].length; x++) {
        for(let y = 0; y < this.tiles[z][x].length; y++) {
          this.tiles[z][x][y] = null;
        }
        this.tiles[z][x] = null;
      }
      this.tiles[z] = null;
    }

    this.tiles = null;
    this.stairs = null;
    this.entities = null;
    this.items = null;
    this.fov = null;
    this.lighting = null;
    this.explored = null;
  }
}