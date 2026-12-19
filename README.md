# Workout group challenge

A static web app (no build step) for GitHub Pages. Accounts and data live in Firebase.

- `data/plan.json`: start date, daily schedule, phases and video links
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
4. In Firestore, add collection `config`, document `invite`, string field `code` with your group code.
5. Project settings > Your apps > Web: register an app and copy its config into `js/firebase-config.js`.

Invite people with `https://<site>/#join=<group code>`.

To remove someone, change the group code, then delete their `joins` and `members` documents (and any `comments` you don't want to keep) in the Firebase console.
