# Build plan: In-browser job search

The complete plan for building v1 and what follows it. Written to be handed to Claude Code one milestone at a time.

- **What and why:** see `docs/spec.md` (decisions, data safety, accounts, prompts).
- **How to work:** see `CLAUDE.md` (rules Claude Code follows in every session).
- **This file:** what to build, in what order, and how to know each milestone is done.

## How to use this plan

1. Open the repository in a terminal and start Claude Code.
2. Say: *"Read CLAUDE.md, docs/spec.md and docs/build-plan.md. Then plan milestone N and show me the plan before writing code."*
3. Review the plan, then let it build.
4. Test it yourself against the "Done when" list for that milestone.
5. Answer the learning checkpoint.
6. Commit, push, and ask Claude Code to update the status table below.

One milestone per session keeps each change small enough to review and understand.

## Status

| Milestone | Status |
| --- | --- |
| 1. Layout, profile and storage | Done (4 Dec 2026) |
| 2. Settings and match score | Built (4 Dec 2026). Mike to check with a real key |
| 3. Tailored documents and PDF export | Built (4 Dec 2026). Mike to check a real generation against the profile |
| 4. Tracker and status rules | Done (4 Dec 2026) |
| 5. Analytics, backup and reminders | Done (4 Dec 2026) |
| 6. Launch: demo mode, hardening, open source | Built (4 Dec 2026). Demo mode removed (6 Dec 2026). Go-live and portfolio steps (6 and 7) not started |

## Architecture

Static files only. No build step, no framework, no npm packages in the shipped app. JavaScript modules (`type="module"`), so it must be served from a web address (Live Server or `python -m http.server`).

```
index.html            One page; views switch on the # in the address
                      (#profile, #new-job, #documents, #tracker, #settings, #help)
favicon.svg           Site icon
README.md             What it is and how to run it
PRIVACY.md            M6: what is stored and where it goes
LICENSE               M6: MIT licence for the code
CLAUDE.md             Standing instructions for Claude Code
css/styles.css        Screen styles (copied design tokens from mikem9693.github.io)
css/print.css         M3: print styles for CV and letter PDFs
fonts/                M6: self-hosted Space Grotesk and IBM Plex Mono, with licences
js/app.js             Start-up, view switching, storage status
js/db.js              The ONLY file that touches IndexedDB
js/dom.js             Helpers for building page elements safely (no innerHTML)
js/profile.js         Profile form, built from PROFILE_FIELDS
js/settings.js        M2: API key, threshold, models, options
js/api.js             M2: the ONLY file that calls the Claude API
js/prompts.js         M2/M3: prompt templates and request builders
js/parse.js           M2: turns Claude's reply into checked data
js/newjob.js          M2: paste a job, score it, show the result
js/documents.js       M3: generate, edit, approve and export CV and letter
js/doc-editor.js      M3: editing form and print preview for CV and letter sections
js/page-fit.js        M3: checks a document fits its page limit when printed
js/applications.js    M4: create, read and save application records
js/tracker.js         M4: list, detail, statuses, manual applications
js/status-rules.js    M4: pure functions for automatic status changes
js/analytics.js       M5: outcome analysis
js/backup.js          M5: export, import, reminders
tests/unit.html       M4: in-browser tests for pure functions (no dependencies)
tests/unit.js         M4: the tests themselves
docs/                 spec.md, build-plan.md
```

### Data (IndexedDB database `in-browser-job-search`)

| Store | Key | Holds |
| --- | --- | --- |
| `settings` | `key` | `{ key, value }` records: apiKey, threshold (55), closeAfterDays (14), scoringModel, writingModel, mockMode, lastExportAt, applicationsSinceExport, currentJob |
| `profile` | `section` | `{ section, text, updatedAt }`, one per entry in `PROFILE_FIELDS` |
| `applications` | `id` | One record per application (below) |

**Application record:**

