// Runs tasks one after another, like one queue at a counter.
//
// Why: rule 4 ("at most 2 future bookings") needs "count, then save". If two
// requests from the same player arrive at the same moment, both could count 1
// and both save → 3 bookings. When bookings are saved one at a time, the second
// request counts after the first one has finished, so it sees the new booking.
//
// SQLite only allows one writer at a time anyway, and each booking takes a few
// milliseconds, so this queue does not slow anything down for users.
// Note: this works because FushaGo runs as ONE server process. With several
// servers and a database like PostgreSQL, use a database lock instead.
let last = Promise.resolve();

function oneAtATime(task) {
  const result = last.then(task);
  last = result.catch(() => {}); // a failed task must not stop the queue
  return result;
}

module.exports = { oneAtATime };
