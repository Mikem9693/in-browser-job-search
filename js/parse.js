// parse.js: turns Claude's text reply into checked data.
// Pure functions: no page, storage or network, so they are easy to test.
// Structured outputs should make the reply valid already; these checks are
// a safety net, because the page must never break on an unexpected answer.

export class UnreadableReply extends Error {
  constructor(reason) {
    // The reason is a fixed phrase from this file (never reply or profile
    // text), so it is safe to show and helps when reporting a problem.
    super(`Claude's answer could not be read (${reason}). Try again.`);
    this.name = 'UnreadableReply';
    this.reason = reason;
  }
}

// Removes ```json fences, which models sometimes add around JSON.
function stripFences(text) {
  return text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
}

export function parseJsonReply(text) {
  try {
    return JSON.parse(stripFences(text || ''));
  } catch {
    throw new UnreadableReply('not JSON');
  }
}

function isString(value) {
  return typeof value === 'string';
}

function checkStrings(object, fields) {
  fields.forEach((field) => {
    if (!isString(object?.[field])) throw new UnreadableReply(`missing ${field}`);
  });
}

// Keeps only list items with the expected text fields; drops broken ones.
function cleanList(list, fields) {
  if (!Array.isArray(list)) throw new UnreadableReply('missing list');
  return list.filter((item) => fields.every((field) => isString(item?.[field])));
}

export function clampScore(value) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) throw new UnreadableReply('score not a number');
  return Math.min(100, Math.max(0, number));
}

export function checkScoreResult(data) {
  checkStrings(data, ['company', 'jobTitle', 'summary', 'reasoning']);
  return {
    company: data.company.trim(),
    jobTitle: data.jobTitle.trim(),
    score: clampScore(data.score),
    summary: data.summary.trim(),
    reasoning: data.reasoning.trim(),
    matches: cleanList(data.matches, ['requirement', 'evidence']),
    gaps: cleanList(data.gaps, ['requirement', 'note']),
  };
}

function stringArray(list) {
  if (!Array.isArray(list)) throw new UnreadableReply('missing list');
  return list.filter(isString).map((s) => s.trim()).filter(Boolean);
}

export function checkCv(data) {
  checkStrings(data, ['profileStatement']);
  if (!Array.isArray(data.experience)) throw new UnreadableReply('missing experience');
  return {
    profileStatement: data.profileStatement.trim(),
    keySkills: stringArray(data.keySkills),
    experience: data.experience
      .filter((job) => ['role', 'organisation', 'dates'].every((f) => isString(job?.[f])))
      .map((job) => ({
        role: job.role.trim(),
        organisation: job.organisation.trim(),
        dates: job.dates.trim(),
        bullets: stringArray(job.bullets || []),
      })),
    qualifications: stringArray(data.qualifications),
    education: stringArray(data.education),
  };
}

export function checkLetter(data) {
  const { brief, letter } = data || {};
  checkStrings(letter, ['greeting', 'signOff']);
  return {
    brief: {
      leadWith: stringArray(brief?.leadWith || []),
      addressGaps: stringArray(brief?.addressGaps || []),
      avoid: stringArray(brief?.avoid || []),
    },
    letter: {
      greeting: letter.greeting.trim(),
      paragraphs: stringArray(letter.paragraphs),
      signOff: letter.signOff.trim(),
    },
  };
}
