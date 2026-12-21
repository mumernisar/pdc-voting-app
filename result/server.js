var express = require('express'),
    path = require('path'),
    async = require('async'),
    metrics = require('./metrics'),
    { Pool } = require('pg'),
    cookieParser = require('cookie-parser'),
    app = express(),
    server = require('http').Server(app),
    io = require('socket.io')(server);

var port = process.env.PORT || 4000;

io.on('connection', function (socket) {

  socket.emit('message', { text : 'Welcome!' });

  socket.on('subscribe', function (data) {
    socket.join(data.channel);
  });
});

// PDC project: connection settings come from the environment (a Kubernetes Secret);
// the default is upstream's original connection string.
var pool = new Pool({
  connectionString: process.env.PG_CONNECTION || 'postgres://postgres:postgres@db/postgres'
});

// PDC project: option names and version are configurable, upstream showed fixed "Cats"/"Dogs".
var options = {
  a: process.env.OPTION_A || 'Cats',
  b: process.env.OPTION_B || 'Dogs',
  version: process.env.APP_VERSION || 'v1'
};

function start() {
async.retry(
  {times: 1000, interval: 1000},
  function(callback) {
    pool.connect(function(err, client, done) {
      if (err) {
        console.error("Waiting for db");
      }
      callback(err, client);
    });
  },
  function(err, client) {
    if (err) {
      return console.error("Giving up");
    }
    console.log("Connected to db");
    getVotes(client);
  }
);

server.listen(port, function () {
  var port = server.address().port;
  console.log('App running on port ' + port);
});
}

function getVotes(client) {
  client.query('SELECT vote, COUNT(id) AS count FROM votes GROUP BY vote', [], function(err, result) {
    if (err) {
      console.error("Error performing query: " + err);
    } else {
      var votes = collectVotesFromResult(result);
      metrics.recordVotes(votes);
      io.sockets.emit("scores", JSON.stringify(votes));
    }

    setTimeout(function() {getVotes(client) }, 1000);
  });
}

function collectVotesFromResult(result) {
  var votes = {a: 0, b: 0};

  result.rows.forEach(function (row) {
    votes[row.vote] = parseInt(row.count);
  });

  return votes;
}

app.use(metrics.middleware);
app.use(cookieParser());
app.use(express.urlencoded({ extended: true }));

// PDC project additions: probe target, Prometheus metrics and option labels.
app.get('/health', function (req, res) {
  res.json({ status: 'ok', service: 'result', version: options.version });
});
app.get('/metrics', metrics.handler);
app.get('/options', function (req, res) {
  res.json(options);
});

app.use(express.static(__dirname + '/views'));

app.get('/', function (req, res) {
  res.sendFile(path.resolve(__dirname + '/views/index.html'));
});

// PDC project: start the DB poller and HTTP server only when run directly,
// so unit tests can require the Express app without a database.
// PDC project: graceful shutdown. Upstream had no SIGTERM handler, so during a
// rolling update the old pod was killed mid-request and ended in "Error".
function shutdown(signal) {
  console.log('Received ' + signal + ', closing server');
  io.close(function () { pool.end(function () { process.exit(0); }); });
  setTimeout(function () { process.exit(0); }, 5000).unref();
}

if (require.main === module) {
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  start();
}

module.exports = { app: app, collectVotesFromResult: collectVotesFromResult };
