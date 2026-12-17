/* Error types. Every error leaves the API as { error: "..." } with its status. */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Keys missing or rejected: a setup problem, never retried.
class ConfigError extends HttpError {
  constructor() { super(500, 'payment provider misconfigured'); }
}

module.exports = { HttpError, ConfigError };
