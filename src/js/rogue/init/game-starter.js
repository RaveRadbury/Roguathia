import Game from './game';
import GameState, { FreshGame } from './gamestate';
import { LoadScreen } from '../display/screens/load';
import InitDebug from './debug';
import LogStore from '../lib/log-store';

export default () => {
  FreshGame();

  LogStore.beginRun();

  const game = GameState.game = new Game();
  const gameArea = document.getElementById('game-area');
  const canvas = game.display.getContainer();

  if(canvas.parentNode !== gameArea) {
    gameArea.appendChild(canvas);
  }

  game.attachDisplay(gameArea);
  game.switchScreen(LoadScreen);

  game.defer(() => {
    game.setup();
    InitDebug();
  }, 300);
};
