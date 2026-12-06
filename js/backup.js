// backup.js: export everything to a file, import it back, and remind the
// user to do so. Browser storage can be cleared (Safari deletes it after
// 7 days without a visit), so the backup file is the only safe copy.

import { getAll, replaceAll } from './db.js';
import { saveSetting, loadSettings } from './settings.js';
import { STATUSES, listApplications } from './applications.js';
import { localIsoDate } from './status-rules.js';
import { el, setText } from './dom.js';

const APP_ID = 'in-browser-job-search';
// Raise this if the backup's structure changes, and teach importBackup to
// read the older versions. Old backups must always stay readable.
const FORMAT_VERSION = 1;
const SUPPORTED_VERSIONS = [1];

const REMINDER_DAYS = 7;
const REMINDER_APPLICATIONS = 10;

// ----- Pure functions (tested in tests/unit.html) -----

export class BackupProblem extends Error {
  constructor(message) {
    super(message);
    this.name = 'BackupProblem';
  }
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v) => typeof v === 'string';

// Checks a parsed backup file. Returns its counts, or throws a
// BackupProblem with a message the user can act on.
export function validateBackup(data) {
  if (!isObject(data) || data.app !== APP_ID) {
    throw new BackupProblem('This file is not a backup from In-browser job search. Choose a file whose name starts "in-browser-job-search-backup".');
  }
  if (!SUPPORTED_VERSIONS.includes(data.formatVersion)) {
    throw new BackupProblem(`This backup uses format ${data.formatVersion}, which this version of the app cannot read. Use the latest version of the app.`);
  }
  const damaged = () => new BackupProblem('This backup file is damaged and cannot be imported. Try an earlier backup.');
  if (!Array.isArray(data.settings) || !data.settings.every((r) => isObject(r) && isString(r.key))) throw damaged();
  if (!Array.isArray(data.profile) || !data.profile.every((r) => isObject(r) && isString(r.section) && isString(r.text))) throw damaged();
  if (!Array.isArray(data.applications)
    || !data.applications.every((r) => isObject(r) && isString(r.id) && STATUSES.includes(r.status))) throw damaged();
  return {
    applications: data.applications.length,
    profileSections: data.profile.filter((r) => r.text.trim()).length,
    hasKey: data.settings.some((r) => r.key === 'apiKey' && r.value),
    exportedAt: data.exportedAt,
  };
}

// Returns the reminder text to show, or null if no reminder is due.
export function backupReminder(lastExportAt, applications, now = new Date()) {
  if (!lastExportAt) {
    return applications.length ? 'You have not made a backup yet. Export now?' : null;
  }
  const days = Math.floor((now - new Date(lastExportAt)) / 86400000);
  if (days >= REMINDER_DAYS) return `Last backup ${days} days ago. Export now?`;
  const since = applications.filter((app) => app.createdAt > lastExportAt).length;
  if (since >= REMINDER_APPLICATIONS) return `${since} applications added since your last backup. Export now?`;
  return null;
}

// ----- Export -----

