
import _ from 'lodash';
import SETTINGS from '../constants/settings';
import GameState from '../init/gamestate';
import { getPanes, drawDividers, drawLine, drawCenteredLine } from './layout';

export class Screen {
  static enter() {}
  static exit()  {}
  static render() {}
  static handleInput() {}
  static drawCenterText(display, y, text, divisor = 2, xOffset = 0) {
    const width = Math.floor(SETTINGS.screen.width * 2 / divisor);

    const x = xOffset + Math.max(
      0, Math.floor((width - text.length) / 2)
    );

    drawLine(display, x, y, text, width - (x - xOffset));

    return { x, y };
  }
  static drawLeftCenterText(display, y, text) {
    return this.drawCenterText(display, y, text, 4);
  }
  static drawRightCenterText(display, y, text) {
    return this.drawCenterText(display, y, text, 4, SETTINGS.screen.width/2);
  }
  static drawLeftText(display, y, text, xOffset = 0) {
    drawLine(display, xOffset, y, text, SETTINGS.screen.width - xOffset);
  }
  static drawLeftTextNoTrim(display, y, text = '', xOffset = 0) {
    drawLine(display, xOffset, y, text, SETTINGS.screen.width - xOffset);
  }
  static padText(text, width) {
    return _.pad(text, width);
  }
  static getMainPlayer() {
    return _.max(GameState.players, 'currentTurn');
  }
  static changeScreenWithDelay(newScreen, delay) {
    const game = GameState.game;

    game.defer(() => {
      if(game.currentScreen !== this) return;
      const multiChoice = GameState.splitScreen ? newScreen.multi : newScreen.single;
      const screen = newScreen.single && newScreen.multi ? multiChoice : newScreen;
      GameState.game.switchScreen(screen);
    }, delay);
  }
}

class ScrollingScreen extends Screen {}
export class SingleScrollingScreen extends ScrollingScreen {
  static enter() {
    this.currentIndex = 0;
  }
  static render(display) {
    display.clear();
    drawCenteredLine(display, 0, 0, this.title, SETTINGS.screen.width);
    drawCenteredLine(display, 0, 1, _.repeat('-', this.title.length), SETTINGS.screen.width);

    const remainingHeight = SETTINGS.screen.height - 3;
    const slice = this.scrollContent.slice(this.currentIndex, remainingHeight+this.currentIndex);
    for(let i = 0; i < remainingHeight; i++) {
      drawCenteredLine(display, 0, i+2, slice[i], SETTINGS.screen.width);
    }
    
    const game = GameState.game;

    game.defer(() => {
      if(game.currentScreen !== this) return;
      if(slice.length < remainingHeight) {
        this.changeScreenWithDelay(this.nextScreen, 4000);
      } else {
        this.currentIndex++;
        this.render(display);
      }
    }, 2000);
  }
}

export class SplitScrollingScreen extends ScrollingScreen {

  static enter() {
    this.currentIndices = _.map(
      GameState.players, () => 0
    );

    this.geometry = getPanes(
      SETTINGS.screen.width,
      SETTINGS.screen.height,
      GameState.players.length
    );
  }

  static drawList(display, playerIndex) {
    const pane = this.geometry.panes[playerIndex];

    const title = this.title[playerIndex];
    const content = this.scrollContent[playerIndex];

    const remainingHeight = Math.max(
      1, pane.height - 3
    );

    const index = this.currentIndices[playerIndex];

    const slice = content.slice(
      index,
      index + remainingHeight
    );

    drawCenteredLine(
      display, pane.x, pane.y,
      title, pane.width
    );

    drawCenteredLine(
      display, pane.x, pane.y + 1,
      _.repeat('-', Math.min(title.length, pane.width)),
      pane.width
    );

    _.each(slice, (line, i) => {
      drawCenteredLine(
        display,
        pane.x,
        pane.y + i + 2,
        line,
        pane.width
      );
    });

    return index + remainingHeight >= content.length;
  }

  static render(display) {
    display.clear();

    const completed = _.map(
      this.currentIndices,
      (index, i) => this.drawList(display, i)
    );

    drawDividers(display, this.geometry);

    const game = GameState.game;

    game.defer(() => {
      if(game.currentScreen !== this) return;

      if(_.every(completed)) {
        this.changeScreenWithDelay(
          this.nextScreen, 6000
        );
      } else {
        this.currentIndices = _.map(
          this.currentIndices,
          (index, i) => completed[i] ? index : index + 1
        );

        this.render(display);
      }
    }, 2000);
  }
}