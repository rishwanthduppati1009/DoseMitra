# DoseMitra – website (installable app + push reminders)

One Node server does three jobs: serves the app (`public/`), sends **Web Push** reminders, and relays the **AI helper** (API key stays on the server).

## Run locally
```
npm install
ANTHROPIC_API_KEY=your_key npm start      # key optional; AI chat is off without it
```
Open http://localhost:8787 . Push works on `localhost`, but real phones need HTTPS (below).

## Put it online (HTTPS is required for push and installing)
Use any Node host (Render, Railway, Fly.io, a VPS with Caddy/nginx):
1. Upload this folder; build command `npm install`, start command `npm start`.
2. Environment variables: `ANTHROPIC_API_KEY` (optional), `VAPID_SUBJECT=mailto:you@yourmail.com`.
3. Add a persistent disk/volume and set `DATA_DIR` to it. The push keys and schedules are stored there. If the disk is wiped, the app creates new keys and re-registers reminders the next time each person opens it (reminders are missed until then). To keep keys fixed, generate once with `npx web-push generate-vapid-keys` and set `VAPID_PUBLIC` / `VAPID_PRIVATE`.
4. Open your https address on the phone → Settings → **Background reminders → Turn on**.

## Install on a phone
- Android Chrome: menu → Install app (or Settings → Install app).
- iPhone (iOS 16.4+): Share → Add to Home Screen, open it from the icon, then turn on background reminders.

## How reminders work
The app sends the server your next 14 days of dose times (and medicine names only if "Show medicine name" is on). The server pushes each one on time; the notification has **Taken** and **Snooze 5 min** buttons. Open the app to sync: Taken/Snooze taps are applied to your history then. Unanswered doses become Missed after 60 minutes.

## Privacy
No accounts. Medicines, history, doctors and caregiver details stay on the device. The server holds only your push address and upcoming reminder text. Add HTTPS, and tell users what the server stores.

## Limits
- Web push can be delayed or dropped by battery saving; the Android app (`dosemitra-app`) is more dependable.
- Per-medicine alarm sounds and the full-screen alarm only work while the page is open.
- Voice announcements need the page open (notifications use the phone's own sound).
- Caregiver messages are prepared for you to send; nothing is sent automatically.
- Smartwatch support is not built (phones usually mirror notifications to a paired watch).

## Test checklist
Install to Home Screen · turn on reminders · add a dose 2 minutes ahead and close the app · notification arrives · Taken button then reopen (history updated) · Snooze · airplane-mode open (app loads offline) · en/te/hi · AI chat · backup/restore · iPhone Home Screen install.
