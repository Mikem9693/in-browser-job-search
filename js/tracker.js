// tracker.js: every application in one list, its detail page, adding
// applications made outside the app, and running the automatic status rules.
//
// Addresses: #tracker (the list), #tracker/<id> (one application),
// #tracker/new (add one manually).

import {
  listApplications, getApplication, saveApplication, deleteApplication, manualRecord,
} from './applications.js';
import {
  STAGES, STATUSES, ENDINGS, FINISHED, nextStage,
} from './stages.js';
import {
  applyStatusRules, applyUserStatus, advance, localIsoDate, daysBetween,
} from './status-rules.js';
import { loadSettings } from './settings.js';
import { buildScoreDetails } from './newjob.js';
import { renderAnalytics } from './analytics.js';
import { el, setText } from './dom.js';

const ALL_BUT_WITHDRAWN = 'active';
let filter = ALL_BUT_WITHDRAWN;
let sortBy = 'applied';

// ----- Automatic status rules -----

// Applies the rules and saves any records that change.
// Returns the number changed.
export async function runStatusRules() {
  const [applications, settings] = await Promise.all([listApplications(), loadSettings()]);
  const changed = applyStatusRules(applications, localIsoDate(), settings.closeAfterDays);
  await Promise.all(changed.map(saveApplication));
  return changed.length;
}

// ----- Small builders -----

function formField(id, labelText, control, hintText) {
  control.id = id;
  const wrapper = el('div', { className: 'field' }, el('label', { for: id, text: labelText }));
  if (hintText) {
    const hint = el('p', { className: 'hint', id: `${id}-hint`, text: hintText });
    control.setAttribute('aria-describedby', hint.id);
    wrapper.append(hint);
  }
  wrapper.append(control);
  return wrapper;
}

function input(name, value, type = 'text') {
  const node = el('input', { type, name, autocomplete: 'off' });
  node.value = value ?? '';
  return node;
}

function select(name, options, value) {
  const node = el('select', { name }, ...options.map(([v, label]) => el('option', { value: v, text: label })));
  node.value = value ?? '';
  return node;
}

const statusOptions = () => STATUSES.map((s) => [s, s]);
const stageOptions = () => STAGES.map((s) => [s, s]);

// "Rejected at Assessment", "Rejected at Applied (no reply)" or "Interviewing".
function statusText(app) {
  if (!ENDINGS.includes(app.status)) return app.status;
  return `${app.status} at ${app.endStage || 'Draft'}${app.noReply ? ' (no reply)' : ''}`;
}

const statusClass = (app) => `status status-${app.status.toLowerCase().replace(/ /g, '-')}`;
const appName = (app) => [app.jobTitle, app.company].filter(Boolean).join(' at ') || 'this application';

// Saves a status change made with a button and says what happened.
async function changeStatus(app, next, message, rerender) {
  try {
    await saveApplication(next);
    await rerender(message);
  } catch (error) {
    await rerender('Saving failed. Check that your browser allows this site to store data.');
    console.error(error);
  }
}

// The Next stage and Rejected buttons, used on list rows and the detail view.
// Finished applications (Accepted, Rejected, Withdrawn) have none.
function stageButtons(app, rerender) {
  const next = nextStage(app.status);
  if (!next) return null;
  const name = app.company || appName(app);
  const forward = el('button', {
    type: 'button', className: 'small', text: 'Next stage', 'aria-label': `Move ${name} to ${next}`, 'data-action': 'next',
  });
  forward.addEventListener('click', () => {
    const updated = advance(app, localIsoDate());
    changeStatus(app, updated, `${name} moved to ${next}.`, rerender);
  });
  const reject = el('button', {
    type: 'button', className: 'secondary small', text: 'Rejected', 'aria-label': `Mark ${name} as rejected`, 'data-action': 'reject',
  });
  reject.addEventListener('click', () => {
    const updated = applyUserStatus(app, 'Rejected');
    changeStatus(app, updated, `${name} marked ${statusText(updated)}. To undo, open it and change the status.`, rerender);
  });
  return el('div', { className: 'stage-buttons' }, forward, reject);
}

