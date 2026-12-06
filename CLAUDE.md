# CLAUDE.md

Standing instructions for Claude Code in this repository. Read this, then `docs/spec.md` and `docs/build-plan.md`, before starting any work.

## The project

A browser-only job search tool: profile, AI match scoring, tailored CVs and cover letters, and an application tracker. No server, no accounts. Data lives in the user's browser (IndexedDB); the user brings their own Anthropic API key. It will be published at `mikem9693.github.io/in-browser-job-search/` and must look like `mikem9693.github.io`.

The owner, Mike, is learning to code through this project. Helping him understand the code matters as much as the code itself.

## How to work

1. **One milestone at a time**, from `docs/build-plan.md`. Do not start the next milestone, or add features from the backlog, unless asked.
2. **Plan first.** Before writing code, list the files you will create or change and what each change does. Wait for approval.
3. **Build in small steps** that can each be checked in the browser.
4. **Test** against the milestone's "Done when" list. Say which items you checked and how, and which Mike must check himself (anything needing a real API key).
5. **Explain** what you built in plain English: the key ideas, not a line-by-line tour.
6. **Learning checkpoint** at the end of each milestone, and after any significant new function: one multiple-choice question (four options) plus one short free-text question about the code just written. Give the answer and a short explanation after Mike replies. Keep questions to these points so they do not break the flow of work.
7. **Suggest a commit message** and update the status table in `docs/build-plan.md`. Do not commit or push unless asked.

## Technical rules

- Plain HTML, CSS and JavaScript modules. No frameworks, no build step, no npm packages in the shipped app.
- `js/db.js` is the only file that touches IndexedDB. `js/api.js` is the only file that calls the network.
- **Never use `innerHTML` (or similar) with user text or AI output.** Use `textContent`, `.value` and `createElement`. The same storage holds the API key, so injected code must have no way in.
- Never log the API key, request headers or full request bodies.
- No third-party scripts, analytics or widgets. The only network destination for user data is `api.anthropic.com`. Fonts are self-hosted in `fonts/`.
- One agreed exception: the GoatCounter visit-count pixel at the end of `index.html` (an `<img>`, never a script), allowed in the CSP's `img-src` only. Keep it a pixel, never add GoatCounter's `count.js`, and never put anything from the app (view, job, profile) in its URL. `PRIVACY.md` describes it; update both together.
- Never rename an existing `PROFILE_FIELDS` id or object store; change the structure only through `DB_VERSION` and `onupgradeneeded`.
- Keep functions small and files focused. Comments explain *why*, not what.
- Accessibility: every control has a label, everything works by keyboard, status messages use `role="status"`.
- Confirm current Claude model names and API features at docs.claude.com rather than relying on memory.

## Design rules

- Match `mikem9693.github.io`: the tokens at the top of `css/styles.css` are copied from that site. Do not invent new colours; add to the tokens if something new is genuinely needed.
- Space Grotesk for text, IBM Plex Mono for small uppercase labels. Peach (`--heading`) for headings, pink (`--accent`) for links, buttons and highlights, thin `--line` dividers rather than boxes.
- Buttons: navy text on pink (white on pink fails contrast).
- Printed documents (CVs and letters) are black on white, never the dark theme.

## Writing rules (interface text and documentation)

- UK English: CV, organisation, colour, licence (noun).
- Plain, direct sentences. No em dashes.
- Interface text tells people what to do next, especially in errors.

## Never

- Put real personal data (Mike's CV, key or applications) in the repository, tests or mock data. Use fictional data, like the sample answers in `js/mock-data.js`.
- Submit applications on the user's behalf.
- Add features that send user data anywhere other than the Claude API.
