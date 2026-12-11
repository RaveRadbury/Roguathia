
import _ from 'lodash';
import ROT from 'rot-js';
import { Screen } from '../screen';
import MessageQueue from '../message-handler';
import GameState from '../../init/gamestate';
import Settings from '../../constants/settings';
import ChangeTitle from '../../lib/page-title';
import { getPanes, drawDividers, drawLine } from '../layout';
import { getIdentityParts, drawParts, fitFields } from '../hud';

const projectileCells = new Map();
let paintedProjectileCells = [];

const projectileKey = (x, y, z) =>
  `${z}:${x}:${y}`;

export class GameScreen extends Screen {

  static beginProjectileFrame() {
    projectileCells.clear();
    paintedProjectileCells = [];
  }

  static drawProjectileOverlay(display) {
    // Restore cells occupied during the previous frame.
    paintedProjectileCells.forEach(cell => {
      display.draw(
        cell.x,
        cell.y,
        cell.glyph,
        cell.fg,
        cell.bg
      );
    });

    paintedProjectileCells = [];

    const painted = new Set();

    GameState.projectiles.forEach(projectile => {
      const key = projectileKey(
        projectile.x,
        projectile.y,
        projectile.z
      );

      const cells = projectileCells.get(key);

      if(!cells) return;

      cells.forEach(cell => {
        display.draw(
          cell.x,
          cell.y,
          projectile.glyph.key,
          projectile.glyph.fg,
          cell.bg
        );

        if(!painted.has(cell)) {
          painted.add(cell);
          paintedProjectileCells.push(cell);
        }
      });
    });
  }

  static getScreenOffsets(
    centerPoint = GameState.players[0],
    width = Settings.screen.width,
    height = Settings.screen.height
  ) {
    const floor = GameState.world.tiles[centerPoint.z];

    const mapWidth = floor.length;
    const mapHeight = floor[0].length;

    return {
      x: Math.max(0, Math.min(
        centerPoint.x - Math.floor(width / 2),
        mapWidth - width
      )),

      y: Math.max(0, Math.min(
        centerPoint.y - Math.floor(height / 2),
        mapHeight - height
      ))
    };
  }



