/* GET /api/events — the event menu and prices (public, no secrets). */
const { CURRENCY, listEvents } = require('../config/catalog');

function list(req, res) {
  res.set('Cache-Control', 'public, max-age=60');
  res.json({
    currency: CURRENCY,
    events: listEvents().map(e => ({ id: e.id, title: e.title, price: e.price, test: !!e.test }))
  });
}

module.exports = { list };