```
id                  crypto.randomUUID()
createdAt           ISO date-time
appliedAt           ISO date, set by Next stage from Draft (null for drafts)
company, jobTitle   strings
link                string or ""
jobDescription      full pasted text
score               0 to 100, or null for manual applications
summary, reasoning  strings
matches             [{ requirement, evidence }]
gaps                [{ requirement, note }]
cv                  { sections, approved, approvedAt } or null
letter              { sections, approved, approvedAt } or null
appliedVia          "Direct application" (default) or free text
status              Draft | Applied | Passed sift | Assessment | Interviewing | Offer | Accepted
                    | Rejected | Withdrawn   (see js/stages.js; changed 6 Dec 2026, DB_VERSION 2)
endStage            for Rejected and Withdrawn: the stage it ended at, otherwise ""
noReply             true if the app rejected it after closeAfterDays with no reply
statusSetBy         "app" | "user"
passedSift          removed 6 Dec 2026: the stage reached replaces it
notes               string
createdManually     true | false
```

**Changing the structure later:** raise `DB_VERSION` in `db.js` and add the change inside `onupgradeneeded`. Never rename a `PROFILE_FIELDS` id once data exists: saved data is stored under that id and would be orphaned.

### Claude API

- Endpoint: `POST https://api.anthropic.com/v1/messages`
- Headers: `x-api-key`, `anthropic-version: 2023-06-01`, `content-type: application/json`, `anthropic-dangerous-direct-browser-access: true`
- Default models (editable in Settings): scoring `claude-haiku-5-5`, writing `claude-sonnet-5-5`. **Confirm current model names, prompt caching and structured output support at docs.claude.com before building M2.**
- The profile goes in the `system` content as its own block with `cache_control: { type: "ephemeral" }`, so repeat calls reuse it. Caching only applies above a minimum prompt length; check the docs for the current minimum.
- The job description goes in `messages`.

---

## Milestone 1: Layout, profile and storage (done)

Built: page layout matching the portfolio site, view switching by address hash, profile form generated from `PROFILE_FIELDS`, completeness meter, saving all sections in one IndexedDB transaction, unsaved-changes warning, persistent storage request and status message.

---

## Milestone 2: Settings and match score

**Goal:** paste a job description and get a match score, summary, matches and gaps, using a real API key or mock mode.

### Build

1. **Settings view (`js/settings.js`)**
   - API key field (password type with a Show button), saved locally. A **Test key** button sends the smallest possible request (scoring model, `max_tokens: 1`) and reports success or the reason for failure.
   - Advice under the key field: set a monthly spending limit in the Anthropic Console (link to console.anthropic.com). API use is billed separately from Claude Pro or Max.
   - Threshold (number, 0 to 100, default 55). Days before closing (default 14).
   - Advanced (collapsed): scoring model, writing model, **Mock mode** toggle.
   - All settings saved as `{ key, value }` records.
2. **API layer (`js/api.js`)**
   - `callClaude({ model, system, messages, maxTokens })` returns the parsed response or throws a friendly error.
   - Friendly messages for: no key, 401 (key rejected), 429 (rate limit), 529 or 5xx (Claude busy, try again), network failure (offline).
   - Never log the key, request headers or full request body to the console.
   - **Mock mode:** if on, return a canned response from `js/mock-data.js` after a short delay, without calling the network. Used for testing and, later, the demo.
     - **Removed 6 Dec 2026** at Mike's request, with the toggle and `js/mock-data.js`. The app now always needs a key. Checks below that mention mock mode no longer apply.
3. **Prompts (`js/prompts.js`)**
   - `buildScoringRequest(profile, settings, jobDescription)` using the scoring prompt in the spec. The app fills `{threshold}` and the profile fields; empty profile sections are left out rather than sent blank.
4. **New job view (`js/newjob.js`)**
   - Job description textarea, optional link field, **Score this role** button.
   - The button is disabled, with a reason shown, until the profile's required fields are filled and a key is saved (or mock mode is on). The reason links to the right view.
   - Loading state while waiting. The button cannot be pressed twice.
   - Result: editable company and job title, the score (large), summary, and if at or above the threshold, reasoning plus matches and gaps as lists.
   - The current job (text, link and result) is saved to `settings` as `currentJob`, so a refresh does not lose it. A **Clear** button starts again.
   - A disabled **Create CV / letter** button with the note "Milestone 3".
5. **Reading Claude's answer**
   - Use structured outputs if the docs confirm support for the scoring model. Otherwise: strip any code fences, `JSON.parse`, and check every expected field exists. Clamp the score to 0 to 100.
   - If the answer cannot be read, show "Claude's answer could not be read. Try again." and keep the job description.

### Done when