  static drawTiles(display, centerPoint, options = { width: Settings.screen.width, height: Settings.screen.height, offset: this.getScreenOffsets(), gameOffset: { x: 0, y: 0 } }) {

    const { width, height, offset, gameOffset } = options;

    const visible = [];

    const world = GameState.world;
    const zLevel = centerPoint.z;

    const isDead = centerPoint.hp.atMin();

    const fov = world.fov[zLevel];
    fov.compute(
      centerPoint.x, centerPoint.y, isDead ? 1 : centerPoint.getSight(),
      (x, y) => {
        if(!visible[x]) visible[x] = [];
        visible[x][y] = true;
      }
    );

    let cache = {};
    _.each(['Telepathy', 'Clairvoyance', 'Warning'], (trait) => cache[trait] = centerPoint.getTraitValue(trait));

    let lightingCache = {};

    const lights = GameState.world.lighting[zLevel];
    if(lights && lights.length > 0) {
      const reflectivity = (x, y) => GameState.world.getTile(x, y, zLevel).reflect;
      const lighting = new ROT.Lighting(reflectivity, { range: 5, passes: 2 });
      lighting.setFOV(fov);

      _.each(lights, light => lighting.setLight(light.x, light.y, light._lightColor));

      const lightCallback = (x, y, color) => lightingCache[`${x},${y}`] = color;
      lighting.compute(lightCallback);
    }

    const isVisible = (x, y) => {
      return visible[x] && visible[x][y];
    };

    const hasValid = (trait, x, y) => {
      return !isDead && cache[trait] && centerPoint.distBetweenXY(x, y) <= cache[trait];
    };

    // white (doesn't count), green, yellow, orange, red, purple
    const warningColors = ['#fff', '#0f0', '#ff0', '#ffa500', '#f00', '#ff0'];
    const ambientLight = [30, 30, 30];

    const floor = world.tiles[zLevel];

    const right = Math.min(
      offset.x + width,
      floor.length
    );

    for(let x = offset.x; x < right; x++) {
      if(!floor[x]) continue;

      const bottom = Math.min(
        offset.y + height,
        floor[x].length
      );

      for(let y = offset.y; y < bottom; y++) {
        const hasTelepathy = hasValid('Telepathy', x, y);
        const hasClairvoyance = hasValid('Clairvoyance', x, y);
        const hasWarning = hasValid('Warning', x, y);
        const hasSeen = GameState.world.isExplored(x, y, centerPoint.z);
        if(!hasSeen &&
          !isVisible(x, y) &&
          !GameState.renderAll &&
          !hasTelepathy &&
          !hasClairvoyance &&
          !hasWarning) continue;

        const tile = world.getTile(x, y, zLevel);
        if(!tile) continue; // no out of bounds drawing

        let glyph = { key: null };
        let foreground = null;
        let background = ROT.Color.fromString('#000');

        const baseIsVisible = isVisible(x, y) || hasClairvoyance;

        if(baseIsVisible || hasSeen) {
          glyph = tile.glyph;
          foreground = glyph.fg;
          if(glyph.bg) background = ROT.Color.fromString(glyph.bg);
        }

        if(baseIsVisible) {
          const items = world.getItemsAt(x, y, zLevel);
          if (items && items.length > 0) {
            glyph = items[items.length - 1].glyph;
            foreground = glyph.fg;
          }
        }

        if(baseIsVisible || hasTelepathy || hasWarning) {
          const entity = world.getEntity(x, y, zLevel);
          if(entity) {

            if(baseIsVisible || hasTelepathy) {
              glyph = entity.glyph;
              foreground = glyph.fg;

            } else if(hasWarning && centerPoint.canAttack(entity)) {
              const difficulty = centerPoint.calcDifficulty(entity);
              glyph = { key: difficulty };
              foreground = warningColors[difficulty];
            }
          }
        }

        // visible things have a black background
        if(baseIsVisible) {
          background = ROT.Color.fromString('#333');
        }

        const light = lightingCache[`${x},${y}`];
        if(baseIsVisible && light) {
          background = ROT.Color.add(light, ambientLight);
        }

        // prevent taking color away from things that have it
        if(!baseIsVisible && !foreground) {
          foreground = '#555';
        }

        const screenX = gameOffset.x + x - offset.x;
        const screenY = gameOffset.y + y - offset.y;
        const bg = ROT.Color.toRGB(background);

        display.draw(
          screenX,
          screenY,
          glyph.key,
          foreground,
          bg
        );

        // Single-player messages and HUD occupy map rows.
        // Never paint projectiles over those regions.
        const outsideHUD =
          this !== SingleGameScreen ||
          (
            screenY >= 3 &&
            screenY < Settings.screen.height - 3
          );

        if(baseIsVisible && outsideHUD) {
          const key = projectileKey(x, y, zLevel);

          if(!projectileCells.has(key)) {
            projectileCells.set(key, []);
          }

          projectileCells.get(key).push({
            x: screenX,
            y: screenY,
            glyph: glyph.key,
            fg: foreground,
            bg
          });
        }

      }
    }

    cache = null;
    lightingCache = null;
  }

  static render() {
    const livingPlayers = _.reject(GameState.players, (player) => player.hp.atMin());
    const playerString = GameState.players.length > 1 ? ` (${livingPlayers.length}/${GameState.players.length})` : '';
    ChangeTitle(`Dungeoneering${playerString}`);
  }

  static redrawHp(
    display,
    foreground,
    player,
    string,
    x = 0,
    y = Settings.screen.height - 1,
    width = Settings.screen.width
  ) {
    const hp = String(player.hp.cur);
    const start = string.indexOf(`HP:${hp}`);

    if(start === -1) return;

    for(let i = 0; i < hp.length; i++) {
      const column = start + 3 + i;

      if(column >= width) break;

      display.draw(
        x + column,
        y,
        hp[i],
        foreground
      );
    }
  }
}

export class SingleGameScreen extends GameScreen {

