/* ==================================================================
   Everything that talks to PayU (Hosted Checkout) lives here.
   - requestHash   : SHA-512 of the payment request (server side only)
   - isValidResponse: checks the hash PayU posts back to surl/furl
   - verifyPayment : PayU Verify Payment API (command=verify_payment)
   The salt never leaves this file: it is never logged or returned.

   Formulas (PayU docs, docs.payu.in):
     request : sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||salt)
     response: sha512(salt|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
               additional_charges, if posted, goes in front of the salt;
               splitInfo, if posted, goes right after status.
     verify  : sha512(key|command|var1|salt)
   ================================================================== */
const crypto = require('crypto');
const env = require('../config/env');
const { HttpError, ConfigError } = require('../utils/errors');
const { withRetry } = require('../utils/retry');
const { fetchWithTimeout } = require('../utils/http');

const URLS = {
  test: {
    pay: 'https://test.payu.in/_payment',
    verify: 'https://test.payu.in/merchant/postservice.php?form=2'
  },
  production: {
    pay: 'https://secure.payu.in/_payment',
    verify: 'https://info.payu.in/merchant/postservice.php?form=2'
  }
};

const sha512 = s => crypto.createHash('sha512').update(s, 'utf8').digest('hex');

// Fails fast (500 "payment provider misconfigured") if any variable is missing. Logs names only.
function config() {
  const problems = env.payuProblems();
  if (problems.length) {
    console.error(`[payu] configuration problem: ${problems.join(', ')}`);
    throw new ConfigError();
  }
  const mode = env.payuEnv();
  return {
    mode,
    key: env.payuKey(),
    salt: env.payuSalt(),
    payUrl: URLS[mode].pay,
    verifyUrl: env.payuVerifyUrl() || URLS[mode].verify,
    surl: env.appBaseUrl() + '/api/payu/success',
    furl: env.appBaseUrl() + '/api/payu/failure'
  };
}

// p must hold the SAME strings that are sent in the form.
function requestHash(p, salt) {
  const parts = [
    p.key, p.txnid, p.amount, p.productinfo, p.firstname, p.email,
    p.udf1 || '', p.udf2 || '', p.udf3 || '', p.udf4 || '', p.udf5 || '',
    '', '', '', '', '', // five reserved empty fields
    salt
  ];
  return sha512(parts.join('|')).toLowerCase();
}

const uniq = list => [...new Set(list)];

// All the strings PayU may have hashed for this callback (documented form first,
// then the variants Web Checkout Pro is known to use). Built from POST values + env key.
function responseHashInputs(post, envKey, salt) {
  const g = k => (post[k] == null ? '' : String(post[k]));
  const keys = uniq([envKey, g('key')].filter(Boolean));
  const statuses = uniq([g('status'), g('unmappedstatus')].filter(Boolean));
  const fullName = [g('firstname'), g('lastname')].filter(Boolean);
  const names = uniq([g('firstname'), fullName.join(''), fullName.join(' ')]);
  const amounts = uniq([g('amount'), g('net_amount_debit')].filter(Boolean));
  const udfSets = uniq([
    [g('udf5'), g('udf4'), g('udf3'), g('udf2'), g('udf1')].join('|'),
    ['', '', '', '', ''].join('|') // "without UDFs" form
  ]);
  const addl = g('additional_charges');
  const split = g('splitInfo');
  const out = [];
  for (const key of keys)
    for (const status of statuses)
      for (const name of names)
        for (const amount of amounts)
          for (const udfs of udfSets)
            for (const empties of [5, 6]) {
              const gap = new Array(empties).fill('');
              const tail = [udfs, g('email'), name, g('productinfo'), amount, g('txnid'), key];
              const plain = [salt, status, ...gap, ...tail].join('|');
              out.push(plain);
              if (addl) out.push(addl + '|' + plain);
              if (split) {
                const withSplit = [salt, status, split, ...gap, ...tail].join('|');
                out.push(withSplit);
                if (addl) out.push(addl + '|' + withSplit);
              }
            }
  return uniq(out);
}

// PayU's hash is plain hex, or JSON {"v1":"…","v2":"…"} on some accounts.
function postedHashes(raw) {
  const s = String(raw || '').trim();
  if (s.startsWith('{')) {
    try {
      const o = JSON.parse(s);
      return [o.v1, o.v2].filter(v => typeof v === 'string' && v).map(v => v.toLowerCase());
    } catch (e) { return []; }
  }
  return s ? [s.toLowerCase()] : [];
}

function sameHex(a, b) {
  const x = Buffer.from(a, 'utf8'), y = Buffer.from(b, 'utf8');
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function isValidResponse(post, cfg) {
  const posted = postedHashes(post && post.hash);
  if (!posted.length || !post.status || !post.txnid) return false;
  for (const input of responseHashInputs(post, cfg.key, cfg.salt)) {
    const h = sha512(input);
    if (posted.some(p => sameHex(h, p))) return true;
  }
  return false;
}

// PayU Verify Payment API. Returns { found, status, amount, mihpayid, mode, unmappedstatus }.
async function verifyPayment(txnid, cfg) {
  const command = 'verify_payment';
  const body = new URLSearchParams({
    key: cfg.key,
    command,
    var1: txnid,
    hash: sha512([cfg.key, command, txnid, cfg.salt].join('|'))
  });
  const data = await withRetry(async () => {
    let res;
    try {
      res = await fetchWithTimeout(cfg.verifyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: body.toString()
      }, 10000);
    } catch (err) {
      throw Object.assign(new Error('verify_payment network error'), { network: true });
    }
    if (!res.ok) throw Object.assign(new Error(`verify_payment HTTP ${res.status}`), { statusCode: res.status });
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) {
      throw Object.assign(new Error('verify_payment returned non-JSON'), { statusCode: 502 });
    }
  }).catch(err => {
    console.error('[payu] verify_payment failed', { txnid, reason: err.message });
    if (err.statusCode && err.statusCode < 500 && err.statusCode !== 502) throw new HttpError(502, 'payment provider rejected the status check');
    throw new HttpError(503, 'payment provider unavailable, please try again');
  });

  const details = data && data.transaction_details && data.transaction_details[txnid];
  if (!details || typeof details !== 'object') {
    console.error('[payu] verify_payment: response had no transaction_details for this txnid', { txnid, apiStatus: data && data.status });
    throw new HttpError(502, 'unexpected response from payment provider');
  }
  const status = String(details.status || '').trim().toLowerCase();
  return {
    found: status !== 'not found' && String(details.mihpayid || '').toLowerCase() !== 'not found',
    status, // success | failure | pending | not found | …
    amount: details.amt || details.transaction_amount || '',
    mihpayid: details.mihpayid && String(details.mihpayid).toLowerCase() !== 'not found' ? String(details.mihpayid) : null,
    mode: details.mode ? String(details.mode) : null,
    unmappedstatus: details.unmappedstatus ? String(details.unmappedstatus) : null
  };
}

// PayU status → our order outcome.
function outcomeOf(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'success') return 'paid';
  if (s === 'failure' || s === 'failed') return 'failed';
  return 'pending';
}

module.exports = { config, requestHash, isValidResponse, verifyPayment, outcomeOf };
