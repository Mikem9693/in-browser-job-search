# Privacy

In-browser job search has no server and no accounts. This page explains exactly what is stored, where, and what is sent to whom.

## What is stored, and where

Everything is stored in your own browser, in IndexedDB, for the web address you opened the app from:

- **Your profile:** the text you enter on the Profile page.
- **Your applications:** job descriptions, scores, CVs, cover letters, statuses and notes.
- **Your settings:** including your Anthropic API key, if you add one.

Nobody else can see this data, including the app's author. It stays until you delete it (by clearing this site's data in your browser) or the browser deletes it (for example, Safari after 7 days without a visit).

**Demo mode** uses a separate, fictional data set in its own database. It is deleted when you exit the demo, or the next time you open the app normally.

## What is sent to Anthropic, and when

Only when you press a button that asks Claude to do something:

| Action | Sent to Anthropic's API |
| --- | --- |
| **Test key** | A one-word test message. |
| **Score this role** | Your profile (except your contact details) and the job description. |
| **Create CV** or **Create cover letter** | Your profile (except your contact details), the job description, and the matches and gaps from scoring. |

Your contact details (the "Contact details" profile field) are never sent: the app adds them to your printed documents itself.

Requests go directly from your browser to `api.anthropic.com` using your own API key. Anthropic's handling of API data is described in its [privacy policy](https://www.anthropic.com/legal/privacy) and [commercial terms](https://www.anthropic.com/legal/commercial-terms).

In demo mode and mock mode, nothing is sent anywhere.

## What is never collected

- No analytics, tracking, cookies or advertising.
- No third-party scripts or widgets. Fonts are served from this site.
- No data is sent to the app's author or any server other than Anthropic's API.

A Content Security Policy in the page enforces this: the browser will only load the app's own files and will only connect to `api.anthropic.com`.

## Your API key

Your key is stored in your browser so you do not have to enter it each time. It is sent only to Anthropic, in the request header. It is left out of backup files unless you choose to include it.

Anyone with access to your browser profile could read the stored key, so use a key with a monthly spending limit, and delete it in the Anthropic Console if you think it has been exposed.

## Backups

Export creates a file on your computer. It never leaves your computer unless you move it. Keep it somewhere safe: it contains your profile and applications.
