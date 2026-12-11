/* Input validation for the payment routes. Each returns { value } or { error } (field-specific message). */
const { findEvent } = require('../config/catalog');

const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

function validateCreateOrder(body) {
  const b = body && typeof body === 'object' ? body : {};
  const reg = b.reg && typeof b.reg === 'object' ? b.reg : {};
  const event = findEvent(clean(b.event_id, 40));
  if (!event) return { error: 'event_id: unknown event' };
  const id = clean(reg.id, 40);
  if (!/^AN27-[A-Z0-9]{4,12}$/.test(id)) return { error: 'reg.id: invalid registration id' };
  const name = clean(reg.name, 60);
  if (!name) return { error: 'reg.name: required' };
  const email = clean(reg.email, 100);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'reg.email: invalid email' };
  const phone = clean(reg.phone, 20).replace(/[^\d+]/g, '');
  if (!/^\+?\d{10,13}$/.test(phone)) return { error: 'reg.phone: invalid phone number' };
  const college = clean(reg.college, 90);
  if (!college) return { error: 'reg.college: required' };
  return { value: { event, reg: { id, name, email, phone, college } } };
}

function validateVerify(body) {
  const b = body && typeof body === 'object' ? body : {};
  const pick = k => (typeof b[k] === 'string' ? b[k].trim() : '');
  const paymentId = pick('razorpay_payment_id'), orderId = pick('razorpay_order_id'), signature = pick('razorpay_signature');
  if (!paymentId) return { error: 'razorpay_payment_id: required' };
  if (!orderId) return { error: 'razorpay_order_id: required' };
  if (!signature) return { error: 'razorpay_signature: required' };
  return { value: { paymentId, orderId, signature } };
}

function validateOrderId(id) {
  const orderId = String(id || '');
  return /^order_[A-Za-z0-9]{6,40}$/.test(orderId) ? { value: orderId } : { error: 'order_id: invalid' };
}

module.exports = { validateCreateOrder, validateVerify, validateOrderId };
