// newjob.js: the New job view. Paste a job description, score it against
// the profile, and show the result.
//
// The job being worked on is kept in settings as `currentJob`:
// { jobDescription, link, result, scoredAt }. It is saved while typing and
// after scoring, so a refresh never loses it.

import { getItem, putItem, deleteItem } from './db.js';
import { callClaude, replyText } from './api.js';
import { buildScoringRequest } from './prompts.js';
import { parseJsonReply, checkScoreResult } from './parse.js';
import { getSavedProfile, calculateCompleteness } from './profile.js';
import { loadSettings } from './settings.js';
import { el, debounce, setText } from './dom.js';
import { recordFromScoredJob, saveApplication } from './applications.js';
import { generateDocument, setDocumentNotice } from './documents.js';

const EMPTY_JOB = { jobDescription: '', link: '', result: null, scoredAt: null };

let currentJob = { ...EMPTY_JOB };
let scoring = false;  // true while waiting for Claude: blocks a second press

// Other views (documents, in milestone 3) read the current job from here.
export function getCurrentJob() {
  return currentJob;
}

async function saveCurrentJob() {
  await putItem('settings', { key: 'currentJob', value: currentJob });
}
const saveSoon = debounce(() => saveCurrentJob().catch(console.error), 400);

// ----- Readiness: can the Score button be used? -----

// Returns null if ready, or { text, href, linkText } explaining what is missing.
async function findBlocker() {
  const [profile, settings] = await Promise.all([getSavedProfile(), loadSettings()]);
  const { missingRequired } = calculateCompleteness(profile);
  if (missingRequired.length) {
    return { text: `Before scoring, add and save these in your profile: ${missingRequired.join(', ')}.`, href: '#profile', linkText: 'Go to your profile' };
  }
  if (!settings.apiKey) {
    return { text: 'Before scoring, save your Claude API key.', href: '#settings', linkText: 'Go to Settings' };
  }
  if (!currentJob.jobDescription.trim()) {
    return { text: 'Paste a job description to score it.' };
  }
  return null;
}

async function updateReadiness() {
  const reasonBox = document.getElementById('score-reason');
  const blocker = await findBlocker();
  document.getElementById('score-button').disabled = scoring || Boolean(blocker);
  reasonBox.replaceChildren();
  if (blocker) {
    reasonBox.append(blocker.text);
    if (blocker.href) reasonBox.append(' ', el('a', { href: blocker.href, text: blocker.linkText }));
  }
}

// ----- The result -----

function buildList(items, noteField) {
  return el('ul', { className: 'reasons' },
    ...items.map((item) => el('li', {},
      el('strong', { text: item.requirement }),
      el('span', { text: item[noteField] }))));
}

// Also used by the tracker to show the score details of an application.
export function buildScoreDetails(result) {
  const details = el('div', { className: 'result-details' },
    el('h3', { text: 'Why this score' }),
    el('p', { text: result.reasoning }));
  if (result.matches.length) details.append(el('h3', { text: 'Where you match' }), buildList(result.matches, 'evidence'));
  if (result.gaps.length) details.append(el('h3', { text: 'Gaps' }), buildList(result.gaps, 'note'));
  return details;
}

async function renderResult() {
  const box = document.getElementById('score-result');
  const { result } = currentJob;
  box.hidden = !result;
  document.dispatchEvent(new CustomEvent('currentjobchange'));
  if (!result) return;

  const { threshold } = await loadSettings();
  const above = result.score >= threshold;
  document.getElementById('result-company').value = result.company;
  document.getElementById('result-title').value = result.jobTitle;
  setText('result-score', String(result.score));
  setText('result-verdict', above
    ? `At or above your threshold of ${threshold}.`
    : `Below your threshold of ${threshold}. Probably not worth applying.`);
  document.getElementById('result-score-block').classList.toggle('below', !above);
  setText('result-summary', result.summary);

  // Below the threshold only the score and summary show, to keep attention
  // on roles worth pursuing. The details are still saved.
  const holder = document.getElementById('result-details');
  holder.replaceChildren(...(above ? [buildScoreDetails(result)] : []));
}

// ----- Scoring -----

async function scoreJob() {
  if (scoring) return;
  scoring = true;
  const button = document.getElementById('score-button');
  button.disabled = true;
  button.textContent = 'Scoring…';
  setText('score-status', 'Asking Claude to score this role. This usually takes a few seconds.');
  try {
    const [profile, settings] = await Promise.all([getSavedProfile(), loadSettings()]);
    const request = buildScoringRequest(profile, settings, currentJob.jobDescription);
    const response = await callClaude(request);
    currentJob.result = checkScoreResult(parseJsonReply(replyText(response)));
    currentJob.scoredAt = new Date().toISOString();
    await saveCurrentJob();
    await renderResult();
    setText('score-status', 'Scored.');
    document.getElementById('result-heading').focus();
  } catch (error) {
    // Friendly errors are written for people; anything else is a bug, so log it.
    // The job description stays in the box either way.
    const friendly = ['FriendlyError', 'UnreadableReply'].includes(error.name);
    if (!friendly) console.error(error);
    setText('score-status', friendly ? error.message : 'Something went wrong while scoring. Try again.');
  } finally {
    scoring = false;
    button.textContent = 'Score this role';
    await updateReadiness();
  }
}

