// status-rules.js: the rules that change application statuses.
// Pure functions: they take data in and return new data out. They never
// read storage, the page or the clock, so tests can feed them any date.
//
// Dates: appliedAt and "today" are plain calendar dates ("2026-12-04"),
// not date-times. Counting whole calendar days avoids time-zone and
// clock-change surprises (a day with a clock change is 23 or 25 hours).

import { ENDINGS, nextStage } from './stages.js';

// Today's date in the user's own time zone, as "YYYY-MM-DD".
export function localIsoDate(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Whole days from one "YYYY-MM-DD" date to another. Uses UTC on purpose:
// both dates are treated as midnight UTC, so every day is exactly 24 hours.
export function daysBetween(fromIso, toIso) {
  const toUtc = (iso) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(toIso) - toUtc(fromIso)) / 86400000);
}

function isIsoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

// The automatic rule: an application still at Applied with no reply for
// closeAfterDays or more is Rejected at Applied, marked as no reply.
// Only records the app moved to Applied are changed: if the user set
// Applied by hand (for example to undo the rule), it is left alone.
// Returns only the records that change, as new objects.
export function applyStatusRules(applications, today, closeAfterDays) {
  return applications
    .filter((app) => app.status === 'Applied'
      && app.statusSetBy === 'app'
      && isIsoDate(app.appliedAt)
      && daysBetween(app.appliedAt, today) >= closeAfterDays)
    .map((app) => ({ ...app, status: 'Rejected', endStage: 'Applied', noReply: true }));
}

// "Next stage". From Draft it marks the application as applied today and
// leaves it under the no-reply rule; later stages are the user's news.
export function advance(app, today) {
  const next = nextStage(app.status);
  if (!next) return app;
  if (app.status === 'Draft') {
    return { ...app, status: 'Applied', appliedAt: app.appliedAt || today, statusSetBy: 'app' };
  }
  return { ...app, status: next, statusSetBy: 'user' };
}

// The stage an application is at now, for recording where it ended.
// A Draft with an applied date (added manually) counts as Applied.
function currentStage(app) {
  if (ENDINGS.includes(app.status)) return app.endStage || 'Draft';
  if (app.status === 'Draft' && app.appliedAt) return 'Applied';
  return app.status;
}

// A status chosen by the user, from a button or the detail view.
// Rejected and Withdrawn record the stage the application ended at:
// endStage if given, otherwise the stage it is at now.
export function applyUserStatus(app, status, endStage = '') {
  const next = { ...app, status, statusSetBy: 'user', noReply: false, endStage: '' };
  if (ENDINGS.includes(status)) {
    next.endStage = endStage || currentStage(app);
    // Correcting only the stage keeps the "no reply" note.
    if (app.status === status) next.noReply = Boolean(app.noReply);
  }
  return next;
}
