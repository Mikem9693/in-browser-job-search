// analytics.js: what the outcomes so far say.
// computeAnalytics is pure (data in, numbers out) so it can be tested;
// renderAnalytics draws the numbers with plain HTML and CSS bars.

import { el } from './dom.js';
import { STAGES, ENDINGS, FINISHED, reached } from './stages.js';

export const BANDS = [
  { label: 'Under 55', min: 0, max: 54 },
  { label: '55 to 64', min: 55, max: 64 },
  { label: '65 to 74', min: 65, max: 74 },
  { label: '75 to 84', min: 75, max: 84 },
  { label: '85 and over', min: 85, max: 100 },
];

// Below this many applications, a band's rate is mostly luck.
export const MIN_SAMPLE = 5;

// An application reached interview if it got to Interviewing or beyond,
// including ones rejected or withdrawn after that.
const reachedInterview = (app) => reached(app, 'Interviewing');

const percent = (part, whole) => (whole ? Math.round((part / whole) * 100) : 0);

export function computeAnalytics(applications) {
  // Everything that was sent: Drafts, and Drafts withdrawn before sending,
  // never reached Applied.
  const applied = applications.filter((app) => reached(app, 'Applied'));
  const count = (test) => applied.filter(test).length;

  const totals = {
    applied: applied.length,
    inProgress: count((app) => !FINISHED.includes(app.status)),
    interviews: count(reachedInterview),
    offers: count((app) => reached(app, 'Offer')),
  };

  // How many got at least as far as each stage.
  const funnel = STAGES.slice(1)
    .map((stage) => ({ label: stage, count: count((app) => reached(app, stage)) }))
    .map((step) => ({ ...step, percent: percent(step.count, totals.applied) }));

  // Where applications ended, for example "Rejected at Assessment".
  const endings = ENDINGS.flatMap((ending) => STAGES.map((stage) => {
    const ended = applications.filter((app) => app.status === ending && app.endStage === stage);
    return {
      label: `${ending} at ${stage}`,
      count: ended.length,
      noReply: ended.filter((app) => app.noReply).length,
    };
  })).filter((row) => row.count > 0);

  const bands = BANDS.map((band) => {
    const inBand = applied.filter((app) => app.score !== null && app.score >= band.min && app.score <= band.max);
    const interviews = inBand.filter(reachedInterview).length;
    return {
      label: band.label,
      count: inBand.length,
      interviews,
      rate: percent(interviews, inBand.length),
      tooFew: inBand.length < MIN_SAMPLE,
    };
  });

  // The band to highlight: the best interview rate among bands with enough
  // applications to judge. None if no band can be judged or all are at 0%.
  const best = Math.max(0, ...bands.filter((b) => !b.tooFew).map((b) => b.rate));
  const leadIndex = best > 0 ? bands.findIndex((b) => !b.tooFew && b.rate === best) : -1;
  bands.forEach((band, i) => { band.lead = i === leadIndex; });

  return { totals, funnel, bands, endings };
}

// ----- Drawing -----

// A labelled bar. The bar itself is decoration: the numbers are in the text,
// so screen readers get the same information.
function bar(label, valueText, widthPercent, lead = false) {
  const fill = el('span', { className: `bar-fill${lead ? ' lead' : ''}` });
  // Set through .style, not a style="" attribute: the Content Security
  // Policy (milestone 6) blocks style attributes but allows this.
  fill.style.width = `${widthPercent}%`;
  return el('div', { className: 'bar-row' },
    el('span', { className: 'bar-label', text: label }),
    el('span', { className: 'bar-track', 'aria-hidden': 'true' }, fill),
    el('span', { className: 'bar-value', text: valueText }));
}

function stat(label, value, lead = false) {
  return el('div', { className: `stat${lead ? ' lead' : ''}` },
    el('span', { className: 'stat-value', text: String(value) }),
    el('span', { className: 'stat-label', text: label }));
}

export function renderAnalytics(container, applications) {
  const { totals, funnel, bands, endings } = computeAnalytics(applications);
  if (!totals.applied) {
    container.replaceChildren();
    return;
  }
  container.replaceChildren(el('section', { className: 'analytics', 'aria-labelledby': 'analytics-heading' },
    el('h2', { id: 'analytics-heading', text: 'How it is going' }),
    el('div', { className: 'stats' },
      stat('Applied', totals.applied, true),
      stat('In progress', totals.inProgress),
      stat('Interviews', totals.interviews),
      stat('Offers', totals.offers)),
    el('div', { className: 'analytics-columns' },
      el('div', {},
        el('h3', { text: 'From application to acceptance' }),
        el('p', { className: 'hint', text: 'Each stage counts every application that got at least that far.' }),
        ...funnel.map((step) => bar(step.label, `${step.count} (${step.percent}%)`, step.percent)),
        endings.length ? el('h3', { text: 'Where applications ended' }) : null,
        endings.length ? el('ul', { className: 'endings' }, ...endings.map((row) => el('li', {},
          el('span', { text: row.label }),
          el('span', { className: 'ending-count', text: row.noReply ? `${row.count} (${row.noReply} no reply)` : String(row.count) })))) : null),
      el('div', {},
        el('h3', { text: 'Interview rate by score' }),
        el('p', { className: 'hint', text: `Shows whether higher scores lead to more interviews. Bands with fewer than ${MIN_SAMPLE} applications are too few to judge.` }),
        ...bands.map((band) => bar(
          band.label,
          band.tooFew
            ? `${band.count} applied: too few to judge`
            : `${band.rate}% of ${band.count}`,
          band.tooFew ? 0 : band.rate,
          band.lead,
        )))),
    el('p', { className: 'hint', text: 'Interviews count every application that reached Interviewing, including any rejected or withdrawn after that.' })));
}
