/* All API routes, mounted under /api by app.js.
   (PayU's surl/furl live in routes/payu-callbacks.js, mounted before CORS.) */
const express = require('express');
const passes = require('../controllers/passes.controller');
const payu = require('../controllers/payu.controller');
const scan = require('../controllers/scan.controller');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));

// PayU passes + tickets
router.get('/passes', passes.list);
router.post('/orders', passes.createOrder);
router.get('/me/orders', passes.myOrders);
router.get('/tickets/:order_id', passes.ticket);
router.post('/payu/initiate', payu.initiate);
router.get('/payu/verify/:order_id', payu.verify);

// Scanner (prepared, needs SCANNER_KEY)
router.get('/scan/:code', scan.lookup);

module.exports = router;
