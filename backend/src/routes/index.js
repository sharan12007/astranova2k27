/* All API routes, mounted under /api by app.js.
   (PayU's surl/furl live in routes/payu-callbacks.js, mounted before CORS.) */
const express = require('express');
const passes = require('../controllers/passes.controller');
const payu = require('../controllers/payu.controller');
const scan = require('../controllers/scan.controller');
const teams = require('../controllers/teams.controller');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));

// PayU passes + tickets
router.get('/passes', passes.list);
router.post('/orders', passes.createOrder);
router.get('/me/orders', passes.myOrders);
router.get('/me/tickets', passes.myTickets);
router.get('/tickets/:order_id', passes.ticket);
router.post('/payu/initiate', payu.initiate);
router.get('/payu/verify/:order_id', payu.verify);

// Teams: captain adds up to 3 friends; they accept in the app
router.get('/me/invites', teams.myInvites);
router.post('/teams/:order_id/invite', teams.invite);
router.post('/teams/:order_id/remove', teams.remove);
router.post('/teams/:order_id/accept', teams.accept);
router.post('/teams/:order_id/decline', teams.decline);

// Scanner (prepared, needs SCANNER_KEY)
router.get('/scan/:code', scan.lookup);

module.exports = router;
