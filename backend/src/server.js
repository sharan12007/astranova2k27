/* Local / long-running server entry: `npm start` (or `npm run dev`). */
require('dotenv').config(); // reads backend/.env if present
const app = require('./app');
const env = require('./config/env');
const db = require('./db');

const missing = env.missingVars();
if (missing.length) {
  console.warn(`[startup] missing environment variable(s): ${missing.join(', ')}. Razorpay routes will answer 500 until they are set.`);
}
const payuProblems = env.payuProblems();
if (payuProblems.length) {
  console.warn(`[startup] PayU not ready: ${payuProblems.join(', ')}. PayU routes will answer 500 until fixed.`);
} else {
  console.log(`[startup] PayU mode: ${env.payuEnv()}`);
}

// Create the database tables now (safe to repeat). Requests also do this if it failed here.
if (env.databaseUrl()) {
  db.ensureSchema().catch(() => { /* already logged; retried on the next request */ });
} else {
  console.warn('[startup] missing environment variable: DATABASE_URL. Pass and ticket routes will answer 500 until it is set.');
}

const port = env.port();
app.listen(port, () => console.log(`[startup] Astranova payments API on http://localhost:${port}/api`));
