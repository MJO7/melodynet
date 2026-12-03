# MelodyNet

**A social app for music.** Share what you're listening to, play the song right in the feed, react and
comment, follow people, and find concerts near you.

Built with **React Native (Expo)** for the app and **Node.js + Express + PostgreSQL** for the server.

## What you can do

| | |
|---|---|
| **Post** | Write a post, attach a song, upload a photo, or paste image and audio links |
| **Listen** | Every sample song has a playable 28-second clip, on posts and on the song page |
| **React and comment** | Dislike / like / very like, plus comments on any post |
| **Follow** | Profiles with followers, following and a post list |
| **Discover** | Home feeds: Newest, Trending, Following, For You (personalised). Explore searches posts, people, songs and artists |
| **Songs and artists** | Song and artist pages, with a ✓ badge on verified artists |
| **Concerts** | Live shows near you from SeatGeek, sorted by distance or date |
| **Accounts** | Sign up, log in, stay signed in, and get signed out cleanly when a sign-in expires |

## How it fits together

```
   Phone / browser  ──►  Express API (port 3000)  ──►  PostgreSQL
   React Native (Expo)     JWT login, posts, search     users, posts, songs, follows
```

```
melodynet/
├── mobile/        the app (Expo, React Native)
├── backend/       the API, sample-data script, tests, audio clips (backend/public/audio)
├── db/            migrations (the schema) and sample-data SQL
└── tools/audio/   script that builds the audio clips
```

---

## Quick start (macOS / Linux)

You need **Node.js 18+** and **PostgreSQL 14+** (running). Run these from the repository root.

**1. Create the database**

```bash
createdb melodynet_dev
for f in db/migrations/*.sql; do psql -d melodynet_dev -f "$f"; done
```

If your Postgres needs a user, add `-U postgres` to each command.

**2. Start the API**

```bash
cd backend
npm install
cp .env.example .env        # then open .env and set DATABASE_URL and JWT_SECRET
node scripts/seed.js        # sample users, songs, posts and audio (optional, recommended)
node index.js               # "listening on 3000"
```

`.env` needs two values (the API will not start without them):

```ini
DATABASE_URL=postgres://localhost:5432/melodynet_dev
JWT_SECRET=any-long-random-string
```

**3. Start the app** (in a second terminal)

```bash
cd mobile
npm ci
npx expo start
```

Press **`w`** for the web version, or **`i`** for the iPhone simulator.

**4. Try it**

Tap **Sign in**, create an account, then post something, tap a play button, and follow someone.
The seeded feed is public, so you will see content straight away.

> **Following** and **For You** start empty for a new account and fill in as you follow people
> and react to posts. **Newest**, **Trending** and search work immediately.

### Concerts tab (optional)

