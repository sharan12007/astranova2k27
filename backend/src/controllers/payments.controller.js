/* ==================================================================
   Payment routes.
   - createOrder : amount always from the catalog, never from the browser
   - verify      : signature checked first on every call (idempotent; a
                   tampered signature is rejected even for a paid order)
   - status      : fallback when the browser closed before the handler ran
   No database: the Razorpay order (with its notes) is the record, and
   shows up in the Razorpay Dashboard.
   ================================================================== */
const env = require('../config/env');
const { CURRENCY } = require('../config/catalog');
const razorpay = require('../services/razorpay.service');
const { isValidSignature } = require('../utils/signature');
const { HttpError, fromRazorpay } = require('../utils/errors');
const { validateCreateOrder, validateVerify, validateOrderId } = require('../validators/payments');

async function createOrder(req, res, next) {
  const { value, error } = validateCreateOrder(req.body);
  if (error) return next(new HttpError(400, error));
  const { event, reg } = value;
  if (env.testOnly() && !event.test) return next(new HttpError(403, 'registrations open soon. only the ₹1 test event is live right now'));
  if (!Number.isInteger(event.price) || event.price < 100) return next(new HttpError(400, 'amount: must be at least 100 paise'));
  if (!/^[A-Z]{3}$/.test(CURRENCY)) return next(new HttpError(400, 'currency: invalid ISO 4217 code'));
  try {
    const order = await razorpay.createOrder({
      amount: event.price,
      currency: CURRENCY,
      receipt: reg.id,
      notes: { order_id: reg.id, event_id: event.id, event: event.title, name: reg.name, email: reg.email, phone: reg.phone, college: reg.college }
    });
    if (!order || !order.id) {
      console.error('[razorpay] create-order: response had no order id');
      return next(new HttpError(502, 'unexpected response from payment provider'));
    }
    res.json({ order_id: order.id, amount: order.amount, currency: order.currency, key_id: env.keyId(), event: { id: event.id, title: event.title } });
  } catch (err) {
    next(fromRazorpay(err, 'create-order'));
  }
}

async function verify(req, res, next) {
  const { value, error } = validateVerify(req.body);
  if (error) return next(new HttpError(400, error));
  try {
    razorpay.getClient(); // fail fast if the keys are not configured
  } catch (err) {
    return next(err);
  }
  if (!isValidSignature(value.orderId, value.paymentId, value.signature, env.keySecret())) {
    return next(new HttpError(400, 'payment signature mismatch'));
  }
  // Signature is valid, so the payment is genuine. Read the order back for its details (best effort).
  let order = null;
  try {
    order = await razorpay.fetchOrder(value.orderId);
  } catch (err) {
    fromRazorpay(err, 'verify-payment (fetch order details)');
  }
  const notes = (order && order.notes) || {};
  res.json({
    ok: true,
    status: 'paid',
    order_id: value.orderId,
    payment_id: value.paymentId,
    reg_id: notes.order_id || null,
    event: notes.event || null,
    amount: order ? order.amount : null,
    currency: order ? order.currency : null
  });
}

async function status(req, res, next) {
  const { value, error } = validateOrderId(req.params.order_id);
  if (error) return next(new HttpError(400, error));
  try {
    const result = await razorpay.fetchOrderPayments(value);
    const payments = ((result && result.items) || []).map(p => ({
      id: p.id, status: p.status, amount: p.amount, currency: p.currency, method: p.method, created_at: p.created_at
    }));
    res.json({ order_id: value, paid: payments.some(p => p.status === 'captured'), payments });
  } catch (err) {
    next(fromRazorpay(err, 'order-status'));
  }
}

module.exports = { createOrder, verify, status };
