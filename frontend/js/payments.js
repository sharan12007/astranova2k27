/* ==================================================================
   ASTRANOVA PAYMENTS — Razorpay Standard Checkout (browser side)

   window.AstraPay.catalog()   → { live, currency, events:[{id,title,price,test}] }
                                 prices in paise, from GET /api/events
   window.AstraPay.pay(reg, h) → { ok:true, ref, orderId }        paid and verified by the server
                                 { ok:false, cancelled:true }      customer closed the checkout
                                 { ok:false, error:'…' }           could not start / failed
       reg = { id, name, email, phone, college, event_id }
       h.onFailed(description)   called when a payment attempt fails inside the checkout
                                 (the customer can retry there on the same order)

   No keys live here: the key id comes back from /api/create-order and the
   secret never leaves the backend. Set the backend address in js/config.js.
   ================================================================== */
(function () {
  'use strict';

  // Backend address comes from js/config.js (window.ASTRA_CONFIG.apiBase); '' means same site.
  const BASE = String((window.ASTRA_CONFIG && window.ASTRA_CONFIG.apiBase) || '').replace(/\/+$/, '');
  const API = BASE + '/api';
  const hasBackend = !!BASE || location.protocol === 'http:' || location.protocol === 'https:';
  const orders = new Map(); // reg.id + event → order, reused while unpaid so retries pay the same order

  async function call(path, opts = {}, timeoutMs = 15000) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const res = await fetch(API + path, {
        ...opts,
        headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
        signal: ctl.signal
      });
      let data = {};
      try { data = await res.json(); } catch (e) { /* non-JSON error page */ }
      return { ok: res.ok, status: res.status, data };
    } catch (err) {
      return { ok: false, status: 0, data: { error: err.name === 'AbortError' ? 'request timed out' : 'network error' } };
    } finally {
      clearTimeout(t);
    }
  }

  let catalogPromise = null;
  function catalog() {
    if (!catalogPromise) {
      catalogPromise = (hasBackend ? call('/events', { method: 'GET' }, 8000) : Promise.resolve({ ok: false }))
        .then(r => (r.ok && r.data && Array.isArray(r.data.events)
          ? { live: true, currency: r.data.currency || 'INR', events: r.data.events }
          : { live: false, currency: 'INR', events: [] }));
    }
    return catalogPromise;
  }

  // checkout.js is loaded by a <script> tag in index.html; wait for it rather than bundling it.
  function checkoutReady(timeoutMs = 10000) {
    if (window.Razorpay) return Promise.resolve(true);
    return new Promise(resolve => {
      const start = Date.now();
      const id = setInterval(() => {
        if (window.Razorpay || Date.now() - start > timeoutMs) { clearInterval(id); resolve(!!window.Razorpay); }
      }, 100);
    });
  }

  async function pay(reg, hooks = {}) {
    if (!hasBackend) return { ok: false, error: 'PAYMENTS NEED THE LIVE SITE' };
    if (!(await checkoutReady())) return { ok: false, error: 'CHECKOUT COULD NOT LOAD. CHECK YOUR CONNECTION' };

    const key = reg.id + '|' + reg.event_id;
    let order = orders.get(key);
    if (!order) {
      const r = await call('/create-order', {
        method: 'POST',
        body: JSON.stringify({
          event_id: reg.event_id,
          reg: { id: reg.id, name: reg.name, email: reg.email, phone: reg.phone, college: reg.college }
        })
      });
      if (!r.ok || !r.data.order_id) {
        return { ok: false, error: (r.data && r.data.error ? String(r.data.error) : 'COULD NOT START PAYMENT').toUpperCase() };
      }
      order = r.data;
      orders.set(key, order);
    }

    return new Promise(resolve => {
      let settled = false, lastError = '';
      const done = v => { if (!settled) { settled = true; resolve(v); } };

      const rzp = new window.Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Astranova 2K27',
        description: (order.event && order.event.title) || 'Registration',
        // Razorpay wants the country code; a bare 10-digit Indian number gets +91
        prefill: { name: reg.name, email: reg.email, contact: /^\d{10}$/.test(reg.phone) ? '+91' + reg.phone : reg.phone },
        notes: { order_id: reg.id },
        theme: { color: '#4ef0b4' },
        handler: async resp => {
          // Success only counts once the server has checked the signature.
          const v = await call('/verify-payment', {
            method: 'POST',
            body: JSON.stringify({
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_signature: resp.razorpay_signature
            })
          });
          if (v.ok && v.data && v.data.ok) {
            orders.delete(key);
            done({ ok: true, ref: resp.razorpay_payment_id, orderId: resp.razorpay_order_id });
          } else {
            done({ ok: false, error: 'PAYMENT RECEIVED BUT NOT VERIFIED. KEEP YOUR PAYMENT ID ' + resp.razorpay_payment_id });
          }
        },
        modal: {
          // Closing the checkout is a cancel, not an error.
          ondismiss: () => done({ ok: false, cancelled: true, error: lastError })
        }
      });

      rzp.on('payment.failed', resp => {
        lastError = (resp && resp.error && resp.error.description) || 'Payment failed';
        hooks.onFailed && hooks.onFailed(lastError);
      });

      rzp.open();
    });
  }

  window.AstraPay = { catalog, pay, hasBackend };
})();
