/* All API routes, mounted under /api by app.js. */
const express = require('express');
const events = require('../controllers/events.controller');
const payments = require('../controllers/payments.controller');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));
router.get('/events', events.list);
router.post('/create-order', payments.createOrder);
router.post('/verify-payment', payments.verify);
router.get('/order-status/:order_id', payments.status);

module.exports = router;
