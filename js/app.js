// app.js: the starting point. Sets up navigation, each view and storage.

import { initProfile } from './profile.js';
import { initSettings } from './settings.js';
import { initNewJob, showNewJob } from './newjob.js';
import { initDocuments, showDocuments, flushDocumentSave } from './documents.js';
import { initTracker, showTracker, runStatusRules } from './tracker.js';
import { initBackup, refreshBackupReminder } from './backup.js';
import { requestPersistence } from './db.js';

const VIEWS = ['profile', 'new-job', 'documents', 'tracker', 'settings', 'help'];
const DEFAULT_VIEW = 'profile';

// Views that need to refresh each time they are shown, because another
// view may have changed what they depend on.
// Each receives the address parts after the view name: #documents/abc/cv
// gives ['abc', 'cv'].
const ON_SHOW = {
  'new-job': showNewJob,
  documents: showDocuments,
  tracker: showTracker,
};

function currentView() {
  return window.location.hash.replace('#', '').split('/')[0];
}

// Run the automatic status rules, then refresh the tracker if it is on
// screen and something changed.
async function updateStatuses() {
  try {
    const changed = await runStatusRules();
    if (changed && currentView() === 'tracker') showViewFromHash();
  } catch (error) {
    console.error(error);
  }
}

// The part of the address after # decides which view is shown,
// for example index.html#tracker. Refreshing keeps you on the same view,
// and the browser's back button works between views.
function showViewFromHash() {
  const [requested, ...params] = window.location.hash.replace('#', '').split('/');
  const current = VIEWS.includes(requested) ? requested : DEFAULT_VIEW;
  flushDocumentSave();  // never lose a document edit when changing view

  document.querySelectorAll('.view').forEach((section) => {
    section.hidden = section.dataset.view !== current;
  });
  document.querySelectorAll('.site-nav a').forEach((link) => {
    if (link.dataset.view === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  if (ON_SHOW[current]) ON_SHOW[current](params);
  refreshBackupReminder();
  window.scrollTo(0, 0);
}

async function showStorageStatus() {
  const messages = {
    granted: 'Storage: protected from automatic clean-up by this browser.',
    denied: 'Storage: this browser may clear your data if space runs low. Export a backup regularly.',
    unsupported: 'Storage: this browser cannot protect your data from clean-up. Export a backup regularly.',
  };
  try {
    const result = await requestPersistence();
    document.getElementById('storage-status').textContent = messages[result];
  } catch (error) {
    console.error(error);
  }
}

function showStartupProblem(text) {
  const box = document.getElementById('startup-problem');
  box.textContent = text;
  box.hidden = false;
}

async function start() {
  document.addEventListener('storage-outdated', () => showStartupProblem(
    'This app was updated in another tab. Reload this page to keep working.'));
  try {
    initDocuments();
    initTracker();
    initBackup();
    await Promise.all([initProfile(), initSettings(), initNewJob(), updateStatuses()]);
  } catch (error) {
    // Show the page anyway, with a message, rather than a blank screen.
    console.error(error);
    showStartupProblem(error.message === 'blocked'
      ? 'The app needs to update its storage, but another tab or window still has it open. Close every other tab with this app in it, then reload this page.'
      : 'Part of the app could not start. Press Ctrl + Shift + R to reload with fresh files. If this keeps happening, check that your browser allows this site to store data.');
  }
  window.addEventListener('hashchange', showViewFromHash);
  // A tab can stay open for days. When it is looked at again, the date may
  // have changed, so the rules run again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') updateStatuses();
  });
  showViewFromHash();
  showStorageStatus();
}

start();
