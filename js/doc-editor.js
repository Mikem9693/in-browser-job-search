// doc-editor.js: turns CV and letter sections into an editing form and a
// printable preview, and reads the form back into sections.
//
// Documents are stored as structured sections ({ profileStatement,
// experience: [...] }), not finished HTML. That keeps them safe (no markup
// from Claude is ever put into the page), editable field by field, and
// printable in one consistent layout.

import { el } from './dom.js';

// Multi-line text <-> lists: one item per line, blank lines ignored.
const toLines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);
const fromLines = (list) => list.join('\n');

// Paragraphs are separated by a blank line.
const toParagraphs = (text) => text.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, ' ').trim()).filter(Boolean);
const fromParagraphs = (list) => list.join('\n\n');

function field(id, labelText, control, hintText) {
  control.id = id;
  const wrapper = el('div', { className: 'field' }, el('label', { for: id, text: labelText }));
  if (hintText) {
    const hint = el('p', { className: 'hint', id: `${id}-hint`, text: hintText });
    control.setAttribute('aria-describedby', hint.id);
    wrapper.append(hint);
  }
  wrapper.append(control);
  return wrapper;
}

function textInput(name, value) {
  const input = el('input', { type: 'text', name, autocomplete: 'off' });
  input.value = value;
  return input;
}

function textArea(name, value, rows) {
  const area = el('textarea', { name, rows: String(rows) });
  area.value = value;
  return area;
}

// ----- CV -----

function experienceItem(job, index, onRemove) {
  const prefix = `cv-exp-${index}`;
  const remove = el('button', { type: 'button', className: 'secondary small', text: 'Remove this role' });
  remove.addEventListener('click', () => onRemove(index));
  return el('div', { className: 'exp-item', 'data-index': String(index) },
    el('h3', { className: 'mini-heading', text: `Role ${index + 1}` }),
    field(`${prefix}-role`, 'Job title', textInput('role', job.role)),
    field(`${prefix}-organisation`, 'Organisation', textInput('organisation', job.organisation)),
    field(`${prefix}-dates`, 'Dates', textInput('dates', job.dates)),
    field(`${prefix}-bullets`, 'Bullets', textArea('bullets', fromLines(job.bullets), 6), 'One bullet per line.'),
    remove);
}

export function readCvForm(form) {
  return {
    profileStatement: form.elements.profileStatement.value.trim(),
    keySkills: toLines(form.elements.keySkills.value),
    experience: [...form.querySelectorAll('.exp-item')].map((item) => ({
      role: item.querySelector('[name=role]').value.trim(),
      organisation: item.querySelector('[name=organisation]').value.trim(),
      dates: item.querySelector('[name=dates]').value.trim(),
      bullets: toLines(item.querySelector('[name=bullets]').value),
    })),
    qualifications: toLines(form.elements.qualifications.value),
    education: toLines(form.elements.education.value),
  };
}

// onChange(sections) runs after every edit, including adding or removing a role.
export function buildCvForm(sections, onChange) {
  const form = el('form', { className: 'doc-form', 'aria-label': 'Edit CV' });
  // Adding or removing a role rebuilds the form; focus is then moved on
  // purpose, so keyboard users are not dropped back at the top of the page.
  const rebuild = (next, focusId) => {
    form.replaceWith(buildCvForm(next, onChange));
    document.getElementById(focusId)?.focus();
    onChange(next);
  };
  const removeRole = (index) => {
    const next = readCvForm(form);
    next.experience.splice(index, 1);
    rebuild(next, 'cv-add-role');
  };
  const addRole = el('button', { type: 'button', id: 'cv-add-role', className: 'secondary small', text: 'Add a role' });
  addRole.addEventListener('click', () => {
    const next = readCvForm(form);
    next.experience.push({ role: '', organisation: '', dates: '', bullets: [] });
    rebuild(next, `cv-exp-${next.experience.length - 1}-role`);
  });

  form.append(
    field('cv-statement', 'Profile statement', textArea('profileStatement', sections.profileStatement, 5)),
    field('cv-skills', 'Key skills', textArea('keySkills', fromLines(sections.keySkills), 5), 'One skill per line.'),
    el('h2', { text: 'Experience' }),
    ...sections.experience.map((job, i) => experienceItem(job, i, removeRole)),
    addRole,
    field('cv-qualifications', 'Qualifications', textArea('qualifications', fromLines(sections.qualifications), 3), 'One per line.'),
    field('cv-education', 'Education', textArea('education', fromLines(sections.education), 3), 'One per line.'),
  );
  form.addEventListener('input', () => onChange(readCvForm(form)));
  form.addEventListener('submit', (event) => event.preventDefault());
  return form;
}

