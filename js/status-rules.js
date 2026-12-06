// status-rules.js: the rules that change application statuses.
// Pure functions: they take data in and return new data out. They never
// read storage, the page or the clock, so tests can feed them any date.
//
// Dates: appliedAt and "today" are plain calendar dates ("2026-12-04"),
// not date-times. Counting whole calendar days avoids time-zone and
// clock-change surprises (a day with a clock change is 23 or 25 hours).

import { USER_STATUSES } from './applications.js';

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

// The automatic rule: an application waiting with no reply for
// closeAfterDays or more is Closed, and did not pass the sift.
// Records whose status was set by the user are never changed.
// Returns only the records that change, as new objects.
export function applyStatusRules(applications, today, closeAfterDays) {
  return applications
    .filter((app) => app.status === 'Waiting'
      && app.statusSetBy === 'app'
      && isIsoDate(app.appliedAt)
      && daysBetween(app.appliedAt, today) >= closeAfterDays)
    .map((app) => ({ ...app, status: 'Closed', passedSift: 'No' }));
}

// "Mark as applied" on a Draft.
export function markApplied(app, today) {
  return { ...app, appliedAt: today, status: 'Waiting', statusSetBy: 'app' };
}

// A status chosen by the user in the tracker.
// Passed sift, Interview, Rejected, Offer and Withdrawn are things only the
// user can know, so the automatic rule must leave them alone from now on.
// Choosing Draft, Waiting or Closed hands control back to the app, for
// example to undo a mistaken change.
export function applyUserStatus(app, status) {
  const next = { ...app, status, statusSetBy: USER_STATUSES.includes(status) ? 'user' : 'app' };
  if (['Passed sift', 'Interview', 'Offer'].includes(status)) next.passedSift = 'Yes';
  return next;
}
