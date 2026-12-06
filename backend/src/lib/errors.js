// A small error type that carries an HTTP status code.
// Example: throw new HttpError(409, 'Just taken, pick another time.');
// The error handler in app.js turns it into: 409 { "error": "Just taken, pick another time." }
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Express 4 does not catch errors thrown inside async functions.
// Wrapping a route with asyncHandler(...) sends those errors to the error handler.
function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

module.exports = { HttpError, asyncHandler };
