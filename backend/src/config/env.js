/* ==================================================================
   Environment config. Values come from the process environment
   (a local .env file via dotenv in server.js, or the host's settings).
   Missing variables are reported by NAME only, never by value.
   ================================================================== */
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

// The website's own address is always allowed, so a missing or old ALLOWED_ORIGINS
// value can never lock the real site out of the API.
const SITE_ORIGINS = ['https://astranova2k27.com', 'https://www.astranova2k27.com'];

function allowedOrigins() {
  const list = read('ALLOWED_ORIGINS');
  const extra = list ? list.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean) : DEFAULT_ORIGINS;
  return [...new Set(SITE_ORIGINS.concat(extra))];
}

/* ---------------- PayU (hosted checkout) ---------------- */
const PAYU_REQUIRED = ['PAYU_MERCHANT_KEY', 'PAYU_MERCHANT_SALT', 'APP_BASE_URL'];

// Problems with the PayU setup, by variable NAME only (never values).
function payuProblems() {
  const problems = PAYU_REQUIRED.filter(name => !read(name));
  const mode = read('PAYU_ENV') || 'test';
  if (!['test', 'production'].includes(mode)) problems.push('PAYU_ENV (must be "test" or "production")');
  const hashMode = read('PAYU_HASH_MODE') || 'v1';
  if (hashMode !== 'v1') problems.push('PAYU_HASH_MODE (only "v1" is supported)');
  const base = read('APP_BASE_URL');
  if (base && !/^https?:\/\//.test(base)) problems.push('APP_BASE_URL (must start with https://)');
  return problems;
}

const trimSlash = s => s.replace(/\/+$/, '');

// Public values (already in frontend/js/config.js); env can override them.
const DEFAULT_SUPABASE_URL = 'https://nasvvqpfdhkjzovettlv.supabase.co';
const DEFAULT_SUPABASE_KEY = 'sb_publishable_y04IyRa4G5uK9K2YIdtqKg_b0X2knnD';

module.exports = {
  port: () => Number(read('PORT')) || 4000,
  allowedOrigins,

  payuProblems,
  payuKey: () => read('PAYU_MERCHANT_KEY'),
  payuSalt: () => read('PAYU_MERCHANT_SALT'),
  payuEnv: () => read('PAYU_ENV') || 'test',
  payuVerifyUrl: () => read('PAYU_VERIFY_URL'),
  appBaseUrl: () => trimSlash(read('APP_BASE_URL')),
  frontendUrl: () => trimSlash(read('FRONTEND_URL') || 'https://astranova2k27.com'),

  databaseUrl: () => read('DATABASE_URL'),
  databaseSsl: () => /^(1|true|yes)$/i.test(read('DATABASE_SSL')),

  supabaseUrl: () => trimSlash(read('SUPABASE_URL') || DEFAULT_SUPABASE_URL),
  supabaseKey: () => read('SUPABASE_PUBLISHABLE_KEY') || DEFAULT_SUPABASE_KEY,

  adminEmails: () => read('ADMIN_EMAILS').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
};
