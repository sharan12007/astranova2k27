/* ==================================================================
   FRONTEND CONFIG — where the payment backend lives.
   Put your deployed backend URL in apiBase (no trailing slash), e.g.
     apiBase: 'https://astranova-api.vercel.app'
   On localhost it defaults to the backend running on port 4000.
   ================================================================== */
(function () {
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  window.ASTRA_CONFIG = {
    apiBase: local ? 'http://localhost:4000' : 'https://YOUR-BACKEND-URL.vercel.app'
  };
})();
