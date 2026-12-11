/* ==================================================================
   Environment config. Values come from the process environment
   (a local .env file via dotenv in server.js, or the host's settings).
   Missing variables are reported by NAME only, never by value.
   ================================================================== */
const REQUIRED = ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];

const DEFAULT_ORIGINS = [
  'https://astranova2k27.vercel.app',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:8080',
  'http://127.0.0.1:5500'
];

// Trims spaces and a pair of surrounding quotes, a common paste mistake in host dashboards.
function read(name) {
  const v = String(process.env[name] || '').trim().replace(/^(['"])(.*)\1$/, '$2').trim();
  return v;
}

// 'live', 'test' or 'unknown', from the Key ID prefix (the Key ID is public; the secret is never inspected).
function keyMode() {
  const id = read('RAZORPAY_KEY_ID');
  return id.startsWith('rzp_live_') ? 'live' : id.startsWith('rzp_test_') ? 'test' : 'unknown';
}

function missingVars() {
  return REQUIRED.filter(name => !read(name));
}

function allowedOrigins() {
  const list = read('ALLOWED_ORIGINS');
  return list ? list.split(',').map(s => s.trim().replace(/\/+$/, '')).filter(Boolean) : DEFAULT_ORIGINS;
}

// TEST_ONLY=true: only the ₹1 test event can be paid for (real events are refused until it is removed or set to false)
function testOnly() {
  return /^(1|true|yes|on)$/i.test(String(process.env.TEST_ONLY || '').trim());
}

module.exports = {
  testOnly,
  keyMode,
  port: () => Number(read('PORT')) || 4000,
  keyId: () => read('RAZORPAY_KEY_ID'),
  keySecret: () => read('RAZORPAY_KEY_SECRET'),
  missingVars,
  allowedOrigins
};
