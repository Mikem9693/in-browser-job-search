// applications.js: creating, reading and saving application records.
// One place that knows the shape of a record (see build-plan.md), so every
// view creates records the same way.

import { getAll, getItem, putItem, deleteItem } from './db.js';

// The stages and statuses live in stages.js.
export { STATUSES } from './stages.js';

function blankRecord() {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    appliedAt: null,
    company: '',
    jobTitle: '',
    link: '',
    jobDescription: '',
    score: null,
    summary: '',
    reasoning: '',
    matches: [],
    gaps: [],
    cv: null,
    letter: null,
    appliedVia: 'Direct application',
    status: 'Draft',
    statusSetBy: 'app',
    endStage: '',     // for Rejected and Withdrawn: the stage it ended at
    noReply: false,   // true if the app rejected it for no reply
    notes: '',
    createdManually: false,
  };
}

// A Draft record from a scored job on the New job view.
export function recordFromScoredJob(job) {
  const { result } = job;
  return {
    ...blankRecord(),
    company: result.company,
    jobTitle: result.jobTitle,
    link: job.link.trim(),
    jobDescription: job.jobDescription,
    score: result.score,
    summary: result.summary,
    reasoning: result.reasoning,
    matches: result.matches,
    gaps: result.gaps,
  };
}

// A record for an application made without the AI steps.
export function manualRecord(fields) {
  return { ...blankRecord(), ...fields, createdManually: true };
}

export function getApplication(id) {
  return getItem('applications', id);
}

export function listApplications() {
  return getAll('applications');
}

export function saveApplication(record) {
  return putItem('applications', record);
}

export function deleteApplication(id) {
  return deleteItem('applications', id);
}
