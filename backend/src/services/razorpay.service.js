/* ==================================================================
   Everything that talks to Razorpay lives here.
   The client is created on first use from RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET.
   ================================================================== */
const env = require('../config/env');
const { ConfigError } = require('../utils/errors');
const { withRetry } = require('../utils/retry');

let Razorpay = null, client = null;

function getClient() {
  const missing = env.missingVars();
  if (missing.length) {
    console.error(`[razorpay] missing environment variable(s): ${missing.join(', ')}`);
    throw new ConfigError();
  }
  if (!client) {
    try {
      Razorpay = Razorpay || require('razorpay');
    } catch (err) {
      console.error('[razorpay] SDK failed to load. Run "npm install" in the backend folder:', err.message);
      throw new ConfigError();
    }
    client = new Razorpay({ key_id: env.keyId(), key_secret: env.keySecret() });
  }
  return client;
}

async function createOrder({ amount, currency, receipt, notes }) {
  const rp = getClient();
  return withRetry(() => rp.orders.create({ amount, currency, receipt, notes }));
}

async function fetchOrder(orderId) {
  const rp = getClient();
  return withRetry(() => rp.orders.fetch(orderId));
}

async function fetchOrderPayments(orderId) {
  const rp = getClient();
  return withRetry(() => rp.orders.fetchPayments(orderId));
}

module.exports = { getClient, createOrder, fetchOrder, fetchOrderPayments };
