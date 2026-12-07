// profile.js: builds the profile form, loads and saves it, and works out
// how complete it is.

import { getAll, putMany } from './db.js';

// The form is built from this list. To add, remove or reorder a field,
// change it here: the form, saving and the completeness meter all follow.
// Weights add up to 100 and drive the completeness meter.
export const PROFILE_FIELDS = [
  {
    id: 'name', group: 'about', label: 'Full name', kind: 'input',
    weight: 5, required: true,
    hint: 'Used in file names, for example "Jane Smith CV - Acme".',
  },
  {
    // Added in milestone 3. Never sent to Claude: the app adds it to
    // printed CVs and letters itself, so Claude has no need to see it.
    id: 'contact', group: 'about', label: 'Contact details', kind: 'input',
    weight: 5, sendToClaude: false,
    hint: 'One line for the top of your CV, for example "London · 07700 900123 · jane@example.com".',
  },
  {
    id: 'cv', group: 'about', label: 'Master CV', kind: 'textarea', rows: 14,
    weight: 30, required: true,
    hint: 'Paste your full CV as text, without your phone number, email or address: those go in Contact details. Include everything else: the tailoring step chooses what to use for each role.',
  },
  {
    id: 'achievements', group: 'about', label: 'Achievements', kind: 'textarea', rows: 8,
    weight: 20,
    hint: 'Specific results with figures, for example "Cut monthly reporting time by 40%". These make tailored CVs stronger.',
  },
  {
    id: 'qualifications', group: 'about', label: 'Qualifications and certifications', kind: 'textarea', rows: 4,
    weight: 10,
    hint: 'Degrees, professional qualifications, security clearance and similar.',
  },
  {
    id: 'linkedin', group: 'about', label: 'LinkedIn summary', kind: 'textarea', rows: 5,
    weight: 5,
    hint: 'Your About section, or anything else that describes how you present yourself.',
  },
  {
    id: 'targetRoles', group: 'preferences', label: 'Target roles', kind: 'textarea', rows: 2,
    weight: 5,
    hint: 'For example "Head of Operations, Programme Director, Chief of Staff".',
  },
  {
    id: 'locations', group: 'preferences', label: 'Locations and working pattern', kind: 'textarea', rows: 2,
    weight: 5,
    hint: 'For example "London or remote; open to relocation to Paris".',
  },
  {
    id: 'salaryFloor', group: 'preferences', label: 'Minimum salary', kind: 'input',
    weight: 5,
    hint: 'For example "£80,000".',
  },
  {
    id: 'dealBreakers', group: 'preferences', label: 'Deal-breakers', kind: 'textarea', rows: 3,
    weight: 5,
    hint: 'Things that rule a role out, for example "fluent German required" or "below senior level".',
  },
  {
    id: 'strengths', group: 'preferences', label: 'Strengths to weight', kind: 'textarea', rows: 3,
    weight: 5,
    hint: 'Things that make a role a better fit, for example "regulated sector" or "fully remote".',
  },
];

const GROUP_FIELDSETS = {
  about: 'fieldset-about',
  preferences: 'fieldset-preferences',
};

let hasUnsavedChanges = false;

// Build one labelled field. Text goes in with textContent and .value,
// never innerHTML, so nothing typed into the profile can run as code.
function buildField(field) {
  const wrapper = document.createElement('div');
  wrapper.className = 'field';

  const label = document.createElement('label');
  label.htmlFor = `field-${field.id}`;
  label.textContent = field.label;
  if (field.required) {
    const tag = document.createElement('span');
    tag.className = 'required-tag';
    tag.textContent = 'Needed for scoring';
    label.append(' ', tag);
  }

  const control = document.createElement(field.kind === 'textarea' ? 'textarea' : 'input');
  control.id = `field-${field.id}`;
  control.name = field.id;
  if (field.kind === 'textarea') control.rows = field.rows || 4;
  else control.type = 'text';

  const hint = document.createElement('p');
  hint.className = 'hint';
  hint.id = `hint-${field.id}`;
  hint.textContent = field.hint;
  control.setAttribute('aria-describedby', hint.id);

  wrapper.append(label, hint, control);
  return wrapper;
}

function readForm(form) {
  const values = {};
  PROFILE_FIELDS.forEach((field) => {
    values[field.id] = form.elements[field.id].value;
  });
  return values;
}

// Work out completeness from the field weights.
export function calculateCompleteness(values) {
  let score = 0;
  const missingRequired = [];
  PROFILE_FIELDS.forEach((field) => {
    const filled = (values[field.id] || '').trim() !== '';
    if (filled) score += field.weight;
    else if (field.required) missingRequired.push(field.label);
  });
  return { score, missingRequired };
}

function updateMeter(form) {
  const { score, missingRequired } = calculateCompleteness(readForm(form));
  document.getElementById('completeness').value = score;
  document.getElementById('completeness-label').textContent = `${score}%`;
  document.getElementById('completeness-hint').textContent = missingRequired.length
    ? `Still needed before scoring: ${missingRequired.join(', ')}.`
    : 'Everything needed for scoring is in place. Extra detail still improves accuracy.';
}

function setStatus(text) {
  document.getElementById('save-status').textContent = text;
}

function formatTime(date) {
  return date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// The saved profile as { fieldId: text }, for the views that send it to Claude.
// Reads what is saved, not what is typed: unsaved edits are not used.
export async function getSavedProfile() {
  const values = {};
  (await getAll('profile')).forEach((record) => { values[record.section] = record.text; });
  return values;
}

async function loadProfile(form) {
  const records = await getAll('profile');
  records.forEach((record) => {
    const control = form.elements[record.section];
    if (control) control.value = record.text;
  });
  const latest = records.reduce((max, r) => (r.updatedAt > max ? r.updatedAt : max), '');
  if (latest) setStatus(`Last saved ${new Date(latest).toLocaleString('en-GB')}`);
}

async function saveProfile(form) {
  const now = new Date();
  const values = readForm(form);
  const records = PROFILE_FIELDS.map((field) => ({
    section: field.id,
    text: values[field.id],
    updatedAt: now.toISOString(),
  }));
  await putMany('profile', records);
  hasUnsavedChanges = false;
  setStatus(`Saved at ${formatTime(now)}`);
}

export async function initProfile() {
  const form = document.getElementById('profile-form');

  PROFILE_FIELDS.forEach((field) => {
    document.getElementById(GROUP_FIELDSETS[field.group]).append(buildField(field));
  });

  try {
    await loadProfile(form);
  } catch (error) {
    setStatus('Could not load your saved profile. Your browser may be blocking storage.');
    console.error(error);
  }
  updateMeter(form);

  form.addEventListener('input', () => {
    hasUnsavedChanges = true;
    setStatus('Unsaved changes');
    updateMeter(form);
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault(); // stop the browser reloading the page
    try {
      await saveProfile(form);
    } catch (error) {
      setStatus('Saving failed. Check that your browser allows this site to store data.');
      console.error(error);
    }
  });

  // Warn before leaving the page with unsaved edits.
  window.addEventListener('beforeunload', (event) => {
    if (hasUnsavedChanges) event.preventDefault();
  });
}
