/* ==================================================================
   ASTRANOVA AUTH — Google sign-in through Supabase (browser side)

   Needs, loaded before it: js/vendor/supabase-*.js and js/config.js.

   window.AstraAuth.ready        true when Supabase is configured
   window.AstraAuth.client       the Supabase client (or null)
   window.AstraAuth.signIn()     sends the visitor to Google, back to profile.html
   window.AstraAuth.signOut()
   window.AstraAuth.getUser()    → the signed-in user, or null

   Any link with data-auth-link reads SIGN IN or PROFILE to match.
   ================================================================== */
(function () {
  'use strict';

  var cfg = window.ASTRA_CONFIG || {};
  var client = null;
  if (window.supabase && cfg.supabaseUrl && cfg.supabaseKey) {
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }

  // Where Google sends the visitor back to: profile.html next to the current page.
  function profileUrl() {
    var u = new URL('profile.html', location.href);
    u.search = ''; u.hash = '';
    return u.href;
  }

  async function signIn() {
    if (!client) throw new Error('SIGN-IN IS NOT SET UP');
    var r = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: profileUrl(), queryParams: { prompt: 'select_account' } }
    });
    if (r.error) throw r.error;
  }

  async function signOut() {
    if (client) await client.auth.signOut();
  }

  async function getUser() {
    if (!client) return null;
    var r = await client.auth.getSession();
    return r.data && r.data.session ? r.data.session.user : null;
  }

  function updateLinks(user) {
    document.querySelectorAll('[data-auth-link]').forEach(function (a) {
      a.textContent = user ? 'PROFILE' : 'SIGN IN';
    });
  }

  if (client) {
    client.auth.onAuthStateChange(function (event, session) {
      updateLinks(session && session.user);
    });
  }

  window.AstraAuth = { ready: !!client, client: client, signIn: signIn, signOut: signOut, getUser: getUser };
})();
