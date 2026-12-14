/* ==================================================================
   FRONTEND CONFIG — where the payment backend and Supabase live.
   Put your deployed backend URL in apiBase (no trailing slash), e.g.
     apiBase: 'https://astranova-api.up.railway.app'
   On localhost it defaults to the backend running on port 4000.

   supabaseUrl / supabaseKey are the project URL and the PUBLISHABLE
   key (safe in the browser; Row Level Security protects the data).
   Never put the sb_secret_… key here.
   ================================================================== */
(function () {
  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  window.ASTRA_CONFIG = {
    apiBase: local ? 'http://localhost:4000' : 'https://lucky-vibrancy-production-d01a0fc2.up.railway.app',
    supabaseUrl: 'https://nasvvqpfdhkjzovettlv.supabase.co',
    supabaseKey: 'sb_publishable_y04IyRa4G5uK9K2YIdtqKg_b0X2knnD'
  };
})();
