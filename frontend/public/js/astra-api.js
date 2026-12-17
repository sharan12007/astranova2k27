/* ==================================================================
   ASTRANOVA API — calls to the backend for passes, PayU and tickets.
   Needs, loaded before it: js/config.js and js/auth.js.

   AstraApi.call(path, { method, body, auth })  → { ok, status, data }
       path like '/api/passes'; sends the Google sign-in token when auth is true (default)
   AstraApi.payWithPayU(action, params)
       builds a hidden <form method="POST"> to PayU and submits it (a real page redirect)

   No PayU key or salt lives here: the backend returns the form fields,
   already signed with the hash.
   ================================================================== */
(function () {
  'use strict';

  var BASE = String((window.ASTRA_CONFIG && window.ASTRA_CONFIG.apiBase) || '').replace(/\/+$/, '');

  async function token() {
    var c = window.AstraAuth && window.AstraAuth.client;
    if (!c) return null;
    var r = await c.auth.getSession();
    return r.data && r.data.session ? r.data.session.access_token : null;
  }

  async function call(path, opts) {
    opts = opts || {};
    var headers = { 'Content-Type': 'application/json' };
    if (opts.auth !== false) {
      var t = await token();
      if (!t) return { ok: false, status: 401, data: { error: 'please sign in first' } };
      headers.Authorization = 'Bearer ' + t;
    }
    var ctl = new AbortController();
    var timer = setTimeout(function () { ctl.abort(); }, opts.timeoutMs || 20000);
    try {
      var res = await fetch(BASE + path, {
        method: opts.method || 'GET',
        headers: headers,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: ctl.signal
      });
      var data = {};
      try { data = await res.json(); } catch (e) { /* not JSON */ }
      return { ok: res.ok, status: res.status, data: data };
    } catch (err) {
      return { ok: false, status: 0, data: { error: err.name === 'AbortError' ? 'request timed out' : 'network error' } };
    } finally {
      clearTimeout(timer);
    }
  }

  function payWithPayU(action, params) {
    var f = document.createElement('form');
    f.method = 'POST';
    f.action = action;
    f.style.display = 'none';
    Object.keys(params).forEach(function (k) {
      var i = document.createElement('input');
      i.type = 'hidden'; i.name = k; i.value = params[k] == null ? '' : String(params[k]);
      f.appendChild(i);
    });
    document.body.appendChild(f);
    f.submit();
  }

  window.AstraApi = { call: call, payWithPayU: payWithPayU };
})();
