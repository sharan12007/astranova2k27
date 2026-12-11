/* The Express app: CORS for the frontend, JSON body parsing, routes, JSON errors. */
const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const routes = require('./routes');
const { HttpError } = require('./utils/errors');

const app = express();
app.disable('x-powered-by');

// Only the frontend's own addresses may call the API from a browser (set ALLOWED_ORIGINS).
app.use(cors({
  origin(origin, cb) {
    if (!origin || env.allowedOrigins().includes(origin)) return cb(null, true);
    cb(new HttpError(403, 'origin not allowed'));
  },
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type']
}));
app.use(express.json({ limit: '10kb' }));

app.use('/api', routes);

app.use((req, res) => res.status(404).json({ error: 'not found' }));

// Every error leaves as { error: "..." } with the right status.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'invalid JSON body' });
  const status = err instanceof HttpError ? err.status : 500;
  if (status === 500 && !(err instanceof HttpError)) console.error('[server] unexpected error:', err && err.message);
  res.status(status).json({ error: status === 500 && !(err instanceof HttpError) ? 'server error' : err.message });
});

module.exports = app;
