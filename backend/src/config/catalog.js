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
  // ids must match EVENTS in frontend/index.html
  { id: 'all-access',              title: 'ALL-ACCESS PASS',         price: 49900 },
  { id: 'hackathon',               title: 'HACKATHON',               price: 49900 },
  { id: 'paper-presentation',      title: 'PAPER PRESENTATION',      price: 49900 },
  { id: 'competitive-programming', title: 'COMPETITIVE PROGRAMMING', price: 49900 },
  { id: 'craziest-website-wins',   title: 'CRAZIEST WEBSITE WINS',   price: 49900 },
  { id: 'imposter-the-code',       title: 'IMPOSTER: THE CODE',      price: 49900 },
  { id: 'syntax-speedway',         title: 'SYNTAX SPEEDWAY',         price: 49900 },
  { id: 'bomb-diffuse',            title: 'BOMB DIFFUSE',            price: 49900 },
  { id: 'workshop',                title: 'WORKSHOP',                price: 49900 },
  { id: 'capture-the-flag',        title: 'CAPTURE THE FLAG',        price: 49900 },
  { id: 'comic-codex',             title: 'COMIC CODEX',             price: 49900 },
  // non-technical events
  { id: 'predators-pursuit',       title: 'PREDATOR’S PURSUIT',      price: 49900 },
  { id: 'rubber-band-mission',     title: 'THE RUBBER BAND MISSION', price: 49900 },
  { id: 'brain-glitch',            title: 'BRAIN GLITCH',            price: 49900 },
  { id: 'escape-room',             title: 'ESCAPE ROOM',             price: 49900 },
  { id: 'treasure-hunt',           title: 'TREASURE HUNT',           price: 49900 },
  { id: 'free-fire',               title: 'FREE FIRE · ROOM MATCH',  price: 49900 },
  { id: 'bgmi',                    title: 'BGMI · ROOM MATCH',       price: 49900 },
  { id: 'carrom-challenge',        title: 'CARROM CHALLENGE',        price: 49900 },
  { id: 'guess-the-object',        title: 'GUESS THE OBJECT',        price: 49900 },
  { id: 'turf-football',           title: 'TURF FOOTBALL',           price: 49900 },
  { id: 'test-event',              title: 'TEST EVENT',              price: 100, test: true }
];

function listEvents() {
  return EVENTS.filter(e => !e.test || TEST_EVENT_ENABLED);
}

function findEvent(id) {
  return listEvents().find(e => e.id === id) || null;
}

module.exports = { CURRENCY, listEvents, findEvent };
