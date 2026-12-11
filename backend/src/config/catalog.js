/* ==================================================================
   EVENT CATALOG — the single source of truth for what can be bought.
   The MISSION menu in the registration form is built from this list
   (via GET /api/events), and POST /api/create-order takes the amount from
   here, never from the browser.

   price is in paise (₹1 = 100 paise). Razorpay's minimum is 100 (₹1).
   ================================================================== */

// Turn this off before launch to remove the ₹1 test event everywhere.
const TEST_EVENT_ENABLED = true;

const CURRENCY = 'INR';

const EVENTS = [
  { id: 'all-access',      title: 'ALL-ACCESS PASS', price: 49900 },
  { id: 'code-quest',      title: 'CODE QUEST',      price: 49900 },
  { id: 'hack-orbit',      title: 'HACK ORBIT',      price: 49900 },
  { id: 'circuit-nova',    title: 'CIRCUIT NOVA',    price: 49900 },
  { id: 'paper-nebula',    title: 'PAPER NEBULA',    price: 49900 },
  { id: 'robo-rumble',     title: 'ROBO RUMBLE',     price: 49900 },
  { id: 'quizar',          title: 'QUIZAR',          price: 49900 },
  { id: 'pixel-arena',     title: 'PIXEL ARENA',     price: 49900 },
  { id: 'lost-in-space',   title: 'LOST IN SPACE',   price: 49900 },
  { id: 'design-dash',     title: 'DESIGN DASH',     price: 49900 },
  { id: 'gen-ai-agents',   title: 'GEN AI AGENTS',   price: 49900 },
  { id: 'cloud-launchpad', title: 'CLOUD LAUNCHPAD', price: 49900 },
  { id: 'drone-dynamics',  title: 'DRONE DYNAMICS',  price: 49900 },
  { id: 'test-event',      title: 'TEST EVENT',      price: 100, test: true }
];

function listEvents() {
  return EVENTS.filter(e => !e.test || TEST_EVENT_ENABLED);
}

function findEvent(id) {
  return listEvents().find(e => e.id === id) || null;
}

module.exports = { CURRENCY, listEvents, findEvent };
