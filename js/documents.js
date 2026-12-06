// documents.js: generate, edit, approve and export a CV or cover letter.
// The view's address is #documents/<application id>/<cv or letter>, so a
// refresh, the back button and links from the tracker all work.

import { getApplication, saveApplication } from './applications.js';
import { callClaude, replyText } from './api.js';
import { measureFit, PAGE_LIMITS } from './page-fit.js';
import { buildWritingRequest } from './prompts.js';
import { parseJsonReply, checkCv, checkLetter } from './parse.js';
import { getSavedProfile } from './profile.js';
import { loadSettings } from './settings.js';
import {
  buildCvForm, buildCvPreview, buildLetterForm, buildLetterPreview, buildBrief,
} from './doc-editor.js';
import { el, setText } from './dom.js';

const NAMES = { cv: 'CV', letter: 'cover letter' };
const TITLE_NAMES = { cv: 'CV', letter: 'Cover Letter' };
const SAVE_DELAY_MS = 500;

let record = null;   // the application being edited
let type = 'cv';     // which document is shown
let person = { name: '', contact: '' };
let notice = '';     // a message to show the next time the view opens

// ----- Generating -----

// Asks Claude for one document, stores it on the record and saves the record.
export async function generateDocument(docType, application) {
  const [profile, settings] = await Promise.all([getSavedProfile(), loadSettings()]);
  const response = await callClaude(buildWritingRequest(docType, profile, settings, application));
  const data = parseJsonReply(replyText(response));
  const sections = docType === 'cv' ? checkCv(data) : checkLetter(data);
  application[docType] = { sections, approved: false, approvedAt: null };
  await saveApplication(application);
}

export function setDocumentNotice(text) {
  notice = text;
}

// ----- Saving edits -----
// Edits are saved shortly after typing stops. The pending record is kept so
// it can be saved at once when the user leaves the view or the page.

let pending = null;
let saveTimer = null;

export async function flushDocumentSave() {
  clearTimeout(saveTimer);
  if (!pending) return;
  const toSave = pending;
  pending = null;
  try {
    await saveApplication(toSave);
    setText('doc-save-status', 'All changes saved.');
  } catch (error) {
    setText('doc-save-status', 'Saving failed. Check that your browser allows this site to store data.');
    console.error(error);
  }
}

