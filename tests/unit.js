// unit.js: tiny test runner. Each test is a name and a function that
// throws if something is wrong. No libraries needed.

import { applyStatusRules, applyUserStatus, markApplied, daysBetween, localIsoDate } from '../js/status-rules.js';
import { calculateCompleteness, PROFILE_FIELDS } from '../js/profile.js';
import { parseJsonReply, checkScoreResult, clampScore } from '../js/parse.js';
import { computeAnalytics } from '../js/analytics.js';
import { validateBackup, backupReminder } from '../js/backup.js';
import { chooseFit } from '../js/page-fit.js';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

function assertEqual(actual, expected, label = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label} expected ${e}, got ${a}`);
}

function assertThrows(fn) {
  try { fn(); } catch { return; }
  throw new Error('expected an error, but none was thrown');
}

// A Waiting application that the app is in charge of.
const waiting = (appliedAt, extra = {}) => ({
  id: 'x', status: 'Waiting', statusSetBy: 'app', appliedAt, passedSift: '', ...extra,
});

// ----- Status rules -----

test('exactly 14 days: closes', () => {
  const changed = applyStatusRules([waiting('2026-11-20')], '2026-12-04', 14);
  assertEqual(changed.length, 1);
  assertEqual(changed[0].status, 'Closed');
  assertEqual(changed[0].passedSift, 'No');
});

test('13 days: stays Waiting', () => {
  assertEqual(applyStatusRules([waiting('2026-11-21')], '2026-12-04', 14), []);
});

test('status set by the user: never changed', () => {
  assertEqual(applyStatusRules([waiting('2026-01-01', { statusSetBy: 'user' })], '2026-12-04', 14), []);
});

test('Draft records: never changed', () => {
  assertEqual(applyStatusRules([waiting('2026-01-01', { status: 'Draft' })], '2026-12-04', 14), []);
});

test('missing appliedAt: never changed', () => {
  assertEqual(applyStatusRules([waiting(null), waiting(undefined), waiting('')], '2026-12-04', 14), []);
});

test('only changed records are returned, as copies', () => {
  const old = waiting('2026-10-01');
  const changed = applyStatusRules([old, waiting('2026-12-01')], '2026-12-04', 14);
  assertEqual(changed.length, 1);
  assertEqual(old.status, 'Waiting', 'original untouched:');
});

test('custom closeAfterDays is respected', () => {
  assertEqual(applyStatusRules([waiting('2026-11-27')], '2026-12-04', 7).length, 1);
  assertEqual(applyStatusRules([waiting('2026-11-28')], '2026-12-04', 7).length, 0);
});

test('Mark as applied: Waiting, today, set by app', () => {
  const next = markApplied({ status: 'Draft', appliedAt: null, statusSetBy: 'app' }, '2026-12-04');
  assertEqual([next.status, next.appliedAt, next.statusSetBy], ['Waiting', '2026-12-04', 'app']);
});

test('user chooses Interview: set by user, passed sift Yes', () => {
  const next = applyUserStatus(waiting('2026-12-01'), 'Interview');
  assertEqual([next.statusSetBy, next.passedSift], ['user', 'Yes']);
});

test('user chooses Passed sift: set by user, passed sift Yes', () => {
  const next = applyUserStatus(waiting('2026-12-01'), 'Passed sift');
  assertEqual([next.status, next.statusSetBy, next.passedSift], ['Passed sift', 'user', 'Yes']);
});

test('Passed sift is never closed automatically', () => {
  const sifted = applyUserStatus(waiting('2026-11-01'), 'Passed sift');
  assertEqual(applyStatusRules([sifted], '2026-12-04', 14).length, 0);
});

test('user chooses Rejected: passed sift left alone', () => {
  const next = applyUserStatus(waiting('2026-12-01', { passedSift: '' }), 'Rejected');
  assertEqual([next.statusSetBy, next.passedSift], ['user', '']);
});

test('user chooses Waiting again: back under the app', () => {
  assertEqual(applyUserStatus(waiting('2026-12-01', { statusSetBy: 'user', status: 'Interview' }), 'Waiting').statusSetBy, 'app');
});

// ----- Dates -----

test('daysBetween across the October clock change', () => {
  assertEqual(daysBetween('2026-10-20', '2026-11-03'), 14);
});

test('daysBetween across the March clock change and month end', () => {
  assertEqual(daysBetween('2026-03-25', '2026-04-08'), 14);
});

test('daysBetween across a year end', () => {
  assertEqual(daysBetween('2026-12-25', '2027-01-08'), 14);
});

test('localIsoDate uses the local calendar date', () => {
  assertEqual(localIsoDate(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

// ----- Profile completeness -----

test('profile weights add up to 100', () => {
  assertEqual(PROFILE_FIELDS.reduce((sum, f) => sum + f.weight, 0), 100);
});

test('empty profile: 0, required fields listed', () => {
  const { score, missingRequired } = calculateCompleteness({});
  assertEqual(score, 0);
  assertEqual(missingRequired, ['Full name', 'Master CV']);
});

test('spaces only do not count as filled', () => {
  assertEqual(calculateCompleteness({ name: '   ' }).score, 0);
});

test('full profile: 100, nothing missing', () => {
  const values = Object.fromEntries(PROFILE_FIELDS.map((f) => [f.id, 'x']));
  assertEqual(calculateCompleteness(values), { score: 100, missingRequired: [] });
});

// ----- Reading Claude's answers -----

const goodScore = {
  company: 'A', jobTitle: 'B', score: 70, summary: 'S', reasoning: 'R',
  matches: [{ requirement: 'r', evidence: 'e' }], gaps: [{ requirement: 'r', note: 'n' }],
};

test('JSON inside code fences is read', () => {
  assertEqual(parseJsonReply('```json\n{"a":1}\n```'), { a: 1 });
});

test('text that is not JSON is rejected', () => {
  assertThrows(() => parseJsonReply('Sorry, I cannot help'));
});

test('score is clamped to 0 to 100 and rounded', () => {
  assertEqual([clampScore(140), clampScore(-5), clampScore(71.6)], [100, 0, 72]);
});

test('a missing summary is rejected', () => {
  assertThrows(() => checkScoreResult({ ...goodScore, summary: undefined }));
});

test('broken list items are dropped, good ones kept', () => {
  const result = checkScoreResult({ ...goodScore, matches: [{ requirement: 'ok', evidence: 'e' }, { requirement: 3 }] });
  assertEqual(result.matches.length, 1);
});

// ----- Analytics -----

// A small hand-counted data set.
const sample = [
  { status: 'Draft', score: 90, passedSift: '' },
  { status: 'Waiting', score: 60, passedSift: '' },
  { status: 'Closed', score: 50, passedSift: 'No' },
  { status: 'Interview', score: 80, passedSift: 'Yes' },
  { status: 'Offer', score: 88, passedSift: 'Yes' },
  { status: 'Rejected', score: 78, passedSift: 'Yes' },
  { status: 'Withdrawn', score: null, passedSift: '' },
];

test('totals exclude Drafts', () => {
  assertEqual(computeAnalytics(sample).totals, { applied: 6, waiting: 1, interviews: 2, offers: 1 });
});

test('score bands: no lead when every band is too few to judge', () => {
  assertEqual(computeAnalytics(sample).bands.some((b) => b.lead), false);
});

test('score bands: the best judgeable rate leads', () => {
  const apps = [
    ...Array.from({ length: 5 }, (_, i) => ({ status: i < 1 ? 'Interview' : 'Closed', score: 60, passedSift: '' })),
    ...Array.from({ length: 5 }, (_, i) => ({ status: i < 3 ? 'Interview' : 'Closed', score: 80, passedSift: '' })),
  ];
  assertEqual(computeAnalytics(apps).bands.map((b) => b.lead), [false, false, false, true, false]);
});

test('funnel counts and percentages', () => {
  assertEqual(computeAnalytics(sample).funnel.map((s) => [s.count, s.percent]), [[6, 100], [3, 50], [2, 33], [1, 17]]);
});

test('score bands: counts, rates and "too few"', () => {
  const bands = computeAnalytics(sample).bands;
  assertEqual(bands.map((b) => b.count), [1, 1, 0, 2, 1]);
  assertEqual(bands[3].interviews, 1);
  assertEqual(bands[3].rate, 50);
  assertEqual(bands.every((b) => b.tooFew), true);
});

test('a band with 5 applications is judged', () => {
  const five = Array.from({ length: 5 }, (_, i) => ({ status: i < 2 ? 'Interview' : 'Closed', score: 70, passedSift: '' }));
  const band = computeAnalytics(five).bands[2];
  assertEqual([band.tooFew, band.rate], [false, 40]);
});

test('no applications: no division by zero', () => {
  assertEqual(computeAnalytics([]).funnel[1].percent, 0);
});

// ----- Backup -----

const goodBackup = () => ({
  app: 'in-browser-job-search', formatVersion: 1, exportedAt: '2026-12-04T10:00:00.000Z',
  settings: [{ key: 'threshold', value: 55 }],
  profile: [{ section: 'name', text: 'Alex', updatedAt: '' }],
  applications: [{ id: 'a', status: 'Waiting' }],
});

test('a good backup is accepted with counts', () => {
  const counts = validateBackup(goodBackup());
  assertEqual([counts.applications, counts.profileSections, counts.hasKey], [1, 1, false]);
});

test('a file from another app is rejected', () => {
  assertThrows(() => validateBackup({ ...goodBackup(), app: 'something-else' }));
});

test('an unknown format version is rejected', () => {
  assertThrows(() => validateBackup({ ...goodBackup(), formatVersion: 99 }));
});

test('a damaged backup is rejected', () => {
  assertThrows(() => validateBackup({ ...goodBackup(), applications: [{ status: 'Waiting' }] }));
  assertThrows(() => validateBackup({ ...goodBackup(), profile: 'oops' }));
});

const now = new Date('2026-12-10T12:00:00Z');
const apps = (n, createdAt) => Array.from({ length: n }, () => ({ createdAt }));

test('reminder: never exported, no applications: none', () => {
  assertEqual(backupReminder(null, [], now), null);
});

test('reminder: never exported, with applications: shown', () => {
  assertEqual(typeof backupReminder(null, apps(1, '2026-12-01'), now), 'string');
});

test('reminder: 6 days and few applications: none', () => {
  assertEqual(backupReminder('2026-12-04T11:00:00Z', apps(9, '2026-12-05T00:00:00Z'), now), null);
});

test('reminder: 7 days: shown', () => {
  assertEqual(backupReminder('2026-12-03T11:00:00Z', [], now), 'Last backup 7 days ago. Export now?');
});

test('reminder: 10 applications since export: shown', () => {
  assertEqual(backupReminder('2026-12-09T11:00:00Z', apps(10, '2026-12-09T12:00:00Z'), now), '10 applications added since your last backup. Export now?');
});

// ----- Page fit -----
// Usable height per page is 257 mm x 0.97 = about 249 mm.

test('fit: one page at full size', () => {
  assertEqual(chooseFit([200, 190, 180], 2), { size: 11, pages: 1, fits: true, level: 'ok' });
});
test('fit: two pages at full size', () => {
  assertEqual(chooseFit([450, 430, 410], 2), { size: 11, pages: 2, fits: true, level: 'ok' });
});
test('fit: slightly over uses the next size down', () => {
  assertEqual(chooseFit([520, 490, 470], 2).size, 10.5);
});
test('fit: over two pages: orange warning, full size text', () => {
  assertEqual(chooseFit([600, 580, 560], 2), { size: 11, pages: 2.5, fits: false, level: 'over' });
});
test('fit: over three pages: red warning', () => {
  assertEqual(chooseFit([800, 770, 740], 2).level, 'far');
});
test('fit: exactly three pages is still orange', () => {
  assertEqual(chooseFit([740, 710, 690], 2).level, 'over');
});
test('fit: letter over one page', () => {
  assertEqual(chooseFit([300, 290, 280], 1).level, 'over');
});

// ----- Run -----

const list = document.getElementById('results');
let failed = 0;
tests.forEach(({ name, fn }) => {
  let message = '';
  try { fn(); } catch (error) { failed += 1; message = error.message; }
  const item = document.createElement('li');
  item.className = message ? 'fail' : 'pass';
  item.textContent = `${message ? 'FAIL' : 'Pass'}: ${name}${message ? ` (${message})` : ''}`;
  list.append(item);
});
document.getElementById('summary').textContent = failed
  ? `${failed} of ${tests.length} tests failed.`
  : `All ${tests.length} tests passed.`;
