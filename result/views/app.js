var app = angular.module('catsvsdogs', []);
var socket = io.connect();

var bg1 = document.getElementById('background-stats-1');
var bg2 = document.getElementById('background-stats-2');

app.controller('statsCtrl', function($scope){
  $scope.aPercent = 50;
  $scope.bPercent = 50;
  $scope.total = 0;
  // PDC project: option labels and version come from the server's /options endpoint.
  $scope.optionA = 'A';
  $scope.optionB = 'B';
  $scope.version = '';
  fetch('/options').then(function (r) { return r.json(); }).then(function (o) {
    $scope.$apply(function () {
      $scope.optionA = o.a;
      $scope.optionB = o.b;
      $scope.version = o.version;
      document.title = o.a + ' vs ' + o.b + ' -- Result';
    });
  });

  // PDC project: one render path for live scores and for the ?debug buttons.
  var render = function (a, b) {
       // let the cat & mouse stage (catmouse/boot.js) follow the scores
       window.dispatchEvent(new CustomEvent('vote-scores', { detail: { a: a, b: b } }));

       var percentages = getPercentages(a, b);

       bg1.style.width = percentages.a + "%";
       bg2.style.width = percentages.b + "%";

       $scope.$apply(function () {
         $scope.aPercent = percentages.a;
         $scope.bPercent = percentages.b;
         $scope.total = a + b;
       });
  };
  // ?debug: the card and the stage follow the debug buttons (catmouse/boot.js), not the live data
  var debug = /[?&]debug\b/.test(location.search);
  window.addEventListener('debug-scores', function (e) { render(e.detail.a, e.detail.b); });

  var updateScores = function(){
    socket.on('scores', function (json) {
       if (debug) return;
       data = JSON.parse(json);
       render(parseInt(data.a || 0), parseInt(data.b || 0));
    });
  };

  // PDC project: upstream only started on the server's first 'message'. If the socket
  // connected before Angular registered this handler, that message was missed and the
  // page stayed invisible. Start once, on 'message' or on an already-open connection.
  var started = false;
  var init = function(){
    if (started) return;
    started = true;
    document.body.style.opacity=1;
    updateScores();
  };
  socket.on('message',function(data){
    init();
  });
  if (socket.connected) init(); else socket.on('connect', init);
});

function getPercentages(a, b) {
  var result = {};

  if (a + b > 0) {
    // PDC project: one decimal (upstream rounded to whole percents, so the
    // card showed "60.0%" and did not move for single votes)
    result.a = Math.round(a / (a + b) * 1000) / 10;
    result.b = Math.round((100 - result.a) * 10) / 10;
  } else {
    result.a = result.b = 50;
  }

  return result;
}