import Game from './game';
import GameState, { FreshGame } from './gamestate';
import { LoadScreen } from '../display/screens/load';
import InitDebug from './debug';

export default () => {
  FreshGame();

  const game = GameState.game = new Game();
  const gameArea = document.getElementById('game-area');
  const canvas = game.display.getContainer();

  if(canvas.parentNode !== gameArea) {
    gameArea.appendChild(canvas);
  }

  game.switchScreen(LoadScreen);

  game.defer(() => {
    game.setup();
    InitDebug();
  }, 300);
};
