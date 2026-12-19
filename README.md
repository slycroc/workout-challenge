# Workout group challenge

A static web app (no build step) for GitHub Pages. Accounts and data live in Firebase.

- `data/plan.json`: the built-in schedule, used until an organiser saves one in the app
- `js/organiser.js`: the organiser screen (Me tab > Are you the organiser?)
- `js/workouts.js`: workout names, icons and avatars
- `js/app.js`: screens; `js/stats.js`: streaks, badges, weight change; `js/backend.js`: Firebase
- `js/charts.js`: the personal charts on the Me tab
- `firestore.rules`: who can read and write what

## Run locally

    npx http-server -c-1

While `js/firebase-config.js` is empty, the app runs in preview mode and saves only in the browser.

## Firebase setup (free Spark plan)

1. Create a project at https://console.firebase.google.com
2. Authentication > Sign-in method: enable **Email/Password**.
3. Firestore Database: create it in production mode, then publish `firestore.rules` in the Rules tab.
4. In Firestore, add collection `config`, document `invite`, string field `code` with your group code, and string field `organiser` with a private organiser code (6+ characters).
5. Project settings > Your apps > Web: register an app and copy its config into `js/firebase-config.js`.

Invite people with `https://<site>/#join=<group code>`.

Organisers change the schedule, workouts, group code and people from the Me tab.

## Emails

`scripts/emails.mjs` sends a reminder the day before the start date and a recap on Sundays, through Resend. `.github/workflows/emails.yml` runs it daily.

1. Settings > Secrets and variables > Actions > Secrets: add `FIREBASE_KEY` (a service account key file's contents), `RESEND_KEY`, `MAIL_FROM` (`Name <address@your-domain>`) and `TEST_EMAIL`.
2. Actions > Emails > Run workflow sends a test to `TEST_EMAIL` only.
3. Under Variables, set `EMAILS_ON` to `yes` to start emailing the group.