Concerts come from SeatGeek and need a free client ID ([seatgeek.com/build](https://seatgeek.com/build)).
Copy `mobile/.env.example` to `mobile/.env`, put your ID after `EXPO_PUBLIC_SEATGEEK_CLIENT_ID=`, and
restart Expo. Without it the tab shows a short setup message and everything else works.

---

## Other ways to run it

<details>
<summary><b>Windows (PowerShell) — no PostgreSQL install needed</b></summary>

If `npm` or `npx` fails with *"running scripts is disabled"*, use `npm.cmd` / `npx.cmd`, or run
`Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned` once.

**1. Start a bundled database** (leave this window open):

```powershell
cd backend
npm install
npm install --no-save --no-package-lock --ignore-scripts @embedded-postgres/windows-x64
```

```powershell
$bin  = "$PWD\node_modules\@embedded-postgres\windows-x64\native\bin"
$data = "$PWD\.pgdata"
New-Item -ItemType Directory -Force $data | Out-Null
& "$bin\initdb.exe" -D $data -U postgres -A trust -E UTF8 --locale=C
& "$bin\postgres.exe" -D $data -p 5433 -c listen_addresses=127.0.0.1
```

`initdb` only runs once; next time use just the `postgres.exe` line.

**2. Create the schema** (second window, in `backend/`):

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

**3. Configure and run.** Copy `.env.example` to `.env` and use
`DATABASE_URL=postgres://postgres@127.0.0.1:5433/melodynet_dev`. Then follow steps 2–4 of the quick
start above (`node scripts/seed.js`, `node index.js`, and the app in `mobile/`).

</details>

<details>
<summary><b>On a real iPhone (Expo Go)</b></summary>

The phone and the computer must be on the same Wi-Fi, and the app must know the computer's address.

1. Find the computer's IPv4 address (`ipconfig`, or `ifconfig | grep "inet "`), for example `192.168.1.20`.
2. Start Expo with it (from `mobile/`):

   ```bash
   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 npx expo start
   ```

   On Windows PowerShell: `$env:EXPO_PUBLIC_API_URL = "http://192.168.1.20:3000"`, then `npx expo start`.
3. Sign in to a free Expo account with `npx expo login`, and in the **Expo Go** app from the App Store.
4. Scan the QR code that Expo prints.
5. If the phone can't connect, allow ports 3000 and 8081 through the firewall and set the network to
   **Private**. School networks such as eduroam often block this, so use a phone hotspot or home Wi-Fi.

On the iOS **simulator** none of this is needed: press `i` in Expo and the app reaches the API at
`localhost`.

</details>

<details>
<summary><b>Audio clips: where they come from and how to rebuild them</b></summary>

- The 25 clips (`backend/public/audio/*.m4a`, about 6 MB) are committed and served by the API at
  `/media/audio/<song>.m4a` with range requests, which iOS needs.
- A post plays its own audio link if it has one, otherwise the clip of its song
  (`songs.preview_url`).
- A database made before audio existed needs the clips attached:

  ```bash
  psql -d melodynet_dev -f db/migrations/004_song_audio.sql
  psql -d melodynet_dev -f db/seed/003_song_audio.sql
  ```

  (`node scripts/seed.js` attaches them to its own songs automatically.)
- To change the tracks, edit `tools/audio/manifest.json` and run `python3 tools/audio/build.py`
  (macOS, Python with `numpy`).
- The music is by Kevin MacLeod, CC BY 4.0. See [Credits](#credits).

</details>

---

## Tests

Tests use their own database, whose name must end in `_test`, and rebuild its schema themselves.

```bash
createdb melodynet_test
cd backend
TEST_DATABASE_URL=postgres://localhost:5432/melodynet_test node --test --test-concurrency=1 test/
```

Expected: **63 tests pass**. They cover accounts, posts, reactions, follows, search, explore,
verified artists, audio serving, photo uploads and security (input hardening and login rate
limiting). Run the files one at a time (`--test-concurrency=1`) because they share one database.

From `backend/`, `npm test` runs that same command once `TEST_DATABASE_URL` is set.

On Windows with the bundled database, use
`$env:TEST_DATABASE_URL = "postgres://postgres@127.0.0.1:5433/melodynet_test"` and run each
`node --test --test-isolation=none test/<file>.test.js`.

## API summary

| Method | Path | Sign-in | Purpose |
|---|---|---|---|
| GET | `/health` | | Server and database status |
| POST | `/auth/signup`, `/auth/login` | | Create an account, log in |
| GET / PATCH | `/me` | ✓ | Your profile |
| GET | `/users/:username` (+ `/posts`, `/followers`, `/following`) | optional | Profiles and lists |
| POST / DELETE | `/users/:username/follow` | ✓ | Follow, unfollow |
| POST | `/posts` | ✓ | Create a post |
| GET / DELETE | `/posts/:id` | optional / ✓ | Read or delete a post |
| GET / POST | `/posts/:id/comments` | / ✓ | Comments |
| PUT / DELETE | `/posts/:id/reaction` | ✓ | Set or remove a reaction |
| GET | `/songs/:id`, `/artists/:id` | optional | Song and artist pages |
| GET | `/search?q=` | optional | Posts, users, songs, artists |
| GET | `/explore?sort=` | optional | `newest`, `trending`, `following`, `recommended` |
| POST | `/uploads` | ✓ | Upload one image (multipart field `image`, max 5 MB) |
| GET | `/media/audio/:file` | | Audio clips |
| GET | `/media/uploads/:file` | | Uploaded images |

## Troubleshooting

| Problem | Fix |
|---|---|
| App says "Cannot reach the server" | Start the API (`node index.js` in `backend/`). On a phone, check `EXPO_PUBLIC_API_URL`. |
| `JWT_SECRET is not set` | Create `backend/.env` and run `node index.js` from inside `backend/`. |
| `/health` returns 503 | The API can't reach the database. Check `DATABASE_URL`. |
| `EADDRINUSE ... :3000` | Another API is running. Stop it or change `PORT`. |
| Feed is empty | Run `node scripts/seed.js` in `backend/`, or make a post. |
| `Failed to resolve plugin ... expo-secure-store` or a missing package | Run `npm ci` in `mobile/`. |
| Concerts tab asks for a client ID | Set up `mobile/.env` as described above. |
| Expo Go says "You need to be signed in" | Sign in to a free Expo account in Expo Go. |

## Good to know

- `.env` files are gitignored. For the course submission, include `backend/.env` in the tarball
  (not in Git) so the project runs without extra setup.
- Default ports: **3000** API, **8081** Expo, **5432** PostgreSQL (**5433** for the bundled one).
- Not built yet: audio file uploads (audio is pasted as a link) and a concert map.

## Credits

Audio clips are excerpts of music by **Kevin MacLeod** ([incompetech.com](https://incompetech.com)),
licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/).
Each clip was shortened and its volume adjusted, and each song page in the app shows its credit.
Concert data is provided by [SeatGeek](https://seatgeek.com).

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