function listSection(title, items, className = '') {
  if (!items.length) return null;
  return el('section', { className: 'doc-section' },
    el('h2', { text: title }),
    el('ul', { className }, ...items.map((item) => el('li', { text: item }))));
}

// The name and contact line, shared by the CV and the letter so they match.
// Contact parts separated by bars, semicolons or dots (| ; · •) are
// shown with even separators; commas are left alone, as addresses use them.
function docHeader(person) {
  const parts = (person.contact || '').split(/\s*[|;·•]\s*/).filter(Boolean);
  return el('header', { className: 'doc-header' },
    el('h1', { text: person.name }),
    parts.length ? el('p', { className: 'doc-contact' },
      ...parts.flatMap((part, i) => (i ? [el('span', { className: 'doc-sep', 'aria-hidden': 'true', text: ' | ' }), part] : [part]))) : null);
}

function jobBlock(job) {
  return el('div', { className: 'doc-job' },
    el('div', { className: 'doc-job-head' },
      el('h3', { text: job.role || job.organisation }),
      job.dates ? el('p', { className: 'doc-dates', text: job.dates }) : null),
    job.role && job.organisation ? el('p', { className: 'doc-org', text: job.organisation }) : null,
    job.bullets.length ? el('ul', {}, ...job.bullets.map((b) => el('li', { text: b }))) : null);
}

export function buildCvPreview(sections, person) {
  const experience = sections.experience.filter((job) => job.role || job.organisation);
  return el('article', { className: 'doc-page doc-cv' },
    docHeader(person),
    sections.profileStatement ? el('section', { className: 'doc-section' }, el('h2', { text: 'Profile' }), el('p', { text: sections.profileStatement })) : null,
    listSection('Key skills', sections.keySkills, 'doc-skills'),
    experience.length ? el('section', { className: 'doc-section' },
      el('h2', { text: 'Experience' }),
      ...experience.map(jobBlock)) : null,
    listSection('Qualifications', sections.qualifications, 'doc-plain'),
    listSection('Education', sections.education, 'doc-plain'));
}

// ----- Cover letter -----

export function readLetterForm(form, brief) {
  return {
    brief,  // shown but not editable; kept so it survives saving
    letter: {
      greeting: form.elements.greeting.value.trim(),
      paragraphs: toParagraphs(form.elements.paragraphs.value),
      signOff: form.elements.signOff.value.trim(),
    },
  };
}

export function buildLetterForm(sections, onChange) {
  const form = el('form', { className: 'doc-form', 'aria-label': 'Edit cover letter' },
    field('letter-greeting', 'Greeting', textInput('greeting', sections.letter.greeting)),
    field('letter-paragraphs', 'Letter', textArea('paragraphs', fromParagraphs(sections.letter.paragraphs), 18),
      'Leave a blank line between paragraphs. Rewrite it in your own voice.'),
    field('letter-signoff', 'Sign-off', textInput('signOff', sections.letter.signOff)));
  form.addEventListener('input', () => onChange(readLetterForm(form, sections.brief)));
  form.addEventListener('submit', (event) => event.preventDefault());
  return form;
}

export function buildLetterPreview(sections, person) {
  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const { letter } = sections;
  return el('article', { className: 'doc-page doc-letter' },
    docHeader(person),
    el('p', { className: 'doc-date', text: today }),
    el('p', { text: letter.greeting }),
    ...letter.paragraphs.map((p) => el('p', { text: p })),
    el('p', { className: 'doc-signoff', text: letter.signOff }),
    el('p', { text: person.name }));
}

// The brief: advice for the user, shown beside the letter but never printed.
export function buildBrief(brief) {
  const part = (title, items) => (items.length
    ? [el('h3', { className: 'mini-heading', text: title }), el('ul', {}, ...items.map((i) => el('li', { text: i })))]
    : []);
  return el('aside', { className: 'brief no-print', 'aria-label': 'Brief for this letter' },
    el('h2', { text: 'Brief' }),
    el('p', { className: 'hint', text: 'Notes to guide your rewrite. Not included in the PDF.' }),
    ...part('Lead with', brief.leadWith),
    ...part('Address these gaps', brief.addressGaps),
    ...part('Avoid', brief.avoid));
}