function download(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportBackup({ includeKey = false } = {}) {
  const exportedAt = new Date().toISOString();
  const [settings, profile, applications] = await Promise.all([
    getAll('settings'), getAll('profile'), getAll('applications'),
  ]);
  const data = {
    app: APP_ID,
    formatVersion: FORMAT_VERSION,
    exportedAt,
    settings: settings
      .filter((r) => includeKey || r.key !== 'apiKey')
      .filter((r) => r.key !== 'lastExportAt'),
    profile,
    applications,
  };
  download(`${APP_ID}-backup-${localIsoDate()}.json`, JSON.stringify(data, null, 2));
  await saveSetting('lastExportAt', exportedAt);
  await refreshBackupReminder();
}

// ----- Import -----

let pendingImport = null;

async function importPending() {
  const data = pendingImport;
  if (!data) return;
  // A backup made without the key keeps the key already in this browser,
  // so restoring on the same computer does not mean re-entering it.
  const { apiKey } = await loadSettings();
  const settings = data.settings.filter((r) => r.key !== 'lastExportAt');
  const backupHasKey = settings.some((r) => r.key === 'apiKey' && r.value);
  if (!backupHasKey && apiKey) settings.push({ key: 'apiKey', value: apiKey });
  settings.push({ key: 'lastExportAt', value: data.exportedAt || new Date().toISOString() });

  await replaceAll({ settings, profile: data.profile, applications: data.applications });
  // Every view shows stored data, so a fresh start is the simplest way to
  // make sure nothing on screen is out of date.
  window.location.hash = '#tracker';
  window.location.reload();
}

function showImportPreview(counts) {
  const replace = el('button', { type: 'button', id: 'import-confirm', text: 'Replace everything' });
  const cancel = el('button', { type: 'button', className: 'secondary', text: 'Cancel' });
  replace.addEventListener('click', async () => {
    replace.disabled = true;
    try {
      await importPending();
    } catch (error) {
      setText('backup-status', 'Import failed. Nothing was changed.');
      console.error(error);
      replace.disabled = false;
    }
  });
  cancel.addEventListener('click', () => {
    pendingImport = null;
    document.getElementById('import-preview').replaceChildren();
    document.getElementById('import-file').value = '';
    setText('backup-status', 'Import cancelled. Nothing was changed.');
  });
  const when = counts.exportedAt ? new Date(counts.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'an unknown date';
  document.getElementById('import-preview').replaceChildren(el('div', { className: 'callout' },
    el('p', { text: `Backup from ${when}: ${counts.applications} applications, ${counts.profileSections} profile sections${counts.hasKey ? ', and an API key' : ''}.` }),
    el('p', { text: 'Importing replaces everything in this browser: your profile, applications and settings.' }),
    el('div', { className: 'form-actions' }, replace, cancel)));
  replace.focus();
}

async function readImportFile(file) {
  pendingImport = null;
  document.getElementById('import-preview').replaceChildren();
  if (!file) return;
  try {
    let data;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new BackupProblem('This file is not a backup from In-browser job search, or it is damaged. Choose a .json backup file.');
    }
    const counts = validateBackup(data);
    pendingImport = data;
    setText('backup-status', '');
    showImportPreview(counts);
  } catch (error) {
    setText('backup-status', error.name === 'BackupProblem' ? error.message : 'This file could not be read. Nothing was changed.');
    if (error.name !== 'BackupProblem') console.error(error);
  }
}

// ----- Reminder banner and Settings section -----

let dismissed = false;  // until the page is next opened

async function describeLastExport() {
  const { lastExportAt } = await loadSettings();
  setText('last-backup', lastExportAt
    ? `Last backup: ${new Date(lastExportAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.`
    : 'No backup made yet.');
}

export async function refreshBackupReminder() {
  try {
    const [{ lastExportAt }, applications] = await Promise.all([loadSettings(), listApplications()]);
    const message = dismissed ? null : backupReminder(lastExportAt, applications);
    document.getElementById('backup-banner').hidden = !message;
    setText('backup-banner-text', message || '');
    await describeLastExport();
  } catch (error) {
    console.error(error);
  }
}

export function initBackup() {
  document.getElementById('export-button').addEventListener('click', async () => {
    const includeKey = document.getElementById('export-include-key').checked;
    try {
      await exportBackup({ includeKey });
      setText('backup-status', includeKey
        ? 'Backup downloaded. It contains your API key: keep the file private.'
        : 'Backup downloaded. Your API key was left out.');
    } catch (error) {
      setText('backup-status', 'The backup could not be made. Try again.');
      console.error(error);
    }
  });
  document.getElementById('import-file').addEventListener('change', (event) => readImportFile(event.target.files[0]));

  document.getElementById('banner-export').addEventListener('click', async () => {
    try {
      await exportBackup();
      dismissed = true;
      await refreshBackupReminder();
    } catch (error) {
      console.error(error);
    }
  });
  document.getElementById('banner-dismiss').addEventListener('click', () => {
    dismissed = true;
    document.getElementById('backup-banner').hidden = true;
  });
}
