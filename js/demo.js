// demo.js: "Try with demo data" for visitors without an API key.
// Demo data goes into its own database (see db.js) and every Claude call
// returns a sample answer, so a visitor can try everything in seconds and
// leave nothing behind. All people and organisations here are fictional.

import {
  isDemo, startDemo, endDemo, deleteDemoDatabase, getAll, putMany,
} from './db.js';
import { MOCK_RESPONSES } from './mock-data.js';
import { parseJsonReply, checkCv, checkLetter, checkScoreResult } from './parse.js';
import { localIsoDate } from './status-rules.js';

const PROFILE = {
  name: 'Jordan Taylor',
  contact: 'Leeds · 07700 900456 · jordan.taylor@example.com',
  cv: `Jordan Taylor
Operations Manager, Riverside Community Services, 2019 to present
- Lead 45 staff across three sites delivering community support services.
- Own a £3.2m annual operating budget.
- Redesigned case handling, cutting average handling time by 30%.

Service Team Leader, Eastgate Council, 2015 to 2019
- Managed a team of 12 handling resident enquiries.
- Introduced weekly performance reporting adopted across the department.

Education: BA (Hons) Business Management, University of Leeds`,
  achievements: 'Delivered a 4% budget saving in my first year while keeping every service above target.\nCut average case handling time by 30%.',
  qualifications: 'CMI Level 5 Diploma in Management and Leadership',
  targetRoles: 'Head of Operations, Operations Director, Service Delivery Manager',
  locations: 'Leeds or hybrid; open to Manchester',
  salaryFloor: '£55,000',
  dealBreakers: 'Fully office-based roles more than an hour from Leeds',
  strengths: 'Public or third sector; multi-site services',
};

const sample = (purpose, check) => check(parseJsonReply(MOCK_RESPONSES[purpose].content[0].text));

function daysAgo(n) {
  const date = new Date();
  date.setDate(date.getDate() - n);
  return localIsoDate(date);
}

function application(id, fields) {
  return {
    id,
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
    passedSift: '',
    notes: '',
    createdManually: false,
    ...fields,
  };
}

function demoApplications() {
  const scored = sample('score', checkScoreResult);
  return [
    application('demo-1', {
      ...scored,
      jobDescription: 'Head of Operations, Northwind Housing Association (fictional). Lead operational teams across our sites, own the operating budget, report to the board, and ensure compliance with social housing regulation.',
      cv: { sections: sample('cv', checkCv), approved: false, approvedAt: null },
      letter: { sections: sample('letter', checkLetter), approved: false, approvedAt: null },
    }),
    application('demo-2', {
      company: 'Harbour Health Trust', jobTitle: 'Operations Director', score: 81,
      summary: 'A strong fit for a multi-site public sector operations role.',
      reasoning: 'Leadership scale and budget ownership match well. Some NHS-specific knowledge is missing.',
      matches: [{ requirement: 'Multi-site leadership', evidence: 'Leads 45 staff across three sites.' }],
      gaps: [{ requirement: 'NHS experience', note: 'Not in the profile.' }],
      appliedAt: daysAgo(20), status: 'Interview', statusSetBy: 'user', passedSift: 'Yes',
      notes: 'Panel interview booked. Prepare budget examples.',
    }),
    application('demo-3', {
      company: 'Kestrel Logistics', jobTitle: 'Service Delivery Manager', score: 64,
      summary: 'A reasonable fit, though the logistics sector is new.',
      appliedAt: daysAgo(5), status: 'Waiting',
    }),
    application('demo-4', {
      company: 'Greenway Council', jobTitle: 'Head of Customer Services', score: 58,
      summary: 'Meets some requirements; the role is larger than current experience.',
      appliedAt: daysAgo(30), status: 'Closed', passedSift: 'No',
    }),
    application('demo-5', {
      company: 'Brightside Charity', jobTitle: 'Operations Lead', createdManually: true,
      appliedVia: 'Recruiter: Example Talent', appliedAt: daysAgo(12), status: 'Rejected', statusSetBy: 'user', passedSift: 'Yes',
      notes: 'Reached final interview. Feedback: strong, but another candidate had charity finance experience.',
    }),
  ];
}

// Fills the demo database the first time a demo tab opens it.
async function seedIfEmpty() {
  if ((await getAll('profile')).length) return;
  const now = new Date().toISOString();
  await putMany('profile', Object.entries(PROFILE).map(([section, text]) => ({ section, text, updatedAt: now })));
  await putMany('settings', [
    { key: 'mockMode', value: true },
    { key: 'lastExportAt', value: now },  // no backup nagging in the demo
  ]);
  await putMany('applications', demoApplications());
}

// Called at start-up, before any view loads data.
export async function prepareStorage() {
  if (isDemo()) {
    await seedIfEmpty();
  } else {
    await deleteDemoDatabase();
  }
}

export function initDemo() {
  const demo = isDemo();
  document.getElementById('demo-banner').hidden = !demo;
  document.body.classList.toggle('demo', demo);

  document.getElementById('exit-demo').addEventListener('click', async () => {
    await endDemo();
    window.location.hash = '#profile';
    window.location.reload();
  });
  document.querySelectorAll('[data-start-demo]').forEach((button) => {
    button.addEventListener('click', () => {
      startDemo();
      window.location.hash = '#tracker';
      window.location.reload();
    });
  });
}

// The offer is shown to people who have not started a profile.
export function updateDemoOffer(profileHasName) {
  document.getElementById('demo-offer').hidden = isDemo() || profileHasName;
}
