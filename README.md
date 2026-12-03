# MelodyNet

A music-centred social app: share posts with a song attached, react and comment, follow
people, search across songs, artists, people and posts, and browse songs and artist pages.

Built with **React Native (Expo)** on the client and **Node.js + Express + PostgreSQL** on the
server.

Features:

- Post text, an image link, an audio link, and/or a linked song
- Three reaction levels (dislike / like / very like) and comments
- Profiles with follower/following counts, a post list, and follow / unfollow
- Explore feed: Newest, Trending, Following and For You (personalised by genre, follows, reactions)
- Search across posts, users, songs and artists, with filters and paging
- Song and artist pages, with a ✓ badge on verified artists
- Concerts tab: upcoming shows near you, sorted by distance, with ticket links

This README covers two ways to run the app:

1. **On this computer, in a browser** — the reliable way to demo it.
2. **On an iPhone via Expo Go** — the app as a phone app. It needs a bit more setup (an Expo
   account, a LAN address, and firewall access).

---

## 1. Prerequisites

| Requirement | Check |
|---|---|
| Node.js 18 or newer | `node --version` |
| npm | `npm --version` |
| PostgreSQL 14+ — **only for Option B below** | `psql --version` |

All commands assume you start in the repository root:

> **Windows PowerShell note.** If `npm` or `npx` fails with *"running scripts is
> disabled on this system"*, use the `.cmd` versions instead — `npm.cmd` and
> `npx.cmd` — or allow local scripts once:
>
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
> ```
>
> The commands below use `npm` / `npx`; on macOS and Linux no change is needed.

```
melodynet/
├── backend/          Express API, migrations runner, seed script
│   └── public/audio/ the audio clips (served at /media/audio/)
├── db/migrations/    001_init.sql ... 004_song_audio.sql
├── db/seed/          sample artists, songs and audio clips (SQL)
├── tools/audio/      script that builds the audio clips (see section 4)
└── mobile/           React Native (Expo) app
```

---

## 2. Get a database

Pick **one** option. Option A needs no installation and is the quickest on Windows;
Option B is the standard approach on macOS and Linux.

### Option A — bundled PostgreSQL (Windows, no install)

```powershell
cd backend
npm install
npm install --no-save --no-package-lock --ignore-scripts @embedded-postgres/windows-x64
```

Create and start the database. **Leave this window open** — it is the database server:

```powershell
# still in backend/
$bin  = "$PWD\node_modules\@embedded-postgres\windows-x64\native\bin"
$data = "$PWD\.pgdata"

New-Item -ItemType Directory -Force $data | Out-Null
& "$bin\initdb.exe" -D $data -U postgres -A trust -E UTF8 --locale=C
& "$bin\postgres.exe" -D $data -p 5433 -c listen_addresses=127.0.0.1
```

You should see `database system is ready to accept connections`.

> `initdb` only runs once. On later runs, use just the `postgres.exe` line. If you see
> `lock file "postmaster.pid" already exists`, the server is already running — that is fine.

### Option B — your own PostgreSQL (macOS / Linux, or Windows if installed)

Start PostgreSQL, then from the **repository root**:

```bash
createdb -U postgres melodynet_dev
psql -U postgres -d melodynet_dev -f db/migrations/001_init.sql
psql -U postgres -d melodynet_dev -f db/migrations/002_reaction_levels.sql
psql -U postgres -d melodynet_dev -f db/migrations/003_song_genres.sql
psql -U postgres -d melodynet_dev -f db/migrations/004_song_audio.sql
```

macOS/Homebrew note: your superuser is usually your own username, so drop `-U postgres`.

---

## 3. Configure the backend

```powershell
cd backend
copy .env.example .env          # macOS/Linux: cp .env.example .env
notepad .env                    # macOS/Linux: nano .env
```

Set the three values:

```ini
# Option A (bundled Postgres on port 5433)
DATABASE_URL=postgres://postgres@127.0.0.1:5433/melodynet_dev

# Option B (your own Postgres on 5432) — include your password
# DATABASE_URL=postgres://postgres:YOUR_PASSWORD@127.0.0.1:5432/melodynet_dev

