import { EVENTS, LABEL, type AstraEvent } from '@/content/events';
import { PixelIcon } from './PixelIcon';

const lvl = (n: number) => 'LV.' + String(n + 1).padStart(2, '0');

function EventCard({ e, n }: { e: AstraEvent; n: number }) {
  return (
    <article className="card" data-fx="deal" data-c={e.c} data-evd={e.id} style={{ '--r': `${n % 2 ? 6 : -6}deg` }}>
      <div className="aura" />
      <div className="halo" />
      <div className="sheen" />
      <div className="card-top">
        <span className="lvl">{lvl(n)}</span>
        <span className={`chip ${e.c}`}>{LABEL[e.c]}</span>
      </div>
      <PixelIcon name={e.i} />
      <h3>{e.t}</h3>
      <p>{e.d}</p>
      <div className="card-foot">
        <span>{e.foot || e.team || e.format}</span>
        <a href="#" data-evd={e.id} aria-label={`Enter ${e.t}: full details`}>
          ENTER ▶
        </a>
      </div>
    </article>
  );
}

const TABS = [
  ['all', 'ALL'],
  ['tech', 'TECH'],
  ['non', 'NON-TECH'],
  ['ws', 'WORKSHOPS'],
  ['hack', 'HACKATHON'],
] as const;

/** Level select: every event as a card, with filter tabs. */
export function Events() {
  return (
    <section className="sec" id="events">
      <div className="wrap">
        <div className="ev-head">
          <div>
            <div className="kicker">LEVEL SELECT</div>
            <h2 className="h2" data-fx="words">
              Choose your <em>mission</em>
            </h2>
          </div>
          <div className="tabs" role="tablist" aria-label="Filter events" data-fx="pop">
            {TABS.map(([f, label], i) => (
              <button className="tab" role="tab" aria-selected={i === 0} data-f={f} key={f}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <p className="lead ev-intro">
          Astranova 2K27 is a two‑day national level technical symposium at Coimbatore Institute of Technology (CIT),
          Coimbatore, on 8–9 January 2027, open to UG and PG students from all disciplines. Missions include the
          Hackathon, Paper Presentation, Competitive Programming, Capture The Flag, Syntax Speedway, Imposter: Code,
          Bomb Diffuse, Comic Code, Craziest Website Wins and a hands‑on Workshop, plus non‑technical games: Anime Quiz,
          Carrom, Sync And Conquer, IPL Auction, Escape Room, Guess The Object and Blindfold Maze.
        </p>
        <div className="grid" id="evGrid">
          {EVENTS.map((e, n) => (
            <EventCard e={e} n={n} key={e.id} />
          ))}
        </div>
        <p className="ev-empty" id="evEmpty" hidden>
          NON-TECHNICAL EVENTS AND GOLDEN BYTE · DETAILS COMING SOON
        </p>
      </div>
    </section>
  );
}
