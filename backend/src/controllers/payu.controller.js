/* ==================================================================
   PayU Hosted Checkout routes.
   POST /api/payu/initiate          { order_id } → { action, params } for a browser form POST to PayU
   POST /api/payu/success  (surl)   PayU posts the result here through the customer's browser
   POST /api/payu/failure  (furl)   same checks; the verified status decides, not the URL
   GET  /api/payu/verify/:order_id  asks PayU's Verify Payment API and updates the order

   Rules: the amount always comes from the order in the database; the
   callback hash is checked before anything is trusted; if it does not
   match, PayU's Verify API decides; a paid order is never downgraded.
   Logs carry order id, txnid, status and outcome only.
   ================================================================== */
const env = require('../config/env');
const auth = require('../services/auth.service');
const payu = require('../services/payu.service');
const store = require('../services/store');
const { HttpError } = require('../utils/errors');
const { newTxnid, ORDER_ID_RE, TXNID_RE } = require('../utils/ids');

const wrap = fn => (req, res, next) => fn(req, res, next).catch(next);

const money = v => {
  const n = Number(String(v == null ? '' : v).trim());
  return Number.isFinite(n) ? n.toFixed(2) : '';
};
// PayU breaks on "|" (it is the hash separator); keep fields plain and short.
const plain = (v, max) => String(v == null ? '' : v).replace(/[|\r\n\t]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// PayU wants a 10-digit Indian mobile number.
function phone10(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

/* ---------------- initiate ---------------- */
const initiate = wrap(async (req, res) => {
  const cfg = payu.config(); // 500 "payment provider misconfigured" if variables are missing
  const user = await auth.requireUser(req);

  const orderId = String((req.body && req.body.order_id) || '').trim();
  if (!orderId) throw new HttpError(400, 'order_id: required');
  if (!ORDER_ID_RE.test(orderId)) throw new HttpError(400, 'order_id: invalid');
  const order = await store.getOrder(orderId);
  if (!order || order.user_id !== user.id) throw new HttpError(404, 'order not found');
  if (order.status === 'paid') throw new HttpError(409, 'this order is already paid');

  const amount = money(order.amount);
  if (!/^\d+\.\d{2}$/.test(amount) || Number(amount) <= 0) throw new HttpError(400, 'amount: must be a positive number with 2 decimals');

  const who = await store.getParticipant(user.id);
  const firstname = plain(who && who.full_name, 60);
  const email = plain(order.email, 100);
  const phone = phone10(who && who.phone);
  if (!firstname) throw new HttpError(400, 'firstname: missing, please update your profile');
  if (!email) throw new HttpError(400, 'email: missing');
  if (!/^\d{10}$/.test(phone)) throw new HttpError(400, 'phone: please save a 10-digit mobile number in your profile');

  const txnid = newTxnid(); // new for every attempt
  const params = {
    key: cfg.key,
    txnid,
    amount,
    productinfo: plain('ASTRANOVA 2K27 ' + order.pass_title, 100),
    firstname,
    email,
    phone,
    surl: cfg.surl,
    furl: cfg.furl,
    udf1: order.id,
    udf2: '', udf3: '', udf4: '', udf5: ''
  };
  params.hash = payu.requestHash(params, cfg.salt);

  // Send the player back to the same website address they paid from (sign-ins are per address).
  const back = String((req.body && req.body.return_to) || '').replace(/\/+$/, '');
  const returnOrigin = env.allowedOrigins().includes(back) && /^https?:\/\//.test(back) ? back : null;
  await store.recordAttempt(order.id, txnid, amount, returnOrigin);
  console.log('[payu] initiate', { order_id: order.id, txnid, env: cfg.mode });
  res.set('Cache-Control', 'no-store');
  res.json({ action: cfg.payUrl, params });
});

/* ---------------- surl / furl ---------------- */
function resultUrl(ok, orderId, origin) {
  const base = origin || env.frontendUrl();
  if (ok) return `${base}/team.html?order_id=${encodeURIComponent(orderId)}`;
  return `${base}/passes.html?payment=failed${orderId ? '&order_id=' + encodeURIComponent(orderId) : ''}`;
}

// Settle one attempt. Returns the order's final status after this call.
async function settle(order, txnid, outcome, info) {
  if (outcome === 'paid') {
    const { newlyPaid } = await store.markPaid(order.id, txnid, info);
    console.log('[payu] order paid', { order_id: order.id, txnid, newly_paid: newlyPaid });
    return 'paid';
  }
  if (outcome === 'failed') {
    await store.markFailed(order.id, txnid, info);
    console.log('[payu] attempt failed', { order_id: order.id, txnid });
    const after = await store.getOrder(order.id);
    return after ? after.status : 'failed';
  }
  console.log('[payu] attempt still pending', { order_id: order.id, txnid });
  return order.status;
}

// Ask PayU directly. Returns 'paid' | 'failed' | 'pending' (amount must match the order).
async function outcomeFromVerify(order, txnid, cfg) {
  const v = await payu.verifyPayment(txnid, cfg);
  console.log('[payu] verify_payment answered', { order_id: order.id, txnid, status: v.status });
  if (!v.found) return { outcome: 'pending', info: {} };
  const outcome = payu.outcomeOf(v.status);
  if (outcome === 'paid' && money(v.amount) !== money(order.amount)) {
    console.warn('[payu] verify_payment amount does not match the order; not marking paid', { order_id: order.id, txnid });
    return { outcome: 'pending', info: {} };
  }
  return { outcome, info: { mihpayid: v.mihpayid, mode: v.mode, unmappedstatus: v.unmappedstatus } };
}

async function handleCallback(req, res) {
  const post = req.body && typeof req.body === 'object' ? req.body : {};
  const txnid = String(post.txnid || '').trim();
  let orderId = null, origin = null;
  try {
    const cfg = payu.config();
    if (!TXNID_RE.test(txnid)) {
      console.warn('[payu] callback without a valid txnid');
      return res.redirect(303, resultUrl(false));
    }
    const attempt = await store.findAttempt(txnid);
    if (!attempt) {
      console.warn('[payu] callback for unknown txnid', { txnid });
      return res.redirect(303, resultUrl(false));
    }
    orderId = attempt.order_id;
    origin = attempt.return_origin || null;
    const order = await store.getOrder(orderId);
    console.log('[payu] callback received', { order_id: orderId, txnid, route: req.path, status: String(post.status || '').slice(0, 20) });

    let outcome = null, info = {};
    const hashOk = payu.isValidResponse(post, cfg);
    const amountOk = money(post.amount) === money(order.amount) || money(post.net_amount_debit) === money(order.amount);
    const udfOk = !post.udf1 || String(post.udf1) === order.id;

    if (hashOk && amountOk && udfOk) {
      console.log('[payu] response hash verified', { order_id: orderId, txnid });
      outcome = payu.outcomeOf(post.status);
      info = { mihpayid: post.mihpayid, mode: post.mode, unmappedstatus: post.unmappedstatus, error: post.error_Message || post.field9 };
    } else {
      console.warn('[payu] callback not trusted; asking verify_payment', {
        order_id: orderId, txnid,
        reason: !hashOk ? 'hash mismatch or missing fields' : !amountOk ? 'amount mismatch' : 'udf1 mismatch'
      });
      try {
        ({ outcome, info } = await outcomeFromVerify(order, txnid, cfg));
      } catch (err) {
        // Verify unavailable: leave the order as it is.
        return res.redirect(303, resultUrl(order.status === 'paid', orderId, origin));
      }
    }

    // Already paid (a repeat callback, or another attempt won): never downgrade.
    if (order.status === 'paid' && outcome !== 'paid') return res.redirect(303, resultUrl(true, orderId, origin));

    const finalStatus = await settle(order, txnid, outcome, info);
    return res.redirect(303, resultUrl(finalStatus === 'paid', orderId, origin));
  } catch (err) {
    console.error('[payu] callback error', { order_id: orderId, txnid: TXNID_RE.test(txnid) ? txnid : undefined, reason: err && err.message });
    return res.redirect(303, resultUrl(false, orderId, origin));
  }
}

// A reload of the result URL arrives as GET: nothing to process.
function callbackGet(req, res) {
  res.redirect(303, resultUrl(false));
}

/* ---------------- verify ---------------- */
const verify = wrap(async (req, res) => {
  const cfg = payu.config();
  const user = await auth.requireUser(req);
  const orderId = String(req.params.order_id || '');
  if (!ORDER_ID_RE.test(orderId)) throw new HttpError(400, 'order_id: invalid');
  const order = await store.getOrder(orderId);
  if (!order || order.user_id !== user.id) throw new HttpError(404, 'order not found');
  if (!order.txnid || order.status === 'paid') {
    return res.json({ order_id: order.id, txnid: order.txnid, status: order.status });
  }
  const { outcome, info } = await outcomeFromVerify(order, order.txnid, cfg);
  const status = await settle(order, order.txnid, outcome, info);
  res.json({ order_id: order.id, txnid: order.txnid, status });
});

module.exports = { initiate, handleCallback, callbackGet, verify };