PORT=3000
JWT_SECRET=replace-this-with-a-long-random-string
```

The API refuses to start without `DATABASE_URL` and `JWT_SECRET`.

`.env` is gitignored — it is never committed, and it must not be.

### Create the schema (Option A only)

Option B already applied the migrations with `psql`. For Option A, run this from `backend/`
(the database server must be running):

```powershell
@'
const fs = require('fs');
const { Client } = require('pg');

(async () => {
  const adminUrl = 'postgres://postgres@127.0.0.1:5433/postgres';
  const appUrl = 'postgres://postgres@127.0.0.1:5433/melodynet_dev';

  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'melodynet_dev'");
  if (exists.rowCount === 0) await admin.query('CREATE DATABASE melodynet_dev');
  await admin.end();

  const db = new Client({ connectionString: appUrl });
  await db.connect();
  for (const file of ['001_init.sql', '002_reaction_levels.sql', '003_song_genres.sql', '004_song_audio.sql']) {
    await db.query(fs.readFileSync(`../db/migrations/${file}`, 'utf8'));
  }
  await db.end();
  console.log('schema ready');
})().catch((err) => { console.error(err.message); process.exit(1); });
'@ | node -
```

Expected: `schema ready`.

---

## 4. Add sample content (recommended)

```powershell
# in backend/, with the database running
node scripts/seed.js
```

Expected: `seeded 8 users, 15 songs, 80 posts`.

This fills the feed, search, profiles and explore pages with content. It is optional — the app
works without it, but everything will look empty until users post. The script is safe to re-run:
it only replaces its own `seed_` users and sample artists. Every sample post has a song, and every
song has an audio clip, so every sample post can play (see below).

### Audio clips

Every sample song has a 28-second audio clip, so the play buttons on posts and on the song page
play real music.

- **Where they live:** `backend/public/audio/*.m4a` (25 files, about 6 MB, committed). The API serves
  them at `/media/audio/<song>.m4a` with range requests, which iOS needs. The app prefixes its own
  server address, so the same clip URL works on the web, the simulator and a phone.
- **How a post gets audio:** `songs.preview_url` holds a song's clip. A post plays its own audio link
  if it has one, otherwise its song's clip, so any post that picks a song can play.
- **The music:** tracks by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The clips are shortened and volume-adjusted,
  and each song page shows its credit. The full list is in [Audio credits](#12-audio-credits).
- **An existing database** (made before audio) needs the new column and the clips attached:

  ```bash
  psql -d melodynet_dev -f db/migrations/004_song_audio.sql
  psql -d melodynet_dev -f db/seed/003_song_audio.sql
  ```

  `003_song_audio.sql` is for the songs in `db/seed/001_artists_songs.sql`. The songs from
  `node scripts/seed.js` already get their clips when the script runs.
- **Rebuilding the clips** (only to change which tracks are used): edit `tools/audio/manifest.json`,
  then run `python3 tools/audio/build.py`. It needs macOS (it uses the built-in `afconvert`) and
  Python with `numpy`, downloads the tracks, and rewrites the clips, `credits.json` and
  `db/seed/003_song_audio.sql`.

---

## 5. Run the API

In `backend/` (this is the second window; the database is the first):

```powershell
node index.js
```

Expected: `listening on 3000`.

Check it in another window:

```powershell
curl.exe http://127.0.0.1:3000/health        # macOS/Linux: curl http://127.0.0.1:3000/health
```

Expected: `{"ok":true,"db":true}`. A `503` means the API is up but cannot reach the database —
check `DATABASE_URL`.

---

## 6. Run the app on this computer (browser)

> **Concerts tab key.** The Concerts tab needs a free SeatGeek client ID
> ([seatgeek.com/build](https://seatgeek.com/build)). Copy `mobile/.env.example` to `mobile/.env`,
> set `EXPO_PUBLIC_SEATGEEK_CLIENT_ID=` to your ID, and restart Expo. Without it the tab shows a
> short setup message and the rest of the app works normally.

From the **repository root**:

```powershell
cd mobile
npm ci
npx expo start
```

`npm ci` (not `npm install`) installs the exact dependency versions from the lockfile. If you
see an error about `expo-secure-store` or a missing plugin, run `npm ci` again.

Metro prints a QR code and a menu. Press **`w`** to open the web build, or open
**http://localhost:8081** in Chrome or Edge.

Then, in the app:

1. Tap **Sign in** (top-right of Home) and create an account.
2. You land on the feed — the seeded posts are visible immediately, because the feed is public.
3. Try **Explore** (search and filters), tap a post's song to open its song page, then the
   artist page, and tap an avatar to view and follow that person.

> **Following** and **For You** start empty for a brand-new account; they fill in once you follow
> people and react to posts. **Newest**, **Trending** and search work immediately.

Stop Metro with `Ctrl+C`. The database stays in `backend/.pgdata` and keeps its data.

---

## 7. Run the app on an iPhone (Expo Go)

The phone must reach both the API and Metro over your local network, so the computer and phone
need to be on the same Wi-Fi, and the app must be told the computer's address.

1. Find the computer's local IPv4 address:

   ```powershell
   ipconfig            # macOS/Linux: ifconfig | grep "inet "
   ```

   Use the address on your Wi-Fi adapter, for example `192.168.1.20`.

2. Start Metro with that address baked in (from `mobile/`):

   ```powershell
   $env:EXPO_PUBLIC_API_URL = "http://192.168.1.20:3000"     # macOS/Linux: export EXPO_PUBLIC_API_URL=http://192.168.1.20:3000
   npx expo start
   ```

3. Sign in to the Expo CLI once, in a second terminal. Expo Go will not open an SDK 58
   project until an account is signed in:

   ```powershell
   & "C:\Program Files\nodejs\npx.cmd" expo login     # Windows; macOS/Linux: npx expo login
   ```

4. Install **Expo Go** from the App Store, open it, and sign in with the same free Expo account.

5. Scan the QR code Metro prints, or open `exp://192.168.1.20:8081` in Safari and choose
   "Open in Expo Go".

6. If the phone cannot connect, allow the ports through the firewall:

   ```powershell
   # Administrator PowerShell
   New-NetFirewallRule -DisplayName "MelodyNet API"   -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow
   New-NetFirewallRule -DisplayName "MelodyNet Metro" -Direction Inbound -Protocol TCP -LocalPort 8081 -Action Allow
   ```

   Also make sure the network profile is **Private**, not Public.

**Campus Wi-Fi caveat:** networks such as eduroam often block device-to-device traffic, so the
phone cannot reach the computer even with the firewall open. Use a phone hotspot or a home
network instead.

---

## 8. Tests

Tests need a separate database whose name ends in `_test`; they rebuild its schema themselves.
Create it once — from the **repository root**, then `cd backend`:

```powershell
@'
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: 'postgres://postgres@127.0.0.1:5433/postgres' });
  await c.connect();
  await c.query('CREATE DATABASE melodynet_test');
  await c.end();
})().catch((e) => console.error(e.message));
'@ | node -
```

Then run the suites:

```powershell
cd backend
$env:TEST_DATABASE_URL = "postgres://postgres@127.0.0.1:5433/melodynet_test"

node --test --test-isolation=none test/api.test.js
node --test --test-isolation=none test/audio.test.js
node --test --test-isolation=none test/explore.test.js
node --test --test-isolation=none test/security.test.js
node --test --test-isolation=none test/verified.test.js
```

`--test-isolation=none` runs the file in-process, which works in restricted shells. On a normal
machine you can instead run them all with `node --test --test-concurrency=1 test/` (the files
share one database, so they must not run in parallel).

There is no `npm test` script; `npm test` in `backend/` still prints the placeholder error.

---

## 9. API at a glance

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | — | Server and database status |
| POST | `/auth/signup` | — | Create an account |
| POST | `/auth/login` | — | Log in (username or email) |
| GET/PATCH | `/me` | ✓ | Read or edit your profile |
| GET | `/users/:username` | optional | Profile with counts and `is_following` |
| POST/DELETE | `/users/:username/follow` | ✓ | Follow / unfollow |
| GET | `/users/:username/followers`, `/following` | — | User lists |
| GET | `/users/:username/posts` | optional | A user's posts |
| POST | `/posts` | ✓ | Create a post |
| GET | `/posts/:id` | optional | Read a single post |
| DELETE | `/posts/:id` | ✓ | Delete your post |
| GET/POST | `/posts/:id/comments` | — / ✓ | Comments |
| PUT/DELETE | `/posts/:id/reaction` | ✓ | Set or remove your reaction |
| GET | `/songs/:id`, `/artists/:id` | optional | Song and artist pages (a song includes `preview_url` and `audio_credit`) |
| GET | `/media/audio/:file` | — | Audio clips (range requests supported) |
| GET | `/search?q=` | optional | Posts, users, songs and artists |
| GET | `/explore?sort=` | optional | `newest`, `trending`, `following`, `recommended` |

---

## 10. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `JWT_SECRET is not set; check backend/.env` | No `.env`, or `node index.js` started outside `backend/`. |
| `PluginError: Failed to resolve plugin for module "expo-secure-store"` | Mobile dependencies are stale. Run `npm ci` in `mobile/`. |
| `npm.ps1 cannot be loaded because running scripts is disabled` | PowerShell policy. Use `npm.cmd` / `npx.cmd` instead, or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`. |
| `EADDRINUSE: address already in use :::3000` | Another API instance is running. Stop it, or change `PORT`. |
| `lock file "postmaster.pid" already exists` | The database is already running — do not start a second one. |
| `initdb: could not create directory ... Permission denied` | Antivirus or a protected folder. Use a folder under your user profile, or allow `postgres.exe`. |
| App shows "Cannot reach the server at ..." | API is not running, or on a phone `EXPO_PUBLIC_API_URL` points at the wrong IP. |
| Expo Go: "You need to be signed in" | Sign in to a free Expo account in Expo Go. |
| `dotslash ... Access is denied` at Expo start | Harmless — Expo falls back to a bundled React Native DevTools. |
| Empty feed | Run `node scripts/seed.js` in `backend/`, or create a few posts yourself. |

---

## 11. Notes

- `.env` and `backend/.pgdata` are gitignored. For the course submission, include `.env` inside the
  tarball (not in Git) so the app can run without extra configuration.
- Ports used by default: **3000** (API), **5433** (bundled database), **5432** (your own
  PostgreSQL), **8081** (Metro).
- Not yet implemented: file uploads (images/audio are pasted as URLs) and an interactive map.
  The concerts tab loads live shows from the SeatGeek API (needs `EXPO_PUBLIC_SEATGEEK_CLIENT_ID`).

---

## 12. Audio credits

The audio clips are excerpts of music by **Kevin MacLeod** ([incompetech.com](https://incompetech.com)),
licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
Each clip was shortened and its volume adjusted. Each song page in the app shows the credit for its clip.

| Song in MelodyNet | Artist in MelodyNet | Track by Kevin MacLeod |
|---|---|---|
| Aurelia | Halcyon Choir | "Ether Vox" |
| Vespers | Halcyon Choir | "Night Vigil" |
| Pine and Ember | Juniper Hollow | "Evening" |
| Slow River | Juniper Hollow | "Morning" |
| Blue Note Mornings | Kilo Sunrise | "Study And Relax" |
| Golden Hour | Kilo Sunrise | "Too Cool" |
| Gold Coast Drive | Kofi Mensah | "Dubakupado" |
| Market Day | Kofi Mensah | "Bumba Crossing" |
| After Hours | Midnight Club | "Late Night Radio" |
| Midnight Drive | Midnight Club | "Ethernight Club" |
| Neon Rain | Midnight Club | "Mesmerizing Galaxy" |
| Last Train Home | Nova Lane | "Limit 70" |
| Midnight Static | Nova Lane | "Brain Dance" |
| Paper Satellites | Nova Lane | "Newer Wave" |
| Cotton Candy Sky | Pink & White | "Glitter Blast" |
| Sugar Rush | Pink & White | "Werq" |
| Harbor Lights | The Quiet Hours | "Angel Share" |
| Slow Parade | The Quiet Hours | "Still Pickin" |
| Winter Kitchen | The Quiet Hours | "Southern Gothic" |
| Encore | The Stage Left | "Exhilarate" |
| Front Row | The Stage Left | "Ready Aim Fire" |
| Soundcheck | The Stage Left | "Twisted" |
| Float On Static | Weightless Band | "Almost Bliss" |
| Paper Moons | Weightless Band | "Life of Riley" |
| Weightless | Weightless Band | "Dreamer" |
