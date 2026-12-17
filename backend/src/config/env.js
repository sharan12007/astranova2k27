/* ==================================================================
   Environment config. Values come from the process environment
   (a local .env file via dotenv in server.js, or the host's settings).
   Missing variables are reported by NAME only, never by value.
   ================================================================== */
const REQUIRED = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];

const DEFAULT_ORIGINS = [
  'https://astranova2k27.com',
  'https://www.astranova2k27.com',
  'https://astranova2k27-production.up.railway.app',
  'https://astranova2k27.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:5500'
];

function read(name) {
  const v = process.env[name];
  return v && String(v).trim() ? String(v).trim() : '';
}

function missingVars() {
  return REQUIRED.filter(name => !read(name));
}

function allowedOrigins() {
  const list = read('ALLOWED_ORIGINS');
  return list ? list.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean) : DEFAULT_ORIGINS;
}

module.exports = {
  port: () => Number(read('PORT')) || 4000,
  keyId: () => read('RAZORPAY_KEY_ID'),
  keySecret: () => read('RAZORPAY_KEY_SECRET'),
  missingVars,
  allowedOrigins
};