function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function showPanel(name) {
  ['list', 'detail', 'new'].forEach((panel) => {
    document.getElementById(`tracker-${panel}`).hidden = panel !== name;
  });
  document.getElementById('analytics').hidden = name !== 'list';
}

// ----- The list -----

function visible(applications) {
  const shown = applications.filter((app) => {
    if (filter === ALL_BUT_WITHDRAWN) return app.status !== 'Withdrawn';
    if (filter === 'all') return true;
    return app.status === filter;
  });
  // Newest first. Drafts (no applied date) use the date they were created.
  const appliedKey = (app) => app.appliedAt || app.createdAt.slice(0, 10);
  return shown.sort((a, b) => (sortBy === 'score'
    ? (b.score ?? -1) - (a.score ?? -1)
    : appliedKey(b).localeCompare(appliedKey(a))));
}

function buildRow(app, today) {
  const days = app.appliedAt && !FINISHED.includes(app.status) ? String(daysBetween(app.appliedAt, today)) : '';
  // After a button press the row is redrawn, so focus goes back to the
  // same row: the Next stage button if it still has one, otherwise its link.
  const rerender = async (message) => {
    await renderList(message);
    const row = document.querySelector(`#tracker-rows tr[data-id="${app.id}"]`);
    (row?.querySelector('[data-action="next"]') || row?.querySelector('a'))?.focus();
  };
  return el('tr', { 'data-id': app.id },
    el('td', {}, el('a', { href: `#tracker/${app.id}`, text: app.company || 'Untitled' })),
    el('td', { text: app.jobTitle }),
    el('td', { className: 'num', text: app.score === null ? '' : String(app.score) }),
    el('td', {}, el('span', { className: statusClass(app), text: statusText(app) })),
    el('td', { text: formatDate(app.appliedAt) }),
    el('td', { className: 'num', text: days }),
    el('td', { className: 'actions' }, stageButtons(app, rerender)));
}

async function renderList(message = '') {
  showPanel('list');
  const applications = await listApplications();
  renderAnalytics(document.getElementById('analytics'), applications);
  const rows = visible(applications);
  const today = localIsoDate();
  document.getElementById('tracker-rows').replaceChildren(...rows.map((app) => buildRow(app, today)));
  document.getElementById('tracker-table').hidden = rows.length === 0;
  let empty = '';
  if (!applications.length) empty = 'No applications yet. Score a role on the New job page, or add one manually.';
  else if (!rows.length) empty = 'No applications match this filter.';
  setText('tracker-empty', empty);
  setText('tracker-count', `${message ? `${message} ` : ''}Showing ${rows.length} of ${applications.length}.`);
}

// ----- One application -----

function readDetailForm(form, app) {
  const values = Object.fromEntries(new FormData(form));
  let next = {
    ...app,
    company: values.company.trim(),
    jobTitle: values.jobTitle.trim(),
    link: values.link.trim(),
    appliedVia: values.appliedVia.trim() || 'Direct application',
    appliedAt: values.appliedAt || null,
    notes: values.notes,
  };
  const endStage = ENDINGS.includes(values.status) ? values.endStage : '';
  if (values.status !== app.status || endStage !== (app.endStage || '')) {
    next = applyUserStatus(next, values.status, endStage);
  }
  // Anything past Draft has been sent, so it needs an applied date.
  if (!next.appliedAt && next.status !== 'Draft' && !(ENDINGS.includes(next.status) && next.endStage === 'Draft')) {
    next.appliedAt = localIsoDate();
  }
  return next;
}

function buildDocumentLinks(app) {
  const link = (type, label) => el('a', { href: `#documents/${app.id}/${type}`, text: app[type] ? `Open ${label}` : `Create ${label}` });
  const approvedNote = (type) => (app[type]?.approved ? ' (approved)' : '');
  return el('p', { className: 'doc-links' },
    link('cv', 'CV'), approvedNote('cv'), ' · ', link('letter', 'cover letter'), approvedNote('letter'));
}

