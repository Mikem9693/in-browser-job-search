// mock-data.js: sample answers for mock mode, shaped exactly like real
// Claude API responses. Lets the app be built, tested and demonstrated
// without an API key or any cost. Every person and company here is fictional.

// Wraps a JSON object the way the API returns a structured reply.
function reply(object) {
  return {
    id: 'msg_mock',
    type: 'message',
    role: 'assistant',
    model: 'mock',
    content: [{ type: 'text', text: JSON.stringify(object) }],
    stop_reason: 'end_turn',
    usage: { input_tokens: 0, output_tokens: 0 },
  };
}

// Mock mode returns the same score every time. To see the below-threshold
// layout, raise the threshold in Settings above 72.
const score = {
  company: 'Northwind Housing Association',
  jobTitle: 'Head of Operations',
  score: 72,
  summary: 'A strong operational fit: the profile shows multi-site service delivery and budget ownership at the right scale. The main gap is direct experience of housing regulation.',
  reasoning: 'Most essential requirements are clearly evidenced, including leading teams of over 40 people and owning a budget of a similar size. Process improvement is a standout strength. The role asks for knowledge of the social housing regulatory framework, which the profile does not mention, and that holds the score below the mid-70s.',
  matches: [
    { requirement: 'Leading large, multi-site operational teams', evidence: 'Managed 45 staff across three sites as Operations Manager.' },
    { requirement: 'Budget ownership', evidence: 'Owned a £3.2m annual operating budget.' },
    { requirement: 'Improving processes and performance', evidence: 'Cut average case handling time by 30%.' },
  ],
  gaps: [
    { requirement: 'Knowledge of social housing regulation', note: 'Not in the profile. Worth addressing in a cover letter if there is related experience.' },
    { requirement: 'Board reporting', note: 'The profile mentions senior reporting but not to a board directly.' },
  ],
};

const cv = {
  profileStatement: 'Operations leader with eight years of experience running multi-site services. Known for steady delivery, clear reporting and practical process improvement.',
  keySkills: ['Operational leadership', 'Budget management', 'Process improvement', 'Stakeholder reporting', 'Service delivery'],
  experience: [
    {
      role: 'Operations Manager',
      organisation: 'Riverside Community Services',
      dates: '2019 to present',
      bullets: [
        'Led 45 staff across three sites, keeping service levels above target through two restructures.',
        'Owned a £3.2m operating budget and delivered a 4% saving in the first year.',
        'Redesigned case handling, cutting average handling time by 30%.',
      ],
    },
    {
      role: 'Service Team Leader',
      organisation: 'Eastgate Council',
      dates: '2015 to 2019',
      bullets: [
        'Managed a team of 12 handling resident enquiries.',
        'Introduced weekly performance reporting adopted across the department.',
      ],
    },
  ],
  qualifications: ['CMI Level 5 Diploma in Management and Leadership'],
  education: ['BA (Hons) Business Management, University of Leeds'],
};

const letter = {
  brief: {
    leadWith: ['Multi-site team leadership', 'Budget ownership at a similar scale'],
    addressGaps: ['Housing regulation: mention transferable experience of regulated public services.'],
    avoid: ['Claiming direct housing sector experience'],
  },
  letter: {
    greeting: 'Dear Hiring Manager,',
    paragraphs: [
      'I would like to be considered for the Head of Operations role at Northwind Housing Association. I lead multi-site services day to day, and your focus on dependable, resident-centred operations matches the work I do now.',
      'At Riverside Community Services I lead 45 staff across three sites and own a £3.2m budget. In my first year I delivered a 4% saving while keeping every service above target.',
      'I also redesigned our case handling process, which cut average handling time by 30%. I would bring the same practical approach to your service improvement plans.',
      'I have worked within regulated public services throughout my career and would welcome the chance to discuss how that experience applies to housing.',
    ],
    signOff: 'Yours faithfully,',
  },
};

export const MOCK_RESPONSES = {
  score: reply(score),
  cv: reply(cv),
  letter: reply(letter),
};