async function clearJob() {
  if (!window.confirm('Clear this job and its score?')) return;
  await resetCurrentJob();
  setText('score-status', 'Cleared. Paste the next job description.');
  await updateReadiness();
  document.getElementById('job-description').focus();
}

// Called when the user edits the company or job title Claude found.
function editResultField(field, value) {
  if (!currentJob.result) return;
  currentJob.result[field] = value;
  saveSoon();
}

// ----- Creating documents (milestone 3) -----

const DOC_NAMES = { cv: 'CV', letter: 'cover letter' };

function setCreateButtonsDisabled(disabled) {
  document.querySelectorAll('[data-create], #save-to-tracker').forEach((button) => { button.disabled = disabled; });
}

// Creates the application record with the first document, then moves to
// the editor. The scored job is cleared, because it now lives in the record.
async function createDocuments(types) {
  if (scoring) return;
  scoring = true;
  setCreateButtonsDisabled(true);
  const record = recordFromScoredJob(currentJob);
  const made = [];
  let failure = null;
  for (const docType of types) {
    setText('create-status', `Claude is writing your ${DOC_NAMES[docType]}. This can take up to a minute.`);
    try {
      await generateDocument(docType, record);  // saves the record
      made.push(docType);
    } catch (error) {
      failure = error;
      break;
    }
  }
  scoring = false;
  setCreateButtonsDisabled(false);

  const friendly = failure && ['FriendlyError', 'UnreadableReply'].includes(failure.name);
  if (failure && !friendly) console.error(failure);
  const reason = friendly ? failure.message : 'Something went wrong. Try again.';
  if (!made.length) {
    setText('create-status', reason);
    return;
  }
  if (failure) setDocumentNotice(`Your ${DOC_NAMES[types[made.length]]} could not be created: ${reason}`);
  setText('create-status', '');
  await resetCurrentJob();
  window.location.hash = `#documents/${record.id}/${made[0]}`;
}

// Saves the scored job as a Draft with no documents, for roles worth
// keeping before deciding to write anything. No call to Claude.
async function saveToTracker() {
  if (scoring) return;
  scoring = true;  // stops a double press saving the job twice
  setCreateButtonsDisabled(true);
  const record = recordFromScoredJob(currentJob);
  try {
    await saveApplication(record);
  } catch (error) {
    console.error(error);
    setText('create-status', 'Saving failed. Check that your browser allows this site to store data.');
    return;
  } finally {
    scoring = false;
    setCreateButtonsDisabled(false);
  }
  setText('create-status', '');
  await resetCurrentJob();
  window.location.hash = `#tracker/${record.id}`;
}

// Starts a fresh job (used after documents are created or the job is saved).
export async function resetCurrentJob() {
  currentJob = { ...EMPTY_JOB };
  await deleteItem('settings', 'currentJob');
  const form = document.getElementById('newjob-form');
  form.elements.jobDescription.value = '';
  form.elements.link.value = '';
  await renderResult();
}

// Run each time the view is shown: the profile or settings may have changed.
export async function showNewJob() {
  try {
    await renderResult();
    await updateReadiness();
  } catch (error) {
    console.error(error);
  }
}

export async function initNewJob() {
  const form = document.getElementById('newjob-form');
  try {
    const saved = await getItem('settings', 'currentJob');
    if (saved?.value) currentJob = { ...EMPTY_JOB, ...saved.value };
  } catch (error) {
    console.error(error);
  }
  form.elements.jobDescription.value = currentJob.jobDescription;
  form.elements.link.value = currentJob.link;

  form.addEventListener('input', (event) => {
    if (event.target.name === 'jobDescription' || event.target.name === 'link') {
      currentJob[event.target.name] = event.target.value;
      saveSoon();
      updateReadiness();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    scoreJob();
  });
  document.getElementById('clear-job').addEventListener('click', clearJob);
  document.querySelectorAll('[data-create]').forEach((button) => {
    button.addEventListener('click', () => createDocuments(button.dataset.create.split(' ')));
  });
  document.getElementById('save-to-tracker').addEventListener('click', saveToTracker);
  document.getElementById('result-company').addEventListener('input', (e) => editResultField('company', e.target.value));
  document.getElementById('result-title').addEventListener('input', (e) => editResultField('jobTitle', e.target.value));

  await showNewJob();
}
