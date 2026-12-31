# My Notes

A second brain you'll want to open every day: a web app organised with Tiago Forte's PARA method, plus Windows (Electron) and mobile (Expo) apps. Write rich notes, paste images, and turn speech into organized notes via OpenRouter. Cloud sync uses Firebase so desktop and mobile share the same data and packages.

## Web app

| Step | In the app |
|---|---|
| **Capture** | Type into Home, press `Ctrl/⌘ K` from anywhere, or record a voice note. It all lands in the Inbox. |
| **Organize** | *Sort* takes the Inbox one note at a time and asks where it will be useful: a Project, Area or Resource. Finished things go to the Archive. |
| **Distill** | Bold, then highlight, then write a one-line summary. The highlighter button shows only what you marked. |
| **Express** | Open tasks in project notes become *Next steps* on Home. `@` links notes together; download as Markdown or print to PDF. |

The *Weekly review* walks through the Inbox, your projects, and one note worth distilling.

### Deploy with Docker

```bash
APP_PASSWORD='choose-a-long-one' docker compose up -d --build
```

Open http://localhost:8080. Notes and images live in the `notes-data` volume; back that up.
To put it on the internet, run it behind a proxy that adds HTTPS (Caddy, Traefik, nginx, or your host's own).
Voice notes need HTTPS or `localhost`, because browsers only allow the microphone there.

| Variable | |
|---|---|
| `APP_PASSWORD` | Password for signing in. Required unless Firebase is used. |
| `MONGODB_URI` | Keep everything, images included, in MongoDB instead of the volume. Include the database name in the address. |
| `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID` | Set these to use Firebase instead, sharing accounts and notes with the desktop and mobile apps. Read at start-up, so no rebuild is needed. |
| `PORT`, `DATA_DIR` | Default to `8080` and `/data`. |

To use MongoDB, put the settings in a `.env` file next to `docker-compose.yml` (git ignores it), then run
`docker compose up -d --build`:

```
APP_PASSWORD='choose-a-long-one'
MONGODB_URI='mongodb://user:password@host:27017/notetaker?authSource=admin'
```

Run one copy of the app per database. If the address can't be reached, the app stops and says so in
`docker compose logs`.

Pick one storage before you start: notes are not copied between SQLite, MongoDB and Firebase.

### Run it locally

```bash
pnpm install
pnpm web
```

This opens on http://localhost:5173 with no password and keeps its data in `apps/web/.data`.

## Desktop and mobile features

- Distraction-free BlockNote editor on desktop (slash commands, headings, lists, checklists)
- Image paste / drag-and-drop (uploads to Firebase Storage when signed in)
- Voice → transcript → AI-organized note (OpenRouter STT + LLM)
- Firebase Auth + Firestore realtime sync
- Light / dark / system themes
- Local-only mode on desktop if Firebase is not configured yet
- Expo mobile app with the same account, folders, and notes

## Monorepo layout

```
apps/web              Web app and its Node server (React, SQLite, MongoDB or Firebase)
apps/desktop          Electron + React shell
apps/mobile           Expo (React Native) app
packages/shared       Note types & Zod schemas
packages/firebase     Auth, Firestore CRUD, Storage
packages/ai           OpenRouter STT + note structuring
firebase/             Security rules
```

## Prerequisites

- Node.js 20+
- pnpm 11+
- A [Firebase](https://console.firebase.google.com) project (Auth email/password, Firestore, Storage)
- An [OpenRouter](https://openrouter.ai) API key (entered in-app Settings on desktop)
- Expo Go or a device/emulator for mobile

## Setup

```bash
pnpm install
cp .env.example apps/desktop/.env
cp .env.example apps/mobile/.env
# Fill Firebase web config into both .env files
# Desktop uses VITE_FIREBASE_*; mobile uses EXPO_PUBLIC_FIREBASE_*
```

### Firebase

1. Create a Firebase project and register a **Web** app.
2. Enable **Authentication → Email/Password**.
3. Create a **Firestore** database.
4. Enable **Storage**.
5. Deploy rules from this repo:

```bash
# From repo root, with Firebase CLI logged in
firebase deploy --only firestore:rules,firestore:indexes,storage --config firebase/firebase.json --project YOUR_PROJECT_ID
```

Or paste [`firebase/firestore.rules`](firebase/firestore.rules) and [`firebase/storage.rules`](firebase/storage.rules) in the Firebase console.

Desktop (`apps/desktop/.env`):

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
```

Mobile (`apps/mobile/.env`):

```
EXPO_PUBLIC_FIREBASE_API_KEY=...
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=...
EXPO_PUBLIC_FIREBASE_PROJECT_ID=...
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=...
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
EXPO_PUBLIC_FIREBASE_APP_ID=...
```

### Run desktop (Windows)

```bash
pnpm desktop
```

### Run mobile

```bash
pnpm mobile
```

Then open in Expo Go, or:

```bash
pnpm mobile:android
pnpm mobile:ios
```

### Build Windows installer

```bash
pnpm desktop:dist
```

Output lands in `apps/desktop/release/`.

## Keyboard shortcuts (desktop)

| Shortcut | Action |
|---|---|
| `Ctrl+N` | New note |
| `Ctrl+Shift+V` | Toggle voice panel |
| `Ctrl+,` | Settings |

## Voice notes (desktop)

1. Open **Settings** and paste your OpenRouter API key (stored with Electron `safeStorage`).
2. Click the mic or press `Ctrl+Shift+V`.
3. Speak; recording continues until you stop.
4. Stop → My Notes structures the transcript into titled blocks.
5. Create a new note or append to the current one.

Default models: `openai/whisper-large-v3` (STT), `deepseek/deepseek-v4-flash-0731` (structuring). Change them in Settings.

Mobile voice notes are planned for a follow-up milestone; core sync (auth, folders, notes, search) ships first.
