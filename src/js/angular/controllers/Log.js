import module from '../module';
import GameState from '../../rogue/init/gamestate';
import LogStore from '../../rogue/lib/log-store';

module.controller('Log', ($scope, $localStorage, $interval) => {
  const categories = [
    'Combat',
    'Dungeon',
    'Item',
    'Character',
    'Meta',
    'System',
    'Error'
  ];

  $localStorage.filters = $localStorage.filters || {};
  $localStorage.deathLog = $localStorage.deathLog || [];

  categories.forEach(category => {
    if(typeof $localStorage.filters[category] !== 'boolean') {
      $localStorage.filters[category] =
        category !== 'System' && category !== 'Error';
    }
  });

  $scope.logCategories = categories;
  $scope.filters = $localStorage.filters;
  $scope.deathLog = $localStorage.deathLog;

  $scope.log = [];
  $scope.logError = null;
  $scope.historicalPage = false;
  $scope.logLoading = false;

  const PAGE_SIZE = 100;

  let beforeId = null;
  let lastRevision = -1;
  let lastGeneration = -1;
  let lastFilter = '';
  let destroyed = false;

  const refresh = (force = false) => {
    if(destroyed || $scope.logLoading) return;

    const state = LogStore.status();

    const enabled = categories.filter(category =>
      $scope.filters[category]
    );

    const filterKey = enabled.join('|');

    if(state.generation !== lastGeneration ||
       filterKey !== lastFilter) {
      beforeId = null;
      $scope.historicalPage = false;
    }

    if(!force &&
       state.generation === lastGeneration &&
       filterKey === lastFilter &&
       (state.revision === lastRevision || beforeId !== null)) {
      return;
    }

    $scope.logLoading = true;

    LogStore.recent(enabled, PAGE_SIZE, beforeId)
      .then(messages => {
        if(destroyed) return;

        $scope.$evalAsync(() => {
          $scope.log = messages;
          $scope.logLoading = false;
          $scope.logError = null;

          lastRevision = state.revision;
          lastGeneration = state.generation;
          lastFilter = filterKey;
        });
      }, error => {
        if(destroyed) return;

        $scope.$evalAsync(() => {
          $scope.logLoading = false;
          $scope.logError = String(error);
        });
      });
  };

  $scope.refreshLog = () => refresh(true);

  $scope.olderLogs = () => {
    if(!$scope.log.length || $scope.logLoading) return;

    beforeId = $scope.log[0].id;
    $scope.historicalPage = true;

    refresh(true);
  };

  $scope.latestLogs = () => {
    beforeId = null;
    $scope.historicalPage = false;

    refresh(true);
  };

  const recordDeath = player => {
    $scope.deathLog.unshift({
      name: player.name,
      level: player.level,
      align: player.getAlign(),
      gender: player.gender,
      title: player.professionInst.title,
      race: player.race,
      profession: player.profession,
      floor: GameState.currentFloor,
      spEarned: player.getScore(),
      deathTime: Date.now()
    });

    if($scope.deathLog.length > 25) {
      $scope.deathLog.pop();
    }
  };

  GameState.on('die', recordDeath);

  const updateTimer = $interval(() => refresh(), 1000);

  $scope.$on('$destroy', () => {
    destroyed = true;
    $interval.cancel(updateTimer);
    GameState.removeListener('die', recordDeath);
  });

  refresh(true);
});
