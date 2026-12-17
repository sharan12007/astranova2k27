/* PayU surl / furl. PayU sends the customer's browser here with a form POST
   (application/x-www-form-urlencoded) from PayU's own page, so these routes:
   - are mounted BEFORE the CORS check in app.js (the Origin is PayU's),
   - need no sign-in and no CSRF token,
   - always answer with a redirect to the frontend, never JSON. */
const express = require('express');
const payu = require('../controllers/payu.controller');

const router = express.Router();
const form = express.urlencoded({ extended: false, limit: '64kb' });

router.post('/success', form, payu.handleCallback);
router.post('/failure', form, payu.handleCallback);
router.get('/success', payu.callbackGet);
router.get('/failure', payu.callbackGet);

module.exports = router;