  static drawMessages(display, player) {

    if(!GameState.messages) return;

    for(let y = 0; y < 3; y++) {

      for(let x = 0; x < Settings.screen.width; x++) {
        display.drawText(x, y, ' ');
      }
    }

    for(let y = 0; y < 3; y++) {
      const messageObj = GameState.messages[y];
      if(!messageObj || messageObj.turn < player.currentTurn - 4) continue;
      drawLine(display, 0, y, messageObj.message, Settings.screen.width);
    }

    MessageQueue.viewAllMessages();
  }

  static drawHUD(display, player) {

    const width = Settings.screen.width;

    const tagParts = getIdentityParts(player, width, true);

    const stats = fitFields(width, [
      `STR:${player.getStr()}`,
      `DEX:${player.getDex()}`,
      `CON:${player.getCon()}`,
      `INT:${player.getInt()}`,
      `WIS:${player.getWis()}`,
      `CHA:${player.getCha()}`,
      `AC:${player.getAC()}`
    ]);

    const miscInfo = fitFields(width, [
      `HP:${player.hp.cur}/${player.hp.max}`,
      `MP:${player.mp.cur}/${player.mp.max}`,
      `Lv.${player.level}`,
      `XP:${player.xp.cur}/${player.xp.max}`,
      `F:${player.z + 1}`,
      `(${GameState.world.tiles[player.z].shortMapName})`,
      `$:${player.gold}`,
      `T:${player.currentTurn}`
    ]);


    for(let y = 1; y <= 3; y++) {
      for(let x = 0; x < Settings.screen.width; x++) {
        display.drawText(x, Settings.screen.height - y, ' ');
      }
    }

    drawParts(display, 0, Settings.screen.height - 3, tagParts, Settings.screen.width);
    drawLine(display, 0, Settings.screen.height - 2, stats, Settings.screen.width);
    drawLine(display, 0, Settings.screen.height - 1, miscInfo, Settings.screen.width);

    if(player.hp.ltePercent(20)) {
      this.redrawHp(display, '#7f0000', player, miscInfo);
    } else if(player.hp.ltePercent(50)) {
      this.redrawHp(display, '#ffd700', player, miscInfo);
    }
  }

  static render(display) {
    super.render(display);
    const player = GameState.players[0];
    this.drawTiles(display, player);
    this.drawHUD(display, player);
    this.drawMessages(display, player);
  }

  static get split() { return SplitGameScreen; }
}

export class SplitGameScreen extends GameScreen {

  static render(display) {
    super.render(display);

    const { width, height } = Settings.screen;

    const geometry = getPanes(
      width,
      height,
      GameState.players.length
    );

    _.each(GameState.players, (player, i) => {
      const pane = geometry.panes[i];
      const mapHeight = Math.max(1, pane.height - 2);

      this.drawTiles(display, player, {
        width: pane.width,
        height: mapHeight,

        offset: this.getScreenOffsets(
          player,
          pane.width,
          mapHeight
        ),

        gameOffset: {
          x: pane.x,
          y: pane.y
        }
      });

      this.drawHUDs(display, player, pane);
    });

    drawDividers(display, geometry);
  }

  static drawHUDs(display, player, pane) {
    const { x, y, width, height } = pane;

    const bottom = y + height - 1;


    const topParts = getIdentityParts(player, width);

    const bottomString = fitFields(width, [
      `HP:${player.hp.cur}/${player.hp.max}`,
      `MP:${player.mp.cur}/${player.mp.max}`,
      `Lv.${player.level}`,
      `XP:${player.xp.cur}/${player.xp.max}`,
      `F:${player.z + 1}`,
      `T:${player.currentTurn}`
    ]);


    drawParts(
      display, x, bottom - 1, topParts, width
    );

    drawLine(
      display, x, bottom, bottomString, width
    );

    if(player.hp.ltePercent(20)) {
      this.redrawHp(
        display, '#ff0000', player,
        bottomString, x, bottom, width
      );
    } else if(player.hp.ltePercent(50)) {
      this.redrawHp(
        display, '#ffd700', player,
        bottomString, x, bottom, width
      );
    }
  }

  static get split() {
    return SingleGameScreen;
  }
}