- [ ] With mock mode on, scoring a pasted job shows the full result, with no network request.
- [ ] With a real key, **Test key** succeeds; a wrong key shows a clear "key rejected" message.
- [ ] A real job description returns a valid result in a few seconds.
- [ ] Below the threshold, only the score and summary show.
- [ ] Refreshing mid-way keeps the current job and its result.
- [ ] The key never appears in the console.
- [ ] Turning the network off gives a friendly message, not a crash.

### Learning checkpoint

Topics: `fetch` and `async`/`await`; HTTP status codes; why mock mode exists; why the profile is a cached block.

**Commit:** `Milestone 2: settings, API key and match score`

---

## Milestone 3: Tailored documents and PDF export

**Goal:** generate a tailored CV and/or cover letter, edit it, approve it, and save it as a clean PDF.

### Build

1. **Prompts:** add the CV and cover letter prompts below to `js/prompts.js`.
2. **Generate (`js/documents.js`)**
   - From the scored job: **Create CV**, **Create cover letter**, or both. Uses the writing model.
   - When the first document is generated, create the application record with status **Draft**, `statusSetBy: "app"`, and the score data from M2. Clear `currentJob`.
3. **Edit**
   - The document is shown as an editable form (one field per section; bullets one per line) beside a live preview. On narrow screens the preview sits below.
   - Edits save to the record automatically (short delay after typing stops).
   - Any edit after approval removes the approval, so the user must approve again.