function scheduleSave() {
  pending = record;
  setText('doc-save-status', 'Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDocumentSave, SAVE_DELAY_MS);
}

// ----- Approval and PDF -----

function renderApproval() {
  const doc = record[type];
  const approveButton = document.getElementById('doc-approve');
  const pdfButton = document.getElementById('doc-pdf');
  // Length never blocks approval: the page-fit warning advises, the user decides.
  approveButton.disabled = doc.approved;
  pdfButton.disabled = !doc.approved;
  setText('doc-approval', doc.approved
    ? `Approved ${new Date(doc.approvedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}. Any edit removes the approval.`
    : `Not approved yet. Check every line is true, then approve it to save it as a PDF.`);
}

async function approve() {
  record[type].approved = true;
  record[type].approvedAt = new Date().toISOString();
  renderApproval();
  scheduleSave();
  await flushDocumentSave();
  document.getElementById('doc-pdf').focus();
}

function savePdf() {
  if (!record[type].approved) return;
  // Browsers suggest the page title as the PDF file name.
  const company = record.company ? ` - ${record.company}` : '';
  const previousTitle = document.title;
  document.title = `${person.name} ${TITLE_NAMES[type]}${company}`;
  window.addEventListener('afterprint', () => { document.title = previousTitle; }, { once: true });
  window.print();
}

// ----- Rendering -----

// The latest page-fit check for the document on screen.
let fit = { fits: true, pages: 1, size: 11, level: 'ok' };

function renderPreview() {
  const build = type === 'cv' ? buildCvPreview : buildLetterPreview;
  const article = build(record[type].sections, person);
  document.getElementById('doc-preview').replaceChildren(article);
  const limit = PAGE_LIMITS[type];
  fit = measureFit(article, limit);
  // print.css reads this, so the PDF uses the size that fits.
  article.style.setProperty('--print-size', `${fit.size}pt`);
  const target = limit === 1 ? 'one page' : `${limit} pages`;
  const firm = limit + 1;
  let message;
  if (fit.level === 'far') {
    message = `Warning: about ${fit.pages} pages. Over ${firm} pages is likely to be rejected. Cut older roles or weaker bullets before you send it.`;
  } else if (fit.level === 'over') {
    message = `Longer than ${target}: about ${fit.pages} pages. Most employers expect ${target} at most, but you can still approve and save it.`;
  } else if (fit.size < 11) {
    message = `Fits on ${target} with slightly smaller text (${fit.size}pt).`;
  } else {
    message = `Fits on ${target} (${fit.pages === 1 ? '1 page' : `${fit.pages} pages`}).`;
  }
  const status = document.getElementById('doc-fit');
  status.textContent = message;
  status.classList.toggle('warn', fit.level === 'over');
  status.classList.toggle('danger', fit.level === 'far');
}

// Runs after every edit: any change means the approved version is gone.
function onEdit(sections) {
  record[type].sections = sections;
  if (record[type].approved) {
    record[type].approved = false;
    record[type].approvedAt = null;
  }
  renderPreview();
  renderApproval();
  scheduleSave();
}

function renderTabs() {
  const tabs = document.getElementById('doc-tabs');
  tabs.replaceChildren(...['cv', 'letter'].map((t) => {
    const label = record[t] ? (t === 'cv' ? 'CV' : 'Cover letter') : `${t === 'cv' ? 'CV' : 'Cover letter'} (not created)`;
    const link = el('a', { href: `#documents/${record.id}/${t}`, text: label });
    if (t === type) link.setAttribute('aria-current', 'page');
    return link;
  }));
}

function renderMissing() {
  const button = el('button', { type: 'button', id: 'doc-create', text: `Create ${NAMES[type]}` });
  button.addEventListener('click', async () => {
    button.disabled = true;
    button.textContent = 'Writing…';
    setText('doc-status', `Claude is writing your ${NAMES[type]}. This can take up to a minute.`);
    try {
      await generateDocument(type, record);
      setText('doc-status', `Your ${NAMES[type]} is ready to edit.`);
      renderDocument();
      document.getElementById('doc-editor').querySelector('input, textarea')?.focus();
    } catch (error) {
      const friendly = ['FriendlyError', 'UnreadableReply'].includes(error.name);
      if (!friendly) console.error(error);
      setText('doc-status', friendly ? error.message : 'Something went wrong. Try again.');
      button.disabled = false;
      button.textContent = `Create ${NAMES[type]}`;
    }
  });
  document.getElementById('doc-body').hidden = true;
  document.getElementById('doc-missing').replaceChildren(
    el('p', { text: `There is no ${NAMES[type]} for this application yet.` }), button);
}

function renderDocument() {
  renderTabs();
  const doc = record[type];
  document.getElementById('doc-missing').replaceChildren();
  if (!doc) {
    renderMissing();
    return;
  }
  document.getElementById('doc-body').hidden = false;
  const form = type === 'cv' ? buildCvForm(doc.sections, onEdit) : buildLetterForm(doc.sections, onEdit);
  const editor = document.getElementById('doc-editor');
  editor.replaceChildren(...(type === 'letter' ? [buildBrief(doc.sections.brief)] : []), form);
  renderPreview();
  renderApproval();
}

function renderNotFound() {
  setText('doc-heading', 'Document not found');
  setText('doc-subheading', '');
  document.getElementById('doc-tabs').replaceChildren();
  document.getElementById('doc-body').hidden = true;
  document.getElementById('doc-missing').replaceChildren(
    el('p', {}, 'This application may have been deleted. ', el('a', { href: '#tracker', text: 'Go to the tracker' })));
}

// Called by app.js with the parts of the address after #documents/.
export async function showDocuments([id, docType]) {
  await flushDocumentSave();
  type = docType === 'letter' ? 'letter' : 'cv';
  setText('doc-status', notice);
  notice = '';
  setText('doc-save-status', '');
  try {
    const [found, profile] = await Promise.all([getApplication(id), getSavedProfile()]);
    person = { name: profile.name || '', contact: profile.contact || '' };
    record = found || null;
  } catch (error) {
    console.error(error);
    record = null;
  }
  if (!record) {
    renderNotFound();
    return;
  }
  const scoreText = record.score === null ? '' : ` · Score ${record.score}`;
  setText('doc-heading', record.company || 'Untitled application');
  setText('doc-subheading', `${record.jobTitle || 'Job title not set'}${scoreText}`);
  renderDocument();
}

export function initDocuments() {
  document.getElementById('doc-approve').addEventListener('click', approve);
  document.getElementById('doc-pdf').addEventListener('click', savePdf);
  // Save any pending edit before the page closes or is hidden.
  window.addEventListener('pagehide', flushDocumentSave);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushDocumentSave();
  });
}
