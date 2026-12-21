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

  var updateScores = function(){
    socket.on('scores', function (json) {
       data = JSON.parse(json);
       var a = parseInt(data.a || 0);
       var b = parseInt(data.b || 0);

       // PDC project: let the cat & mouse stage (catmouse/boot.js) follow the live scores.
       window.dispatchEvent(new CustomEvent('vote-scores', { detail: { a: a, b: b } }));

       var percentages = getPercentages(a, b);

       bg1.style.width = percentages.a + "%";
       bg2.style.width = percentages.b + "%";

       $scope.$apply(function () {
         $scope.aPercent = percentages.a;
         $scope.bPercent = percentages.b;
         $scope.total = a + b;
       });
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
    result.a = Math.round(a / (a + b) * 100);
    result.b = 100 - result.a;
  } else {
    result.a = result.b = 50;
  }

  return result;
}