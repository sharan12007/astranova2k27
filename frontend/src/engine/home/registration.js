/**
 * REGISTER → the passes page (Google sign-in, profile, then PayU checkout through the backend).
 * Every [data-reg] button opens /passes.html; the matching pass is highlighted:
 * tech events → Tech Pass, non-tech → Non-Tech Pass, Hackathon → Hackathon Pass.
 * (Payment, teams and tickets live on passes.html / team.html, not in this page.)
 */
import { EVENTS } from '@/content/events';

const PASS_OF = { tech: 'tech', non: 'non-tech', hack: 'hackathon' };
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function passFor(name){
  if (!name) return '';
  const e = EVENTS.find(x => x.t === name || x.id === name || x.id === slug(name));
  return e ? (PASS_OF[e.c] || '') : '';
}

/** @param {import('./types').HomeContext} ctx */
export function initRegistration(ctx) {
  const { Cat } = ctx;
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-reg]');
    if (!t) return;
    e.preventDefault();
    const pass = passFor(t.dataset.reg || '');
    Cat.log(`OFF TO THE PASS DESK${pass ? ' · ' + pass.toUpperCase() : ''}`, {type:'nav', bubble:'GET YOUR PASS!'});
    location.href = '/passes.html' + (pass ? '?pass=' + encodeURIComponent(pass) : '');
  });
}