function buildDetailForm(app) {
  const form = el('form', { className: 'narrow', 'aria-label': 'Application details' },
    el('div', { className: 'field-pair' },
      formField('app-company', 'Company', input('company', app.company)),
      formField('app-title', 'Job title', input('jobTitle', app.jobTitle))),
    formField('app-link', 'Link to the advert', input('link', app.link, 'url')),
    buildStatusRow(app),
    formField('app-notes', 'Notes', (() => { const t = el('textarea', { name: 'notes', rows: '5' }); t.value = app.notes; return t; })()),
    el('div', { className: 'form-actions' },
      el('button', { type: 'submit', text: 'Save changes' }),
      el('span', { id: 'detail-status', className: 'save-status', role: 'status', 'aria-live': 'polite' })));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const next = readDetailForm(form, app);
    try {
      await saveApplication(next);
      await renderDetail(app.id, 'Saved.');
    } catch (error) {
      setText('detail-status', 'Saving failed. Check that your browser allows this site to store data.');
      console.error(error);
    }
  });
  return form;
}

// Status, Applied on and Applied via side by side, with their boxes on one
// line. Hints go under the row, so a hint never pushes one box lower than
// the others. "Ended at" appears only for Rejected and Withdrawn.
function buildStatusRow(app) {
  const status = select('status', statusOptions(), app.status);
  const endStage = select('endStage', stageOptions(), ENDINGS.includes(app.status) ? (app.endStage || 'Draft') : 'Applied');
  const endField = formField('app-end', 'Ended at', endStage);
  const showEnd = () => { endField.hidden = !ENDINGS.includes(status.value); };
  status.addEventListener('change', showEnd);
  showEnd();

  const via = input('appliedVia', app.appliedVia);
  const row = el('div', { className: 'field-row' },
    formField('app-status', 'Status', status),
    endField,
    formField('app-applied', 'Applied on', input('appliedAt', app.appliedAt, 'date')),
    formField('app-via', 'Applied via', via));
  const hint = el('p', { className: 'hint field-row-hint', id: 'app-via-hint', text: 'Applied via: for example "Direct application" or the name of a recruiter.' });
  via.setAttribute('aria-describedby', hint.id);
  return el('div', {}, row, hint);
}

// The detail view's own Next stage and Rejected buttons, with a line that
// says what Next stage will do.
function buildDetailStage(app) {
  const buttons = stageButtons(app, (message) => renderDetail(app.id, message));
  if (!buttons) return null;
  const next = nextStage(app.status);
  const text = app.status === 'Draft'
    ? 'When you have sent the application, choose Next stage to mark it as applied today.'
    : `At ${app.status}. Next stage moves it to ${next}.`;
  return el('div', { className: 'detail-stage' }, el('p', { className: 'hint', text }), buttons);
}

function buildDelete(app) {
  const button = el('button', { type: 'button', className: 'secondary', text: 'Delete this application' });
  button.addEventListener('click', async () => {
    const name = [app.jobTitle, app.company].filter(Boolean).join(' at ') || 'this application';
    if (!window.confirm(`Delete ${name}? Its CV and cover letter are deleted too. This cannot be undone.`)) return;
    await deleteApplication(app.id);
    window.location.hash = '#tracker';
  });
  return el('div', { className: 'danger-zone' }, button);
}

function buildScoreSection(app) {
  if (app.score === null) return null;
  return el('section', { className: 'narrow' },
    el('h2', { text: `Match score ${app.score}` }),
    el('p', { className: 'summary', text: app.summary }),
    buildScoreDetails(app));
}

