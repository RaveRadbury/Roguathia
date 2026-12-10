import _ from 'lodash';
import { Screen } from '../screen';
import { SingleVanquishedScreen, SplitVanquishedScreen } from './vanquished';
import GameState from '../../init/gamestate';
import ChangeTitle from '../../lib/page-title';
import Settings from '../../constants/settings';
import { getPanes, drawDividers, drawLine, drawCenteredLine } from '../layout';
import { getIdentityParts, drawParts, fitFields } from '../hud';

function tombText(text, width) {
  text = String(text || '');

  if(width <= 0) return '';
  if(text.length <= width) return _.pad(text, width, ' ');
  if(width === 1) return text[0];

  return text.substring(0, width - 1) + '…';
}

export default class DeadScreen extends Screen {
  static enter() {
    GameState.game.engine.lock();
    this.changeScreenWithDelay({
      single: SingleVanquishedScreen,
      multi: SplitVanquishedScreen
    }, 5000);
  }

  static drawTombstone(display, player, pane) {
    const TOMBSTONE_WIDTH = 26;
    const innerWidth = TOMBSTONE_WIDTH;
    const boxWidth = innerWidth + 2;

    const name = tombText(player.name, innerWidth);
    const score = tombText(`Score: ${player.getScore()}`, innerWidth);
    const killer = tombText(player.killerName || 'Unknown', innerWidth);

    const mapName = GameState.world.tiles[player.z].mapName;
    const floor = player.z + 1;

    const tombstone = [
      '------------------',
      '/                  \\',
      '/        REST        \\',
      '/          IN          \\',
      '/         POINTS         \\',
      '/                          \\',
      `|${name}|`,
      `|${score}|`,
      '|                          |',
      '|         slain by         |',
      `|${killer}|`,
      '|                          |',
      '&  * |      *                   $     *',
      '__\\\\)/_]_|____\\\\(\\\\_____//\\/_______\\{/____|____'
    ];

const startY = pane.y + 1;

for(let i = 0; i < tombstone.length; i++) {
  if(startY + i >= pane.y + pane.height) break;

  const line = tombstone[i];
  const offset = Math.floor(pane.width / 2) -
    Math.floor(line.length / 2);

  const x = Math.max(0, offset);

  drawLine(
    display,
    pane.x + x,
    startY + i,
    line.substring(Math.max(0, -offset)),
    pane.width - x
  );
}

    const infoY = startY + tombstone.length + 1;

    const parts = getIdentityParts(player, pane.width);
    const length = parts.reduce((n, part) => n + part.text.length, 0);
    const offset = Math.max(0, Math.floor((pane.width - length) / 2));

    drawParts(
      display,
      pane.x + offset,
      infoY,
      parts,
      pane.width - offset
    );

    drawCenteredLine(
      display,
      pane.x,
      infoY + 1,
      fitFields(pane.width, [
        `HP:0/${player.hp.max}`,
        `MP:${player.mp.cur}/${player.mp.max}`,
        `Lv.${player.level}`,
        `XP:${player.xp.cur}/${player.xp.max}`,
        `F:${floor}`,
        `T:${player.currentTurn}`
      ]),
      pane.width
    );

    drawCenteredLine(
      display,
      pane.x,
      infoY + 2,
      fitFields(pane.width, [
        `(${mapName})`,
        `$:${player.gold}`,
        `SP:${GameState.spEarned}`,
        `KP:${GameState.kpEarned}`
      ]),
      pane.width
    );
  }

  static drawSingle(display, player) {
    const pane = {
      x: 0,
      y: 0,
      width: Settings.screen.width,
      height: Settings.screen.height
    };

    this.drawTombstone(display, player, pane);

    const mapName = GameState.world.tiles[player.z].mapName;
    const floor = player.z + 1;
    let y = 18;

    drawCenteredLine(
      display,
      0,
      y++,
      `${player.name} died in ${mapName} on dungeon level ${floor}.`,
      Settings.screen.width
    );

    drawCenteredLine(
      display,
      0,
      y++,
      `You scored ${player.getScore()} points and ${player.gold} gold over ${player.currentTurn} steps.`,
      Settings.screen.width
    );

    drawCenteredLine(
      display,
      0,
      y++,
      `You earned ${GameState.spEarned} SP and ${GameState.kpEarned} KP.`,
      Settings.screen.width
    );
  }

  static drawSplit(display) {
    const geometry = getPanes(
      Settings.screen.width,
      Settings.screen.height,
      GameState.players.length
    );

    _.each(GameState.players, (player, i) => {
      this.drawTombstone(display, player, geometry.panes[i]);
    });

    drawDividers(display, geometry);
  }

  static render(display) {
    display.clear();

    if(GameState.players.length <= 1) {
      this.drawSingle(display, GameState.players[0]);
    } else {
      this.drawSplit(display);
    }

    ChangeTitle('Dead');
  }
}