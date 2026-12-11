/* Retries network failures and 5xx at most twice with exponential backoff. 4xx is never retried. */
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function withRetry(fn, retries = 2, baseMs = 300) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const status = err && err.statusCode;
      if ((status && status < 500) || attempt >= retries) throw err;
      await sleep(baseMs * 2 ** attempt);
    }
  }
}

module.exports = { withRetry };
