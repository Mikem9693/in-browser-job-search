# Privacy

In-browser job search has no server and no accounts. This page explains exactly what is stored, where, and what is sent to whom.

Last updated: 7 December 2026.

## What is stored, and where

Everything is stored in your own browser, in IndexedDB, for the web address you opened the app from:

- **Your profile:** the text you enter on the Profile page.
- **Your applications:** job descriptions, scores, CVs, cover letters, statuses and notes.
- **Your settings:** including your Anthropic API key, if you add one.

Nobody else can see this data, including the app's author. It stays until you delete it (by clearing this site's data in your browser) or the browser deletes it. Safari deletes it after 7 days without a visit, and other browsers may delete it when space runs low. If your browser asks whether this site may use persistent storage, choose Allow to prevent that. The line at the bottom of each page shows whether your data is protected.

## What is sent to Anthropic, and when

Only when you press a button that asks Claude to do something:

| Action | Sent to Anthropic's API |
| --- | --- |
| **Test key** | A one-word test message. |
| **Score this role** | Your profile (except your contact details) and the job description. |
| **Create CV** or **Create cover letter** | Your profile (except your contact details), the job description, and the matches and gaps from scoring. |

### If you include your contact details in your CV, they will be included in your prompt ###

Your contact details (the "Contact details" profile field) are never sent: the app adds them to your printed documents itself.

Requests go directly from your browser to `api.anthropic.com` using your own API key. Anthropic's handling of API data is described in its [privacy policy](https://www.anthropic.com/legal/privacy) and [commercial terms](https://www.anthropic.com/legal/commercial-terms).

## Visit counting

To see whether anyone uses the app, each page load is counted with [GoatCounter](https://www.goatcounter.com), a privacy-friendly, open-source visit counter. It works by loading a tiny invisible image, not a script.

That image request tells GoatCounter:

- that the app was opened, and the site address it was opened from;
- what every web request carries: your IP address, browser type and language.

GoatCounter does not store your IP address, sets no cookies, and does not track you across sites or visits. See [GoatCounter's privacy policy](https://www.goatcounter.com/help/privacy).

It never receives your profile, applications, settings or API key. Browsers never send the part of the address after the `#`, so it cannot see which page of the app you are on or which application you have open.

To opt out, block `goatcounter.com` with a content blocker. The app works the same without it.

## What is never collected

- No cookies, advertising or cross-site tracking.
- No third-party scripts or widgets. Fonts are served from this site.
- Nothing you enter is sent to the app's author, GoatCounter or any server other than Anthropic's API.

A Content Security Policy in the page enforces this: the browser will only run and load the app's own files, will only show outside images from GoatCounter, and will only send data to `api.anthropic.com`.

## Your API key

Your key is stored in your browser so you do not have to enter it each time. It is sent only to Anthropic, in the request header. It is left out of backup files unless you choose to include it.

Anyone with access to your browser profile could read the stored key, so use a key with a monthly spending limit, and delete it in the Anthropic Console if you think it has been exposed.

## Backups

Export creates a file on your computer. It never leaves your computer unless you move it. Keep it somewhere safe: it contains your profile and applications.

## Questions

If you have a question about privacy, or think something here is wrong, [open an issue on GitHub](https://github.com/mikem9693/in-browser-job-search/issues).