4. **Approve and export**
   - **Approve** marks the document approved. **Save as PDF** is disabled until then, with a note explaining why.
   - Save as PDF sets `document.title` to `"[Full name] CV - [Company]"` or `"[Full name] Cover Letter - [Company]"` (browsers use the title as the suggested PDF file name), then calls `window.print()`.
   - `css/print.css`: prints only the document, **black on white** (not the site's dark theme), A4, sensible margins, single column, standard headings, real text, no colour backgrounds. Readable by applicant tracking systems.
5. **CV layout:** name and contact line, profile statement, key skills, experience (role, organisation, dates, bullets), qualifications, education. UK conventions: no photo, no date of birth, no marital status.

### CV prompt (draft, writing model)

Fixed part (cached), after the same `<candidate_profile>` block as scoring:

```
You write tailored CVs. Use only facts in the candidate profile.
Never invent employers, dates, qualifications, figures or
achievements. You may reword, reorder and select.

For the job description provided:
- Lead with the experience and achievements most relevant to
  the role's stated requirements.
- Use the employer's language where it truthfully describes
  the candidate's experience.
- Keep it to two A4 pages: favour fewer, stronger bullets.
- Each bullet: an action, what it involved, and a result, using
  figures from the profile where they exist.
- UK conventions and UK English. No photo, date of birth or
  marital status.

Return JSON only, matching this structure:
{ "profileStatement": "",
  "keySkills": [""],
  "experience": [{ "role": "", "organisation": "", "dates": "",
                   "bullets": [""] }],
  "qualifications": [""],
  "education": [""] }
```

Changing part: the job description, plus the matches and gaps from scoring.

### Cover letter prompt (draft, writing model)

```
You draft cover letters for the candidate to rewrite in their own
voice. Use only facts in the candidate profile. Never invent
experience, figures or motivations.

First write a short brief, then the letter:
- Brief: the 2 or 3 strengths to lead with, the gaps worth
  addressing and how, and anything to avoid.
- Letter: under 350 words, UK English, plain and direct.
  Opening: the role and why this candidate fits in one or two
  sentences. Middle: two specific examples with results. Close:
  a simple, confident ending. No clichés ("I am writing to
  apply", "passionate", "team player").

Return JSON only:
{ "brief": { "leadWith": [""], "addressGaps": [""],
             "avoid": [""] },
  "letter": { "greeting": "", "paragraphs": [""],
              "signOff": "" } }
```

The brief is shown to the user but never printed.

### Done when

- [ ] In mock mode, a CV and a letter generate, show in the editor and preview, and create one Draft record.
- [ ] Editing updates the preview immediately and survives a refresh.
- [ ] Save as PDF is disabled until Approve; editing after approval disables it again.
- [ ] The PDF is black on white, A4, contains only the document, has selectable text, and the suggested file name is "[Name] CV - [Company]".
- [ ] A real generation contains nothing that is not in the profile (check by hand against the profile).

### Learning checkpoint

Topics: print stylesheets and `@media print`; why approval resets after edits; why documents are stored as structured sections rather than finished HTML.

**Commit:** `Milestone 3: tailored CV and cover letter with approval and PDF export`

---

## Milestone 4: Tracker and status rules

**Goal:** every application in one list, with statuses that keep themselves up to date.

### Build

1. **Tracker view (`js/tracker.js`)**
   - List of applications: company, job title, score, status, applied date, days since applied.
   - Filter by status (default: everything except Withdrawn). Sort by applied date (newest first) or score.
   - Select an application to open its detail: job description, link, score details, documents (open in the editor from M3), and editable status, passed sift, applied via and notes.
**Changed 6 Dec 2026:** statuses now follow the cycle in `js/stages.js` (Draft, Applied, Passed sift, Assessment, Interviewing, Offer, Accepted, plus Rejected and Withdrawn with the stage they ended at). Each tracker row has **Next stage** and **Rejected** buttons. Closed became "Rejected at Applied (no reply)", and the passed sift field was removed. Old records are converted by `migrateRecord` in the DB_VERSION 2 upgrade and when importing format 1 backups. The original rules below are kept for history.

2. **Mark as applied:** on Draft records. Sets `appliedAt` to today, status Waiting, `statusSetBy: "app"`.
3. **User status changes:** choosing Interview, Rejected, Offer or Withdrawn sets `statusSetBy: "user"`. Interview or Offer sets passed sift to Yes; Rejected leaves it for the user to choose.
4. **Automatic rules (`js/status-rules.js`)**, written as pure functions with no storage or page access:
   - `applyStatusRules(applications, today, closeAfterDays)` returns only the records that change.
   - Rule: status Waiting, `statusSetBy` app, and `appliedAt` at least `closeAfterDays` ago: set Closed, passed sift No.
   - Never change a record whose `statusSetBy` is user.
   - Run on start-up and whenever the tab becomes visible again (`visibilitychange`).
5. **Add application manually:** a short form (company, job title, link, applied via, applied date, status, notes) for applications that skip the AI steps. Sets `createdManually: true`.
6. **Delete** an application, with a confirmation step.
7. **Tests (`tests/unit.html`):** a plain page that runs checks on `status-rules.js` and `calculateCompleteness`, and shows pass or fail for each. Cover: exactly 14 days, 13 days, user-set status, Draft records, missing `appliedAt`.

### Done when

- [ ] Drafts from M3 appear in the tracker; Mark as applied moves them to Waiting.
- [ ] A Waiting record with an applied date 15 days ago becomes Closed on reload; one set by the user does not change.
- [ ] Leaving the tab open, then returning after the date changes, applies the rule (test by editing an applied date).
- [ ] Manual applications can be added, edited and deleted.
- [ ] All tests in `tests/unit.html` pass.

### Learning checkpoint

Topics: pure functions and why they are easy to test; `visibilitychange`; date arithmetic and time zones.

**Commit:** `Milestone 4: tracker, statuses and manual applications`

---

## Milestone 5: Analytics, backup and reminders

**Goal:** learn from outcomes, and never lose data.

### Build

1. **Analytics (`js/analytics.js`)**, shown at the top of the Tracker or in its own section:
   - Totals: applied (excludes Drafts), waiting, interviews, offers.
   - Funnel: applied, passed sift, interview, offer, with percentages.
   - Interview rate by score band: under 55, 55 to 64, 65 to 74, 75 to 84, 85 and over. Show the number of applications in each band, and mark bands with fewer than 5 as "too few to judge".
   - Simple bars drawn with HTML and CSS. No chart library.
2. **Export (`js/backup.js`)**
   - Downloads `in-browser-job-search-backup-YYYY-MM-DD.json` with `{ app, formatVersion, exportedAt, settings, profile, applications }`.
   - The API key is **left out by default**, with an option to include it and a warning that the file then contains a secret.
   - Updates `lastExportAt` and resets `applicationsSinceExport`.
3. **Import**
   - Checks the file is a backup from this app and a supported `formatVersion`.
   - Shows what it contains (counts) and asks for confirmation: **replace everything** (v1 only offers replace).
4. **Backup reminders**
   - Count new applications since the last export.
   - Show a dismissible banner when the last export is 7 or more days old, or 10 or more applications have been added since: "Last backup 9 days ago. Export now?"
   - Settings and the README explain the Safari 7-day rule.

### Done when

- [ ] Analytics match a hand count on a small test data set.
- [ ] Export, clear site data, import: everything returns, except the key if it was excluded.
- [ ] A file from another app, or a damaged file, is rejected with a clear message and nothing changes.
- [ ] The reminder banner appears and disappears according to the rules.

### Learning checkpoint

Topics: why the export has a format version; why the key is excluded by default; small samples and how to avoid over-reading them.

**Commit:** `Milestone 5: analytics, backup and reminders`

---

## Milestone 6: Launch: demo mode, hardening, open source

**Goal:** ready to make public, link from the portfolio and share.

### Build

1. **Demo mode:** a **Try with demo data** button for visitors without an API key. Uses a separate IndexedDB database (`in-browser-job-search-demo`) so demo data never mixes with real data, a fictional profile, a few fictional applications, and mock AI responses. A clear banner shows demo mode is on, with **Exit demo**. This lets a recruiter try the tool in seconds.
   - **Removed 6 Dec 2026** at Mike's request. Mock mode was removed on the same day, so the app now always needs an API key. The steps and checks below that mention the demo no longer apply.
2. **Self-host fonts:** download Space Grotesk and IBM Plex Mono (both under the SIL Open Font License) as `.woff2` into `fonts/`, load with `@font-face`, remove the Google Fonts link. No third-party requests until the user calls Claude.
3. **Content Security Policy:** a `<meta http-equiv="Content-Security-Policy">` allowing scripts, styles and fonts only from the site itself, and network connections only to `api.anthropic.com`. This limits what any injected code could do with the stored key. Note: it will stop Live Server's automatic reload, so add it last and check the app still works.
4. **Accessibility pass:** everything works by keyboard; every field has a label; focus is always visible; status messages are announced; colour contrast checked; text resizes to 200% without breaking.
5. **Documentation**
   - `README.md`: what it does, who it is for, how the data stays private, what you need (API key, credit, spending limit), costs in plain terms, limitations (one browser, Safari 7-day rule, export regularly), running locally, licence.
   - `PRIVACY.md`: what is stored where, what is sent to Anthropic and when, what is never collected.
   - `LICENSE`: MIT unless decided otherwise.
6. **Go live**
   - Final check that no personal data is in the repository or its history.
   - Make the repository public. Settings > Pages > Deploy from a branch > `main` / root.
   - Check `https://mikem9693.github.io/in-browser-job-search/` loads and works.
   - Move personal data from `localhost` to the live site with Export and Import.
7. **Portfolio**
   - Add an entry to `PROJECTS` in the portfolio's `js/site-data.js`.
   - Write the project page from `projects/project-template.html`: problem, decisions, what I built, what I learned, link to the live tool and repository.

### Done when

- [ ] A visitor with no key can try the demo and leave without any data being kept in the real database.
- [ ] The network tab shows no requests to any third party on page load.
- [ ] The app passes a keyboard-only run-through.
- [ ] The live site works, and the portfolio links to it.

### Learning checkpoint

Topics: what a Content Security Policy blocks; why demo data uses a separate database; what open-source licences allow.

**Commit:** `Milestone 6: demo mode, hardening and launch`

---

## After v1 (backlog, in rough priority order)

1. **Detailed breakdown (option B):** on-demand, requirement-by-requirement scoring with evidence; the app calculates the percentage from fixed weights, tuned later against interview outcomes.
2. **Passphrase encryption:** optional, using the browser's built-in Web Crypto; no recovery without a backup.
3. **Log every scored role:** keep roles scored but not pursued (like the n8n Rejections sheet), hidden from the tracker by default, to check the score is not screening out good roles. Partly covered (11 Dec 2026): a **Save to tracker** button on New job saves a scored role as a Draft with no documents. Saving every scored role automatically is still open.
4. **Regenerate one section** of a CV or letter without redoing the whole document.
5. **Automatic backup to a file** (Chrome and Edge, File System Access API).
6. **Word (.docx) export.**
7. **CSV import** from an existing spreadsheet tracker.
8. **Other AI providers**, to remove the Anthropic Console barrier for non-technical users.
9. **Sync to the user's own Google Drive** (only if there is real demand).