async function renderDetail(id, message = '') {
  showPanel('detail');
  const panel = document.getElementById('tracker-detail');
  const app = await getApplication(id);
  if (!app) {
    panel.replaceChildren(el('p', {}, 'This application was not found. It may have been deleted. ', el('a', { href: '#tracker', text: 'Back to the tracker' })));
    return;
  }
  const heading = el('h2', { id: 'detail-heading', tabindex: '-1', text: [app.jobTitle, app.company].filter(Boolean).join(' at ') || 'Untitled application' });
  panel.replaceChildren(
    el('p', {}, el('a', { href: '#tracker', text: '← All applications' })),
    heading,
    app.createdManually ? el('p', { className: 'hint', text: 'Added manually.' }) : null,
    buildDetailStage(app),
    buildDocumentLinks(app),
    buildDetailForm(app),
    buildScoreSection(app),
    app.jobDescription ? el('details', { className: 'advanced narrow' },
      el('summary', { text: 'Job description' }),
      el('p', { className: 'job-text', text: app.jobDescription })) : null,
    buildDelete(app));
  if (message) setText('detail-status', message);
  heading.focus();
}

// ----- Add manually -----

function renderNew() {
  showPanel('new');
  const today = localIsoDate();
  const form = el('form', { className: 'narrow', 'aria-label': 'Add an application' },
    el('div', { className: 'field-pair' },
      formField('new-company', 'Company', input('company', '')),
      formField('new-title', 'Job title', input('jobTitle', ''))),
    formField('new-link', 'Link to the advert (optional)', input('link', '', 'url')),
    el('div', { className: 'field-pair' },
      formField('new-applied', 'Applied on', input('appliedAt', today, 'date')),
      formField('new-status', 'Status', select('status', statusOptions(), 'Applied'))),
    formField('new-via', 'Applied via', input('appliedVia', 'Direct application')),
    formField('new-notes', 'Notes', el('textarea', { name: 'notes', rows: '4' })),
    el('div', { className: 'form-actions' },
      el('button', { type: 'submit', text: 'Add application' }),
      el('a', { href: '#tracker', text: 'Cancel' }),
      el('span', { id: 'new-status-msg', className: 'save-status', role: 'status', 'aria-live': 'polite' })));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(form));
    if (!values.company.trim() || !values.jobTitle.trim()) {
      setText('new-status-msg', 'Enter the company and job title, then add the application.');
      return;
    }
    const record = applyUserStatus(manualRecord({
      company: values.company.trim(),
      jobTitle: values.jobTitle.trim(),
      link: values.link.trim(),
      appliedVia: values.appliedVia.trim() || 'Direct application',
      appliedAt: values.status === 'Draft' ? null : (values.appliedAt || today),
      notes: values.notes,
    }), values.status);
    // A new application at Draft or Applied follows the no-reply rule, like
    // one moved there with Next stage.
    if (['Draft', 'Applied'].includes(record.status)) record.statusSetBy = 'app';
    await saveApplication(record);
    window.location.hash = `#tracker/${record.id}`;
  });
  document.getElementById('tracker-new').replaceChildren(el('h2', { text: 'Add an application' }),
    el('p', { className: 'hint', text: 'For applications made without scoring or tailored documents.' }), form);
  document.getElementById('new-company').focus();
}

// ----- Start-up -----

// Called by app.js with the address parts after #tracker/.
export async function showTracker([id] = []) {
  try {
    if (id === 'new') renderNew();
    else if (id) await renderDetail(id);
    else await renderList();
  } catch (error) {
    setText('tracker-empty', 'Could not load your applications. Your browser may be blocking storage.');
    console.error(error);
  }
}

export function initTracker() {
  const filterSelect = document.getElementById('tracker-filter');
  filterSelect.append(
    el('option', { value: ALL_BUT_WITHDRAWN, text: 'All except Withdrawn' }),
    el('option', { value: 'all', text: 'All' }),
    ...STATUSES.map((s) => el('option', { value: s, text: s })));
  filterSelect.addEventListener('change', () => { filter = filterSelect.value; renderList(); });
  const sortSelect = document.getElementById('tracker-sort');
  sortSelect.addEventListener('change', () => { sortBy = sortSelect.value; renderList(); });
}
