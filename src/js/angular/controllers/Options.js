import module from '../module';
import GameState from '../../rogue/init/gamestate';
import LogStore from '../../rogue/lib/log-store';
import _ from 'lodash';
import { getLayout, setLayout } from '../../rogue/display/layout';

module.controller('Options', ($scope, $interval) => {
  
  $scope.displaySettings = {
    layout: getLayout()
  };

  $scope.changePartyLayout = () => {
    if(!setLayout($scope.displaySettings.layout)) return;

    const game = GameState.game;

    if(!game || !game.currentScreen ||
       !game.currentScreen.split) return;

    game.resizeDisplay(false);

    if(GameState.players.length > 1 &&
       !GameState.splitScreen) {
      game.changeSplitScreen();
    } else {
      game.refresh();
    }
  };

  $scope.seppuku = () => {
    _.each(GameState.players, p => {
      if(!p.hp.atMin()) {
        p.die({ name: 'Seppuku' });
      }
    });
  };

  $scope.getCurrentSpKp = () => {
    $scope.spEarned = GameState.spEarned;
    $scope.kpEarned = GameState.kpEarned;
  };

  $scope.logBusy = false;
  $scope.logStatus = '';
  $scope.storedMessages = 0;
  $scope.failedEvents = 0;
  $scope.pendingEvents = 0;

  let destroyed = false;
  let counting = false;

  const updateStats = () => {
    if(destroyed) return;

    const state = LogStore.status();

    $scope.pendingEvents = state.pendingEvents;
    $scope.failedEvents = state.failedEvents;
    $scope.storageError = state.lastError;

    if(counting) return;

    counting = true;

    LogStore.count().then(count => {
      counting = false;

      if(destroyed) return;

      $scope.$evalAsync(() => {
        $scope.storedMessages = count;
      });
    }, error => {
      counting = false;

      if(destroyed) return;

      $scope.$evalAsync(() => {
        $scope.logStatus = String(error);
      });
    });
  };

  $scope.downloadLogs = () => {
    if($scope.logBusy) return;

    $scope.logBusy = true;
    $scope.logStatus = 'Preparing download...';

    LogStore.download().then(() => {
      $scope.$evalAsync(() => {
        $scope.logBusy = false;
        $scope.logStatus = 'Log download initiated.';
      });
    }, error => {
      $scope.$evalAsync(() => {
        $scope.logBusy = false;
        $scope.logStatus = String(error);
      });
    });
  };

  $scope.clearLogs = () => {
    if($scope.logBusy) return;

    if(!window.confirm(
      'Permanently delete all stored game logs? ' +
      'Hero History and progression will not be affected.'
    )) return;

    $scope.logBusy = true;

    LogStore.clear().then(() => {
      $scope.$evalAsync(() => {
        $scope.logBusy = false;
        $scope.logStatus = 'Logs cleared.';
        updateStats();
      });
    }, error => {
      $scope.$evalAsync(() => {
        $scope.logBusy = false;
        $scope.logStatus = String(error);
      });
    });
  };

  const statsTimer = $interval(updateStats, 5000);

  $scope.$on('$destroy', () => {
    destroyed = true;
    $interval.cancel(statsTimer);
  });

  updateStats();
});
