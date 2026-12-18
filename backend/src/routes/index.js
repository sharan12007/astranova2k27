/* All API routes, mounted under /api by app.js.
   (PayU's surl/furl live in routes/payu-callbacks.js, mounted before CORS.) */
const express = require('express');
const passes = require('../controllers/passes.controller');
const payu = require('../controllers/payu.controller');
const teams = require('../controllers/teams.controller');
const staff = require('../controllers/staff.controller');
const admin = require('../controllers/admin.controller');

const router = express.Router();

router.get('/health', (req, res) => res.json({ ok: true }));

// Passes and payment (PayU)
router.get('/passes', passes.list);
router.post('/orders', passes.createOrder);
router.get('/orders/:order_id', passes.orderStatus);
router.get('/me/orders', passes.myOrders);
router.post('/payu/initiate', payu.initiate);
router.get('/payu/verify/:order_id', payu.verify);

// Teams: one team QR; captain invites up to 3; planner per event
router.get('/me/teams', teams.myTeams);
router.get('/me/invites', teams.myInvites);
router.get('/teams/:team_id', teams.view);
router.patch('/teams/:team_id', teams.rename);
router.post('/teams/:team_id/invite', teams.invite);
router.post('/teams/:team_id/remove', teams.remove);
router.post('/teams/:team_id/accept', teams.accept);
router.post('/teams/:team_id/decline', teams.decline);
router.put('/teams/:team_id/plan', teams.plan);

// Event-day staff: scanner and results
router.get('/staff/me', staff.me);
router.get('/staff/search', staff.search);
router.post('/scan/lookup', staff.lookup);
router.post('/scan/gate', staff.gate);
router.post('/scan/event', staff.event);
router.post('/scan/create-entry', staff.createEntry);
router.post('/scan/undo-event', staff.undoEvent);
router.post('/scan/undo-gate', staff.undoGate);
router.get('/results/:event_id/:round_no', staff.results);
router.post('/results/:event_id/:round_no', staff.setResult);
router.post('/results/:event_id/:round_no/publish', staff.publish);

// Admin
router.get('/admin/overview', admin.overview);
router.get('/admin/staff', admin.listStaff);
router.post('/admin/staff', admin.saveStaff);
router.delete('/admin/staff/:email', admin.deleteStaff);
router.get('/admin/teams', admin.teamList);
router.get('/admin/export.csv', admin.exportCsv);
router.get('/admin/hackathon', admin.hackathonView);
router.post('/admin/hackathon', admin.hackathonAct);

module.exports = router;
