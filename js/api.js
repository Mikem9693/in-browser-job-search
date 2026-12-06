// api.js: the ONLY file that talks to the network.
// Every call to Claude goes through callClaude, so the key handling,
// error messages and mock mode live in one place.
//
// Security: never log the key, the request headers or the request body.
// Errors shown to the user are built from the status code, not the request.

import { loadSettings } from './settings.js';
import { MOCK_RESPONSES } from './mock-data.js';
import { isDemo } from './db.js';

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2023-06-01';
const MOCK_DELAY_MS = 800;

// An error whose message is safe and helpful to show on the page.
export class FriendlyError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = 'FriendlyError';
    this.kind = kind;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function mockReply(purpose) {
  await wait(MOCK_DELAY_MS);
  const reply = MOCK_RESPONSES[purpose];
  if (!reply) throw new FriendlyError(`Mock mode has no sample answer for "${purpose}".`, 'mock');
  // structuredClone: hand back a copy, so callers cannot change the sample.
  return structuredClone(reply);
}

// Claude's error responses include a short explanation. It describes the
// request problem, not the request itself, so it is safe to show.
async function readErrorDetail(response) {
  try {
    const data = await response.json();
    return data?.error?.message || '';
  } catch {
    return '';
  }
}

async function errorFor(response) {
  const detail = await readErrorDetail(response);
  const status = response.status;
  if (status === 401) {
    return new FriendlyError('Your API key was rejected. Check it in Settings: it should start with "sk-ant-".', 'key');
  }
  if (status === 403) {
    return new FriendlyError('Your API key is not allowed to do this. Check its permissions in the Anthropic Console.', 'key');
  }
  if (status === 404) {
    return new FriendlyError('Claude did not recognise the model name. Check the models under Advanced in Settings.', 'model');
  }
  if (status === 429) {
    return new FriendlyError('Too many requests for your API key right now. Wait a minute, then try again.', 'rate');
  }
  if (status === 529 || status >= 500) {
    return new FriendlyError('Claude is busy or unavailable right now. Try again in a few minutes.', 'busy');
  }
  // 400 and anything else: usually credit or a setting. Claude's own words help most here.
  const suffix = detail ? ` Claude said: "${detail}"` : '';
  return new FriendlyError(`Claude could not handle the request.${suffix} If it mentions credit, add some in the Anthropic Console.`, 'request');
}

async function send(apiKey, body) {
  try {
    return await fetch(API_URL, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': API_VERSION,
        'content-type': 'application/json',
        // Required for calls straight from a web page. "Dangerous" because a
        // key in a page can be stolen by injected code: hence the strict
        // rules on innerHTML and third-party scripts.
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch {
    // fetch only throws when no answer arrived at all.
    const message = navigator.onLine
      ? 'Could not reach Claude. Check your internet connection, then try again.'
      : 'You appear to be offline. Reconnect to the internet, then try again.';
    throw new FriendlyError(message, 'network');
  }
}

// Sends one request to Claude and returns the parsed response.
// purpose names the sample answer to use in mock mode ("score", "cv"...).
// outputSchema, if given, asks Claude to reply with JSON matching it.
export async function callClaude({
  model, system, messages, maxTokens, purpose, outputSchema, allowMock = true,
}) {
  // Demo mode never calls the network, whatever the settings say.
  if (isDemo()) {
    if (!allowMock) throw new FriendlyError('Demo mode uses sample answers and never calls Claude. Exit the demo to test your own key.', 'demo');
    return mockReply(purpose);
  }
  const settings = await loadSettings();
  if (allowMock && settings.mockMode) return mockReply(purpose);
  if (!settings.apiKey) {
    throw new FriendlyError('No API key saved. Add your key in Settings, or turn on mock mode.', 'no-key');
  }

  const body = { model, max_tokens: maxTokens, messages };
  if (system) body.system = system;
  if (outputSchema) body.output_config = { format: { type: 'json_schema', schema: outputSchema } };

  const response = await send(settings.apiKey, body);
  if (!response.ok) throw await errorFor(response);
  const data = await response.json();
  // A reply that stopped early is incomplete JSON: say why, rather than
  // failing later with "could not be read".
  if (data.stop_reason === 'max_tokens' && maxTokens > 1) {
    throw new FriendlyError("Claude's answer was too long and got cut off. Try again; if it keeps happening, shorten the job description to the main duties and requirements, or trim long sections of your profile.", 'cut-off');
  }
  if (data.stop_reason === 'refusal') {
    throw new FriendlyError('Claude declined to answer this request. Check the job description is a normal job advert, then try again.', 'refusal');
  }
  return data;
}

// Joins the text parts of Claude's reply into one string.
export function replyText(response) {
  return (response.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('');
}

// The smallest possible request: one token from the scoring model.
// Mock mode is ignored, because the point is to check the real key.
export async function testKey() {
  const { scoringModel } = await loadSettings();
  await callClaude({
    model: scoringModel,
    messages: [{ role: 'user', content: 'Hi' }],
    maxTokens: 1,
    allowMock: false,
  });
}
