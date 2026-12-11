/* Error types and the mapping from Razorpay failures to HTTP responses. */
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Keys missing or rejected: a setup problem, never retried.
class ConfigError extends HttpError {
  constructor() { super(500, 'payment provider misconfigured'); }
}

// Turns an error thrown by the Razorpay SDK into an HttpError.
// Logs Razorpay's code/description for debugging; never credentials.
function fromRazorpay(err, context) {
  if (err instanceof HttpError) return err;
  const status = err && err.statusCode;
  const code = err && err.error && err.error.code;
  const description = err && err.error && err.error.description;
  console.error(`[razorpay] ${context} failed`, { status, code, description, message: !status && err ? err.message : undefined });
  if (status === 401) {
    console.error(`[razorpay] keys rejected (401). RAZORPAY_KEY_ID is a ${require('../config/env').keyMode()} key: check that RAZORPAY_KEY_SECRET belongs to the same key and mode, and that the account is activated for live payments.`);
    return new ConfigError();
  }
  if (status === 400) return new HttpError(400, description || 'bad request');
  if (status && status < 500) return new HttpError(status, description || 'request rejected');
  return new HttpError(503, 'payment provider unavailable, please try again');
}

module.exports = { HttpError, ConfigError, fromRazorpay };
