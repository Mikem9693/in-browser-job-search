// settings.js: reading and saving settings, and the Settings view.

import { getAll, putItem } from './db.js';
import { testKey } from './api.js';
import { el } from './dom.js';

// Used whenever a setting has never been saved.
export const DEFAULTS = {
  apiKey: '',
  threshold: 55,
  closeAfterDays: 14,
  scoringModel: 'claude-haiku-5-5',
  writingModel: 'claude-sonnet-5-5',
  mockMode: false,
};

// The only models the app offers. A fixed list, not free text, so a typo
// cannot break requests and models billed differently (such as Fable)
// cannot be chosen by mistake. To offer a new model, add it here.
export const MODELS = [
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', note: 'fastest, lowest cost' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', note: 'balanced cost and quality' },
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', note: 'most capable, highest cost' },
];
const MODEL_SETTINGS = ['scoringModel', 'writingModel'];
const isKnownModel = (id) => MODELS.some((model) => model.id === id);

// Returns every setting as one plain object, with defaults filled in.
// Settings are read fresh each time, so a change in one view is seen
// straight away by the others.
export async function loadSettings() {
  const records = await getAll('settings');
  const settings = { ...DEFAULTS };
  records.forEach((record) => { settings[record.key] = record.value; });
  // A model saved before the list existed, or from an imported backup,
  // may not be on it: fall back to the default rather than send it.
  MODEL_SETTINGS.forEach((key) => {
    if (!isKnownModel(settings[key])) settings[key] = DEFAULTS[key];
  });
  return settings;
}

export function saveSetting(key, value) {
  return putItem('settings', { key, value });
}

// ----- The Settings view -----

// Number fields: the allowed range for each, so a typo cannot save
// a threshold of 500 or a closing period of -3 days.
const NUMBER_LIMITS = {
  threshold: { min: 0, max: 100 },
  closeAfterDays: { min: 1, max: 365 },
};

function setStatus(id, text) {
  document.getElementById(id).textContent = text;
}

function readNumber(input) {
  const { min, max } = NUMBER_LIMITS[input.name];
  const value = Number(input.value);
  if (input.value.trim() === '' || !Number.isInteger(value) || value < min || value > max) {
    return null;
  }
  return value;
}

async function saveField(input) {
  let value;
  if (input.type === 'checkbox') value = input.checked;
  else if (input.type === 'number') value = readNumber(input);
  else value = input.value.trim();
  if (MODEL_SETTINGS.includes(input.name) && !isKnownModel(value)) return;

  if (value === null) {
    const { min, max } = NUMBER_LIMITS[input.name];
    setStatus('settings-status', `Not saved: enter a whole number from ${min} to ${max}.`);
    return;
  }
  if (input.name === 'apiKey') setStatus('key-status', '');
  await saveSetting(input.name, value);
  setStatus('settings-status', 'Saved.');
}

// Fills a model drop-down from MODELS, marking the default as recommended.
function fillModelOptions(select) {
  const recommended = DEFAULTS[select.name];
  select.replaceChildren(...MODELS.map((model) => el('option', {
    value: model.id,
    text: `${model.name} (${model.note}${model.id === recommended ? ', recommended' : ''})`,
  })));
}

function fillForm(form, settings) {
  Object.entries(settings).forEach(([key, value]) => {
    const input = form.elements[key];
    if (!input) return;
    if (input.type === 'checkbox') input.checked = value;
    else input.value = value;
  });
}

function setUpShowKey(form) {
  const button = document.getElementById('show-key');
  button.addEventListener('click', () => {
    const input = form.elements.apiKey;
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    button.textContent = showing ? 'Show' : 'Hide';
    button.setAttribute('aria-pressed', String(!showing));
  });
}

function setUpTestKey(form) {
  const button = document.getElementById('test-key');
  button.addEventListener('click', async () => {
    button.disabled = true;
    setStatus('key-status', 'Testing your key…');
    try {
      await saveField(form.elements.apiKey);  // test what is in the box now
      await testKey();
      setStatus('key-status', 'Your key works.');
    } catch (error) {
      setStatus('key-status', error.message);
    } finally {
      button.disabled = false;
    }
  });
}

export async function initSettings() {
  const form = document.getElementById('settings-form');
  MODEL_SETTINGS.forEach((key) => fillModelOptions(form.elements[key]));
  try {
    fillForm(form, await loadSettings());
  } catch (error) {
    setStatus('settings-status', 'Could not load your settings. Your browser may be blocking storage.');
    console.error(error);
  }

  // Save each field as soon as it changes: there is no Save button to forget.
  form.addEventListener('change', async (event) => {
    if (!event.target.name) return;  // only named fields are settings
    try {
      await saveField(event.target);
    } catch (error) {
      setStatus('settings-status', 'Saving failed. Check that your browser allows this site to store data.');
      console.error(error);
    }
  });
  form.addEventListener('submit', (event) => event.preventDefault());

  setUpShowKey(form);
  setUpTestKey(form);
}
