/* Local / long-running server entry: `npm start` (or `npm run dev`). */
require('dotenv').config(); // reads backend/.env if present
const app = require('./app');
const env = require('./config/env');

const missing = env.missingVars();
if (missing.length) {
  console.warn(`[startup] missing environment variable(s): ${missing.join(', ')}. Payment routes will answer 500 until they are set.`);
}

const port = env.port();
app.listen(port, () => console.log(`[startup] Astranova payments API on http://localhost:${port}/api`));
