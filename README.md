# In-browser job search

Score jobs against your profile, tailor CVs and cover letters, and track every application. Runs entirely in your browser: no server, no account, and your data stays on your machine.

**Try it:** https://mikem9693.github.io/in-browser-job-search/ (to look around without an API key, turn on **Mock mode** under Settings > Advanced).

## What it does

1. **Profile.** Paste your master CV, achievements and preferences once.
2. **Score.** Paste a job description. Claude compares it with your profile and returns a score from 0 to 100, a summary, where you match and where the gaps are.
3. **Tailor.** Generate a CV and cover letter for the role from your own facts only. Edit them, approve them, and save them as clean, black-on-white PDFs that applicant tracking systems can read.
4. **Track.** Every application in one list. Waiting applications close automatically after a set number of days with no reply.
5. **Learn.** See your funnel from application to offer, and whether higher scores lead to more interviews.

The **How to use** page in the app walks through each step.

## Who it is for

Anyone applying for several roles who wants honest scoring and tailored documents without handing their CV to another online service.

## How your data stays private

- Everything is stored in your browser (IndexedDB). There is no server and no account.
- Nothing is sent anywhere until you ask Claude to score or write something. Then your profile and the job description go to Anthropic's API, and nowhere else.
- The page is locked down with a Content Security Policy: it can only run its own code and can only send data to `api.anthropic.com`.
- Visits are counted anonymously with [GoatCounter](https://www.goatcounter.com), using an image rather than a script. No cookies, and it never sees anything you enter.
- No third-party scripts or tracking. Fonts are served from this site.

See [PRIVACY.md](PRIVACY.md) for the details.

## What you need

- **An Anthropic API key.** Create one in the [Anthropic Console](https://console.anthropic.com/settings/keys) and add some credit.
- **A spending limit.** Set a monthly limit in the Console under [Limits](https://console.anthropic.com/settings/limits) so costs can never surprise you.
- API use is billed separately from a Claude Pro or Max subscription.

## Costs in plain terms

You pay Anthropic directly for what you use. Scoring uses a small, low-cost model (Claude Haiku). Writing CVs and letters uses a larger model (Claude Sonnet) and costs more per document. Your profile is cached between requests, which makes repeat requests cheaper. Current prices are on [Anthropic's pricing page](https://www.anthropic.com/pricing). Both models can be changed under Settings > Advanced.

## Limitations

- **One browser only.** Data does not sync between browsers or devices. Move it with Export and Import in Settings.
- **Safari deletes site data after 7 days without a visit.** If you use Safari, export a backup at least weekly.
- **Export regularly in any browser.** Clearing site data or resetting the browser deletes everything. The app reminds you when a backup is due.
- **Claude can make mistakes.** Check every line of a CV or letter before approving it. The app never submits applications for you.

## Run it locally

Download the code with `git clone https://github.com/mikem9693/in-browser-job-search.git`, or use **Code > Download ZIP** on GitHub.

The app uses JavaScript modules, which browsers only load from a web address, not from a file opened directly. Serve the folder with a local web server:

- **VSCodium or VS Code:** install a live server extension, open the folder, then start the server. The Content Security Policy blocks the extension's automatic reload, so refresh the page yourself after changes.
- **Python:** in this folder, run `python -m http.server 8000` and open http://localhost:8000.

Data saved at `localhost` is separate from data saved on the live site. To move it, use Export on one and Import on the other.

**Tests:** open `tests/unit.html` on the local server to run the unit tests.

**Mock mode:** Settings > Advanced > Mock mode returns sample answers without calling Claude, for testing without a key or cost.

## How it is built

Plain HTML, CSS and JavaScript modules. No framework, no build step and no npm packages.

| File | Job |
| --- | --- |
| `js/app.js` | Start-up and switching between views |
| `js/db.js` | The only file that touches browser storage |
| `js/api.js` | The only file that calls the network (Claude), plus mock mode |
| `js/prompts.js` | What is sent to Claude |
| `js/mock-data.js` | Sample answers for mock mode |
| `js/dom.js` | Builds page elements safely, so text from users or Claude can never run as code |
| `js/profile.js`, `js/settings.js`, `js/newjob.js`, `js/documents.js`, `js/tracker.js` | One file per view |
| `js/doc-editor.js` | The editing form and print preview for CVs and letters |
| `js/applications.js` | Creating and saving application records |
| `js/status-rules.js`, `js/analytics.js`, `js/parse.js` | Pure functions, covered by `tests/unit.html` |
| `js/backup.js` | Export, import and backup reminders |
| `js/page-fit.js` | Keeps the CV to two pages and the letter to one |

Planning notes are in `docs/build-plan.md`.

## Licence

Code: [MIT](LICENSE). Fonts: Space Grotesk and IBM Plex Mono, under the SIL Open Font Licence (see `fonts/`).
